import { NextRequest, NextResponse } from "next/server"

export function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl
  const rawHost = (req.headers.get("x-forwarded-host") || req.headers.get("host") || "")
    .split(",")[0]
    .trim()
    .toLowerCase()
  // Strip the development port so the same host rules work for
  // watsapp.zkwaconnect.local:3005 and the live HTTPS domains.
  const host = rawHost.split(":")[0]
  const forwardedProto = (req.headers.get("x-forwarded-proto") || req.nextUrl.protocol.replace(":", ""))
    .split(",")[0]
    .trim()
  const requestedOrigin = rawHost ? `${forwardedProto}://${rawHost}` : req.nextUrl.origin
  const requestedUrl = (path: string) => new URL(path, requestedOrigin)
  const isProduction = process.env.NODE_ENV === "production"
  const hasSession = Boolean(req.cookies.get("zkwaconnect_session")?.value)

  // The early standalone property demo is now a tenant-owned WhatsApp Pages
  // feature. Preserve old links while keeping one product workflow.
  if (pathname.startsWith("/property") || pathname.startsWith("/buy-sell") || pathname.startsWith("/rent")) {
    return NextResponse.redirect(requestedUrl("/app/pages/real-estate"))
  }
  if (pathname === "/app/properties") {
    return NextResponse.redirect(requestedUrl("/app/pages/real-estate"))
  }

  // ---------------------------------------------------------------------------
  // 1. API Subdomain Routing: watsapi.zkwaconnect.in (and legacy api.zkwaconnect.in)
  // ---------------------------------------------------------------------------
  if (host.startsWith("watsapi.") || host.startsWith("api.")) {
    if (pathname === "/") {
      return NextResponse.json({
        status: "ok",
        service: "ZKWAConnect Official WhatsApp Business REST API Gateway",
        version: "5.2.0",
        documentation: "https://watsapi.zkwaconnect.in/api/swagger",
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
    // If user opens the client host root, send straight to the real dashboard.
    if (pathname === "/") {
      return NextResponse.redirect(requestedUrl(hasSession ? "/app/dashboard" : "/login"))
    }

    // Super Admin belongs on main domain (zkwaconnect.in/admin)
    if (pathname.startsWith("/admin") && isProduction && !host.includes("localhost")) {
      return NextResponse.redirect(new URL(`https://zkwaconnect.in${pathname}`, req.url))
    }
  }

  // ---------------------------------------------------------------------------
  // 3. Main-domain routing: marketing, client portal, and Super Admin
  // ---------------------------------------------------------------------------
  if (
    host === "zkwaconnect.in" ||
    host === "www.zkwaconnect.in" ||
    host === "zkwaconnect.local" ||
    host === "www.zkwaconnect.local"
  ) {
    // The initial production deployment is deliberately single-domain:
    // / is marketing, /app is the client portal, and /admin is the SaaS
    // super-admin portal.  Do not make these routes depend on DNS for a
    // future dashboard subdomain. Rewrite to the published marketing asset
    // directly so a stale page bundle cannot send apex visitors to /app.
    if (pathname === "/") {
      return NextResponse.rewrite(new URL("/marketing/index.html", req.url))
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
    return NextResponse.redirect(requestedUrl("/app/developers"))
  }

  // ---------------------------------------------------------------------------
  // 6. Super Admin Portal Route Protection
  // ---------------------------------------------------------------------------
  if (pathname.startsWith("/admin") && !pathname.startsWith("/admin/login")) {
    if (!hasSession) {
      return NextResponse.redirect(requestedUrl("/admin/login"))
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
      const url = requestedUrl("/login")
      url.searchParams.set("from", pathname)
      return NextResponse.redirect(url)
    }
    if (pathname === "/app") {
      return NextResponse.redirect(requestedUrl("/app/dashboard"))
    }
    return NextResponse.next()
  }

  // If already logged in, redirect /login and /register to /app
  if ((pathname === "/login" || pathname === "/register") && hasSession) {
    return NextResponse.redirect(requestedUrl("/app/dashboard"))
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
    "/setup",
    "/setup/:path*",
    "/property",
    "/property/:path*",
    "/buy-sell",
    "/buy-sell/:path*",
    "/rent",
    "/rent/:path*",
    "/api/:path*",
    "/v1/:path*",
    "/settings/:path*",
  ],
}
