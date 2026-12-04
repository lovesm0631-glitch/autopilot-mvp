import { headers } from "next/headers";

/** 포털·핑 URL 에 쓸 공개 주소. APP_BASE_URL 이 없으면 요청 헤더에서 유추합니다. */
export async function getBaseUrl(): Promise<string> {
  const configured = process.env.APP_BASE_URL?.replace(/\/$/, "");
  if (configured) return configured;

  const headerStore = await headers();
  const host = headerStore.get("x-forwarded-host") ?? headerStore.get("host");
  const proto = headerStore.get("x-forwarded-proto") ?? "http";
  return host ? `${proto}://${host}` : "";
}
