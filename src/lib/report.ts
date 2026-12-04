import { formatKstDate, formatKstDateTime, formatWon, monthLabel } from "./format";

export type ReportAutomation = {
  name: string;
  schedule: string;
  runs: number;
  items: number;
  failures: number;
  avgDurationMs: number | null;
};

export type ReportIncident = {
  at: string;
  closedAt: string | null;
  type: string;
  message: string | null;
  automationName: string;
};

export type ReportData = {
  clientName: string;
  month: string;
  monthlyFee: number;
  generatedAt: Date;
  totals: {
    runs: number;
    success: number;
    failures: number;
    items: number;
    avgDurationMs: number | null;
  };
  automations: ReportAutomation[];
  incidents: ReportIncident[];
  savings: {
    minutes: number;
    hours: number;
    won: number;
    ratio: number | null;
  };
};

const HOURLY_RATE = 20_000;
const INCIDENT_TYPE_LABEL: Record<string, string> = {
  error: "실행 실패",
  missed_run: "실행 지연(미수신)",
  empty_run: "빈 실행",
  low_items: "처리 건수 부족",
};

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function proposalText(data: ReportData): string {
  const emptyRuns = data.incidents.filter((i) => i.type === "empty_run" || i.type === "low_items").length;

  if (data.totals.runs === 0) {
    return "이번 달 실행 기록이 없습니다. 스케줄과 핑 설정을 먼저 점검하고, 실행이 시작되면 다음 달 리포트에 숫자가 쌓입니다.";
  }
  if (emptyRuns > 0) {
    return `이번 달 <b>빈 실행·건수 부족</b>이 ${emptyRuns}회 있었습니다. 입력 원본(시트·API)이 비는 시간대가 있는지 확인하고, 실패 시 자동 재시도 2회를 붙이는 것을 제안합니다. 운영 범위 안에서 1회 적용해 드립니다.`;
  }
  if (data.totals.failures > 0) {
    return `이번 달 실패 <b>${data.totals.failures}회</b>가 있었습니다. 모두 알림 후 복구되었지만, 같은 원인이 반복되면 재시도·예외 처리를 추가하는 편이 좋습니다. 다음 달 첫 주에 원인 1건을 정리해 드리겠습니다.`;
  }
  return `이번 달 <b>${data.totals.items.toLocaleString("ko-KR")}건</b>을 자동 처리했습니다. 여기에 반복 업무 1건을 더 붙이면 같은 방식으로 시간이 줄어듭니다. 다음 자동화 후보 1개를 다음 통화에서 정리해 드리겠습니다.`;
}

