import { NextRequest, NextResponse } from "next/server"

export function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl
  const host = (req.headers.get("host") || "").toLowerCase()
  const isProduction = process.env.NODE_ENV === "production"
  const hasSession = Boolean(req.cookies.get("zkwaconnect_session")?.value)

  // ---------------------------------------------------------------------------
  // 1. API Subdomain Routing: adsapi.zkwaconnect.in, watsapi.zkwaconnect.in, api.zkwaconnect.in
  // ---------------------------------------------------------------------------
  if (
    host.startsWith("adsapi.") ||
    host.startsWith("watsapi.") ||
    host.startsWith("api.")
  ) {
    // Interactive Swagger documentation entry points
    if (
      pathname === "/" ||
      pathname === "/docs" ||
      pathname === "/swagger" ||
      pathname === "/api/swagger"
    ) {
      const url = req.nextUrl.clone()
      url.pathname = "/api/swagger"
      return NextResponse.rewrite(url)
    }

    // OpenAPI & Swagger JSON specs
    if (pathname === "/openapi.json" || pathname === "/swagger.json") {
      const url = req.nextUrl.clone()
      url.pathname = "/api/v1/openapi.json"
      return NextResponse.rewrite(url)
    }

    // Direct /v1/... to /api/v1/...
    if (pathname.startsWith("/v1/")) {
      const url = req.nextUrl.clone()
      url.pathname = `/api${pathname}`
      return NextResponse.rewrite(url)
    }

    // Direct /api/v1/... and /api/... as-is
    if (pathname.startsWith("/api/")) {
      return NextResponse.next()
    }

    // Rewrite any remaining API endpoint (e.g. /whatsapp/...) to /api/...
    if (!pathname.startsWith("/_next")) {
      const url = req.nextUrl.clone()
      url.pathname = `/api${pathname}`
      return NextResponse.rewrite(url)
    }
  }

  // ---------------------------------------------------------------------------
  // 2. Client & Super Admin App Subdomain: adsapp.zkmetaads.in (and watsapp.zkwaconnect.in, app.zkwaconnect.in)
  // ---------------------------------------------------------------------------
  if (
    host.startsWith("adsapp.") ||
    host.startsWith("watsapp.") ||
    host.startsWith("app.")
  ) {
    // If user opens subdomain root, send straight to /app or /login
    if (pathname === "/") {
      return NextResponse.redirect(new URL(hasSession ? "/app/dashboard" : "/login", req.url))
    }

    // Super Admin belongs on main domain (zkwaconnect.in/admin)
    if (pathname.startsWith("/admin") && isProduction && !host.includes("localhost")) {
      return NextResponse.redirect(new URL(`https://zkwaconnect.in${pathname}`, req.url))
    }
  }

  // ---------------------------------------------------------------------------
  // 3. Marketing & Unified Main Domain: zkwaconnect.in, www.zkwaconnect.in, zkmetaads.in
  // ---------------------------------------------------------------------------
  if (
    host === "zkmetaads.in" ||
    host === "www.zkmetaads.in" ||
    host === "zkwaconnect.in" ||
    host === "www.zkwaconnect.in"
  ) {
    // Swagger UI convenience redirect
    if (pathname === "/swagger") {
      return NextResponse.redirect(new URL("/api/swagger", req.url))
    }

    // Allow /app, /app/dashboard, /app/billing, /app/inbox, /admin, and all routes
    // to be served directly without forcing a redirect to watsapp.zkwaconnect.in.
    // This ensures smooth operation on single-domain GoDaddy Node.js hosting.
    if (pathname === "/") {
      return NextResponse.next()
    }
  }

  // ---------------------------------------------------------------------------
  // 4. API Request Auditing Headers
  // ---------------------------------------------------------------------------
  if (pathname.startsWith("/api/")) {
    const headers = new Headers(req.headers)
    headers.set("x-zk-path", pathname)
    headers.set("x-zk-method", req.method)
    return NextResponse.next({ request: { headers } })
  }

  // ---------------------------------------------------------------------------
  // 5. Convenience Redirects
  // ---------------------------------------------------------------------------
  if (pathname === "/settings/developer/api-keys" || pathname === "/app/settings/developer/api-keys") {
    return NextResponse.redirect(new URL("/app/developers", req.url))
  }

  // ---------------------------------------------------------------------------
  // 6. Super Admin Portal Route Protection
  // ---------------------------------------------------------------------------
  if (pathname.startsWith("/admin") && !pathname.startsWith("/admin/login")) {
    if (!hasSession) {
      return NextResponse.redirect(new URL("/admin/login", req.url))
    }
    return NextResponse.next()
  }

  // ---------------------------------------------------------------------------
  // 7. Client Dashboard Protection (/app, /onboarding, /projects)
  // ---------------------------------------------------------------------------
  if (
    pathname.startsWith("/app") ||
    pathname.startsWith("/onboarding") ||
    pathname.startsWith("/projects") ||
    pathname.startsWith("/partner")
  ) {
    if (!hasSession) {
      const url = new URL("/login", req.url)
      url.searchParams.set("from", pathname)
      return NextResponse.redirect(url)
    }
    return NextResponse.next()
  }

  // If already logged in, redirect /login, /register, /signup to /app/dashboard
  if ((pathname === "/login" || pathname === "/register" || pathname === "/signup") && hasSession) {
    return NextResponse.redirect(new URL("/app/dashboard", req.url))
  }

  return NextResponse.next()
}

export const config = {
  matcher: [
    "/",
    "/docs",
    "/swagger",
    "/api/swagger",
    "/openapi.json",
    "/swagger.json",
    "/app/:path*",
    "/onboarding/:path*",
    "/projects/:path*",
    "/partner/:path*",
    "/partner",
    "/admin/:path*",
    "/login",
    "/register",
    "/signup",
    "/api/:path*",
    "/v1/:path*",
    "/settings/:path*",
  ],
}
