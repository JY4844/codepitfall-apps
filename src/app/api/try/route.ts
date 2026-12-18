import { NextResponse } from "next/server";
import { getShortsAppBySlug } from "@/lib/shorts-catalog";

export interface CodeAuditLine {
  lineNo: number;
  code: string;
  issue?: string;
  dnaTag?: string;
}

export interface TryAppResult {
  headline: string;
  summary: string;
  steps: string[];
  shareMessage: string;
  caution: string;
  source: "gemini" | "demo-fallback";
  pitfallDna?: string[];
  auditLines?: CodeAuditLine[];
  fixedCode?: string;
}

const CODE_AUDIT_SLUGS = new Set(["codepitfallmirrorpro", "codemistake"]);

// Lightweight in-memory rate limiter per IP with expired-entry eviction
const rateMap = new Map<string, { count: number; resetAt: number }>();
const MAX_PER_WINDOW = 25;
const WINDOW_MS = 10 * 60 * 1000;

function checkRateLimit(ip: string): boolean {
  const now = Date.now();
  if (rateMap.size > 500) {
    for (const [k, v] of rateMap.entries()) {
      if (now > v.resetAt) rateMap.delete(k);
    }
  }
  const entry = rateMap.get(ip);
  if (!entry || now > entry.resetAt) {
    rateMap.set(ip, { count: 1, resetAt: now + WINDOW_MS });
    return true;
  }
  if (entry.count >= MAX_PER_WINDOW) {
    return false;
  }
  entry.count += 1;
  return true;
}

