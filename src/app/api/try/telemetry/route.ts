import { NextResponse } from "next/server";

const ALLOWED_EVENTS = new Set([
  "try_page_view",
  "try_audit_run",
  "try_patch_copy",
  "try_result_copy",
] as const);

export type TryTelemetryEventName =
  | "try_page_view"
  | "try_audit_run"
  | "try_patch_copy"
  | "try_result_copy";

export interface TryTelemetryEvent {
  event: TryTelemetryEventName;
  slug: string;
  utm_source?: string;
  utm_medium?: string;
  utm_campaign?: string;
  utm_content?: string;
  ts?: string;
}

export async function POST(req: Request) {
  try {
    const raw = (await req.json()) as unknown;
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
      return NextResponse.json({ ok: false, error: "invalid_payload" }, { status: 400 });
    }
    const body = raw as Partial<TryTelemetryEvent>;
    const evtRaw = String(body.event || "");
    if (!ALLOWED_EVENTS.has(evtRaw as TryTelemetryEventName)) {
      return NextResponse.json({ ok: false, error: "invalid_event" }, { status: 400 });
    }
    const slug = String(body.slug || "catalog").slice(0, 64);
    const record = {
      tag: "[TRY_KPI]",
      event: evtRaw,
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
    return NextResponse.json({ ok: false, error: "bad_json" }, { status: 400 });
  }
}
