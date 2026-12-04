import { notFound } from "next/navigation";
import StatusBadge from "@/components/StatusBadge";
import { loadPortal } from "@/lib/data";
import {
  currentMonthKst,
  formatDuration,
  formatKstDateTime,
  formatKstShort,
  monthLabel,
  previousMonth,
  scheduleLabel,
} from "@/lib/format";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "자동화 운영 현황",
  robots: { index: false, follow: false },
};

const INCIDENT_LABEL: Record<string, string> = {
  error: "실행 실패",
  missed_run: "실행 지연(미수신)",
  empty_run: "빈 실행",
  low_items: "처리 건수 부족",
};

export default async function PortalPage({ params }: { params: Promise<{ clientId: string }> }) {
  const { clientId } = await params;

  let data: Awaited<ReturnType<typeof loadPortal>> = null;
  try {
    data = await loadPortal(clientId);
  } catch {
    data = null;
  }

  if (!data) notFound();

  const month = currentMonthKst();
  const lastMonth = previousMonth(month);
  const totalAutomations = data.views.length;
  const healthy = data.views.filter((view) => view.health.state === "ok").length;
  const successRate =
    data.month.runs > 0 ? Math.round((data.month.success / data.month.runs) * 100) : null;

  return (
    <main className="mx-auto w-full max-w-5xl px-5 py-10 lg:px-8">
      <header className="mb-8 flex flex-wrap items-end justify-between gap-4 border-b border-slate-200 pb-6">
        <div>
          <p className="text-xs font-semibold tracking-[0.2em] text-slate-400 uppercase">
            Automation Status
          </p>
          <h1 className="mt-1.5 text-2xl font-bold tracking-tight">{data.client.name}</h1>
          <p className="mt-1 text-sm text-slate-500">
            {monthLabel(month)} 운영 현황 · 조회 전용 화면입니다.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <a
            className="rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800"
            href={`/api/reports/${data.client.id}/${month}`}
            target="_blank"
            rel="noreferrer"
          >
            이번 달 리포트
          </a>
          <a
            className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100"
            href={`/api/reports/${data.client.id}/${lastMonth}`}
            target="_blank"
            rel="noreferrer"
          >
            지난달 리포트
          </a>
        </div>
      </header>

      {/* 요약 */}
      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="text-xs text-slate-500">이번 달 실행</div>
          <div className="mt-1 text-2xl font-bold">{data.month.runs.toLocaleString("ko-KR")}<span className="ml-0.5 text-sm font-normal text-slate-400">회</span></div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="text-xs text-slate-500">성공률</div>
          <div className="mt-1 text-2xl font-bold">{successRate === null ? "—" : `${successRate}%`}</div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="text-xs text-slate-500">처리 건수</div>
          <div className="mt-1 text-2xl font-bold">{data.month.items.toLocaleString("ko-KR")}<span className="ml-0.5 text-sm font-normal text-slate-400">건</span></div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="text-xs text-slate-500">가동 중</div>
          <div className="mt-1 text-2xl font-bold">
            {healthy}<span className="text-sm font-normal text-slate-400"> / {totalAutomations}</span>
          </div>
        </div>
      </section>

      {/* 자동화 상태 */}
      <section className="mt-8">
        <h2 className="mb-3 text-base font-semibold">내 자동화</h2>
        <div className="space-y-3">
          {data.views.length === 0 ? (
            <p className="rounded-xl border border-slate-200 bg-white px-4 py-8 text-center text-sm text-slate-400">
              등록된 자동화가 없습니다.
            </p>
          ) : (
            data.views.map(({ automation, lastRun, health }) => (
              <div
                key={automation.id}
                className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white p-4 shadow-sm"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="font-medium text-slate-900">{automation.name}</span>
                    <StatusBadge state={health.state} />
                  </div>
                  <div className="mt-1 text-xs text-slate-500">
                    {scheduleLabel(automation.schedule_cron)} · 마지막 실행{" "}
                    {lastRun ? formatKstDateTime(lastRun.finished_at) : "기록 없음"}
                  </div>
                </div>
                <div className="flex gap-6 text-right text-xs text-slate-500">
                  <div>
                    <div className="text-[11px] text-slate-400">처리</div>
                    <div className="mt-0.5 font-mono text-sm text-slate-800">{lastRun?.items ?? "—"}</div>
                  </div>
                  <div>
                    <div className="text-[11px] text-slate-400">소요</div>
                    <div className="mt-0.5 font-mono text-sm text-slate-800">
                      {formatDuration(lastRun?.duration_ms ?? null)}
                    </div>
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
      </section>

      {/* 있었던 일 */}
      {data.openIncidents.length > 0 ? (
        <section className="mt-8 rounded-xl border border-amber-200 bg-amber-50 p-5">
          <h2 className="text-sm font-semibold text-amber-900">확인 중인 알림</h2>
          <ul className="mt-2 space-y-1.5 text-sm text-amber-900">
            {data.openIncidents.map(({ incident, automationName }) => (
              <li key={incident.id}>
                <span className="font-mono text-xs">{formatKstShort(incident.opened_at)}</span> ·{" "}
                <span className="font-medium">{automationName}</span> ·{" "}
                {INCIDENT_LABEL[incident.type] ?? incident.type}
                {incident.message ? <span className="text-xs text-amber-800/80"> — {incident.message}</span> : null}
              </li>
            ))}
          </ul>
          <p className="mt-3 text-xs text-amber-800/80">담당자가 확인하고 복구하면 이 목록에서 사라집니다.</p>
        </section>
      ) : null}

      {/* 최근 실행 */}
      <section className="mt-8">
        <h2 className="mb-3 text-base font-semibold">최근 실행 내역</h2>
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
          <table className="w-full min-w-[600px] text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-left text-xs text-slate-500">
                <th className="px-4 py-2.5 font-medium">시각</th>
                <th className="px-4 py-2.5 font-medium">자동화</th>
                <th className="px-4 py-2.5 font-medium">결과</th>
                <th className="px-4 py-2.5 text-right font-medium">건수</th>
                <th className="px-4 py-2.5 text-right font-medium">소요</th>
              </tr>
            </thead>
            <tbody>
              {data.recentRuns.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-10 text-center text-sm text-slate-400">
                    실행 기록이 아직 없습니다.
                  </td>
                </tr>
              ) : (
                data.recentRuns.map(({ run, automationName }) => (
                  <tr key={run.id} className="border-b border-slate-100 last:border-0">
                    <td className="px-4 py-2.5 whitespace-nowrap font-mono text-xs text-slate-500">
                      {formatKstShort(run.finished_at)}
                    </td>
                    <td className="px-4 py-2.5 text-slate-700">{automationName}</td>
                    <td className="px-4 py-2.5">
                      <span
                        className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${
                          run.status === "success" ? "bg-emerald-50 text-emerald-700" : "bg-rose-50 text-rose-700"
                        }`}
                      >
                        {run.status === "success" ? "성공" : "실패"}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 text-right text-xs text-slate-600">{run.items ?? "—"}</td>
                    <td className="px-4 py-2.5 text-right font-mono text-xs text-slate-500">
                      {formatDuration(run.duration_ms)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      <footer className="mt-10 border-t border-slate-200 pt-5 text-xs leading-relaxed text-slate-400">
        <p>이 화면은 실행 결과 조회 전용입니다. 자동화 설정 변경은 담당자에게 요청해 주세요.</p>
        <p className="mt-1">
          100% 무중단을 보장하지 않으며, 장애는 영업일 1일 내 착수합니다. · {data.client.name} · 2026
        </p>
      </footer>
    </main>
  );
}
