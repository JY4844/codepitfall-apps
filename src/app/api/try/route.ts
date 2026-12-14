import { NextResponse } from "next/server";
import { getShortsAppBySlug } from "@/lib/shorts-catalog";

export interface TryAppResult {
  headline: string;
  summary: string;
  steps: string[];
  shareMessage: string;
  caution: string;
  source: "gemini" | "demo-fallback";
}

// Lightweight in-memory rate limiter per IP (protects free demo quota)
const rateMap = new Map<string, { count: number; resetAt: number }>();
const MAX_PER_WINDOW = 15;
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

function buildFallbackResult(appTitle: string, userInput: string): TryAppResult {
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
    const userInput = String(body.input || "").trim().slice(0, 1200);

    const app = getShortsAppBySlug(slug);
    if (!app) {
      return NextResponse.json({ error: "指定されたアプリが見つかりませんでした。" }, { status: 404 });
    }
    if (!userInput) {
      return NextResponse.json({ error: "相談・入力内容を入力してください。" }, { status: 400 });
    }

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return NextResponse.json(buildFallbackResult(app.titleJp, userInput));
    }

    const prompt = `あなたはスマホから初めて触る初心者にもやさしい日本語AIミニアプリ「${app.titleJp}（${app.appName}）」です。
アプリの概要: ${app.contextSummary || app.tagline}

ユーザーの入力:
${userInput}

以下のJSON形式のみで、わかりやすく実用的な回答を返してください（マークダウン記法や\`\`\`は不要）:
{
  "headline": "結論を18文字以内でズバリ一言",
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
      return NextResponse.json(buildFallbackResult(app.titleJp, userInput));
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
      return NextResponse.json(buildFallbackResult(app.titleJp, userInput));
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
    };

    return NextResponse.json(result);
  } catch {
    return NextResponse.json(
      { error: "処理中にエラーが発生しました。少し時間をおいて再度お試しください。" },
      { status: 500 }
    );
  }
}
