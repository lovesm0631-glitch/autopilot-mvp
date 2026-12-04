import { formatKstDateTime } from "./format";

export type NotifyTarget = {
  name: string;
  telegram_chat_id: string | null;
  email: string | null;
};

export type NotifyEvent = {
  client: NotifyTarget;
  automationName: string;
  kind: "open" | "recovery";
  /** "실행 실패", "실행 지연(미수신)", "처리 건수 부족", "복구" 등 */
  headline: string;
  detail?: string | null;
  at?: Date;
};

export type NotifyResult = {
  telegram: boolean;
  email: boolean;
};

async function sendTelegram(chatId: string | null, text: string): Promise<boolean> {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token || !chatId) return false;

  try {
    const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ chat_id: chatId, text, disable_web_page_preview: true }),
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) {
      console.error("telegram sendMessage failed", res.status, (await res.text()).slice(0, 300));
    }
    return res.ok;
  } catch (error) {
    console.error("telegram sendMessage error", error);
    return false;
  }
}

async function sendEmail(to: string | null, subject: string, text: string): Promise<boolean> {
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.ALERT_EMAIL_FROM;
  if (!apiKey || !from || !to) return false;

  const html = `<div style="font-family:-apple-system,'Apple SD Gothic Neo','Malgun Gothic',sans-serif;font-size:14px;line-height:1.7;color:#101418">
  <pre style="white-space:pre-wrap;font-family:inherit;margin:0">${escapeHtml(text)}</pre>
</div>`;

  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        authorization: `Bearer ${apiKey}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({ from, to: [to], subject, html }),
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) {
      console.error("resend failed", res.status, (await res.text()).slice(0, 300));
    }
    return res.ok;
  } catch (error) {
    console.error("resend error", error);
    return false;
  }
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function buildAlertText(event: NotifyEvent): string {
  const at = event.at ?? new Date();
  const icon = event.kind === "recovery" ? "✅" : "🚨";
  const lines = [
    `${icon} [오토파일럿] ${event.headline}`,
    `고객: ${event.client.name}`,
    `자동화: ${event.automationName}`,
    `시각: ${formatKstDateTime(at)} KST`,
  ];
  if (event.detail) lines.push(`내용: ${event.detail}`);
  return lines.join("\n");
}

/**
 * 텔레그램 + 이메일로 알림을 보냅니다.
 * 환경변수가 없거나 발송이 실패해도 예외를 던지지 않습니다(핑 수신은 계속 성공 처리).
 */
export async function notifyEvent(event: NotifyEvent): Promise<NotifyResult> {
  const text = buildAlertText(event);
  const subject =
    event.kind === "recovery"
      ? `[오토파일럿] 복구 · ${event.client.name} · ${event.automationName}`
      : `[오토파일럿] ${event.headline} · ${event.client.name} · ${event.automationName}`;

  const [telegram, email] = await Promise.all([
    sendTelegram(event.client.telegram_chat_id, text),
    sendEmail(event.client.email, subject, text),
  ]);

  return { telegram, email };
}
