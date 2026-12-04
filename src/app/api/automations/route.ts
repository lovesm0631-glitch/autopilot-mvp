import { NextResponse } from "next/server";
import { isAdminRequest } from "@/lib/auth";
import { parseCron } from "@/lib/cron";
import { getSupabase } from "@/lib/supabase";
import type { AutomationRow } from "@/lib/types";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function baseUrl(request: Request): string {
  const configured = process.env.APP_BASE_URL?.replace(/\/$/, "");
  if (configured) return configured;
  return new URL(request.url).origin;
}

/** POST /api/automations — 관리자: 자동화 등록 (ping_token 자동 발급) */
export async function POST(request: Request) {
  if (!isAdminRequest(request)) {
    return NextResponse.json({ ok: false, error: "unauthorized" }, { status: 401 });
  }

  let body: {
    client_id?: string;
    name?: string;
    schedule_cron?: string;
    grace_min?: number | string;
    expected_min_items?: number | string | null;
    saved_minutes_per_run?: number | string;
    active?: boolean;
  };

  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ ok: false, error: "JSON 본문을 해석할 수 없습니다." }, { status: 400 });
  }

  const clientId = (body.client_id ?? "").trim();
  const name = (body.name ?? "").trim();
  const scheduleCron = (body.schedule_cron ?? "").trim();

  if (!clientId) {
    return NextResponse.json({ ok: false, error: "client_id 는 필수입니다." }, { status: 400 });
  }
  if (!name) {
    return NextResponse.json({ ok: false, error: "자동화 이름(name)은 필수입니다." }, { status: 400 });
  }
  if (!parseCron(scheduleCron)) {
    return NextResponse.json(
      { ok: false, error: "schedule_cron 형식이 올바르지 않습니다. 예: '*/10 * * * *'" },
      { status: 400 },
    );
  }

  const graceRaw = body.grace_min === undefined || body.grace_min === "" ? 10 : Number(body.grace_min);
  const graceMin = Number.isFinite(graceRaw) ? Math.min(1440, Math.max(0, Math.round(graceRaw))) : 10;

  const expectedRaw =
    body.expected_min_items === undefined || body.expected_min_items === null || body.expected_min_items === ""
      ? null
      : Number(body.expected_min_items);
  const expectedMinItems =
    expectedRaw === null || !Number.isFinite(expectedRaw) ? null : Math.max(0, Math.round(expectedRaw));

  const savedRaw =
    body.saved_minutes_per_run === undefined || body.saved_minutes_per_run === ""
      ? 0
      : Number(body.saved_minutes_per_run);
  const savedMinutes = Number.isFinite(savedRaw) ? Math.max(0, Math.round(savedRaw * 100) / 100) : 0;

  const supabase = getSupabase();

  const { data: clientData } = await supabase
    .from("clients")
    .select("id, name")
    .eq("id", clientId)
    .maybeSingle();

  const client = clientData as { id: string; name: string } | null;

  if (!client) {
    return NextResponse.json({ ok: false, error: "해당 고객을 찾을 수 없습니다." }, { status: 404 });
  }

  const { data, error } = await supabase
    .from("automations")
    .insert({
      client_id: clientId,
      name,
      schedule_cron: scheduleCron,
      grace_min: graceMin,
      expected_min_items: expectedMinItems,
      saved_minutes_per_run: savedMinutes,
      active: body.active !== false,
    })
    .select("*")
    .single();

  if (error) {
    return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
  }

  const automation = data as AutomationRow;

  return NextResponse.json({
    ok: true,
    automation,
    ping_url: `${baseUrl(request)}/api/ping/${automation.ping_token}`,
  });
}
