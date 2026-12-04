/**
 * 의존성 없는 최소 cron 파서 (5필드: 분 시 일 월 요일).
 * 지원: `*`, `5`, `1-5`, `*\/5`, `1-30/2`, `1,15,30`
 * 요일은 0(일)~6(토), 7도 일요일로 취급합니다.
 *
 * 스케줄은 모두 한국 시간(Asia/Seoul, UTC+9 고정) 기준으로 해석합니다.
 * n8n 워크플로우도 같은 시간대에서 도는 것을 전제로 합니다.
 */

export type CronField = {
  /** 오름차순 고유 값 */
  values: number[];
  allowed: Set<number>;
  /** `*` 가 아닌 실제 제한이 있는 필드인지 (일/요일 OR 규칙용) */
  restricted: boolean;
};

export type CronSpec = {
  minute: CronField;
  hour: CronField;
  dom: CronField;
  month: CronField;
  dow: CronField;
};

const KST_OFFSET_MIN = 9 * 60;
export const SCHEDULE_TIME_ZONE = "Asia/Seoul";

export type DateParts = {
  year: number;
  month: number;
  day: number;
  weekday: number;
  hour: number;
  minute: number;
};

function parseField(raw: string, min: number, max: number, isDow: boolean): CronField | null {
  const text = raw.trim();
  if (!text) return null;

  const allowed = new Set<number>();

  for (const part of text.split(",")) {
    if (!part) return null;

    const slashParts = part.split("/");
    if (slashParts.length > 2) return null;

    const rangePart = slashParts[0];
    const step = slashParts.length === 2 ? Number(slashParts[1]) : 1;
    if (!Number.isInteger(step) || step < 1) return null;

    let start: number;
    let end: number;

    if (rangePart === "*") {
      start = min;
      end = max;
    } else if (rangePart.includes("-")) {
      const [a, b] = rangePart.split("-");
      start = Number(a);
      end = Number(b);
      if (!Number.isInteger(start) || !Number.isInteger(end)) return null;
    } else {
      start = Number(rangePart);
      // `5/10` 은 5부터 최대값까지 10 간격
      end = slashParts.length === 2 ? max : start;
      if (!Number.isInteger(start)) return null;
    }

    if (start < min || end > max || start > end) return null;

    for (let v = start; v <= end; v += step) {
      allowed.add(isDow && v === 7 ? 0 : v);
    }
  }

  if (allowed.size === 0) return null;

  return {
    values: [...allowed].sort((a, b) => a - b),
    allowed,
    restricted: text !== "*",
  };
}

export function parseCron(expr: string): CronSpec | null {
  const fields = expr.trim().split(/\s+/);
  if (fields.length !== 5) return null;

  const minute = parseField(fields[0], 0, 59, false);
  const hour = parseField(fields[1], 0, 23, false);
  const dom = parseField(fields[2], 1, 31, false);
  const month = parseField(fields[3], 1, 12, false);
  const dow = parseField(fields[4], 0, 7, true);

  if (!minute || !hour || !dom || !month || !dow) return null;

  return { minute, hour, dom, month, dow };
}

/** KST 기준 epoch 분 (1970-01-01 00:00 KST = 0) */
export function currentKstMinute(date: Date = new Date()): number {
  return Math.floor(date.getTime() / 60000) + KST_OFFSET_MIN;
}

export function partsFromMinuteIndex(minuteIndex: number): DateParts {
  const dayIndex = Math.floor(minuteIndex / 1440);
  const minuteOfDay = ((minuteIndex % 1440) + 1440) % 1440;
  // 로컬 날짜의 달력 정보는 그 날 00:00 UTC 로 만든 Date 에서 읽습니다.
  const dayDate = new Date(dayIndex * 86400000);

  return {
    year: dayDate.getUTCFullYear(),
    month: dayDate.getUTCMonth() + 1,
    day: dayDate.getUTCDate(),
    weekday: dayDate.getUTCDay(),
    hour: Math.floor(minuteOfDay / 60),
    minute: minuteOfDay % 60,
  };
}

export function toKstParts(date: Date): DateParts {
  return partsFromMinuteIndex(currentKstMinute(date));
}

export function minuteIndexToDate(minuteIndex: number): Date {
  return new Date((minuteIndex - KST_OFFSET_MIN) * 60000);
}

function dayMatches(spec: CronSpec, parts: DateParts): boolean {
  if (!spec.month.allowed.has(parts.month)) return false;

  const domOk = spec.dom.allowed.has(parts.day);
  const dowOk = spec.dow.allowed.has(parts.weekday);

  // 표준 cron: 일(day-of-month)과 요일이 모두 제한돼 있으면 둘 중 하나만 맞으면 실행
  if (spec.dom.restricted && spec.dow.restricted) return domOk || dowOk;
  return domOk && dowOk;
}

export function cronMatchesMinute(spec: CronSpec, minuteIndex: number): boolean {
  const parts = partsFromMinuteIndex(minuteIndex);
  if (!spec.minute.allowed.has(parts.minute)) return false;
  if (!spec.hour.allowed.has(parts.hour)) return false;
  return dayMatches(spec, parts);
}

/** now 이하에서 가장 최근의 스케줄 시각(minuteIndex). 40일 내에 없으면 null */
export function lastExpectedMinute(
  spec: CronSpec,
  now: Date = new Date(),
  lookbackDays = 40,
): number | null {
  const nowIndex = currentKstMinute(now);
  const nowParts = partsFromMinuteIndex(nowIndex);
  const todayIndex = Math.floor(nowIndex / 1440);

  const hoursDesc = [...spec.hour.values].sort((a, b) => b - a);
  const minutesAsc = spec.minute.values;

  for (let back = 0; back <= lookbackDays; back += 1) {
    const dayIndex = todayIndex - back;
    const dayParts = partsFromMinuteIndex(dayIndex * 1440);
    if (!dayMatches(spec, dayParts)) continue;

    const maxHour = back === 0 ? nowParts.hour : 23;

    for (const hour of hoursDesc) {
      if (hour > maxHour) continue;

      const maxMinute = back === 0 && hour === nowParts.hour ? nowParts.minute : 59;

      let minute: number | null = null;
      for (const candidate of minutesAsc) {
        if (candidate <= maxMinute) minute = candidate;
        else break;
      }

      if (minute !== null) return dayIndex * 1440 + hour * 60 + minute;
    }
  }

  return null;
}

/** 다음 예정 시각(minuteIndex). 대시보드 안내용 */
export function nextExpectedMinute(
  spec: CronSpec,
  now: Date = new Date(),
  lookaheadDays = 40,
): number | null {
  const nowIndex = currentKstMinute(now) + 1;
  const nowParts = partsFromMinuteIndex(nowIndex);
  const todayIndex = Math.floor(nowIndex / 1440);

  const hoursAsc = spec.hour.values;
  const minutesAsc = spec.minute.values;

  for (let ahead = 0; ahead <= lookaheadDays; ahead += 1) {
    const dayIndex = todayIndex + ahead;
    const dayParts = partsFromMinuteIndex(dayIndex * 1440);
    if (!dayMatches(spec, dayParts)) continue;

    const minHour = ahead === 0 ? nowParts.hour : 0;

    for (const hour of hoursAsc) {
      if (hour < minHour) continue;

      const minMinute = ahead === 0 && hour === nowParts.hour ? nowParts.minute : 0;

      for (const minute of minutesAsc) {
        if (minute < minMinute) continue;
        return dayIndex * 1440 + hour * 60 + minute;
      }
    }
  }

  return null;
}
