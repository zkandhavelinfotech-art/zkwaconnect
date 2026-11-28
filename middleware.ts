import { NextRequest, NextResponse } from "next/server"

export function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl
  const host = (req.headers.get("host") || "").toLowerCase()
  const isProduction = process.env.NODE_ENV === "production"
  const hasSession = Boolean(req.cookies.get("zkwaconnect_session")?.value)

  // ---------------------------------------------------------------------------
  // 1. API Subdomain Routing: watsapi.zkwaconnect.in (and legacy api.zkwaconnect.in)
  // ---------------------------------------------------------------------------
  if (host.startsWith("watsapi.") || host.startsWith("api.")) {
    if (pathname === "/") {
      return NextResponse.json({
        status: "ok",
        service: "ZKWAConnect Official WhatsApp Business REST API Gateway",
        version: "5.2.0",
        documentation: "https://zkwaconnect.in/app/developers",
        endpoints: {
          v1: "/api/v1",
          webhooks: "/api/webhooks/whatsapp",
          metaWebhooks: "/api/whatsapp/webhooks/meta",
        },
      })
    }

    // Direct /v1/... to /api/v1/...
    if (pathname.startsWith("/v1/")) {
      const url = req.nextUrl.clone()
      url.pathname = `/api${pathname}`
      return NextResponse.rewrite(url)
    }

    // Direct /api/v1/... as-is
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
  // 2. Client Dashboard Subdomain Routing: watsapp.zkwaconnect.in (and app.zkwaconnect.in)
  // ---------------------------------------------------------------------------
  if (host.startsWith("watsapp.") || host.startsWith("app.")) {
    // If user opens watsapp.zkwaconnect.in root, send straight to /app or /login
    if (pathname === "/") {
      return NextResponse.redirect(new URL(hasSession ? "/app" : "/login", req.url))
    }

    // Super Admin belongs on main domain (zkwaconnect.in/admin)
    if (pathname.startsWith("/admin") && isProduction && !host.includes("localhost")) {
      return NextResponse.redirect(new URL(`https://zkwaconnect.in${pathname}`, req.url))
    }
  }

  // ---------------------------------------------------------------------------
  // 3. Marketing & Super Admin Domain: zkwaconnect.in / www.zkwaconnect.in
  // ---------------------------------------------------------------------------
  if (host === "zkwaconnect.in" || host === "www.zkwaconnect.in") {
    // If client opens /app from marketing domain, route to dedicated watsapp subdomain
    if (pathname.startsWith("/app") && isProduction) {
      return NextResponse.redirect(new URL(`https://watsapp.zkwaconnect.in${pathname}`, req.url))
    }

    // Root serves marketing landing page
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

  // If already logged in, redirect /login and /register to /app
  if ((pathname === "/login" || pathname === "/register") && hasSession) {
    return NextResponse.redirect(new URL("/app", req.url))
  }

  return NextResponse.next()
}

export const config = {
  matcher: [
    "/",
    "/app/:path*",
    "/onboarding/:path*",
    "/projects/:path*",
    "/partner/:path*",
    "/partner",
    "/admin/:path*",
    "/login",
    "/register",
    "/api/:path*",
    "/v1/:path*",
    "/settings/:path*",
  ],
}
