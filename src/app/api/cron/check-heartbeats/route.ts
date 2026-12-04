import { NextResponse } from "next/server";
import { isCronRequest } from "@/lib/auth";
import { assessAutomation } from "@/lib/heartbeat";
import { formatKstDateTime } from "@/lib/format";
import { notifyEvent } from "@/lib/notify";
import { getSupabase } from "@/lib/supabase";
import type { AutomationRow, ClientRow, IncidentRow, LatestRun } from "@/lib/types";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * 5분마다 실행되는 감시 cron.
 * 활성 자동화의 schedule_cron + grace_min 을 기준으로
 * "실행 기록이 아예 없는 구간(조용한 멈춤)"을 찾아 인시던트를 만들고 알림을 보냅니다.
 *
 * 호출: GET /api/cron/check-heartbeats
 *   - Vercel Cron: Authorization: Bearer $CRON_SECRET (자동)
 *   - 외부 cron:   ?secret=$CRON_SECRET
 */
export async function GET(request: Request) {
  if (!process.env.CRON_SECRET) {
    return NextResponse.json(
      { ok: false, error: "CRON_SECRET 환경변수가 설정되지 않았습니다." },
      { status: 500 },
    );
  }

  if (!isCronRequest(request)) {
    return NextResponse.json({ ok: false, error: "unauthorized" }, { status: 401 });
  }

  const supabase = getSupabase();
  const now = new Date();

  const { data: clientsData, error: clientsError } = await supabase
    .from("clients")
    .select("*")
    .eq("status", "active");

  if (clientsError) {
    console.error("cron: clients query failed", clientsError.message);
    return NextResponse.json({ ok: false, error: clientsError.message }, { status: 500 });
  }

  const clients = new Map<string, ClientRow>();
  for (const client of (clientsData ?? []) as ClientRow[]) clients.set(client.id, client);

  const { data: automationsData, error: automationsError } = await supabase
    .from("automations")
    .select("*")
    .eq("active", true);

  if (automationsError) {
    console.error("cron: automations query failed", automationsError.message);
    return NextResponse.json({ ok: false, error: automationsError.message }, { status: 500 });
  }

  const automations = ((automationsData ?? []) as AutomationRow[]).filter((automation) =>
    clients.has(automation.client_id),
  );

  if (automations.length === 0) {
    return NextResponse.json({ ok: true, checked: 0, late: 0, created: 0, at: now.toISOString() });
  }

  const automationIds = automations.map((automation) => automation.id);

  const { data: latestData } = await supabase
    .from("automation_latest_runs")
    .select("*")
    .in("automation_id", automationIds)
    .returns<LatestRun[]>();

  const latestRuns = new Map<string, LatestRun>();
  for (const run of latestData ?? []) latestRuns.set(run.automation_id, run);

  const { data: openData } = await supabase
    .from("incidents")
    .select("*")
    .in("automation_id", automationIds)
    .is("closed_at", null);

  const openByAutomation = new Map<string, IncidentRow>();
  for (const incident of (openData ?? []) as IncidentRow[]) {
    openByAutomation.set(incident.automation_id, incident);
  }

  const late: { automation: AutomationRow; client: ClientRow; lastExpectedAt: Date | null }[] = [];

  for (const automation of automations) {
    const client = clients.get(automation.client_id);
    if (!client) continue;

    const health = assessAutomation({
      automation,
      lastRun: latestRuns.get(automation.id) ?? null,
      now,
    });

    if (health.state !== "late") continue;

    if (openByAutomation.has(automation.id)) continue; // 이미 열린 인시던트

    late.push({ automation, client, lastExpectedAt: health.lastExpectedAt });
  }

  if (late.length === 0) {
    return NextResponse.json({
      ok: true,
      checked: automations.length,
      late: 0,
      created: 0,
      at: now.toISOString(),
    });
  }

  const { data: createdData, error: insertError } = await supabase
    .from("incidents")
    .insert(
      late.map((item) => ({
        automation_id: item.automation.id,
        client_id: item.client.id,
        type: "missed_run" as const,
        message:
          item.lastExpectedAt === null
            ? "예정된 실행 기록이 없습니다."
            : `예정 시각 ${formatKstDateTime(item.lastExpectedAt)} 이후 실행 기록이 없습니다.`,
        opened_at: now.toISOString(),
      })),
    )
    .select("id, automation_id");

  if (insertError) {
    console.error("cron: incident insert failed", insertError.message);
    return NextResponse.json({ ok: false, error: insertError.message }, { status: 500 });
  }

  const incidentByAutomation = new Map<string, number>();
  for (const row of (createdData ?? []) as { id: number; automation_id: string }[]) {
    incidentByAutomation.set(row.automation_id, row.id);
  }

  const notifyResults = await Promise.all(
    late.map(async (item) => {
      const result = await notifyEvent({
        client: item.client,
        automationName: item.automation.name,
        kind: "open",
        headline: "실행 지연(미수신)",
        detail:
          item.lastExpectedAt === null
            ? "예정된 실행이 확인되지 않습니다."
            : `예정 시각 ${formatKstDateTime(item.lastExpectedAt)} 이후 실행 기록이 없습니다.`,
        at: now,
      });
      const id = incidentByAutomation.get(item.automation.id);
      if (id && (result.telegram || result.email)) {
        await supabase.from("incidents").update({ notified_at: new Date().toISOString() }).eq("id", id);
      }
      return { automation: item.automation.name, ...result };
    }),
  );

  return NextResponse.json({
    ok: true,
    checked: automations.length,
    late: late.length,
    created: createdData?.length ?? 0,
    notifications: notifyResults,
    at: now.toISOString(),
  });
}
