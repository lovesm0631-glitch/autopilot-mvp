"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import CopyButton from "./CopyButton";

type ClientOption = { id: string; name: string };

const inputClass =
  "w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-slate-900 focus:ring-2 focus:ring-slate-900/10";

const labelClass = "mb-1.5 block text-xs font-medium text-slate-600";

export default function OnboardingForms({ clients }: { clients: ClientOption[] }) {
  const router = useRouter();

  const [clientMessage, setClientMessage] = useState<string | null>(null);
  const [clientError, setClientError] = useState<string | null>(null);
  const [clientLoading, setClientLoading] = useState(false);

  const [automationMessage, setAutomationMessage] = useState<string | null>(null);
  const [automationError, setAutomationError] = useState<string | null>(null);
  const [automationLoading, setAutomationLoading] = useState(false);
  const [pingUrl, setPingUrl] = useState<string | null>(null);

  async function handleClientSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const formData = new FormData(form);

    setClientLoading(true);
    setClientError(null);
    setClientMessage(null);

    try {
      const res = await fetch("/api/clients", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          name: String(formData.get("name") ?? ""),
          plan: String(formData.get("plan") ?? "autopilot"),
          monthly_fee: String(formData.get("monthly_fee") ?? "49000"),
          telegram_chat_id: String(formData.get("telegram_chat_id") ?? ""),
          email: String(formData.get("email") ?? ""),
        }),
      });
      const data = (await res.json()) as { ok: boolean; error?: string };

      if (!res.ok || !data.ok) {
        setClientError(data.error ?? "고객 등록에 실패했습니다.");
        return;
      }

      setClientMessage("고객을 등록했습니다. 이제 아래에서 자동화를 추가하세요.");
      form.reset();
      router.refresh();
    } catch {
      setClientError("네트워크 오류가 발생했습니다.");
    } finally {
      setClientLoading(false);
    }
  }

  async function handleAutomationSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const formData = new FormData(form);

    setAutomationLoading(true);
    setAutomationError(null);
    setAutomationMessage(null);
    setPingUrl(null);

    try {
      const res = await fetch("/api/automations", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          client_id: String(formData.get("client_id") ?? ""),
          name: String(formData.get("name") ?? ""),
          schedule_cron: String(formData.get("schedule_cron") ?? ""),
          grace_min: String(formData.get("grace_min") ?? "10"),
          expected_min_items: String(formData.get("expected_min_items") ?? ""),
          saved_minutes_per_run: String(formData.get("saved_minutes_per_run") ?? "0"),
        }),
      });
      const data = (await res.json()) as { ok: boolean; error?: string; ping_url?: string };

      if (!res.ok || !data.ok) {
        setAutomationError(data.error ?? "자동화 등록에 실패했습니다.");
        return;
      }

      setAutomationMessage("자동화를 등록했습니다. 아래 핑 URL을 n8n HTTP Request 노드에 붙이세요.");
      setPingUrl(data.ping_url ?? null);
      form.reset();
      router.refresh();
    } catch {
      setAutomationError("네트워크 오류가 발생했습니다.");
    } finally {
      setAutomationLoading(false);
    }
  }

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      {/* 고객 등록 */}
      <form
        onSubmit={handleClientSubmit}
        className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
      >
        <h3 className="text-sm font-semibold text-slate-900">1. 고객 등록</h3>
        <p className="mt-1 mb-4 text-xs text-slate-500">
          알림을 받을 텔레그램 chat_id 또는 이메일을 넣어 두세요.
        </p>

        <div className="space-y-3">
          <label className="block">
            <span className={labelClass}>고객 이름 *</span>
            <input name="name" required placeholder="○○스토어" className={inputClass} />
          </label>

          <div className="grid grid-cols-2 gap-3">
            <label className="block">
              <span className={labelClass}>요금제</span>
              <select name="plan" defaultValue="autopilot" className={inputClass}>
                <option value="autopilot">오토파일럿</option>
                <option value="pro">프로</option>
              </select>
            </label>
            <label className="block">
              <span className={labelClass}>월 요금(원)</span>
              <input name="monthly_fee" type="number" min="0" step="1000" defaultValue="49000" className={inputClass} />
            </label>
          </div>

          <label className="block">
            <span className={labelClass}>텔레그램 chat_id</span>
            <input name="telegram_chat_id" placeholder="123456789" className={inputClass} />
          </label>

          <label className="block">
            <span className={labelClass}>알림 이메일</span>
            <input name="email" type="email" placeholder="owner@example.com" className={inputClass} />
          </label>
        </div>

        {clientError ? (
          <p className="mt-3 rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-700">{clientError}</p>
        ) : null}
        {clientMessage ? (
          <p className="mt-3 rounded-lg bg-emerald-50 px-3 py-2 text-xs text-emerald-700">{clientMessage}</p>
        ) : null}

        <button
          type="submit"
          disabled={clientLoading}
          className="mt-4 w-full rounded-lg bg-slate-900 px-3 py-2 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
        >
          {clientLoading ? "등록 중…" : "고객 등록"}
        </button>
      </form>

      {/* 자동화 등록 */}
      <form
        onSubmit={handleAutomationSubmit}
        className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
      >
        <h3 className="text-sm font-semibold text-slate-900">2. 자동화 등록</h3>
        <p className="mt-1 mb-4 text-xs text-slate-500">
          등록하면 n8n에 붙일 핑 URL이 발급됩니다.
        </p>

        {clients.length === 0 ? (
          <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-700">
            먼저 고객을 등록하세요.
          </p>
        ) : null}

        <div className="space-y-3">
          <label className="block">
            <span className={labelClass}>고객 *</span>
            <select name="client_id" required defaultValue={clients[0]?.id ?? ""} className={inputClass}>
              {clients.map((client) => (
                <option key={client.id} value={client.id}>
                  {client.name}
                </option>
              ))}
            </select>
          </label>

          <label className="block">
            <span className={labelClass}>자동화 이름 *</span>
            <input name="name" required placeholder="새 주문 → 시트 기록 → 알림" className={inputClass} />
          </label>

          <div className="grid grid-cols-2 gap-3">
            <label className="block">
              <span className={labelClass}>실행 주기 (cron) *</span>
              <input
                name="schedule_cron"
                required
                defaultValue="*/10 * * * *"
                placeholder="*/10 * * * *"
                className={`${inputClass} font-mono`}
              />
            </label>
            <label className="block">
              <span className={labelClass}>유예 시간(분)</span>
              <input name="grace_min" type="number" min="0" max="1440" defaultValue="10" className={inputClass} />
            </label>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <label className="block">
              <span className={labelClass}>최소 처리 건수</span>
              <input name="expected_min_items" type="number" min="0" placeholder="비우면 미검사" className={inputClass} />
            </label>
            <label className="block">
              <span className={labelClass}>실행당 절약(분)</span>
              <input
                name="saved_minutes_per_run"
                type="number"
                min="0"
                step="0.5"
                defaultValue="3"
                className={inputClass}
              />
            </label>
          </div>
        </div>

        {automationError ? (
          <p className="mt-3 rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-700">{automationError}</p>
        ) : null}
        {automationMessage ? (
          <p className="mt-3 rounded-lg bg-emerald-50 px-3 py-2 text-xs text-emerald-700">{automationMessage}</p>
        ) : null}

        {pingUrl ? (
          <div className="mt-3 flex items-center gap-2 rounded-lg bg-slate-900 px-3 py-2">
            <code className="min-w-0 flex-1 truncate text-xs text-emerald-300">{pingUrl}</code>
            <CopyButton
              value={pingUrl}
              label="핑 URL 복사"
              className="shrink-0 rounded-md bg-white/10 px-2.5 py-1 text-xs font-medium text-white hover:bg-white/20"
            />
          </div>
        ) : null}

        <button
          type="submit"
          disabled={automationLoading || clients.length === 0}
          className="mt-4 w-full rounded-lg bg-slate-900 px-3 py-2 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
        >
          {automationLoading ? "등록 중…" : "자동화 등록"}
        </button>
      </form>
    </div>
  );
}
