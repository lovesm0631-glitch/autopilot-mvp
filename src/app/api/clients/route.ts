import { NextResponse } from "next/server";
import { isAdminRequest } from "@/lib/auth";
import { getSupabase } from "@/lib/supabase";
import type { ClientRow } from "@/lib/types";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** GET /api/clients — 관리자: 고객 목록 */
export async function GET(request: Request) {
  if (!isAdminRequest(request)) {
    return NextResponse.json({ ok: false, error: "unauthorized" }, { status: 401 });
  }

  const supabase = getSupabase();
  const { data, error } = await supabase
    .from("clients")
    .select("*")
    .order("created_at", { ascending: false })
    .returns<ClientRow[]>();

  if (error) {
    return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
  }

  return NextResponse.json({ ok: true, clients: data ?? [] });
}

/** POST /api/clients — 관리자: 고객 등록 */
export async function POST(request: Request) {
  if (!isAdminRequest(request)) {
    return NextResponse.json({ ok: false, error: "unauthorized" }, { status: 401 });
  }

  let body: {
    name?: string;
    plan?: string;
    monthly_fee?: number | string;
    telegram_chat_id?: string;
    email?: string;
  };

  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ ok: false, error: "JSON 본문을 해석할 수 없습니다." }, { status: 400 });
  }

  const name = (body.name ?? "").trim();
  if (!name) {
    return NextResponse.json({ ok: false, error: "고객 이름(name)은 필수입니다." }, { status: 400 });
  }

  const plan = body.plan === "pro" ? "pro" : "autopilot";
  const monthlyFeeRaw = body.monthly_fee === undefined || body.monthly_fee === "" ? 49000 : Number(body.monthly_fee);
  const monthlyFee = Number.isFinite(monthlyFeeRaw) ? Math.max(0, Math.round(monthlyFeeRaw)) : 49000;

  const supabase = getSupabase();
  const { data, error } = await supabase
    .from("clients")
    .insert({
      name,
      plan,
      monthly_fee: monthlyFee,
      telegram_chat_id: (body.telegram_chat_id ?? "").trim() || null,
      email: (body.email ?? "").trim() || null,
    })
    .select("*")
    .single();

  if (error) {
    return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
  }

  return NextResponse.json({ ok: true, client: data as ClientRow });
}
