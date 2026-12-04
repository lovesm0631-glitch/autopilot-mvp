import { createHash, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";

export const ADMIN_COOKIE = "autopilot_admin";

function sha256(value: string): string {
  return createHash("sha256").update(value, "utf8").digest("hex");
}

function safeEqual(a: string, b: string): boolean {
  const ha = Buffer.from(sha256(a), "hex");
  const hb = Buffer.from(sha256(b), "hex");
  return ha.length === hb.length && timingSafeEqual(ha, hb);
}

/** 쿠키에 저장할 값 = ADMIN_PASSWORD 의 sha256 (비밀번호 원문은 저장하지 않음) */
export function adminCookieValue(): string | null {
  const password = process.env.ADMIN_PASSWORD;
  if (!password) return null;
  return sha256(password);
}

export function checkPassword(input: string): boolean {
  const password = process.env.ADMIN_PASSWORD;
  if (!password) return false;
  return safeEqual(input, password);
}

function parseCookie(header: string, name: string): string | null {
  for (const pair of header.split(";")) {
    const idx = pair.indexOf("=");
    if (idx === -1) continue;
    if (pair.slice(0, idx).trim() !== name) continue;
    return decodeURIComponent(pair.slice(idx + 1).trim());
  }
  return null;
}

/** API 라우트용: x-admin-password 헤더 또는 로그인 쿠키 */
export function isAdminRequest(request: Request): boolean {
  const expected = adminCookieValue();
  if (!expected) return false;

  const header = request.headers.get("x-admin-password");
  if (header && checkPassword(header)) return true;

  const cookie = parseCookie(request.headers.get("cookie") ?? "", ADMIN_COOKIE);
  return !!cookie && safeEqual(cookie, expected);
}

/** 서버 컴포넌트용: 로그인 세션 확인 */
export async function isAdminSession(): Promise<boolean> {
  const expected = adminCookieValue();
  if (!expected) return false;
  const store = await cookies();
  const value = store.get(ADMIN_COOKIE)?.value;
  return !!value && safeEqual(value, expected);
}

/** cron 라우트용: Vercel Cron 의 Bearer 또는 ?secret= */
export function isCronRequest(request: Request): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;

  const auth = request.headers.get("authorization");
  if (auth && auth.toLowerCase().startsWith("bearer ")) {
    if (safeEqual(auth.slice(7).trim(), secret)) return true;
  }

  const url = new URL(request.url);
  const query = url.searchParams.get("secret");
  return !!query && safeEqual(query, secret);
}
