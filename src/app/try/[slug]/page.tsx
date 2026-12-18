"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { getShortsAppBySlug } from "@/lib/shorts-catalog";
import type { TryAppResult } from "@/app/api/try/route";

interface UtmBag {
  utm_source: string;
  utm_medium: string;
  utm_campaign: string;
  utm_content: string;
  rawQuery: string;
}

export default function TryAppDetailPage() {
  const params = useParams<{ slug: string }>();
  const slug = Array.isArray(params?.slug) ? params.slug[0] : params?.slug || "";
  const app = getShortsAppBySlug(slug);

  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<TryAppResult | null>(null);
  const [copied, setCopied] = useState(false);
  const [patchCopied, setPatchCopied] = useState(false);
  const [utm, setUtm] = useState<UtmBag>({
    utm_source: "direct",
    utm_medium: "none",
    utm_campaign: "none",
    utm_content: "none",
    rawQuery: "",
  });

  const canonicalSlug = app?.slug || slug || "unknown";

  function trackKpi(event: "try_page_view" | "try_audit_run" | "try_patch_copy" | "try_result_copy", bag?: UtmBag) {
    const active = bag || utm;
    void fetch("/api/try/telemetry", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        event,
        slug: canonicalSlug,
        utm_source: active.utm_source,
        utm_medium: active.utm_medium,
        utm_campaign: active.utm_campaign,
        utm_content: active.utm_content,
      }),
    }).catch(() => {});
  }

  useEffect(() => {
    setInput("");
    setResult(null);
    setError(null);
    setCopied(false);
    setPatchCopied(false);
    if (typeof window === "undefined") return;
    const sp = new URLSearchParams(window.location.search);
    const forwarded = new URLSearchParams();
    for (const key of ["utm_source", "utm_medium", "utm_campaign", "utm_content"]) {
      const v = sp.get(key);
      if (v) forwarded.set(key, v);
    }
    const bag: UtmBag = {
      utm_source: sp.get("utm_source") || "direct",
      utm_medium: sp.get("utm_medium") || "none",
      utm_campaign: sp.get("utm_campaign") || "none",
      utm_content: sp.get("utm_content") || "none",
      rawQuery: forwarded.toString() ? `?${forwarded.toString()}` : "",
    };
    setUtm(bag);
    trackKpi("try_page_view", bag);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slug]);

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
    setPatchCopied(false);
    trackKpi("try_audit_run");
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

  async function handleCopyPatch() {
    if (!result?.fixedCode) return;
    try {
      await navigator.clipboard.writeText(result.fixedCode);
      setPatchCopied(true);
      trackKpi("try_patch_copy");
      setTimeout(() => setPatchCopied(false), 2500);
    } catch {
      setPatchCopied(false);
    }
  }

  async function handleCopy() {
    if (!result || !app) return;
    const text = [
      `【${app.titleJp}】${result.headline}`,
      result.summary,
      ...(result.fixedCode ? ["\n--- 修正済みパッチ ---", result.fixedCode, "-------------------"] : []),
      ...result.steps.map((s, i) => `${i + 1}. ${s}`),
      result.shareMessage ? `\n${result.shareMessage}` : "",
    ].join("\n");
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      trackKpi("try_result_copy");
      setTimeout(() => setCopied(false), 2500);
    } catch {
      setCopied(false);
    }
  }

  const isCodeApp = app.slug === "codepitfallmirrorpro" || app.slug === "codemistake";
  const shareUrl =
    typeof window !== "undefined" ? window.location.href : `https://codepitfall-mirror.vercel.app/try/${app.slug}`;
  const xShareHref = `https://x.com/intent/tweet?text=${encodeURIComponent(
    `AIミニアプリ「${app.titleJp}」を試してみた！ #CodePitfall #AI個人開発 #Gemini`
  )}&url=${encodeURIComponent(shareUrl)}`;

  return (
    <main
      style={{
        minHeight: "100vh",
        background: "linear-gradient(180deg, #0b1120 0%, #111827 100%)",
        color: "#f8fafc",
        padding: "18px 14px 72px",
        fontFamily: "system-ui, -apple-system, 'Hiragino Sans', 'BIZ UDPGothic', sans-serif",
      }}
    >
      <div style={{ maxWidth: 660, margin: "0 auto" }}>
        <div style={{ marginBottom: 14 }}>
          <Link
            href={`/try${utm.rawQuery}`}
            style={{ color: "#7dd3fc", textDecoration: "none", fontSize: 14, fontWeight: 600 }}
          >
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
          <div style={{ display: "flex", gap: 8, alignItems: "center", marginBottom: 8, flexWrap: "wrap" }}>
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
            <span style={{ fontSize: 12, color: "#94a3b8", marginLeft: "auto" }}>登録不要・30秒体験</span>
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
            {loading
              ? "監査・分析を実行中…"
              : isCodeApp
              ? "⚡ サンプルコードを監査する（1タップ・赤ハイライト＆パッチ生成）"
              : "⚡ サンプルで今すぐ試す（1タップ）"}
          </button>

          <label style={{ display: "block", fontSize: 13, color: "#cbd5e1", marginBottom: 6, fontWeight: 600 }}>
            {isCodeApp
              ? "自分のコードを監査する（TypeScript / JavaScript / Python などを貼り付け）"
              : "自分の内容で試す（文章・メモをそのまま貼り付け）"}
          </label>
          <textarea
            rows={isCodeApp ? 7 : 4}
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
              fontSize: isCodeApp ? 13 : 15,
              fontFamily: isCodeApp ? "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace" : "inherit",
              lineHeight: 1.55,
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
            {loading ? "監査パッチを生成中…" : isCodeApp ? "🔍 コード監査＆修正パッチ生成" : "AIで判定・提案をつくる"}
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
            <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 10, flexWrap: "wrap" }}>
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
                {result.source === "gemini" ? "Gemini AI 監査完了" : "高速コード監査エンジン"}
              </span>
              {result.pitfallDna?.map((dna) => (
                <span
                  key={dna}
                  style={{
                    background: "#450a0a",
                    border: "1px solid #ef4444",
                    color: "#fecaca",
                    fontSize: 11,
                    fontWeight: 700,
                    padding: "3px 8px",
                    borderRadius: 999,
                  }}
                >
                  🧬 {dna}
                </span>
              ))}
            </div>

            <h2 style={{ fontSize: 20, fontWeight: 800, margin: "0 0 10px", color: "#facc15" }}>
              {result.headline}
            </h2>
            <p style={{ fontSize: 15, color: "#e2e8f0", lineHeight: 1.7, margin: "0 0 14px" }}>
              {result.summary}
            </p>

            {/* Red-Line Code Audit Viewer */}
            {result.auditLines && result.auditLines.length > 0 && (
              <div style={{ marginBottom: 16 }}>
                <div style={{ fontSize: 13, fontWeight: 700, color: "#fca5a5", marginBottom: 6 }}>
                  🚨 行番号つきコード監査ハイライト
                </div>
                <div
                  style={{
                    background: "#020617",
                    border: "1px solid #334155",
                    borderRadius: 12,
                    overflowX: "auto",
                    padding: "8px 0",
                    fontFamily: "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace",
                    fontSize: 12.5,
                  }}
                >
                  {result.auditLines.map((ln) => {
                    const bad = Boolean(ln.issue);
                    return (
                      <div
                        key={ln.lineNo}
                        style={{
                          background: bad ? "rgba(220, 38, 38, 0.22)" : "transparent",
                          borderLeft: bad ? "4px solid #ef4444" : "4px solid transparent",
                          padding: "4px 12px",
                        }}
                      >
                        <div style={{ display: "flex", gap: 10, whiteSpace: "pre" }}>
                          <span style={{ color: "#64748b", userSelect: "none", minWidth: 22, textAlign: "right" }}>
                            {ln.lineNo}
                          </span>
                          <span style={{ color: bad ? "#fecaca" : "#e2e8f0" }}>{ln.code}</span>
                        </div>
                        {ln.issue && (
                          <div
                            style={{
                              color: "#fca5a5",
                              fontSize: 11.5,
                              marginTop: 3,
                              paddingLeft: 32,
                              whiteSpace: "normal",
                              fontWeight: 600,
                            }}
                          >
                            ↳ {ln.dnaTag ? `[${ln.dnaTag}] ` : ""}
                            {ln.issue}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Instant Fix Patch Box */}
            {result.fixedCode && (
              <div style={{ marginBottom: 16 }}>
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 8,
                    marginBottom: 6,
                    flexWrap: "wrap",
                  }}
                >
                  <span style={{ fontSize: 13, fontWeight: 700, color: "#86efac" }}>
                    ✅ 自動生成された修正パッチ
                  </span>
                  <button
                    type="button"
                    onClick={() => void handleCopyPatch()}
                    style={{
                      padding: "6px 12px",
                      borderRadius: 8,
                      border: "1px solid #22c55e",
                      background: patchCopied ? "#16a34a" : "#052e16",
                      color: "#dcfce7",
                      fontSize: 12,
                      fontWeight: 700,
                      cursor: "pointer",
                    }}
                  >
                    {patchCopied ? "パッチをコピーしました！" : "🛠️ 修正パッチをコピー"}
                  </button>
                </div>
                <pre
                  style={{
                    margin: 0,
                    background: "#052e16",
                    border: "1px solid #166534",
                    borderRadius: 12,
                    padding: 12,
                    overflowX: "auto",
                    color: "#dcfce7",
                    fontSize: 12.5,
                    lineHeight: 1.55,
                    fontFamily: "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace",
                  }}
                >
                  {result.fixedCode}
                </pre>
              </div>
            )}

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
