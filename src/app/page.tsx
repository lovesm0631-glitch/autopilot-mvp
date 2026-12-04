import { redirect } from "next/navigation";
import CopyButton from "@/components/CopyButton";
import LogoutButton from "@/components/LogoutButton";
import OnboardingForms from "@/components/OnboardingForms";
import StatusBadge from "@/components/StatusBadge";
import { isAdminSession } from "@/lib/auth";
import { getBaseUrl } from "@/lib/base-url";
import { loadAdminOverview, type AdminOverview } from "@/lib/data";
import {
  currentMonthKst,
  formatDuration,
  formatKstShort,
  monthLabel,
  previousMonth,
  scheduleLabel,
} from "@/lib/format";

export const dynamic = "force-dynamic";

const INCIDENT_LABEL: Record<string, string> = {
  error: "실행 실패",
  missed_run: "실행 지연(미수신)",
  empty_run: "빈 실행",
  low_items: "처리 건수 부족",
};

function Card({ label, value, hint, tone }: { label: string; value: string; hint?: string; tone?: "warn" }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
      <div className="text-xs font-medium text-slate-500">{label}</div>
      <div className={`mt-1 text-2xl font-bold tracking-tight ${tone === "warn" ? "text-rose-600" : "text-slate-900"}`}>
        {value}
      </div>
      {hint ? <div className="mt-1 text-[11px] text-slate-400">{hint}</div> : null}
    </div>
  );
}

