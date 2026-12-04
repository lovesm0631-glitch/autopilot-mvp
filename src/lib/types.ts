export type ClientStatus = "active" | "paused" | "churned";
export type Plan = "autopilot" | "pro";
export type RunStatus = "success" | "error";
export type IncidentType = "error" | "empty_run" | "low_items" | "missed_run";

export type ClientRow = {
  id: string;
  name: string;
  plan: Plan;
  monthly_fee: number;
  telegram_chat_id: string | null;
  email: string | null;
  started_at: string;
  status: ClientStatus;
  created_at: string;
};

export type AutomationRow = {
  id: string;
  client_id: string;
  name: string;
  schedule_cron: string;
  grace_min: number;
  expected_min_items: number | null;
  ping_token: string;
  saved_minutes_per_run: number;
  active: boolean;
  created_at: string;
};

export type RunRow = {
  id: number;
  automation_id: string;
  status: RunStatus;
  items: number | null;
  duration_ms: number | null;
  started_at: string | null;
  finished_at: string;
  payload: unknown;
  created_at: string;
};

/** automation_latest_runs 뷰: 자동화별 가장 최근 실행 1건 */
export type LatestRun = Pick<
  RunRow,
  "automation_id" | "status" | "items" | "duration_ms" | "finished_at"
>;

export type IncidentRow = {
  id: number;
  automation_id: string;
  client_id: string;
  type: IncidentType;
  message: string | null;
  opened_at: string;
  closed_at: string | null;
  notified_at: string | null;
};

export type ReportRow = {
  id: number;
  client_id: string;
  month: string;
  pdf_url: string | null;
  sent_at: string | null;
  open_count: number;
};

export type InvoiceRow = {
  id: number;
  client_id: string;
  month: string;
  amount: number;
  paid_at: string | null;
  note: string | null;
};
