import { NextResponse } from "next/server";
import { ADMIN_COOKIE, adminCookieValue, checkPassword } from "@/lib/auth";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(request: Request) {
  let password = "";

  const contentType = request.headers.get("content-type") ?? "";
  if (contentType.includes("application/json")) {
    try {
      const body = (await request.json()) as { password?: string };
      password = body.password ?? "";
    } catch {
      password = "";
    }
  } else {
    const form = await request.formData();
    password = String(form.get("password") ?? "");
  }

  if (!process.env.ADMIN_PASSWORD) {
    return NextResponse.json(
      { ok: false, error: "ADMIN_PASSWORD 환경변수가 설정되지 않았습니다." },
      { status: 500 },
    );
  }

  if (!checkPassword(password)) {
    return NextResponse.json({ ok: false, error: "비밀번호가 올바르지 않습니다." }, { status: 401 });
  }

  const value = adminCookieValue();
  const response = NextResponse.json({ ok: true });
  if (value) {
    response.cookies.set(ADMIN_COOKIE, value, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 60 * 60 * 24 * 30,
    });
  }
  return response;
}
