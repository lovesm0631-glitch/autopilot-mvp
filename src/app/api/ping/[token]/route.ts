import { NextResponse } from "next/server";
import { getSupabase } from "@/lib/supabase";
import { notifyEvent } from "@/lib/notify";
import type { AutomationRow, ClientRow, IncidentRow, RunRow } from "@/lib/types";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type Body = {
  status?: "success" | "error";
  items?: number | string | null;
  duration_ms?: number | string | null;
  payload?: unknown;
  started_at?: string | null;
  finished_at?: string | null;
  message?: string | null;
  error?: string | null;
  /** 선택: 실행 고유 키 (n8n $execution.id 등). 로그에만 남깁니다. */
  execution_id?: string | null;
};

function toIntOrNull(value: number | string | null | undefined): number | null {
  if (value === null || value === undefined || value === "") return null;
  const n = typeof value === "string" ? Number(value) : value;
  if (!Number.isFinite(n)) return null;
  return Math.max(0, Math.round(n));
}

function toIsoOrNull(value: string | null | undefined): string | null {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

/**
 * n8n 워크플로우가 실행 끝에 호출하는 핑 수신 API.
 *
 * POST /api/ping/{ping_token}
 * {
 *   "status": "success" | "error",
 *   "items": 12,
 *   "duration_ms": 1840,
 *   "payload": { ... }            // 선택, 디버깅용 원본
 * }
 *
 * - 실패(error) 또는 expected_min_items 미달 → 인시던트 생성 + 텔레그램/이메일 알림
 * - 열린 인시던트가 있는 자동화가 정상 실행을 보내면 → 복구 알림
 */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ token: string }> },
) {
  const { token } = await params;
  const supabase = getSupabase();

  const { data: automationData, error: automationError } = await supabase
    .from("automations")
    .select("*")
    .eq("ping_token", token)
    .maybeSingle();

  if (automationError) {
    console.error("ping: automation lookup failed", automationError.message);
    return NextResponse.json({ ok: false, error: "자동화 조회에 실패했습니다." }, { status: 500 });
  }
  if (!automationData) {
    return NextResponse.json({ ok: false, error: "등록되지 않은 핑 토큰입니다." }, { status: 404 });
  }

  const automation = automationData as AutomationRow;

  const { data: clientData } = await supabase
    .from("clients")
    .select("*")
    .eq("id", automation.client_id)
    .maybeSingle();

  if (!clientData) {
    return NextResponse.json({ ok: false, error: "고객 정보를 찾을 수 없습니다." }, { status: 404 });
  }
  const client = clientData as ClientRow;

  let body: Body = {};
  try {
    const text = await request.text();
    body = text ? (JSON.parse(text) as Body) : {};
  } catch {
    return NextResponse.json({ ok: false, error: "JSON 본문을 해석할 수 없습니다." }, { status: 400 });
  }

  const status = body.status === "error" ? "error" : "success";
  const items = toIntOrNull(body.items);
  const durationMs = toIntOrNull(body.duration_ms);
  const startedAt = toIsoOrNull(body.started_at);
  const finishedAt = toIsoOrNull(body.finished_at) ?? new Date().toISOString();

  const payload =
    body.payload === undefined
      ? body.execution_id || body.message || body.error
        ? { execution_id: body.execution_id ?? null, message: body.message ?? null, error: body.error ?? null }
        : null
      : body.payload;

  const { data: runData, error: runError } = await supabase
    .from("runs")
    .insert({
      automation_id: automation.id,
      status,
      items,
      duration_ms: durationMs,
      started_at: startedAt,
      finished_at: finishedAt,
      payload,
    })
    .select("id")
    .single();

  if (runError) {
    console.error("ping: run insert failed", runError.message);
    return NextResponse.json({ ok: false, error: "실행 로그 저장에 실패했습니다." }, { status: 500 });
  }

  const run = runData as Pick<RunRow, "id"> | null;

  // 실패 판정
  let failureType: "error" | "empty_run" | "low_items" | null = null;
  let failureMessage: string | null = null;

  if (status === "error") {
    failureType = "error";
    failureMessage = body.message ?? body.error ?? "워크플로우가 오류 상태로 종료되었습니다.";
  } else if (automation.expected_min_items !== null && automation.expected_min_items > 0) {
    const count = items ?? 0;
    if (count === 0) {
      failureType = "empty_run";
      failureMessage = `처리 건수 0건 (기대 최소 ${automation.expected_min_items}건)`;
    } else if (count < automation.expected_min_items) {
      failureType = "low_items";
      failureMessage = `처리 건수 ${count}건 (기대 최소 ${automation.expected_min_items}건)`;
    }
  }

  const { data: openIncidents } = await supabase
    .from("incidents")
    .select("*")
    .eq("automation_id", automation.id)
    .is("closed_at", null)
    .returns<IncidentRow[]>();

  const openIncident = (openIncidents ?? [])[0] ?? null;

  if (failureType) {
    if (!automation.active) {
      // 일시정지된 자동화는 로그만 남기고 알림을 만들지 않습니다.
      return NextResponse.json({
        ok: true,
        run_id: run?.id ?? null,
        status,
        incident: { created: false, skipped: "inactive" },
      });
    }

    if (openIncident) {
      // 이미 열린 인시던트가 있으면 알림을 반복하지 않습니다.
      return NextResponse.json({
        ok: true,
        run_id: run?.id ?? null,
        status,
        incident: { created: false, id: openIncident.id },
      });
    }

    const { data: createdData, error: incidentError } = await supabase
      .from("incidents")
      .insert({
        automation_id: automation.id,
        client_id: client.id,
        type: failureType,
        message: failureMessage,
        opened_at: finishedAt,
      })
      .select("id")
      .single();

    if (incidentError) {
      // 동시 요청으로 unique 인덱스에 걸린 경우는 정상적인 중복입니다.
      console.error("ping: incident insert failed", incidentError.message);
    }

    const created = createdData as Pick<IncidentRow, "id"> | null;

    const headline =
      failureType === "error"
        ? "실행 실패"
        : failureType === "empty_run"
          ? "빈 실행(0건)"
          : "처리 건수 부족";

    const notified = await notifyEvent({
      client,
      automationName: automation.name,
      kind: "open",
      headline,
      detail: failureMessage,
      at: new Date(finishedAt),
    });

    if (created?.id && (notified.telegram || notified.email)) {
      await supabase
        .from("incidents")
        .update({ notified_at: new Date().toISOString() })
        .eq("id", created.id);
    }

    return NextResponse.json({
      ok: true,
      run_id: run?.id ?? null,
      status,
      incident: { created: !!created?.id, id: created?.id ?? null },
    });
  }

  // 정상 실행 → 열린 인시던트가 있으면 복구 처리
  if (openIncident) {
    const closedAt = new Date().toISOString();
    await supabase.from("incidents").update({ closed_at: closedAt }).eq("id", openIncident.id);

    await notifyEvent({
      client,
      automationName: automation.name,
      kind: "recovery",
      headline: "복구",
      detail: `정상 실행 확인 (${items ?? 0}건 처리)`,
    });

    return NextResponse.json({
      ok: true,
      run_id: run?.id ?? null,
      status,
      incident: { recovered: true, id: openIncident.id },
    });
  }

  return NextResponse.json({
    ok: true,
    run_id: run?.id ?? null,
    status,
    incident: { created: false },
  });
}

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ token: string }> },
) {
  const { token } = await params;
  return NextResponse.json(
    {
      ok: false,
      error: "이 엔드포인트는 POST 로만 호출합니다.",
      hint: `curl -X POST "/api/ping/${token}" -H "content-type: application/json" -d '{"status":"success","items":1}'`,
    },
    { status: 405 },
  );
}
