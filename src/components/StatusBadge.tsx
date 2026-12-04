import { HEALTH_LABEL, HEALTH_TONE, type HealthState } from "@/lib/heartbeat";

const TONE_CLASS: Record<string, string> = {
  good: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  warn: "bg-amber-50 text-amber-700 ring-amber-200",
  bad: "bg-rose-50 text-rose-700 ring-rose-200",
  muted: "bg-slate-100 text-slate-500 ring-slate-200",
};

const DOT_CLASS: Record<string, string> = {
  good: "bg-emerald-500",
  warn: "bg-amber-500",
  bad: "bg-rose-500",
  muted: "bg-slate-400",
};

export default function StatusBadge({ state }: { state: HealthState }) {
  const tone = HEALTH_TONE[state];
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset ${TONE_CLASS[tone]}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${DOT_CLASS[tone]}`} />
      {HEALTH_LABEL[state]}
    </span>
  );
}
