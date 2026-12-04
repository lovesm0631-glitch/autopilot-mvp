import {
  assessAutomation,
  HEALTH_LABEL,
  latestRunByAutomation,
  type AutomationHealth,
} from "./heartbeat";
import { currentMonthKst, monthRange } from "./format";
import { getSupabase } from "./supabase";
import type { AutomationRow, ClientRow, IncidentRow, LatestRun, RunRow } from "./types";

export type AutomationView = {
  automation: AutomationRow;
  client: ClientRow;
  lastRun: LatestRun | null;
  health: AutomationHealth;
};

export type AdminOverview = {
  clients: ClientRow[];
  automations: AutomationRow[];
  views: AutomationView[];
  recentRuns: { run: RunRow; automationName: string; clientName: string }[];
  openIncidents: { incident: IncidentRow; automationName: string; clientName: string }[];
  counts: {
    clients: number;
    automations: number;
    ok: number;
    late: number;
    error: number;
    other: number;
    monthRuns: number;
  };
};

export async function loadAdminOverview(): Promise<AdminOverview> {
  const supabase = getSupabase();
  const month = currentMonthKst();
  const range = monthRange(month);

  const [clientsRes, automationsRes, latestRes, recentRes, incidentsRes, monthCountRes] = await Promise.all([
    supabase.from("clients").select("*").order("created_at", { ascending: true }).returns<ClientRow[]>(),
    supabase.from("automations").select("*").order("created_at", { ascending: true }).returns<AutomationRow[]>(),
    supabase.from("automation_latest_runs").select("*").returns<LatestRun[]>(),
    supabase
      .from("runs")
      .select("*")
      .order("finished_at", { ascending: false })
      .limit(30)
      .returns<RunRow[]>(),
    supabase
      .from("incidents")
      .select("*")
      .order("opened_at", { ascending: false })
      .limit(40)
      .returns<IncidentRow[]>(),
    supabase
      .from("runs")
      .select("id", { count: "exact", head: true })
      .gte("finished_at", range.start)
      .lt("finished_at", range.end),
  ]);

  if (clientsRes.error) throw new Error(clientsRes.error.message);
  if (automationsRes.error) throw new Error(automationsRes.error.message);
  if (latestRes.error) throw new Error(latestRes.error.message);
  if (recentRes.error) throw new Error(recentRes.error.message);
  if (incidentsRes.error) throw new Error(incidentsRes.error.message);

  const clients = clientsRes.data ?? [];
  const automations = automationsRes.data ?? [];
  const recentRunsData = recentRes.data ?? [];
  const incidents = incidentsRes.data ?? [];

  const clientById = new Map(clients.map((client) => [client.id, client]));
  const automationById = new Map(automations.map((automation) => [automation.id, automation]));
  const latest = latestRunByAutomation(latestRes.data ?? []);
  const now = new Date();

  const views: AutomationView[] = automations
    .map((automation) => {
      const client = clientById.get(automation.client_id);
      if (!client) return null;
      const lastRun = latest.get(automation.id) ?? null;
      // 고객이 일시정지/해지 상태면 자동화 상태도 멈춘 것으로 표시합니다.
      const health: AutomationHealth =
        client.status === "active"
          ? assessAutomation({ automation, lastRun, now })
          : {
              state: "paused",
              label: HEALTH_LABEL.paused,
              lastExpectedAt: null,
              nextExpectedAt: null,
              dueAt: null,
            };
      return { automation, client, lastRun, health };
    })
    .filter((view): view is AutomationView => view !== null)
    .sort((a, b) => {
      const order: Record<string, number> = { late: 0, error: 1, low_items: 2, schedule_error: 2, ok: 3, paused: 4 };
      return (order[a.health.state] ?? 9) - (order[b.health.state] ?? 9);
    });

  const recentRuns = recentRunsData
    .map((run) => {
      const automation = automationById.get(run.automation_id);
      const client = automation ? clientById.get(automation.client_id) : undefined;
      if (!automation || !client) return null;
      return { run, automationName: automation.name, clientName: client.name };
    })
    .filter((row): row is { run: RunRow; automationName: string; clientName: string } => row !== null);

  const openIncidents = incidents
    .filter((incident) => incident.closed_at === null)
    .map((incident) => {
      const automation = automationById.get(incident.automation_id);
      const client = automation ? clientById.get(automation.client_id) : undefined;
      return {
        incident,
        automationName: automation?.name ?? "자동화",
        clientName: client?.name ?? "고객",
      };
    });

  const counts = {
    clients: clients.filter((client) => client.status === "active").length,
    automations: automations.filter((automation) => automation.active).length,
    ok: views.filter((view) => view.health.state === "ok").length,
    late: views.filter((view) => view.health.state === "late").length,
    error: views.filter((view) => view.health.state === "error").length,
    other: views.filter(
      (view) => view.health.state === "low_items" || view.health.state === "schedule_error",
    ).length,
    monthRuns: monthCountRes.count ?? 0,
  };

  return { clients, automations, views, recentRuns, openIncidents, counts };
}