export default async function DashboardPage() {
  if (!(await isAdminSession())) redirect("/login");

  let overview: AdminOverview | null = null;
  let loadError: string | null = null;

  try {
    overview = await loadAdminOverview();
  } catch (error) {
    loadError = error instanceof Error ? error.message : "데이터를 불러오지 못했습니다.";
  }

  const baseUrl = await getBaseUrl();
  const month = currentMonthKst();

  return (
    <main className="mx-auto w-full max-w-7xl px-5 py-8 lg:px-8">
      <header className="mb-8 flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold tracking-[0.2em] text-slate-400 uppercase">Autopilot</p>
          <h1 className="mt-1.5 text-2xl font-bold tracking-tight">자동화 운영 콘솔</h1>
          <p className="mt-1 text-sm text-slate-500">
            {monthLabel(month)} 기준 · 5분마다 실행 여부를 확인합니다.
          </p>
        </div>
        <LogoutButton />
      </header>

      {loadError ? (
        <section className="rounded-xl border border-amber-200 bg-amber-50 p-6">
          <h2 className="text-sm font-semibold text-amber-900">아직 데이터베이스에 연결되지 않았습니다</h2>
          <ol className="mt-3 list-decimal space-y-1.5 pl-5 text-sm text-amber-900/90">
            <li>Supabase 프로젝트 → SQL Editor 에서 <code className="rounded bg-white px-1">supabase/migrations/001_init.sql</code> 을 실행</li>
            <li>Vercel → Settings → Environment Variables 에 <code className="rounded bg-white px-1">SUPABASE_URL</code>, <code className="rounded bg-white px-1">SUPABASE_SERVICE_ROLE_KEY</code> 등록</li>
            <li>재배포 후 이 화면을 새로고침</li>
          </ol>
          <p className="mt-3 rounded-lg bg-white/70 px-3 py-2 font-mono text-xs text-amber-900">{loadError}</p>
        </section>
      ) : null}

      {overview ? (
        <>
          {/* 요약 */}
          <section className="grid grid-cols-2 gap-3 lg:grid-cols-5">
            <Card label="활성 고객" value={`${overview.counts.clients}곳`} />
            <Card label="활성 자동화" value={`${overview.counts.automations}개`} />
            <Card label="정상" value={`${overview.counts.ok}`} hint="최근 실행이 스케줄 안에 들어옴" />
            <Card
              label="지연 / 오류"
              value={`${overview.counts.late} / ${overview.counts.error}`}
              hint={overview.counts.other > 0 ? `건수 부족 등 ${overview.counts.other}건` : undefined}
              tone={overview.counts.late + overview.counts.error > 0 ? "warn" : undefined}
            />
            <Card label={`${monthLabel(month)} 실행`} value={`${overview.counts.monthRuns.toLocaleString("ko-KR")}회`} />
          </section>

          {/* 열린 인시던트 */}
          {overview.openIncidents.length > 0 ? (
            <section className="mt-6 rounded-xl border border-rose-200 bg-rose-50 p-5">
              <h2 className="text-sm font-semibold text-rose-900">
                열린 인시던트 {overview.openIncidents.length}건
              </h2>
              <ul className="mt-3 space-y-2">
                {overview.openIncidents.map(({ incident, automationName, clientName }) => (
                  <li key={incident.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-rose-900">
                    <span className="font-mono text-xs text-rose-700">{formatKstShort(incident.opened_at)}</span>
                    <span className="font-medium">{clientName}</span>
                    <span>· {automationName}</span>
                    <span className="rounded bg-white/70 px-1.5 py-0.5 text-xs">
                      {INCIDENT_LABEL[incident.type] ?? incident.type}
                    </span>
                    {incident.message ? <span className="text-xs text-rose-700/80">{incident.message}</span> : null}
                  </li>
                ))}
              </ul>
            </section>
          ) : null}

          {/* 자동화 현황 */}
          <section className="mt-8">
            <div className="mb-3 flex items-end justify-between">
              <h2 className="text-base font-semibold text-slate-900">자동화 현황</h2>
              <p className="text-xs text-slate-400">상태가 나쁜 순서로 표시됩니다.</p>
            </div>

            <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
              <table className="w-full min-w-[880px] text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-left text-xs text-slate-500">
                    <th className="px-4 py-2.5 font-medium">고객</th>
                    <th className="px-4 py-2.5 font-medium">자동화</th>
                    <th className="px-4 py-2.5 font-medium">주기</th>
                    <th className="px-4 py-2.5 font-medium">상태</th>
                    <th className="px-4 py-2.5 font-medium">최근 실행</th>
                    <th className="px-4 py-2.5 text-right font-medium">건수</th>
                    <th className="px-4 py-2.5 text-right font-medium">소요</th>
                    <th className="px-4 py-2.5 font-medium">핑 URL</th>
                  </tr>
                </thead>
                <tbody>
                  {overview.views.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="px-4 py-10 text-center text-sm text-slate-400">
                        아직 등록된 자동화가 없습니다. 아래에서 고객과 자동화를 등록하세요.
                      </td>
                    </tr>
                  ) : (
                    overview.views.map(({ automation, client, lastRun, health }) => {
                      const pingUrl = `${baseUrl}/api/ping/${automation.ping_token}`;
                      return (
                        <tr key={automation.id} className="border-b border-slate-100 last:border-0">
                          <td className="px-4 py-3 whitespace-nowrap font-medium text-slate-800">{client.name}</td>
                          <td className="px-4 py-3 text-slate-800">{automation.name}</td>
                          <td className="px-4 py-3 whitespace-nowrap text-xs text-slate-500">
                            {scheduleLabel(automation.schedule_cron)}
                            <span className="ml-1 text-slate-300">· 유예 {automation.grace_min}분</span>
                          </td>
                          <td className="px-4 py-3">
                            <StatusBadge state={health.state} />
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap font-mono text-xs text-slate-500">
                            {lastRun ? formatKstShort(lastRun.finished_at) : "기록 없음"}
                          </td>
                          <td className="px-4 py-3 text-right text-xs text-slate-600">
                            {lastRun?.items ?? "—"}
                          </td>
                          <td className="px-4 py-3 text-right font-mono text-xs text-slate-500">
                            {formatDuration(lastRun?.duration_ms ?? null)}
                          </td>
                          <td className="px-4 py-3">
                            <div className="flex items-center gap-1.5">
                              <code className="max-w-[150px] truncate rounded bg-slate-100 px-1.5 py-0.5 text-[11px] text-slate-600">
                                /api/ping/{automation.ping_token.slice(0, 6)}…
                              </code>
                              <CopyButton value={pingUrl} />
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </section>

          {/* 최근 실행 */}
          <section className="mt-8">
            <h2 className="mb-3 text-base font-semibold text-slate-900">최근 실행 로그</h2>
            <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
              <table className="w-full min-w-[720px] text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-left text-xs text-slate-500">
                    <th className="px-4 py-2.5 font-medium">시각</th>
                    <th className="px-4 py-2.5 font-medium">고객</th>
                    <th className="px-4 py-2.5 font-medium">자동화</th>
                    <th className="px-4 py-2.5 font-medium">결과</th>
                    <th className="px-4 py-2.5 text-right font-medium">건수</th>
                    <th className="px-4 py-2.5 text-right font-medium">소요</th>
                  </tr>
                </thead>
                <tbody>
                  {overview.recentRuns.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-10 text-center text-sm text-slate-400">
                        실행 기록이 없습니다. 핑 URL로 한 번 호출해 보세요.
                      </td>
                    </tr>
                  ) : (
                    overview.recentRuns.map(({ run, automationName, clientName }) => (
                      <tr key={run.id} className="border-b border-slate-100 last:border-0">
                        <td className="px-4 py-2.5 whitespace-nowrap font-mono text-xs text-slate-500">
                          {formatKstShort(run.finished_at)}
                        </td>
                        <td className="px-4 py-2.5 whitespace-nowrap text-slate-700">{clientName}</td>
                        <td className="px-4 py-2.5 text-slate-700">{automationName}</td>
                        <td className="px-4 py-2.5">
                          <span
                            className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${
                              run.status === "success"
                                ? "bg-emerald-50 text-emerald-700"
                                : "bg-rose-50 text-rose-700"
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

          {/* 등록 */}
          <section className="mt-10">
            <h2 className="mb-3 text-base font-semibold text-slate-900">고객 · 자동화 등록</h2>
            <OnboardingForms clients={overview.clients.map((client) => ({ id: client.id, name: client.name }))} />
          </section>

          {/* 고객 목록 */}
          <section className="mt-10">
            <h2 className="mb-3 text-base font-semibold text-slate-900">고객 목록 · 포털 / 리포트</h2>
            <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
              <table className="w-full min-w-[760px] text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-left text-xs text-slate-500">
                    <th className="px-4 py-2.5 font-medium">고객</th>
                    <th className="px-4 py-2.5 font-medium">요금제</th>
                    <th className="px-4 py-2.5 text-right font-medium">월 요금</th>
                    <th className="px-4 py-2.5 text-right font-medium">자동화</th>
                    <th className="px-4 py-2.5 font-medium">최근 리포트</th>
                    <th className="px-4 py-2.5 font-medium">링크</th>
                  </tr>
                </thead>
                <tbody>
                  {overview.clients.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-10 text-center text-sm text-slate-400">
                        등록된 고객이 없습니다.
                      </td>
                    </tr>
                  ) : (
                    overview.clients.map((client) => {
                      const automationCount = overview!.automations.filter(
                        (automation) => automation.client_id === client.id,
                      ).length;
                      return (
                        <tr key={client.id} className="border-b border-slate-100 last:border-0">
                          <td className="px-4 py-3 whitespace-nowrap font-medium text-slate-800">{client.name}</td>
                          <td className="px-4 py-3 text-slate-600">
                            {client.plan === "pro" ? "프로" : "오토파일럿"}
                          </td>
                          <td className="px-4 py-3 text-right text-slate-600">
                            {client.monthly_fee.toLocaleString("ko-KR")}원
                          </td>
                          <td className="px-4 py-3 text-right text-slate-600">{automationCount}개</td>
                          <td className="px-4 py-3">
                            <a
                              className="text-xs text-slate-600 underline decoration-slate-300 underline-offset-2 hover:text-slate-900"
                              href={`/api/reports/${client.id}/${previousMonth(month)}`}
                              target="_blank"
                              rel="noreferrer"
                            >
                              {monthLabel(previousMonth(month))}
                            </a>
                          </td>
                          <td className="px-4 py-3">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <a
                                className="rounded-md border border-slate-300 px-2 py-1 text-xs text-slate-700 hover:bg-slate-100"
                                href={`/portal/${client.id}`}
                                target="_blank"
                                rel="noreferrer"
                              >
                                포털
                              </a>
                              <a
                                className="rounded-md border border-slate-300 px-2 py-1 text-xs text-slate-700 hover:bg-slate-100"
                                href={`/api/reports/${client.id}/${month}`}
                                target="_blank"
                                rel="noreferrer"
                              >
                                이번 달 리포트
                              </a>
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </section>

          {/* n8n 연결 가이드 */}
          <section className="mt-10 rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
            <h2 className="text-base font-semibold text-slate-900">n8n 연결 3단계</h2>
            <ol className="mt-4 space-y-4 text-sm text-slate-600">
              <li>
                <span className="font-semibold text-slate-900">1. 워크플로우 마지막에 HTTP Request 노드 추가</span>
                <p className="mt-1 text-xs text-slate-500">
                  Method <code className="rounded bg-slate-100 px-1">POST</code> · 위 표에서 복사한 핑 URL을 붙입니다.
                </p>
              </li>
              <li>
                <span className="font-semibold text-slate-900">2. Body(JSON)에 실행 결과를 넣기</span>
                <pre className="mt-2 overflow-x-auto rounded-lg bg-slate-900 p-3 text-xs leading-relaxed text-slate-100">{`{
  "status": "success",
  "items": 12,
  "duration_ms": 1840
}`}</pre>
                <div className="mt-2">
                  <CopyButton
                    value={JSON.stringify({ status: "success", items: 12, duration_ms: 1840 }, null, 2)}
                    label="노드 JSON 복사"
                  />
                </div>
                <p className="mt-2 text-xs text-slate-500">
                  실행이 실패했을 때는 같은 URL로 <code className="rounded bg-slate-100 px-1">{`{"status":"error","message":"..."}`}</code> 를
                  보내도록 Error Workflow(또는 IF 노드의 실패 분기)를 붙입니다.
                </p>
                <div className="mt-2">
                  <CopyButton
                    value={JSON.stringify({ status: "error", message: "실행 실패" }, null, 2)}
                    label="실패용 JSON 복사"
                  />
                </div>
              </li>
              <li>
                <span className="font-semibold text-slate-900">3. 테스트</span>
                <p className="mt-1 text-xs text-slate-500">아래 명령을 터미널에서 실행하면 이 화면 로그에 1건이 찍힙니다.</p>
                <pre className="mt-2 overflow-x-auto rounded-lg bg-slate-900 p-3 text-xs leading-relaxed text-slate-100">{`curl -X POST "${baseUrl}/api/ping/<ping_token>" \\
  -H "content-type: application/json" \\
  -d '{"status":"success","items":12,"duration_ms":1840}'`}</pre>
              </li>
            </ol>

            <div className="mt-5 border-t border-slate-100 pt-4">
              <p className="text-xs font-semibold text-slate-700">감시 cron 수동 실행</p>
              <pre className="mt-2 overflow-x-auto rounded-lg bg-slate-900 p-3 text-xs leading-relaxed text-slate-100">{`curl -H "Authorization: Bearer $CRON_SECRET" \\
  "${baseUrl}/api/cron/check-heartbeats"`}</pre>
              <p className="mt-2 text-xs text-slate-400">
                Vercel Hobby 플랜은 cron이 하루 1회만 허용됩니다. 5분 감시가 필요하면 Pro 로 올리거나 외부 cron
                서비스에서 이 URL을 5분마다 호출하세요(README 참고).
              </p>
            </div>
          </section>
        </>
      ) : null}
    </main>
  );
}
