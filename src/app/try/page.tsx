"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { SHORTS_CATALOG, SHORTS_CATEGORIES } from "@/lib/shorts-catalog";

export default function TryCatalogPage() {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<string>("すべて");
  const [utmQuery, setUtmQuery] = useState("");

  useEffect(() => {
    if (typeof window === "undefined") return;
    const sp = new URLSearchParams(window.location.search);
    const forwarded = new URLSearchParams();
    for (const key of ["utm_source", "utm_medium", "utm_campaign", "utm_content"]) {
      const val = sp.get(key);
      if (val) forwarded.set(key, val);
    }
    const qs = forwarded.toString();
    if (qs) setUtmQuery(`?${qs}`);

    void fetch("/api/try/telemetry", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        event: "try_page_view",
        slug: "catalog",
        utm_source: sp.get("utm_source") || "direct",
        utm_medium: sp.get("utm_medium") || "none",
        utm_campaign: sp.get("utm_campaign") || "none",
        utm_content: sp.get("utm_content") || "none",
      }),
    }).catch(() => {});
  }, []);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase().replace(/^#/, "");
    return SHORTS_CATALOG.filter((item) => {
      const catOk = category === "すべて" || item.category === category;
      if (!catOk) return false;
      if (!q) return true;
      return (
        item.num.includes(q) ||
        item.slug.includes(q) ||
        item.appName.toLowerCase().includes(q) ||
        item.titleJp.toLowerCase().includes(q) ||
        item.tagline.toLowerCase().includes(q)
      );
    });
  }, [query, category]);

  return (
    <main
      style={{
        minHeight: "100vh",
        background: "linear-gradient(180deg, #0b1120 0%, #111827 100%)",
        color: "#f8fafc",
        padding: "20px 16px 64px",
        fontFamily: "system-ui, -apple-system, 'Hiragino Sans', 'BIZ UDPGothic', sans-serif",
      }}
    >
      <div style={{ maxWidth: 680, margin: "0 auto" }}>
        <div style={{ textAlign: "center", marginBottom: 18 }}>
          <span
            style={{
              display: "inline-block",
              background: "#1d4ed8",
              color: "#fff",
              fontSize: 12,
              fontWeight: 700,
              padding: "4px 12px",
              borderRadius: 999,
              marginBottom: 10,
            }}
          >
            登録不要・30秒で今すぐ無料体験
          </span>
          <h1 style={{ fontSize: 26, fontWeight: 800, margin: "0 0 8px", lineHeight: 1.3 }}>
            CodePitfall &amp; AIミニアプリ図鑑（全{SHORTS_CATALOG.length}種）
          </h1>
          <p style={{ fontSize: 14, color: "#cbd5e1", margin: 0, lineHeight: 1.6 }}>
            YouTubeショートで紹介したコード監査・AIアプリをブラウザ上で即体験できます。
            <br />
            動画の番号（例: 02）やキーワードで検索してください。
          </p>
        </div>

        {/* Featured Hero Card: CodePitfall Mirror Pro */}
        <Link
          href={`/try/codepitfallmirrorpro${utmQuery}`}
          style={{
            display: "block",
            textDecoration: "none",
            color: "inherit",
            background: "linear-gradient(135deg, #1e1b4b 0%, #0f172a 100%)",
            border: "2px solid #f59e0b",
            borderRadius: 18,
            padding: "16px 18px",
            marginBottom: 18,
            boxShadow: "0 10px 25px rgba(245, 158, 11, 0.15)",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 6, flexWrap: "wrap" }}>
            <span
              style={{
                background: "#f59e0b",
                color: "#0f172a",
                fontWeight: 900,
                fontSize: 12,
                padding: "3px 9px",
                borderRadius: 6,
              }}
            >
              🔥 注目 #02
            </span>
            <span style={{ fontSize: 12, color: "#fde68a", fontWeight: 700 }}>
              やりがちミスDNA照合 × 赤ハイライト × 修正パッチ即生成
            </span>
          </div>
          <div style={{ fontSize: 18, fontWeight: 800, color: "#fff", marginBottom: 6 }}>
            CodePitfall Mirror Pro を30秒で試す →
          </div>
          <div style={{ fontSize: 13, color: "#cbd5e1", lineHeight: 1.5 }}>
            サンプルコードを1タップするだけで、await忘れ・配列境界ミスを行番号つきで赤くハイライトし、修正パッチを自動生成します。
          </div>
        </Link>

        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="番号（例: 01, 02）やキーワード（例: コード・詐欺・冷蔵庫）で検索…"
          style={{
            width: "100%",
            padding: "14px 16px",
            borderRadius: 14,
            border: "1px solid #334155",
            background: "#0f172a",
            color: "#f8fafc",
            fontSize: 16,
            outline: "none",
            boxSizing: "border-box",
            marginBottom: 12,
          }}
        />

        <div
          style={{
            display: "flex",
            gap: 8,
            flexWrap: "wrap",
            marginBottom: 18,
          }}
        >
          {SHORTS_CATEGORIES.map((cat) => {
            const active = category === cat;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => setCategory(cat)}
                style={{
                  padding: "7px 13px",
                  borderRadius: 999,
                  border: active ? "1px solid #38bdf8" : "1px solid #334155",
                  background: active ? "#0284c7" : "#1e293b",
                  color: "#fff",
                  fontSize: 13,
                  fontWeight: active ? 700 : 500,
                  cursor: "pointer",
                }}
              >
                {cat}
              </button>
            );
          })}
        </div>

        <div style={{ fontSize: 12, color: "#94a3b8", marginBottom: 10 }}>
          {filtered.length} 件のアプリを表示中
        </div>

        <div style={{ display: "grid", gap: 12 }}>
          {filtered.map((item) => (
            <Link
              key={item.slug}
              href={`/try/${item.slug}${utmQuery}`}
              style={{
                display: "block",
                textDecoration: "none",
                color: "inherit",
                background: "#1e293b",
                border: "1px solid #334155",
                borderRadius: 16,
                padding: "16px",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 6 }}>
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
                  #{item.num}
                </span>
                <span
                  style={{
                    background: "#0f172a",
                    color: "#7dd3fc",
                    fontSize: 11,
                    padding: "2px 8px",
                    borderRadius: 6,
                  }}
                >
                  {item.category}
                </span>
                <span style={{ fontSize: 12, color: "#94a3b8", marginLeft: "auto" }}>
                  {item.appName}
                </span>
              </div>
              <div style={{ fontSize: 17, fontWeight: 700, marginBottom: 6, color: "#fff" }}>
                {item.titleJp}
              </div>
              <div style={{ fontSize: 13, color: "#cbd5e1", lineHeight: 1.5, marginBottom: 10 }}>
                {item.tagline}
              </div>
              <div style={{ fontSize: 13, fontWeight: 700, color: "#38bdf8" }}>
                1タップで無料で試す →
              </div>
            </Link>
          ))}
        </div>
      </div>
    </main>
  );
}