export function buildReportHtml(data: ReportData, options: { printable?: boolean } = {}): string {
  const printable = options.printable !== false;
  const title = `${monthLabel(data.month)} 자동화 운영 리포트`;
  const generated = formatKstDate(data.generatedAt);

  const rows = data.automations
    .map(
      (automation) => `<tr>
        <td>${escapeHtml(automation.name)}</td>
        <td>${escapeHtml(automation.schedule)}</td>
        <td class="num">${automation.runs.toLocaleString("ko-KR")}</td>
        <td class="num">${automation.items.toLocaleString("ko-KR")}</td>
        <td class="num">${automation.failures}</td>
        <td>${automation.failures === 0 ? "정상" : "확인 필요"}</td>
      </tr>`,
    )
    .join("");

  const incidentItems =
    data.incidents.length === 0
      ? `<div class="incident"><div class="dot ok"></div><div class="when">—</div><div class="what">이번 달 인시던트가 없습니다.</div></div>`
      : data.incidents
          .slice(0, 8)
          .map((incident) => {
            const label = INCIDENT_TYPE_LABEL[incident.type] ?? incident.type;
            const closed = incident.closedAt ? ` · ${formatKstDateTime(incident.closedAt)} 복구` : "";
            return `<div class="incident">
              <div class="dot ${incident.closedAt ? "ok" : "bad"}"></div>
              <div class="when">${escapeHtml(formatKstDateTime(incident.at))}</div>
              <div class="what"><b>${escapeHtml(incident.automationName)} · ${escapeHtml(label)}.</b> ${escapeHtml(
                incident.message ?? "",
              )}${escapeHtml(closed)}</div>
            </div>`;
          })
          .join("");

  const ratioText =
    data.savings.ratio === null ? "" : `운영비 ${formatWon(data.monthlyFee)} 대비 ${data.savings.ratio.toFixed(1)}배`;

  return `<!DOCTYPE html>
<html lang="ko">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(title)}</title>
<style>
  :root{
    --ink:#101418; --sub:#5b6570; --line:#e3e7ec; --bg:#f4f6f9;
    --accent:#0b6b57; --accent-soft:#e6f3ef; --warn:#b45309; --warn-soft:#fdf4e7;
  }
  *{box-sizing:border-box}
  body{margin:0; background:var(--bg); color:var(--ink);
    font-family:-apple-system,BlinkMacSystemFont,"Apple SD Gothic Neo","Malgun Gothic","Noto Sans KR",sans-serif;
    -webkit-print-color-adjust:exact; print-color-adjust:exact}
  .page{width:210mm; min-height:297mm; margin:12mm auto; background:#fff; padding:16mm 16mm 14mm;
    box-shadow:0 2px 16px rgba(0,0,0,.08)}
  header{border-bottom:2px solid var(--ink); padding-bottom:8mm; margin-bottom:8mm}
  .brand{font-size:9pt; letter-spacing:.14em; color:var(--sub); text-transform:uppercase}
  h1{font-size:22pt; margin:3mm 0 2mm; letter-spacing:-.02em}
  .meta{font-size:9.5pt; color:var(--sub)}
  .meta b{color:var(--ink); font-weight:600}
  h2{font-size:11pt; margin:9mm 0 3mm; letter-spacing:.02em}
  h2 span{color:var(--sub); font-weight:400; font-size:9pt; margin-left:6px}
  .kpis{display:grid; grid-template-columns:repeat(4,1fr); gap:3mm}
  .kpi{border:1px solid var(--line); border-radius:2mm; padding:4mm}
  .kpi .label{font-size:8.5pt; color:var(--sub)}
  .kpi .value{font-size:17pt; font-weight:700; margin-top:1.5mm; letter-spacing:-.02em}
  .kpi .unit{font-size:9pt; font-weight:400; color:var(--sub); margin-left:1mm}
  .hero{margin-top:5mm; background:var(--accent-soft); border-left:3mm solid var(--accent);
    padding:5mm; border-radius:1mm; display:flex; justify-content:space-between; align-items:center; gap:6mm}
  .hero .t{font-size:9.5pt; color:var(--sub)}
  .hero .big{font-size:20pt; font-weight:700; letter-spacing:-.02em}
  .hero .big small{font-size:10pt; font-weight:500; color:var(--sub)}
  .hero .right{text-align:right; font-size:9pt; color:var(--sub); line-height:1.6}
  table{width:100%; border-collapse:collapse; font-size:9.5pt}
  th,td{padding:2.4mm 2mm; border-bottom:1px solid var(--line); text-align:left; vertical-align:top}
  th{color:var(--sub); font-weight:500; font-size:8.5pt}
  tr:last-child td{border-bottom:none}
  .num{text-align:right; font-variant-numeric:tabular-nums}
  .incident{display:flex; gap:4mm; align-items:flex-start; padding:3mm 0; border-bottom:1px solid var(--line)}
  .incident:last-child{border-bottom:none}
  .dot{width:2.4mm; height:2.4mm; border-radius:50%; margin-top:1.6mm; flex:0 0 auto}
  .dot.ok{background:var(--accent)} .dot.bad{background:var(--warn)}
  .incident .when{font-size:8.5pt; color:var(--sub); width:30mm; flex:0 0 auto}
  .incident .what{font-size:9.5pt; line-height:1.55}
  .incident .what b{font-weight:600}
  .next{background:var(--warn-soft); border:1px solid #f0d9b5; border-radius:2mm; padding:5mm; font-size:10pt; line-height:1.65}
  .next .k{font-size:8.5pt; color:var(--warn); letter-spacing:.08em; margin-bottom:2mm}
  footer{margin-top:10mm; padding-top:5mm; border-top:1px solid var(--line); font-size:8pt; color:var(--sub); line-height:1.7}
  .toolbar{width:210mm; margin:8mm auto 0; display:flex; justify-content:flex-end; gap:2mm}
  .toolbar button{border:1px solid #cfd6de; background:#fff; color:var(--ink); padding:2.5mm 5mm;
    border-radius:2mm; font-size:10pt; cursor:pointer}
  @media print{
    body{background:#fff}
    .page{margin:0; box-shadow:none; width:auto; min-height:auto; padding:14mm}
    .toolbar{display:none}
    @page{size:A4; margin:0}
  }
</style>
</head>
<body>
${printable ? `<div class="toolbar"><button type="button" onclick="window.print()">인쇄 / PDF로 저장</button></div>` : ""}
<div class="page">
  <header>
    <div class="brand">Automation Operations Report</div>
    <h1>${escapeHtml(title)}</h1>
    <div class="meta"><b>${escapeHtml(data.clientName)}</b> · 발행 ${escapeHtml(generated)} · 월 운영비 ${escapeHtml(
      formatWon(data.monthlyFee),
    )}</div>
  </header>

  <h2>이번 달 숫자 <span>실행 로그 기준, ${escapeHtml(data.month)}</span></h2>
  <div class="kpis">
    <div class="kpi"><div class="label">총 실행</div><div class="value">${data.totals.runs.toLocaleString("ko-KR")}<span class="unit">회</span></div></div>
    <div class="kpi"><div class="label">성공</div><div class="value">${data.totals.success.toLocaleString("ko-KR")}<span class="unit">회</span></div></div>
    <div class="kpi"><div class="label">실패</div><div class="value">${data.totals.failures.toLocaleString("ko-KR")}<span class="unit">회</span></div></div>
    <div class="kpi"><div class="label">평균 소요</div><div class="value">${
      data.totals.avgDurationMs === null ? "—" : (data.totals.avgDurationMs / 1000).toFixed(1)
    }<span class="unit">${data.totals.avgDurationMs === null ? "" : "초"}</span></div></div>
  </div>

  <table style="margin-top:5mm">
    <thead>
      <tr><th>자동화</th><th>실행 주기</th><th class="num">실행</th><th class="num">처리 건수</th><th class="num">실패</th><th>상태</th></tr>
    </thead>
    <tbody>
      ${rows || `<tr><td colspan="6">등록된 자동화가 없습니다.</td></tr>`}
    </tbody>
  </table>

  <h2>아낀 시간</h2>
  <div class="hero">
    <div>
      <div class="t">자동 처리 ${data.totals.items.toLocaleString("ko-KR")}건 기준</div>
      <div class="big">월 ${data.savings.hours.toFixed(1)}시간 <small>절약</small></div>
    </div>
    <div class="right">
      시급 ${escapeHtml(formatWon(HOURLY_RATE))} 기준<br>
      <b style="color:#101418">${escapeHtml(formatWon(data.savings.won))}</b> 상당<br>
      ${escapeHtml(ratioText)}
    </div>
  </div>

  <h2>있었던 일 <span>알림 → 복구까지</span></h2>
  ${incidentItems}

  <h2>다음 달 제안 1개</h2>
  <div class="next">
    <div class="k">PROPOSAL</div>
    ${proposalText(data)}
  </div>

  <footer>
    <div>본 리포트의 수치는 자동화 실행 로그에서 집계한 값입니다. 100% 무중단을 보장하지 않으며, 장애는 영업일 1일 내 착수합니다.</div>
    <div>문의: 담당자 이메일 · 텔레그램</div>
  </footer>
</div>
</body>
</html>`;
}
