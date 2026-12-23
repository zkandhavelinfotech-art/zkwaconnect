import { NextResponse } from "next/server"
import { graphVersion, metaGraph } from "@/lib/meta/graph"
import { getAdminSession } from "@/lib/auth/admin"

export const runtime = "nodejs"

// GET /api/meta/permissions-request
// Queries live Meta Developer App details, assigned roles, permissions status, and submission links.
export async function GET() {
  const admin = await getAdminSession()
  if (!admin || admin.adminRole !== "SUPER_ADMIN") return NextResponse.json({ error: "Super Admin access required." }, { status: 403 })
  const appId = process.env.META_APP_ID || process.env.NEXT_PUBLIC_META_APP_ID || ""
  const appSecret = process.env.META_APP_SECRET || ""
  const businessId = process.env.META_AGENCY_BUSINESS_ID || ""

  let appPermissions: any[] = []
  let appDetails: any = null
  let appRoles: any[] = []
  let errorNote: string | null = null
  let appDetailsError: string | null = null

  if (appId && appSecret) {
    const appToken = `${appId}|${appSecret}`
    try {
      const res = await metaGraph<{ data?: any[] }>(`${appId}/permissions`, appToken)
      appPermissions = res?.data || []
    } catch (err: any) {
      errorNote = err.message || "Could not query App permissions."
    }

    try {
      appDetails = await metaGraph<any>(
        `${appId}?fields=name,category,link,privacy_policy_url,terms_of_service_url,contact_email`,
        appToken
      )
    } catch (err: any) { appDetailsError = err?.message || "Could not read Meta app details." }

    try {
      const rolesRes = await metaGraph<{ data?: any[] }>(`${appId}/roles`, appToken)
      appRoles = rolesRes?.data || []
    } catch {}
  }

  const requiredPermissions = [
    {
      permission: "whatsapp_business_management",
      description: "Read & manage WhatsApp Business Accounts, phone numbers, and templates.",
      requiredForExternalCustomers: true,
      directSubmissionUrl: appId ? `https://developers.facebook.com/apps/${appId}/app-review/permissions/?search=whatsapp_business_management` : "https://developers.facebook.com/apps/",
    },
    {
      permission: "whatsapp_business_messaging",
      description: "Send and receive real-time WhatsApp messages via Cloud API.",
      requiredForExternalCustomers: true,
      directSubmissionUrl: appId ? `https://developers.facebook.com/apps/${appId}/app-review/permissions/?search=whatsapp_business_messaging` : "https://developers.facebook.com/apps/",
    },
    {
      permission: "business_management",
      description: "Read client business portfolio assets and partner assignment.",
      requiredForExternalCustomers: true,
      directSubmissionUrl: appId ? `https://developers.facebook.com/apps/${appId}/app-review/permissions/?search=business_management` : "https://developers.facebook.com/apps/",
    },
  ]

  const statusMap = new Map<string, string>()
  for (const item of appPermissions) {
    if (item.permission) {
      statusMap.set(item.permission, item.status || "not_returned")
    }
  }

  const permissionsStatus = requiredPermissions.map(p => {
    const liveStatus = statusMap.get(p.permission) || "not_returned"
    const isApproved = liveStatus.toLowerCase() === "live"
    const isUnapproved = liveStatus.toLowerCase() === "unapproved"
    return {
      ...p,
      currentTier: isApproved ? "approved_live" : isUnapproved ? "unapproved" : liveStatus,
      liveAccessLevel: isApproved ? "approved_live" : isUnapproved ? "unapproved" : liveStatus,
      approvalStatus: isApproved ? "APPROVED_LIVE" : isUnapproved ? "UNAPPROVED" : "NOT_RETURNED",
      isApproved,
      actionNeeded: !isApproved,
    }
  })

  return NextResponse.json({
    ok: true,
    appId,
    appName: appDetails?.name || "Configured Meta app",
    businessId,
    businessName: appDetails?.name || "Configured Tech Provider business",
    appDetails: appDetails || {
      name: "Configured Meta app",
      category: "Education",
      contact_email: null,
      id: appId,
    },
    appRoles,
    permissionsStatus,
    requiredPermissions: permissionsStatus,
    allRequiredPermissionsApproved: permissionsStatus.every(p => p.isApproved),
    errorNote,
    appDetailsError,
    appAvailability: "NOT_CHECKABLE_BY_APP_PERMISSIONS_ENDPOINT",
    links: {
      appDashboard: appId ? `https://developers.facebook.com/apps/${appId}/dashboard/` : "https://developers.facebook.com/apps/",
      appReviewDashboard: appId ? `https://developers.facebook.com/apps/${appId}/app-review/` : "https://developers.facebook.com/apps/",
      permissionsAndFeatures: appId ? `https://developers.facebook.com/apps/${appId}/app-review/permissions/` : "https://developers.facebook.com/apps/",
      rolesDashboard: appId ? `https://developers.facebook.com/apps/${appId}/roles/roles/` : "https://developers.facebook.com/apps/",
      businessVerification: `https://business.facebook.com/settings/security?business_id=${businessId}`,
      techProviderRegistration: `https://developers.facebook.com/docs/whatsapp/tech-providers`,
    },
  })
}

// POST /api/meta/permissions-request
// Automated actions: grant app role access to users, or verify Cloud API connectivity directly.
export async function POST(req: Request) {
  try {
    const admin = await getAdminSession()
    if (!admin || admin.adminRole !== "SUPER_ADMIN") return NextResponse.json({ error: "Super Admin access required." }, { status: 403 })
    const body = await req.json()
    const { action, userId, role } = body
    const appId = process.env.META_APP_ID || process.env.NEXT_PUBLIC_META_APP_ID || ""
    const appSecret = process.env.META_APP_SECRET || ""
    const appToken = `${appId}|${appSecret}`

    if (action === "grant_role") {
      if (!userId || !userId.trim()) {
        return NextResponse.json({ error: "Please enter a valid Meta / Facebook User ID." }, { status: 400 })
      }
      const targetRole = role || "testers"
      const url = `https://graph.facebook.com/${graphVersion()}/${appId}/roles`
      
      const res = await fetch(url, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${appToken}`,
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body: new URLSearchParams({ user: userId.trim(), role: targetRole }).toString(),
      })
      const data = await res.json()
      
      if (!res.ok || data.error) {
        return NextResponse.json({
          ok: false,
          error: data.error?.message || `Meta requires adding user ${userId} via App Roles dashboard directly.`,
          directUrl: `https://developers.facebook.com/apps/${appId}/roles/roles/`,
        }, { status: 400 })
      }

      return NextResponse.json({
        ok: true,
        message: `✓ Success! User ID ${userId} was granted '${targetRole}' access on Meta App ${appId}.`,
      })
    }

    if (action === "test_api") {
      const testRes = await fetch(`https://graph.facebook.com/${graphVersion()}/${appId}?fields=name,category,link,contact_email`, {
        headers: { Authorization: `Bearer ${appToken}` },
      })
      const testData = await testRes.json()
      if (!testRes.ok || testData.error) {
        return NextResponse.json({ ok: false, error: testData.error?.message || "Meta API test failed." }, { status: 400 })
      }

      return NextResponse.json({
        ok: true,
        message: `Meta credentials received a response for '${testData.name || appId}'. This does not verify app activation, customer OAuth access, Tech Provider status, or approval for external customers.`,
        app: testData,
      })
    }

    return NextResponse.json({ error: "Invalid action" }, { status: 400 })
  } catch (err: any) {
    return NextResponse.json({ error: err.message || "Failed to process request." }, { status: 500 })
  }
}
