import { NextResponse } from "next/server";

export interface TryTelemetryEvent {
  event: "try_page_view" | "try_audit_run" | "try_patch_copy" | "try_result_copy";
  slug: string;
  utm_source?: string;
  utm_medium?: string;
  utm_campaign?: string;
  utm_content?: string;
  ts?: string;
}

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as Partial<TryTelemetryEvent>;
    const evt = String(body.event || "try_page_view");
    const slug = String(body.slug || "catalog").slice(0, 64);
    const record = {
      tag: "[TRY_KPI]",
      event: evt,
      slug,
      utm_source: String(body.utm_source || "direct").slice(0, 64),
      utm_medium: String(body.utm_medium || "none").slice(0, 64),
      utm_campaign: String(body.utm_campaign || "none").slice(0, 64),
      utm_content: String(body.utm_content || "none").slice(0, 96),
      ts: new Date().toISOString(),
    };
    console.info(JSON.stringify(record));
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ ok: false }, { status: 400 });
  }
}
