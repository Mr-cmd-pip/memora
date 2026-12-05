import { NextResponse, type NextRequest } from "next/server";

// Runs on every page request (see matcher). It does two things:
// 1. Sets a strict, per-request nonce-based Content-Security-Policy.
// 2. For signed-in-only areas, redirects early when there is no session cookie.
//    This is an optimistic check only: every page and server action re-checks the
//    session with requireUser(), which is the real authorization.

const SESSION_COOKIE = "cardio_session";
const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 30;
const PROTECTED = ["/dashboard", "/notes", "/decks", "/profile", "/saved", "/settings", "/ai", "/review", "/analytics", "/scan"];

function isProtected(pathname: string) {
  return PROTECTED.some((p) => pathname === p || pathname.startsWith(p + "/"));
}

function contentSecurityPolicy(nonce: string, request: NextRequest) {
  const isDev = process.env.NODE_ENV === "development";
  const https = request.nextUrl.protocol === "https:" || request.headers.get("x-forwarded-proto") === "https";
  return [
    "default-src 'self'",
    // 'strict-dynamic' lets Next's nonce'd bootstrap load its own chunks.
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${isDev ? " 'unsafe-eval'" : ""}`,
    // Inline style attributes are used for progress bars and charts (no user-controlled CSS).
    "style-src 'self' 'unsafe-inline'",
    // https: so Markdown notes can show external images.
    "img-src 'self' blob: data: https:",
    // Image processing runs in a same-origin worker. Stated explicitly because strict-dynamic ignores 'self' for scripts.
    "worker-src 'self'",
    "font-src 'self'",
    "connect-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    ...(https ? ["upgrade-insecure-requests"] : []),
  ].join("; ");
}

export function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  const token = request.cookies.get(SESSION_COOKIE)?.value;

  if (!token && isProtected(pathname)) {
    const url = new URL("/login", request.url);
    url.searchParams.set("next", pathname + search);
    return NextResponse.redirect(url);
  }

  const nonce = Buffer.from(crypto.randomUUID()).toString("base64");
  const csp = contentSecurityPolicy(nonce, request);
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-nonce", nonce);
  requestHeaders.set("Content-Security-Policy", csp);

  const response = NextResponse.next({ request: { headers: requestHeaders } });
  response.headers.set("Content-Security-Policy", csp);

  // Sliding expiry: keep the cookie alive while the user is active.
  // Only on page loads: a Set-Cookie on a server action response makes Next re-render
  // the current route, which would remount the note editor mid-typing.
  if (token && request.method === "GET") {
    response.cookies.set(SESSION_COOKIE, token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      expires: new Date(Date.now() + SESSION_TTL_MS),
    });
  }
  return response;
}

export const config = {
  matcher: [
    {
      // Pages only: not API routes (uploads must not be buffered by the proxy),
      // static assets, or avatar images (which send their own CSP).
      source: "/((?!api|_next/static|_next/image|avatars|favicon.ico|icon.svg|apple-icon.png|robots.txt|sitemap.xml).*)",
      missing: [
        { type: "header", key: "next-router-prefetch" },
        { type: "header", key: "purpose", value: "prefetch" },
      ],
    },
  ],
};
