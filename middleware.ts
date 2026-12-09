import { NextResponse, type NextRequest } from "next/server";

const accessTokenCookie = "caerleon-supabase-access-token";
const refreshTokenCookie = "caerleon-supabase-refresh-token";

const publicPathPrefixes = ["/login", "/auth/callback", "/reset-password", "/change-password", "/api/auth"];
const publicExactPaths = ["/api/healthcheck"];
const publicFilePattern = /\.(?:svg|png|jpg|jpeg|gif|webp|ico|css|js|map|txt|xml)$/i;

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  if (isPublicPath(pathname)) return NextResponse.next();

  const accessToken = request.cookies.get(accessTokenCookie)?.value;
  const refreshToken = request.cookies.get(refreshTokenCookie)?.value;

  const user = accessToken ? await authenticatedSupabaseUser(accessToken) : null;
  if (user) return passwordGate(request, user);

  if (refreshToken) {
    const refreshedSession = await refreshSupabaseSession(refreshToken);
    if (refreshedSession?.access_token) {
      const refreshedUser = await authenticatedSupabaseUser(refreshedSession.access_token);
      if (!refreshedUser) return NextResponse.redirect(new URL("/login", request.url));
      const response = passwordGate(request, refreshedUser);
      setSessionCookies(response, refreshedSession);
      return response;
    }
  }

  const loginUrl = new URL("/login", request.url);
  loginUrl.searchParams.set("next", `${pathname}${request.nextUrl.search}`);
  loginUrl.searchParams.set("session", "expired");
  const response = NextResponse.redirect(loginUrl);
  response.cookies.delete(accessTokenCookie);
  response.cookies.delete(refreshTokenCookie);
  return response;
}

function passwordGate(request: NextRequest, user: { app_metadata?: { must_change_password?: boolean } }) {
  if (user.app_metadata?.must_change_password !== true) return NextResponse.next();
  if (request.nextUrl.pathname.startsWith("/api/")) {
    return NextResponse.json({ error: "Choose your own password before continuing." }, { status: 403 });
  }
  return NextResponse.redirect(new URL("/change-password", request.url));
}

async function authenticatedSupabaseUser(accessToken: string): Promise<{ app_metadata?: { must_change_password?: boolean } } | null> {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!supabaseUrl || !supabaseAnonKey) return null;

  try {
    const response = await fetch(`${supabaseUrl}/auth/v1/user`, {
      headers: {
        apikey: supabaseAnonKey,
        Authorization: `Bearer ${accessToken}`
      }
    });

    return response.ok ? await response.json() : null;
  } catch {
    return null;
  }
}

type RefreshedSession = {
  access_token: string;
  refresh_token?: string;
  expires_in?: number;
};

async function refreshSupabaseSession(refreshToken: string): Promise<RefreshedSession | null> {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!supabaseUrl || !supabaseAnonKey) return null;

  try {
    const response = await fetch(`${supabaseUrl}/auth/v1/token?grant_type=refresh_token`, {
      method: "POST",
      headers: {
        apikey: supabaseAnonKey,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({ refresh_token: refreshToken })
    });

    if (!response.ok) return null;
    const session = (await response.json()) as RefreshedSession;
    return session.access_token ? session : null;
  } catch {
    return null;
  }
}

function setSessionCookies(response: NextResponse, session: RefreshedSession) {
  response.cookies.set(accessTokenCookie, session.access_token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: Math.max(60, session.expires_in ?? 3600)
  });

  if (session.refresh_token) {
    response.cookies.set(refreshTokenCookie, session.refresh_token, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 60 * 60 * 24 * 30
    });
  }
}

function isPublicPath(pathname: string) {
  return (
    pathname.startsWith("/_next/") ||
    pathname === "/favicon.ico" ||
    publicExactPaths.includes(pathname) ||
    publicFilePattern.test(pathname) ||
    publicPathPrefixes.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`))
  );
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"]
};