export type PortalData = {
  client: ClientRow;
  views: AutomationView[];
  recentRuns: { run: RunRow; automationName: string }[];
  openIncidents: { incident: IncidentRow; automationName: string }[];
  month: { month: string; runs: number; failures: number; items: number; success: number };
};

type MonthRunStats = { month: string; runs: number; failures: number; items: number; success: number };

/** 월간 집계는 1,000건 단위로 끝까지 읽습니다 (Supabase 기본 응답 상한 회피) */
async function fetchMonthRunStats(
  automationIds: string[],
  month: string,
  start: string,
  end: string,
): Promise<MonthRunStats> {
  const supabase = getSupabase();
  let runs = 0;
  let failures = 0;
  let success = 0;
  let items = 0;

  for (let offset = 0; offset < 50_000; offset += 1000) {
    const { data, error } = await supabase
      .from("runs")
      .select("status, items")
      .in("automation_id", automationIds)
      .gte("finished_at", start)
      .lt("finished_at", end)
      .order("finished_at", { ascending: true })
      .order("id", { ascending: true })
      .range(offset, offset + 999)
      .returns<Pick<RunRow, "status" | "items">[]>();

    if (error) break;

    const page = data ?? [];
    for (const run of page) {
      runs += 1;
      if (run.status === "error") failures += 1;
      else {
        success += 1;
        items += run.items ?? 0;
      }
    }
    if (page.length < 1000) break;
  }

  return { month, runs, failures, success, items };
}

export async function loadPortal(clientId: string): Promise<PortalData | null> {
  const supabase = getSupabase();

  const { data: clientData } = await supabase.from("clients").select("*").eq("id", clientId).maybeSingle();

  if (!clientData) return null;
  const client = clientData as ClientRow;

  const { data: automationData } = await supabase
    .from("automations")
    .select("*")
    .eq("client_id", clientId)
    .order("created_at", { ascending: true })
    .returns<AutomationRow[]>();

  const automations = automationData ?? [];
  const automationIds = automations.map((automation) => automation.id);
  const now = new Date();
  const month = currentMonthKst(now);
  const range = monthRange(month);

  let recentRunsData: RunRow[] = [];
  let latestRunsData: LatestRun[] = [];
  let monthStats: MonthRunStats = { month, runs: 0, failures: 0, success: 0, items: 0 };
  let incidentData: IncidentRow[] = [];

  if (automationIds.length > 0) {
    const [runsRes, latestRes, stats, incidentsRes] = await Promise.all([
      supabase
        .from("runs")
        .select("*")
        .in("automation_id", automationIds)
        .order("finished_at", { ascending: false })
        .limit(20)
        .returns<RunRow[]>(),
      supabase
        .from("automation_latest_runs")
        .select("*")
        .in("automation_id", automationIds)
        .returns<LatestRun[]>(),
      fetchMonthRunStats(automationIds, month, range.start, range.end),
      supabase
        .from("incidents")
        .select("*")
        .eq("client_id", clientId)
        .order("opened_at", { ascending: false })
        .limit(20)
        .returns<IncidentRow[]>(),
    ]);

    recentRunsData = runsRes.data ?? [];
    latestRunsData = latestRes.data ?? [];
    monthStats = stats;
    incidentData = incidentsRes.data ?? [];
  } else {
    const { data } = await supabase
      .from("incidents")
      .select("*")
      .eq("client_id", clientId)
      .order("opened_at", { ascending: false })
      .limit(20)
      .returns<IncidentRow[]>();
    incidentData = data ?? [];
  }

  const latest = latestRunByAutomation(latestRunsData);
  const automationById = new Map(automations.map((automation) => [automation.id, automation]));

  const views: AutomationView[] = automations.map((automation) => {
    const lastRun = latest.get(automation.id) ?? null;
    const health: AutomationHealth =
      client.status === "active"
        ? assessAutomation({ automation, lastRun, now })
        : {
            state: "paused",
            label: HEALTH_LABEL.paused,
            lastExpectedAt: null,
            nextExpectedAt: null,
            dueAt: null,
          };
    return { automation, client, lastRun, health };
  });

  const recentRuns = recentRunsData.map((run) => ({
    run,
    automationName: automationById.get(run.automation_id)?.name ?? "자동화",
  }));

  const openIncidents = incidentData
    .filter((incident) => incident.closed_at === null)
    .map((incident) => ({
      incident,
      automationName: automationById.get(incident.automation_id)?.name ?? "자동화",
    }));

  return {
    client,
    views,
    recentRuns,
    openIncidents,
    month: monthStats,
  };
}
