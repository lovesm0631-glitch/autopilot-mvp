import { NextResponse } from "next/server";
import { getSupabase } from "@/lib/supabase";
import { isValidMonth, monthRange, scheduleLabel } from "@/lib/format";
import { buildReportHtml, type ReportData, type ReportIncident } from "@/lib/report";
import type { AutomationRow, ClientRow, IncidentRow, RunRow } from "@/lib/types";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type RunSlice = Pick<RunRow, "id" | "automation_id" | "status" | "items" | "duration_ms" | "finished_at">;

const PAGE_SIZE = 1000;
const MAX_ROWS = 50_000;

async function fetchRuns(automationIds: string[], start: string, end: string): Promise<RunSlice[]> {
  const supabase = getSupabase();
  const rows: RunSlice[] = [];

  for (let offset = 0; offset < MAX_ROWS; offset += PAGE_SIZE) {
    const { data, error } = await supabase
      .from("runs")
      .select("id, automation_id, status, items, duration_ms, finished_at")
      .in("automation_id", automationIds)
      .gte("finished_at", start)
      .lt("finished_at", end)
      .order("finished_at", { ascending: true })
      .order("id", { ascending: true })
      .range(offset, offset + PAGE_SIZE - 1);

    if (error) throw new Error(error.message);

    const page = (data ?? []) as RunSlice[];
    rows.push(...page);
    if (page.length < PAGE_SIZE) break;
  }

  return rows;
}

/**
 * GET /api/reports/{clientId}/{YYYY-MM}
 * 인쇄용 월간 리포트 HTML 을 반환합니다. (브라우저에서 인쇄 → PDF 저장)
 * clientId 는 추측 불가능한 uuid 로, 링크 자체가 접근 키 역할을 합니다.
 */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ clientId: string; month: string }> },
) {
  const { clientId, month } = await params;

  if (!isValidMonth(month)) {
    return NextResponse.json({ ok: false, error: "month 는 YYYY-MM 형식이어야 합니다." }, { status: 400 });
  }

  const supabase = getSupabase();

  const { data: clientData, error: clientError } = await supabase
    .from("clients")
    .select("*")
    .eq("id", clientId)
    .maybeSingle();

  if (clientError) {
    return NextResponse.json({ ok: false, error: clientError.message }, { status: 500 });
  }
  if (!clientData) {
    return NextResponse.json({ ok: false, error: "고객을 찾을 수 없습니다." }, { status: 404 });
  }

  const client = clientData as ClientRow;

  const { data: automationData } = await supabase
    .from("automations")
    .select("*")
    .eq("client_id", clientId)
    .order("created_at", { ascending: true })
    .returns<AutomationRow[]>();

  const automations = automationData ?? [];
  const automationIds = automations.map((automation) => automation.id);
  const range = monthRange(month);

  let runs: RunSlice[] = [];
  if (automationIds.length > 0) {
    try {
      runs = await fetchRuns(automationIds, range.start, range.end);
    } catch (error) {
      return NextResponse.json(
        { ok: false, error: error instanceof Error ? error.message : "실행 로그 조회 실패" },
        { status: 500 },
      );
    }
  }

  const { data: incidentData } = await supabase
    .from("incidents")
    .select("*")
    .eq("client_id", clientId)
    .gte("opened_at", range.start)
    .lt("opened_at", range.end)
    .order("opened_at", { ascending: true })
    .returns<IncidentRow[]>();

  const incidents = incidentData ?? [];

  let totalItems = 0;
  let totalSuccess = 0;
  let totalFailures = 0;
  let totalDuration = 0;
  let durationSamples = 0;

  const perAutomation = new Map<
    string,
    { runs: number; items: number; failures: number; duration: number; durationSamples: number }
  >();

  for (const automation of automations) {
    perAutomation.set(automation.id, { runs: 0, items: 0, failures: 0, duration: 0, durationSamples: 0 });
  }

  for (const run of runs) {
    totalDuration += run.duration_ms ?? 0;
    if (run.duration_ms !== null) durationSamples += 1;

    const bucket = perAutomation.get(run.automation_id);
    if (!bucket) continue;

    bucket.runs += 1;
    if (run.duration_ms !== null) {
      bucket.duration += run.duration_ms;
      bucket.durationSamples += 1;
    }

    if (run.status === "success") {
      totalSuccess += 1;
      totalItems += run.items ?? 0;
      bucket.items += run.items ?? 0;
    } else {
      totalFailures += 1;
      bucket.failures += 1;
    }
  }

  let savedMinutes = 0;
  for (const automation of automations) {
    const bucket = perAutomation.get(automation.id);
    if (!bucket) continue;
    savedMinutes += Number(automation.saved_minutes_per_run ?? 0) * bucket.items;
  }

  const automationNameById = new Map(automations.map((automation) => [automation.id, automation.name]));

  const reportIncidents: ReportIncident[] = incidents.map((incident) => ({
    at: incident.opened_at,
    closedAt: incident.closed_at,
    type: incident.type,
    message: incident.message,
    automationName: automationNameById.get(incident.automation_id) ?? "자동화",
  }));

  const monthlyFee = Number(client.monthly_fee ?? 0);
  const savingsWon = (savedMinutes / 60) * 20_000;

  const data: ReportData = {
    clientName: client.name,
    month,
    monthlyFee,
    generatedAt: new Date(),
    totals: {
      runs: runs.length,
      success: totalSuccess,
      failures: totalFailures,
      items: totalItems,
      avgDurationMs: durationSamples > 0 ? totalDuration / durationSamples : null,
    },
    automations: automations.map((automation) => {
      const bucket = perAutomation.get(automation.id) ?? {
        runs: 0,
        items: 0,
        failures: 0,
        duration: 0,
        durationSamples: 0,
      };
      return {
        name: automation.name,
        schedule: scheduleLabel(automation.schedule_cron),
        runs: bucket.runs,
        items: bucket.items,
        failures: bucket.failures,
        avgDurationMs: bucket.durationSamples > 0 ? bucket.duration / bucket.durationSamples : null,
      };
    }),
    incidents: reportIncidents,
    savings: {
      minutes: savedMinutes,
      hours: savedMinutes / 60,
      won: savingsWon,
      ratio: monthlyFee > 0 ? savingsWon / monthlyFee : null,
    },
  };

  return new NextResponse(buildReportHtml(data), {
    headers: {
      "content-type": "text/html; charset=utf-8",
      "cache-control": "no-store",
      "x-robots-tag": "noindex, nofollow",
    },
  });
}
