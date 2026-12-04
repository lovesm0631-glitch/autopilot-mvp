import { lastExpectedMinute, minuteIndexToDate, nextExpectedMinute, parseCron } from "./cron";
import type { AutomationRow, RunRow } from "./types";

/** 실행 시각과 스케줄 시각의 clock 오차 허용 (밀리초) */
const CLOCK_TOLERANCE_MS = 60_000;

export type HealthState = "ok" | "late" | "error" | "low_items" | "paused" | "schedule_error";

export type AutomationHealth = {
  state: HealthState;
  label: string;
  lastExpectedAt: Date | null;
  nextExpectedAt: Date | null;
  dueAt: Date | null;
};

export const HEALTH_LABEL: Record<HealthState, string> = {
  ok: "정상",
  late: "지연",
  error: "오류",
  low_items: "건수 부족",
  paused: "일시정지",
  schedule_error: "스케줄 오류",
};

export const HEALTH_TONE: Record<HealthState, "good" | "warn" | "bad" | "muted"> = {
  ok: "good",
  late: "bad",
  error: "bad",
  low_items: "warn",
  paused: "muted",
  schedule_error: "warn",
};

type AssessInput = {
  automation: Pick<
    AutomationRow,
    "active" | "schedule_cron" | "grace_min" | "expected_min_items"
  >;
  lastRun: Pick<RunRow, "status" | "items" | "finished_at"> | null;
  now?: Date;
};

/**
 * 자동화 하나의 현재 상태를 계산합니다.
 * - error:      가장 최근 실행이 실패
 * - late:       최근 예정 시각 + grace_min 이 지났는데 그 이후 실행 기록이 없음(조용한 멈춤)
 * - low_items:  성공했지만 expected_min_items 보다 적게 처리
 * - ok:         그 외
 */
export function assessAutomation({ automation, lastRun, now = new Date() }: AssessInput): AutomationHealth {
  if (!automation.active) {
    return { state: "paused", label: HEALTH_LABEL.paused, lastExpectedAt: null, nextExpectedAt: null, dueAt: null };
  }

  const spec = parseCron(automation.schedule_cron);
  if (!spec) {
    return {
      state: "schedule_error",
      label: HEALTH_LABEL.schedule_error,
      lastExpectedAt: null,
      nextExpectedAt: null,
      dueAt: null,
    };
  }

  const lastMinute = lastExpectedMinute(spec, now);
  const nextMinute = nextExpectedMinute(spec, now);

  const lastExpectedAt = lastMinute === null ? null : minuteIndexToDate(lastMinute);
  const nextExpectedAt = nextMinute === null ? null : minuteIndexToDate(nextMinute);
  const dueAt = lastExpectedAt ? new Date(lastExpectedAt.getTime() + automation.grace_min * 60_000) : null;

  if (!lastExpectedAt || !dueAt) {
    return {
      state: "schedule_error",
      label: HEALTH_LABEL.schedule_error,
      lastExpectedAt,
      nextExpectedAt,
      dueAt,
    };
  }

  const runAt = lastRun ? new Date(lastRun.finished_at) : null;
  const hasRunForLastSlot =
    !!runAt && runAt.getTime() >= lastExpectedAt.getTime() - CLOCK_TOLERANCE_MS;

  if (now >= dueAt && !hasRunForLastSlot) {
    return { state: "late", label: HEALTH_LABEL.late, lastExpectedAt, nextExpectedAt, dueAt };
  }

  if (lastRun && lastRun.status === "error") {
    return { state: "error", label: HEALTH_LABEL.error, lastExpectedAt, nextExpectedAt, dueAt };
  }

  if (
    lastRun &&
    lastRun.status === "success" &&
    automation.expected_min_items !== null &&
    (lastRun.items ?? 0) < automation.expected_min_items
  ) {
    return { state: "low_items", label: HEALTH_LABEL.low_items, lastExpectedAt, nextExpectedAt, dueAt };
  }

  return { state: "ok", label: HEALTH_LABEL.ok, lastExpectedAt, nextExpectedAt, dueAt };
}

/** 자동화 id → 가장 최근 실행 하나 */
export function latestRunByAutomation<T extends { automation_id: string; finished_at: string }>(
  runs: T[],
): Map<string, T> {
  const map = new Map<string, T>();
  for (const run of runs) {
    const existing = map.get(run.automation_id);
    if (!existing || new Date(run.finished_at) > new Date(existing.finished_at)) {
      map.set(run.automation_id, run);
    }
  }
  return map;
}
