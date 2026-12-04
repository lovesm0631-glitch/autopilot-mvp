import { toKstParts } from "./cron";

const pad = (n: number) => String(n).padStart(2, "0");

function toDate(value: string | Date | null | undefined): Date | null {
  if (!value) return null;
  const date = typeof value === "string" ? new Date(value) : value;
  return Number.isNaN(date.getTime()) ? null : date;
}

/** 2026-12-04 */
export function formatKstDate(value: string | Date | null | undefined): string {
  const date = toDate(value);
  if (!date) return "—";
  const p = toKstParts(date);
  return `${p.year}-${pad(p.month)}-${pad(p.day)}`;
}

/** 2026-12-04 15:32 */
export function formatKstDateTime(value: string | Date | null | undefined): string {
  const date = toDate(value);
  if (!date) return "—";
  const p = toKstParts(date);
  return `${p.year}-${pad(p.month)}-${pad(p.day)} ${pad(p.hour)}:${pad(p.minute)}`;
}

/** 12-04 15:32 */
export function formatKstShort(value: string | Date | null | undefined): string {
  const date = toDate(value);
  if (!date) return "—";
  const p = toKstParts(date);
  return `${pad(p.month)}-${pad(p.day)} ${pad(p.hour)}:${pad(p.minute)}`;
}

export function formatDuration(ms: number | null | undefined): string {
  if (ms === null || ms === undefined) return "—";
  if (ms < 1000) return `${Math.round(ms)}ms`;
  return `${(ms / 1000).toFixed(1)}초`;
}

export function formatWon(value: number): string {
  return `${Math.round(value).toLocaleString("ko-KR")}원`;
}

/** "2026-12" → "2026년 12월" */
export function monthLabel(month: string): string {
  const [year, m] = month.split("-");
  return `${year}년 ${Number(m)}월`;
}

export function currentMonthKst(now: Date = new Date()): string {
  const p = toKstParts(now);
  return `${p.year}-${pad(p.month)}`;
}

export function previousMonth(month: string): string {
  const [year, m] = month.split("-").map(Number);
  return m === 1 ? `${year - 1}-12` : `${year}-${pad(m - 1)}`;
}

/** 해당 월의 [시작, 다음 달 시작) — Supabase 비교용 ISO 문자열 (KST 기준) */
export function monthRange(month: string): { start: string; end: string } {
  const [year, m] = month.split("-").map(Number);
  const nextYear = m === 12 ? year + 1 : year;
  const nextMonth = m === 12 ? 1 : m + 1;
  return {
    start: `${month}-01T00:00:00+09:00`,
    end: `${nextYear}-${pad(nextMonth)}-01T00:00:00+09:00`,
  };
}

export function isValidMonth(month: string): boolean {
  return /^\d{4}-(0[1-9]|1[0-2])$/.test(month);
}

/** cron 식을 사람이 읽는 한국어로 */
export function scheduleLabel(expr: string): string {
  const raw = expr.trim().replace(/\s+/g, " ");

  let m = raw.match(/^\*\/(\d+) \* \* \* \*$/);
  if (m) return `${m[1]}분마다`;

  m = raw.match(/^(\d+) \*\/(\d+) \* \* \*$/);
  if (m) return `${Number(m[1]) === 0 ? "" : `${m[1]}분에 `}${m[2]}시간마다`;

  m = raw.match(/^(\d+) \* \* \* \*$/);
  if (m) return `매시 ${Number(m[1])}분`;

  m = raw.match(/^(\d+) (\d+) \* \* \*$/);
  if (m) return `매일 ${pad(Number(m[2]))}:${pad(Number(m[1]))}`;

  m = raw.match(/^(\d+) (\d+) \* \* 1-5$/);
  if (m) return `평일 ${pad(Number(m[2]))}:${pad(Number(m[1]))}`;

  m = raw.match(/^(\d+) (\d+) (\d+) \* \*$/);
  if (m) return `매월 ${Number(m[3])}일 ${pad(Number(m[2]))}:${pad(Number(m[1]))}`;

  m = raw.match(/^(\d+) (\d+) \* \* ([0-7](?:,[0-7])*)$/);
  if (m) {
    const names = ["일", "월", "화", "수", "목", "금", "토"];
    const days = m[3]
      .split(",")
      .map((d) => names[Number(d) % 7])
      .join("·");
    return `${days} ${pad(Number(m[2]))}:${pad(Number(m[1]))}`;
  }

  return `cron ${raw}`;
}
