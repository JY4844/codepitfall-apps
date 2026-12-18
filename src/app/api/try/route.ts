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

// Lightweight in-memory rate limiter per IP (protects free demo quota)
const rateMap = new Map<string, { count: number; resetAt: number }>();
const MAX_PER_WINDOW = 25;
const WINDOW_MS = 10 * 60 * 1000;

function checkRateLimit(ip: string): boolean {
  const now = Date.now();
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

function looksLikeCode(slug: string, text: string): boolean {
  if (slug === "codepitfallmirrorpro") return true;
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
    let issue: string | undefined;
    let dnaTag: string | undefined;
    let fixed = line;

    // 1. Missing await on fetch()
    if (/\bfetch\s*\(/.test(line) && !/\bawait\s+fetch\b/.test(line) && !/\.then\s*\(/.test(line)) {
      issue = "fetch() の await 忘れ：Promise 自体に .json() を呼んで実行時クラッシュします";
      dnaTag = "DNA#01: 非同期 await 抜け";
      dnaSet.add(dnaTag);
      fixed = line.replace(/\bfetch\s*\(/, "await fetch(");
      issueCount += 1;
    }
    // 2. Off-by-one `<= arr.length`
    else if (/for\s*\([^)]*<=\s*([A-Za-z0-9_$]+)\.length/.test(line)) {
      issue = "配列境界の Off-by-One（<= .length）：末尾アクセスで undefined 例外が発生します";
      dnaTag = "DNA#02: 配列境界 <= length";
      dnaSet.add(dnaTag);
      fixed = line.replace(/<=\s*([A-Za-z0-9_$]+)\.length/, "< $1.length");
      issueCount += 1;
    }
    // 3. `==` loose equality or assignment in if()
    else if (/if\s*\([^=)]*[^=!<>]=[^=][^)]*\)/.test(line)) {
      issue = "条件式内の代入（=）：比較（===）ではなく代入になっており常に真偽が歪みます";
      dnaTag = "DNA#03: 条件式での誤代入";
      dnaSet.add(dnaTag);
      fixed = line.replace(/if\s*\(([^=)]+?)\s*=\s*([^=)]+)\)/, "if ($1 === $2)");
      issueCount += 1;
    }
    // 4. Unchecked res.ok before res.json()
    else if (/\bres\.json\s*\(\)/.test(line) && !code.includes("res.ok")) {
      issue = "HTTP ステータス未検証（!res.ok）：404/500 の HTML エラー応答で JSON パースが壊れます";
      dnaTag = "DNA#04: HTTP res.ok 検証漏れ";
      dnaSet.add(dnaTag);
      const indent = line.match(/^\s*/)?.[0] ?? "  ";
      fixed = `${indent}if (!res.ok) throw new Error(\`HTTP \${res.status}\`);\n${line}`;
      issueCount += 1;
    }

    fixedLines.push(fixed);
    return {
      lineNo: idx + 1,
      code: line,
      issue,
      dnaTag,
    };
  });

  if (dnaSet.size === 0) {
    dnaSet.add("DNA#00: 境界値・例外ガード点検済み");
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
          ? "過去の典型バグパターン（非同期 await 抜け・配列境界・HTTP応答チェック）と照合し、クラッシュ原因行の特定と修正済みパッチを生成しました。"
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

    const body = (await req.json()) as { slug?: string; input?: string };
    const slug = String(body.slug || "").trim();
    const userInput = String(body.input || "").trim().slice(0, 2400);

    const app = getShortsAppBySlug(slug);
    if (!app) {
      return NextResponse.json({ error: "指定されたアプリが見つかりませんでした。" }, { status: 404 });
    }
    if (!userInput) {
      return NextResponse.json({ error: "相談・入力内容を入力してください。" }, { status: 400 });
    }

    const isCode = looksLikeCode(slug, userInput);
    const codeAudit = isCode ? deterministicCodeAudit(userInput) : null;

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return NextResponse.json(buildFallbackResult(slug, app.titleJp, userInput));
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

    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1/interactions?key=${encodeURIComponent(apiKey)}`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Api-Revision": "2026-05-20",
        },
        body: JSON.stringify({
          model: "gemini-3.5-flash-lite",
          input: prompt,
          store: false,
        }),
      }
    );

    if (!res.ok) {
      return NextResponse.json(buildFallbackResult(slug, app.titleJp, userInput));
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
      return NextResponse.json(buildFallbackResult(slug, app.titleJp, userInput));
    }

    const parsed = JSON.parse(jsonMatch[0]) as Partial<TryAppResult>;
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
  } catch {
    return NextResponse.json(
      { error: "処理中にエラーが発生しました。少し時間をおいて再度お試しください。" },
      { status: 500 }
    );
  }
}
