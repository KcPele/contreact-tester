import { NextResponse } from "next/server";
import { COOKIE_NAME, cookieOptions } from "@/lib/auth/session";

export async function POST() {
  const response = NextResponse.json({ ok: true, data: null });
  response.cookies.set(COOKIE_NAME, "", { ...cookieOptions(), maxAge: 0 });
  return response;
}
