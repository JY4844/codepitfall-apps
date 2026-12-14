"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useState } from "react";
import { getShortsAppBySlug } from "@/lib/shorts-catalog";
import type { TryAppResult } from "@/app/api/try/route";

export default function TryAppDetailPage() {
  const params = useParams<{ slug: string }>();
  const slug = Array.isArray(params?.slug) ? params.slug[0] : params?.slug || "";
  const app = getShortsAppBySlug(slug);

  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<TryAppResult | null>(null);
  const [copied, setCopied] = useState(false);

  if (!app) {
    return (
      <main
        style={{
          minHeight: "100vh",
          background: "#0b1120",
          color: "#f8fafc",
          padding: "48px 16px",
          textAlign: "center",
          fontFamily: "system-ui, sans-serif",
        }}
      >
        <h1 style={{ fontSize: 22, marginBottom: 12 }}>アプリが見つかりませんでした</h1>
        <Link href="/try" style={{ color: "#38bdf8", fontWeight: 700 }}>
          ← AIミニアプリ図鑑に戻る
        </Link>
      </main>
    );
  }

  async function runAI(textToRun: string) {
    if (!app) return;
    const trimmed = textToRun.trim();
    if (!trimmed) {
      setError("内容を入力するか、上の「サンプルで今すぐ試す」を押してください。");
      return;
    }
    setLoading(true);
    setError(null);
    setCopied(false);
    try {
      const res = await fetch("/api/try", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ slug: app.slug, input: trimmed }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "エラーが発生しました。");
      } else {
        setResult(data as TryAppResult);
      }
    } catch {
      setError("通信エラーが発生しました。もう一度お試しください。");
    } finally {
      setLoading(false);
    }
  }

  function handleSampleTap() {
    if (!app) return;
    setInput(app.sampleInput);
    void runAI(app.sampleInput);
  }

  async function handleCopy() {
    if (!result || !app) return;
    const text = [
      `【${app.titleJp}】${result.headline}`,
      result.summary,
      ...result.steps.map((s, i) => `${i + 1}. ${s}`),
      result.shareMessage ? `\n${result.shareMessage}` : "",
    ].join("\n");
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      setCopied(false);
    }
  }

  const shareUrl =
    typeof window !== "undefined" ? window.location.href : `https://codepitfall-mirror.vercel.app/try/${app.slug}`;
  const xShareHref = `https://x.com/intent/tweet?text=${encodeURIComponent(
    `AIミニアプリ「${app.titleJp}」を試してみた！ #AI個人開発 #Gemini`
  )}&url=${encodeURIComponent(shareUrl)}`;

  return (
    <main
      style={{
        minHeight: "100vh",
        background: "linear-gradient(180deg, #0b1120 0%, #111827 100%)",
        color: "#f8fafc",
        padding: "18px 16px 72px",
        fontFamily: "system-ui, -apple-system, 'Hiragino Sans', 'BIZ UDPGothic', sans-serif",
      }}
    >
      <div style={{ maxWidth: 620, margin: "0 auto" }}>
        <div style={{ marginBottom: 14 }}>
          <Link href="/try" style={{ color: "#7dd3fc", textDecoration: "none", fontSize: 14, fontWeight: 600 }}>
            ← 全63アプリ図鑑に戻る
          </Link>
        </div>

        <div
          style={{
            background: "#1e293b",
            border: "1px solid #334155",
            borderRadius: 18,
            padding: 18,
            marginBottom: 16,
          }}
        >
          <div style={{ display: "flex", gap: 8, alignItems: "center", marginBottom: 8 }}>
            <span
              style={{
                background: "#facc15",
                color: "#0f172a",
                fontWeight: 800,
                fontSize: 12,
                padding: "2px 8px",
                borderRadius: 6,
              }}
            >
              #{app.num}
            </span>
            <span
              style={{
                background: "#0f172a",
                color: "#7dd3fc",
                fontSize: 12,
                padding: "2px 8px",
                borderRadius: 6,
              }}
            >
              {app.category}
            </span>
            <span style={{ fontSize: 12, color: "#94a3b8", marginLeft: "auto" }}>登録不要・無料</span>
          </div>

          <h1 style={{ fontSize: 22, fontWeight: 800, margin: "0 0 8px", lineHeight: 1.35 }}>
            {app.titleJp}
          </h1>
          <p style={{ fontSize: 14, color: "#cbd5e1", margin: "0 0 16px", lineHeight: 1.6 }}>
            {app.tagline}
          </p>

          <button
            type="button"
            disabled={loading}
            onClick={handleSampleTap}
            style={{
              width: "100%",
              padding: "14px 16px",
              borderRadius: 12,
              border: "none",
              background: "linear-gradient(90deg, #f59e0b 0%, #eab308 100%)",
              color: "#0f172a",
              fontSize: 16,
              fontWeight: 800,
              cursor: loading ? "wait" : "pointer",
              marginBottom: 14,
            }}
          >
            {loading ? "AIが分析中…" : "⚡ サンプルで今すぐ試す（1タップ）"}
          </button>

          <label style={{ display: "block", fontSize: 13, color: "#cbd5e1", marginBottom: 6, fontWeight: 600 }}>
            自分の内容で試す（文章・メモをそのまま貼り付け）
          </label>
          <textarea
            rows={4}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder={app.sampleInput}
            style={{
              width: "100%",
              padding: 12,
              borderRadius: 12,
              border: "1px solid #475569",
              background: "#0f172a",
              color: "#f8fafc",
              fontSize: 15,
              lineHeight: 1.5,
              boxSizing: "border-box",
              marginBottom: 12,
              resize: "vertical",
            }}
          />

          <button
            type="button"
            disabled={loading}
            onClick={() => void runAI(input)}
            style={{
              width: "100%",
              padding: "14px 16px",
              borderRadius: 12,
              border: "none",
              background: "#2563eb",
              color: "#fff",
              fontSize: 16,
              fontWeight: 700,
              cursor: loading ? "wait" : "pointer",
            }}
          >
            {loading ? "Geminiが作成中…" : "AIで判定・提案をつくる"}
          </button>

          {error && (
            <p style={{ color: "#fda4af", fontSize: 13, marginTop: 10, marginBottom: 0 }}>{error}</p>
          )}
        </div>

        {result && (
          <section
            style={{
              background: "#0f172a",
              border: "1px solid #38bdf8",
              borderRadius: 18,
              padding: 18,
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 10 }}>
              <span
                style={{
                  background: "#0284c7",
                  color: "#fff",
                  fontSize: 11,
                  fontWeight: 700,
                  padding: "3px 8px",
                  borderRadius: 999,
                }}
              >
                {result.source === "gemini" ? "Gemini AI 回答" : "クイックデモ回答"}
              </span>
            </div>

            <h2 style={{ fontSize: 20, fontWeight: 800, margin: "0 0 10px", color: "#facc15" }}>
              {result.headline}
            </h2>
            <p style={{ fontSize: 15, color: "#e2e8f0", lineHeight: 1.7, margin: "0 0 14px" }}>
              {result.summary}
            </p>

            {result.steps.length > 0 && (
              <div style={{ marginBottom: 16 }}>
                <div style={{ fontSize: 13, fontWeight: 700, color: "#7dd3fc", marginBottom: 8 }}>
                  今すぐできるステップ
                </div>
                <ol style={{ margin: 0, paddingLeft: 20, color: "#f1f5f9", fontSize: 14, lineHeight: 1.7 }}>
                  {result.steps.map((s, i) => (
                    <li key={i} style={{ marginBottom: 6 }}>
                      {s}
                    </li>
                  ))}
                </ol>
              </div>
            )}

            {result.shareMessage && (
              <div
                style={{
                  background: "#1e293b",
                  borderRadius: 12,
                  padding: 12,
                  fontSize: 14,
                  color: "#e2e8f0",
                  marginBottom: 14,
                  lineHeight: 1.6,
                }}
              >
                <div style={{ fontSize: 11, color: "#94a3b8", marginBottom: 4 }}>LINE・メモ用メッセージ</div>
                {result.shareMessage}
              </div>
            )}

            <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginBottom: 12 }}>
              <button
                type="button"
                onClick={() => void handleCopy()}
                style={{
                  flex: 1,
                  minWidth: 160,
                  padding: "12px 14px",
                  borderRadius: 10,
                  border: "1px solid #38bdf8",
                  background: copied ? "#16a34a" : "#1e293b",
                  color: "#fff",
                  fontSize: 14,
                  fontWeight: 700,
                  cursor: "pointer",
                }}
              >
                {copied ? "コピーしました！" : "📋 結果をワンタップコピー"}
              </button>
              <a
                href={xShareHref}
                target="_blank"
                rel="noopener noreferrer"
                style={{
                  padding: "12px 16px",
                  borderRadius: 10,
                  border: "1px solid #475569",
                  background: "#1e293b",
                  color: "#f8fafc",
                  fontSize: 14,
                  fontWeight: 700,
                  textDecoration: "none",
                }}
              >
                Xでシェア
              </a>
            </div>

            <p style={{ fontSize: 12, color: "#94a3b8", margin: 0, lineHeight: 1.5 }}>{result.caution}</p>
          </section>
        )}
      </div>
    </main>
  );
}