function stripStringsAndComments(line: string): string {
  return line
    .replace(/\/\/.*$/, "")
    .replace(/"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`/g, '""');
}

function replaceAssignmentInIfCondition(line: string): string {
  // Replace bare `=` with `===` only outside string literals inside `if (...)`
  const ifIdx = line.search(/\bif\s*\(/);
  if (ifIdx === -1) return line;
  const openParen = line.indexOf("(", ifIdx);
  if (openParen === -1) return line;
  let depth = 0;
  let inQuote: string | null = null;
  let out = line.slice(0, openParen);
  for (let i = openParen; i < line.length; i++) {
    const ch = line[i];
    const prev = i > 0 ? line[i - 1] : "";
    const next = i + 1 < line.length ? line[i + 1] : "";
    if (inQuote) {
      out += ch;
      if (ch === inQuote && prev !== "\\") inQuote = null;
      continue;
    }
    if (ch === '"' || ch === "'" || ch === "`") {
      inQuote = ch;
      out += ch;
      continue;
    }
    if (ch === "(") depth += 1;
    else if (ch === ")") {
      depth -= 1;
      out += ch;
      if (depth === 0) {
        out += line.slice(i + 1);
        return out;
      }
      continue;
    }
    if (depth >= 1 && ch === "=" && !["=", "!", "<", ">"].includes(prev) && next !== "=" && next !== ">") {
      out += "===";
      continue;
    }
    out += ch;
  }
  return line;
}

function looksLikeCode(slug: string, text: string): boolean {
  if (CODE_AUDIT_SLUGS.has(slug)) return true;
  return /\b(function|const|let|async|await|fetch|return|import|def|class)\b|[{}();=>]/.test(text);
}

function deterministicCodeAudit(code: string): {
  pitfallDna: string[];
  auditLines: CodeAuditLine[];
  fixedCode: string;
  issueCount: number;
} {
  const rawLines = code.replace(/\r\n/g, "\n").split("\n");
  const dnaSet = new Set<string>();
  const fixedLines: string[] = [];
  let issueCount = 0;

  const auditLines: CodeAuditLine[] = rawLines.map((line, idx) => {
    const clean = stripStringsAndComments(line);
    const issues: string[] = [];
    const tags: string[] = [];
    let fixed = line;

    // 1. Missing await on fetch()
    if (/\bfetch\s*\(/.test(clean) && !/\bawait\s+fetch\b/.test(clean) && !/\.then\s*\(/.test(clean)) {
      issues.push("fetch() の await 忘れ：Promise 自体に .json() を呼んで実行時クラッシュします");
      tags.push("DNA#01: 非同期 await 抜け");
      fixed = fixed.replace(/\bfetch\s*\(/, "await fetch(");
    }

    // 2. Off-by-one `<= arr.length`
    if (/for\s*\([^)]*<=\s*([A-Za-z0-9_$]+)\.length/.test(clean)) {
      issues.push("配列境界の Off-by-One（<= .length）：末尾アクセスで undefined 例外が発生します");
      tags.push("DNA#02: 配列境界 <= length");
      fixed = fixed.replace(/<=\s*([A-Za-z0-9_$]+)\.length/, "< $1.length");
    }

    // 3. Assignment inside `if (...)` evaluated strictly outside string literals/comments
    const ifMatch = clean.match(/\bif\s*\(([^)]*)\)/);
    if (ifMatch && /(?:^|[^=!<>])=(?!=)/.test(ifMatch[1])) {
      issues.push("条件式内の代入（=）：比較（===）ではなく代入になっており真偽判定が壊れます");
      tags.push("DNA#03: 条件式での誤代入");
      fixed = replaceAssignmentInIfCondition(fixed);
    }

    // 4. Unchecked response.ok before response.json()
    const jsonCall = clean.match(/\b([A-Za-z_$][A-Za-z0-9_$]*)\.json\s*\(\)/);
    if (jsonCall) {
      const respVar = jsonCall[1];
      if (!code.includes(`${respVar}.ok`)) {
        issues.push(`HTTP ステータス未検証（!${respVar}.ok）：404/500 エラー応答時に JSON パースが失敗します`);
        tags.push("DNA#04: HTTP .ok 検証漏れ");
        const indent = line.match(/^\s*/)?.[0] ?? "  ";
        fixed = `${indent}if (!${respVar}.ok) throw new Error(\`HTTP \${${respVar}.status}\`);\n${fixed}`;
      }
    }

    for (const t of tags) dnaSet.add(t);
    issueCount += issues.length;
    fixedLines.push(fixed);

    return {
      lineNo: idx + 1,
      code: line,
      issue: issues.length > 0 ? issues.join(" / ") : undefined,
      dnaTag: tags.length > 0 ? tags.join(", ") : undefined,
    };
  });

  if (dnaSet.size === 0) {
    dnaSet.add("DNA#00: 主要な非同期・境界値トラップなし");
  }

  return {
    pitfallDna: Array.from(dnaSet),
    auditLines,
    fixedCode: fixedLines.join("\n"),
    issueCount,
  };
}

function buildFallbackResult(slug: string, appTitle: string, userInput: string): TryAppResult {
  if (looksLikeCode(slug, userInput)) {
    const audit = deterministicCodeAudit(userInput);
    return {
      headline:
        audit.issueCount > 0
          ? `やりがちミスDNA ${audit.issueCount}箇所を赤ハイライト検出！`
          : "重大なやりがちミスDNAは検出されませんでした",
      summary:
        audit.issueCount > 0
          ? "過去の典型バグパターン（非同期 await 抜け・配列境界・HTTP応答チェック・条件式代入）と照合し、原因行の特定と修正済みパッチを生成しました。"
          : "主要な非同期・境界値トラップをクリアしています。エッジケースの型・タイムアウト保護のみ追加確認してください。",
      steps: [
        "赤ハイライト行の「ミスDNAタグ」と原因コメントを確認する",
        "下の「修正済みコードパッチ」をワンタップでコピーして差し替える",
        "単体テストで空配列（[]）と API エラー（500）の2ケースを実行する",
      ],
      shareMessage: `【CodePitfall監査】やりがちミスDNAを${audit.issueCount}件検出し、修正パッチを自動生成しました！`,
      caution: "※静的ルール＋AIによるコード監査です。本番反映前にプロジェクトの型チェック・テストを実行してください。",
      source: "demo-fallback",
      pitfallDna: audit.pitfallDna,
      auditLines: audit.auditLines,
      fixedCode: audit.fixedCode,
    };
  }

  const snippet = userInput.trim().slice(0, 60);
  return {
    headline: `${appTitle} のクイック診断結果`,
    summary: `「${snippet}${userInput.length > 60 ? "…" : ""}」の内容をもとに、初心者でも今日すぐ動ける優先アクションを整理しました。`,
    steps: [
      "まずは状況を1行メモに書き出し、一番緊急度の高い項目を1つだけ選ぶ",
      "5分で終わる最小チェック（確認・設定・下準備）を今すぐ実行する",
      "結果を家族や自分のメモにコピーして、次の確認日をカレンダーに登録する",
    ],
    shareMessage: `【${appTitle}チェック結果】「${snippet}」について確認しました。まずは優先3ステップから進めます！`,
    caution: "※AIの提案は一般的な参考情報です。医療・法律・契約・緊急時は必ず公式窓口や専門家へご確認ください。",
    source: "demo-fallback",
  };
}

export async function POST(req: Request) {
  try {
    const ip =
      req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
      req.headers.get("x-real-ip") ||
      "anonymous";

    if (!checkRateLimit(ip)) {
      return NextResponse.json(
        { error: "お試し回数の上限に達しました。10分ほど待ってから再度お試しください。" },
        { status: 429 }
      );
    }

    let rawBody: unknown;
    try {
      rawBody = await req.json();
    } catch {
      return NextResponse.json({ error: "リクエスト形式（JSON）が不正です。" }, { status: 400 });
    }
    if (!rawBody || typeof rawBody !== "object" || Array.isArray(rawBody)) {
      return NextResponse.json({ error: "リクエストボディが不正です。" }, { status: 400 });
    }

    const body = rawBody as { slug?: unknown; input?: unknown };
    const slug = typeof body.slug === "string" ? body.slug.trim() : "";
    const userInput = typeof body.input === "string" ? body.input.trim().slice(0, 2400) : "";

    const app = getShortsAppBySlug(slug);
    if (!app) {
      return NextResponse.json({ error: "指定されたアプリが見つかりませんでした。" }, { status: 404 });
    }
    if (!userInput) {
      return NextResponse.json({ error: "相談・入力内容を入力してください。" }, { status: 400 });
    }

    const isCode = looksLikeCode(app.slug, userInput);
    const codeAudit = isCode ? deterministicCodeAudit(userInput) : null;

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return NextResponse.json(buildFallbackResult(app.slug, app.titleJp, userInput));
    }

    const prompt = `あなたはスマホから初めて触る初心者にもやさしい日本語AIミニアプリ「${app.titleJp}（${app.appName}）」です。
アプリの概要: ${app.contextSummary || app.tagline}

ユーザーの入力:
${userInput}

以下のJSON形式のみで、わかりやすく実用的な回答を返してください（マークダウン記法や\`\`\`は不要）:
{
  "headline": "結論を22文字以内でズバリ一言",
  "summary": "初心者にも分かりやすい2〜3文のやさしい解説",
  "steps": ["今すぐできる具体ステップ1", "ステップ2", "ステップ3"],
  "shareMessage": "LINEやメモにそのままコピペして使えるやさしい共有文（80文字以内）",
  "caution": "注意点や確認ポイントを1文で"
}`;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12000);
    let res: Response;
    try {
      res = await fetch("https://generativelanguage.googleapis.com/v1/interactions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Api-Revision": "2026-05-20",
          "x-goog-api-key": apiKey,
        },
        body: JSON.stringify({
          model: "gemini-3.5-flash-lite",
          input: prompt,
          store: false,
        }),
        signal: controller.signal,
      });
    } catch (fetchErr) {
      console.warn("[/api/try] Gemini fetch fallback:", fetchErr instanceof Error ? fetchErr.message : String(fetchErr));
      return NextResponse.json(buildFallbackResult(app.slug, app.titleJp, userInput));
    } finally {
      clearTimeout(timer);
    }

    if (!res.ok) {
      console.warn("[/api/try] Gemini non-2xx fallback:", res.status);
      return NextResponse.json(buildFallbackResult(app.slug, app.titleJp, userInput));
    }

    const data = (await res.json()) as {
      steps?: Array<{ type?: string; content?: Array<{ type?: string; text?: string }> }>;
    };
    const modelStep = [...(data.steps || [])].reverse().find((s) => s.type === "model_output");
    const rawText = (modelStep?.content || [])
      .filter((c) => c.type === "text" && typeof c.text === "string")
      .map((c) => c.text)
      .join("")
      .trim();

    const jsonMatch = rawText.match(/\{[\s\S]*\}/);
    if (!jsonMatch) {
      return NextResponse.json(buildFallbackResult(app.slug, app.titleJp, userInput));
    }

    let parsed: Partial<TryAppResult>;
    try {
      parsed = JSON.parse(jsonMatch[0]) as Partial<TryAppResult>;
    } catch (parseErr) {
      console.warn("[/api/try] Gemini malformed JSON fallback:", parseErr instanceof Error ? parseErr.message : String(parseErr));
      return NextResponse.json(buildFallbackResult(app.slug, app.titleJp, userInput));
    }

    const result: TryAppResult = {
      headline: String(parsed.headline || `${app.titleJp} の診断結果`),
      summary: String(parsed.summary || ""),
      steps: Array.isArray(parsed.steps)
        ? parsed.steps.map((s) => String(s)).filter(Boolean).slice(0, 5)
        : [],
      shareMessage: String(parsed.shareMessage || ""),
      caution: String(parsed.caution || "※一般的なAIアドバイスです。重要な判断は公式情報もあわせてご確認ください。"),
      source: "gemini",
      ...(codeAudit
        ? {
            pitfallDna: codeAudit.pitfallDna,
            auditLines: codeAudit.auditLines,
            fixedCode: codeAudit.fixedCode,
          }
        : {}),
    };

    return NextResponse.json(result);
  } catch (err) {
    console.error("[/api/try] Unexpected error:", err);
    return NextResponse.json(
      { error: "処理中にエラーが発生しました。少し時間をおいて再度お試しください。" },
      { status: 500 }
    );
  }
}
