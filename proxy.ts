import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { verifyJWT } from "@/lib/auth/jwt";
import { COOKIE_NAME } from "@/lib/auth/session";

const PROTECTED_API_PREFIXES = [
  "/api/contracts",
  "/api/endpoints",
  "/api/activity",
  "/api/workspace",
  "/api/users",
  "/api/team",
  "/api/events",
  "/api/sessions",
  "/api/presence",
];

const AUTH_PAGES = ["/login", "/signup"];

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const token = request.cookies.get(COOKIE_NAME)?.value;
  const session = token ? await verifyJWT(token) : null;
  const isAuthenticated = session !== null;

  if (PROTECTED_API_PREFIXES.some((p) => pathname.startsWith(p))) {
    if (!isAuthenticated) {
      return NextResponse.json(
        { ok: false, error: "Not authenticated" },
        { status: 401 }
      );
    }
    const response = NextResponse.next();
    response.headers.set("x-user-id", session.userId);
    response.headers.set("x-team-id", session.teamId);
    response.headers.set("x-user-email", session.email);
    response.headers.set("x-user-role", session.role);
    return response;
  }

  if (AUTH_PAGES.some((p) => pathname.startsWith(p)) && isAuthenticated) {
    return NextResponse.redirect(new URL("/dashboard", request.url));
  }

  // Team settings is the one page with no guest mode — it's meaningless
  // without an account.
  if (pathname.startsWith("/team") && !isAuthenticated) {
    return NextResponse.redirect(new URL("/login", request.url));
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    "/api/contracts/:path*",
    "/api/endpoints/:path*",
    "/api/activity/:path*",
    "/api/workspace/:path*",
    "/api/users/:path*",
    "/api/team/:path*",
    "/api/events",
    "/api/sessions",
    "/api/presence",
    "/login",
    "/signup",
    "/team",
  ],
};
