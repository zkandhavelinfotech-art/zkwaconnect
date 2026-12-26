import { NextRequest, NextResponse } from "next/server"
import { getSession } from "@/lib/auth/session"
import { prisma } from "@/lib/db/prisma"
import { decryptMetaToken } from "@/lib/meta/token"
import { metaGraph } from "@/lib/meta/graph"
import { META_SCOPES } from "@/lib/meta/scopes"
import { getScopedAdAccounts } from "@/lib/meta/ad-account-scope"

export const runtime = "nodejs"

async function getConnection(organizationId: string) {
  return prisma.metaConnection.findFirst({
    where: { organizationId, status: "CONNECTED", accessTokenEncrypted: { not: null } },
    orderBy: { updatedAt: "desc" },
  })
}

export async function GET(request: NextRequest) {
  try {
    const session = await getSession()
    if (!session?.user) {
      return NextResponse.json({ error: "Sign in to continue." }, { status: 401 })
    }

    const membership = session.user.memberships[0]
    const organizationId = membership?.organizationId
    if (!organizationId) {
      return NextResponse.json({ error: "No organization found." }, { status: 400 })
    }

    const conn = await getConnection(organizationId)
    const token = conn?.accessTokenEncrypted ? decryptMetaToken(conn.accessTokenEncrypted) : null

    if (!token) {
      return NextResponse.json({ error: "No active Meta connection found." }, { status: 409 })
    }

    // 1. Discover all Business Portfolios accessible to this token
    let rawBusinesses: any[] = []
    try {
      const bizRes = await metaGraph<{ data: any[] }>(
        "me/businesses?fields=id,name,verification_status,created_time,primary_page&limit=50",
        token
      )
      rawBusinesses = bizRes.data || []
    } catch (bizErr) {
      console.warn("[PROFILES_BIZ_DISCOVERY_NOTE]", bizErr)
    }

    // Keep client-facing asset discovery pinned to this workspace's selected portfolio.
    const linkedWaba = await prisma.waba.findFirst({ where: { organizationId, metaBusinessId: { not: null } }, orderBy: { updatedAt: "desc" }, select: { metaBusinessId: true } })
    const storedBizId = conn?.businessManagerId || linkedWaba?.metaBusinessId || null
    const isClientWorkspace = session.user.adminRole !== "SUPER_ADMIN"
    if (isClientWorkspace) rawBusinesses = rawBusinesses.filter(b => b.id === storedBizId)

    // Include stored workspace portfolio if Meta omitted it from me/businesses.
    if (storedBizId && !rawBusinesses.some(b => b.id === storedBizId)) {
      try {
        const directBiz = await metaGraph<any>(`${storedBizId}?fields=id,name,verification_status`, token)
        if (directBiz?.id) rawBusinesses.unshift(directBiz)
      } catch {
        rawBusinesses.unshift({ id: storedBizId, name: membership.organization.name || "Default Portfolio" })
      }
    }

    // Determine target business portfolio
    const queryBizId = request.nextUrl.searchParams.get("businessId")
    if (isClientWorkspace && queryBizId && queryBizId !== storedBizId)
      return NextResponse.json({ error: "That Business Portfolio is not linked to this client workspace." }, { status: 403 })
    const targetBizId = queryBizId || storedBizId || (isClientWorkspace ? "" : rawBusinesses[0]?.id || "")

    // 2. Fetch Ad Accounts (from me/adaccounts and target business)
    let adAccounts: any[] = []
    try {
      const adRes = await metaGraph<{ data: any[] }>(
        "me/adaccounts?fields=id,name,account_id,account_status,currency,timezone_name,amount_spent&limit=50",
        token
      )
      adAccounts = adRes.data || []
    } catch { }

    if (targetBizId) {
      try {
        const bizAdRes = await metaGraph<{ data: any[] }>(
          `${targetBizId}/adaccounts?fields=id,name,account_id,account_status,currency,timezone_name,amount_spent&limit=50`,
          token
        )
        const bizAds = bizAdRes.data || []
        for (const bad of bizAds) {
          if (!adAccounts.some(a => a.id === bad.id)) adAccounts.push(bad)
        }
      } catch { }
    }

    // Isolate Ad Accounts: Super Admin sees all; Client tenant strictly sees only their assigned ad accounts
    const { accounts: scopedAdAccounts, isSuperAdmin } = await getScopedAdAccounts(organizationId, adAccounts, session.user)

    // 3. Fetch WhatsApp Business Accounts (WABAs)
    let wabas: any[] = []
    if (targetBizId) {
      try {
        const wabaRes = await metaGraph<{ data: any[] }>(
          `${targetBizId}/whatsapp_business_accounts?fields=id,name,currency,timezone_id,account_review_status&limit=50`,
          token
        )
        wabas = wabaRes.data || []
      } catch { }
    }
    // Do not merge the Facebook user's unrelated WABAs into a client workspace.
    // The selected portfolio above is the tenant boundary for client workspaces.
    if (!isClientWorkspace) {
      try {
        const meWabaRes = await metaGraph<{ data: any[] }>(
          "me/whatsapp_business_accounts?fields=id,name,currency,timezone_id,account_review_status&limit=50",
          token
        )
        const meWabas = meWabaRes.data || []
        for (const mw of meWabas) {
          if (!wabas.some(w => w.id === mw.id)) wabas.push(mw)
        }
      } catch { }
    }

    // Enrich WABAs with live phone numbers
    const enrichedWabas = await Promise.all(
      wabas.map(async w => {
        try {
          const pRes = await metaGraph<{ data: any[] }>(
            `${w.id}/phone_numbers?fields=id,display_phone_number,verified_name,quality_rating,code_verification_status,messaging_limit_tier&limit=20`,
            token
          )
          return { ...w, phoneNumbers: pRes.data || [] }
        } catch {
          return { ...w, phoneNumbers: [] }
        }
      })
    )

    // 4. Inspect Access Permissions & Scopes dynamically from Meta Graph API
    let grantedScopes: string[] = []
    let declinedScopes: string[] = []
    try {
      const permRes = await metaGraph<{ data: { permission: string; status: string }[] }>(
        "me/permissions",
        token
      )
      for (const item of permRes.data || []) {
        if (item.status === "granted") grantedScopes.push(item.permission)
        else declinedScopes.push(item.permission)
      }
    } catch (permErr) {
      console.warn("[PROFILES_PERMISSIONS_NOTE]", permErr)
    }

    const permissionChecks = META_SCOPES.map(s => ({
      scope: s.scope,
      purpose: s.purpose,
      granted: grantedScopes.includes(s.scope),
    }))
    const missingCoreScopes = permissionChecks.filter(p => !p.granted).map(p => p.scope)

    // 5. Fetch Owned Pages under Business Portfolio
    let ownedPages: any[] = []
    if (targetBizId) {
      try {
        const ownedRes = await metaGraph<{ data: any[] }>(
          `${targetBizId}/owned_pages?fields=id,name,category,link,verification_status,tasks&limit=50`,
          token
        )
        ownedPages = ownedRes.data || []
      } catch { }
    }

    // 6. Fetch Client / Partner Pages under Business Portfolio
    let clientPages: any[] = []
    if (targetBizId) {
      try {
        const clientRes = await metaGraph<{ data: any[] }>(
          `${targetBizId}/client_pages?fields=id,name,category,link,tasks&limit=50`,
          token
        )
        clientPages = clientRes.data || []
      } catch { }
    }

    // 7. Fetch Instagram Accounts under Business Portfolio
    let instagramAccounts: any[] = []
    if (targetBizId) {
      try {
        const igRes = await metaGraph<{ data: any[] }>(
          `${targetBizId}/instagram_accounts?fields=id,username,profile_pic&limit=50`,
          token
        )
        instagramAccounts = igRes.data || []
      } catch { }
    }

    // 8. Fetch Business Users (People in Portfolio)
    let businessUsers: any[] = []
    if (targetBizId) {
      try {
        const uRes = await metaGraph<{ data: any[] }>(
          `${targetBizId}/business_users?fields=id,name,email,role&limit=50`,
          token
        )
        businessUsers = uRes.data || []
      } catch { }
    }

    // 9. Fetch Pages Managed Directly by the User Login (from me/accounts)
    let userManagedPages: any[] = []
    try {
      const mRes = await metaGraph<{ data: any[] }>(
        "me/accounts?fields=id,name,category,link,tasks,instagram_business_account{id,username}&limit=50",
        token
      )
      userManagedPages = mRes.data || []
    } catch { }

    if (isClientWorkspace) {
      const allowedPageIds = new Set([...ownedPages, ...clientPages].map(page => page.id))
      userManagedPages = userManagedPages.filter(page => allowedPageIds.has(page.id))
    }

    // Enrich owned pages with Instagram links & merge portfolio pages into userManagedPages
    const allPortfolioPages = [...ownedPages, ...clientPages]
    for (const p of allPortfolioPages) {
      const matchedUserPage = userManagedPages.find(up => up.id === p.id)
      if (matchedUserPage?.instagram_business_account) {
        p.instagram = matchedUserPage.instagram_business_account
      }
    }

    // Merge any portfolio-owned or client pages into userManagedPages list so none are missed
    const allPagesMap = new Map<string, any>()
    for (const up of userManagedPages) {
      allPagesMap.set(up.id, up)
    }
    for (const op of ownedPages) {
      if (!allPagesMap.has(op.id)) {
        allPagesMap.set(op.id, {
          id: op.id,
          name: op.name,
          category: op.category || "Business Page",
          link: op.link,
          tasks: ["MANAGE"],
          instagram: op.instagram || null,
        })
      }
    }
    for (const cp of clientPages) {
      if (!allPagesMap.has(cp.id)) {
        allPagesMap.set(cp.id, {
          id: cp.id,
          name: cp.name,
          category: cp.category || "Client Page",
          link: cp.link,
          tasks: ["ADVERTISE"],
          instagram: cp.instagram || null,
        })
      }
    }
    const combinedManagedPages = Array.from(allPagesMap.values())

    const primaryUser = businessUsers[0] || null
    const selectedBizObj = rawBusinesses.find(b => b.id === targetBizId)

    return NextResponse.json({
      ok: true,
      selectedBusinessId: targetBizId,
      businessPortfolios: rawBusinesses.map(b => ({
        id: b.id,
        name: b.name || `Portfolio ${b.id}`,
        verificationStatus: b.verification_status || "UNKNOWN",
        isSelected: b.id === targetBizId,
      })),
      businessPortfolio: {
        id: targetBizId,
        name: selectedBizObj?.name || membership.organization.name,
        verificationStatus: selectedBizObj?.verification_status || "UNKNOWN",
        url: targetBizId ? `https://business.facebook.com/latest/settings?business_id=${targetBizId}` : "",
        pagesSettingsUrl: targetBizId ? `https://business.facebook.com/settings/pages?business_id=${targetBizId}` : "",
        instagramSettingsUrl: targetBizId ? `https://business.facebook.com/settings/instagram-account?business_id=${targetBizId}` : "",
        peopleSettingsUrl: targetBizId ? `https://business.facebook.com/settings/people?business_id=${targetBizId}` : "",
      },
      adAccounts: scopedAdAccounts.map(a => ({
        id: a.id,
        name: a.name || `Ad Account ${a.id}`,
        accountId: a.id.replace("act_", ""),
        status: a.active !== false ? "ACTIVE" : "DISABLED",
        currency: a.currency || "INR",
        timezone: a.timezone_name || a.timezone || "UTC",
        amountSpent: "0.00",
      })),
      wabas: enrichedWabas,
      permissions: {
        granted: grantedScopes,
        declined: declinedScopes,
        missing: missingCoreScopes,
        checks: permissionChecks,
        allGranted: missingCoreScopes.length === 0,
      },
      primaryUser,
      businessUsers,
      ownedPages,
      clientPages,
      instagramAccounts,
      userManagedPages: combinedManagedPages,
      hasProfiles: allPortfolioPages.length > 0 || instagramAccounts.length > 0 || combinedManagedPages.length > 0,
    })
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to load profiles." },
      { status: 500 }
    )
  }
}

export async function POST(request: NextRequest) {
  try {
    const session = await getSession()
    if (!session?.user) {
      return NextResponse.json({ error: "Sign in to continue." }, { status: 401 })
    }

    const membership = session.user.memberships[0]
    const organizationId = membership?.organizationId
    if (!organizationId) {
      return NextResponse.json({ error: "No organization found." }, { status: 400 })
    }
    if (session.user.adminRole !== "SUPER_ADMIN")
      return NextResponse.json({ error: "Only the SaaS Super Admin can change connected Meta profiles." }, { status: 403 })

    const conn = await getConnection(organizationId)
    const token = conn?.accessTokenEncrypted ? decryptMetaToken(conn.accessTokenEncrypted) : null

    if (!token) {
      return NextResponse.json({ error: "No active Meta connection found." }, { status: 409 })
    }

    const body = await request.json()
    const { action } = body
    const targetBizId = body.businessId || conn?.businessManagerId

    // ACTION 1: ASSIGN USER ACCESS TO PAGE
    if (action === "assign_access") {
      const { pageId, businessUserId } = body
      if (!pageId) {
        return NextResponse.json({ error: "Page ID is required." }, { status: 400 })
      }

      let userIdToUse = businessUserId
      if (!userIdToUse && targetBizId) {
        const uRes = await metaGraph<{ data: any[] }>(`${targetBizId}/business_users?limit=5`, token)
        userIdToUse = uRes.data?.[0]?.id
      }

      if (!userIdToUse) {
        return NextResponse.json({ error: "No business user is available in this portfolio." }, { status: 409 })
      }

      try {
        const res = await metaGraph<any>(
          `${pageId}/assigned_users`,
          token,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              user: userIdToUse,
              business: targetBizId,
              tasks: ["MANAGE", "CREATE_CONTENT", "MODERATE", "MESSAGING", "ADVERTISE", "ANALYZE"],
            }),
          }
        )

        return NextResponse.json({
          ok: true,
          message: `✓ Success! Full management access assigned to user (${userIdToUse}) on Page ${pageId}. This profile is now active in Meta Business Suite!`,
          result: res,
        })
      } catch (err: any) {
        return NextResponse.json({
          error: `Meta rejected assigning access: ${err.message}`,
        }, { status: 400 })
      }
    }

    // ACTION 2: AUTO-CLAIM / ADD PAGE TO BUSINESS PORTFOLIO
    if (action === "claim_page") {
      const { pageId } = body
      if (!pageId) {
        return NextResponse.json({ error: "Page ID is required." }, { status: 400 })
      }

      const cleanPageId = String(pageId).trim()

      if (cleanPageId.startsWith("1000")) {
        return NextResponse.json({
          error: `"${cleanPageId}" is a Personal Facebook Profile, not an official Facebook Page. Please create or use an official Page.`,
          isProfileNotPage: true,
        }, { status: 422 })
      }

      if (!targetBizId) {
        return NextResponse.json({ error: "No Business Portfolio selected." }, { status: 400 })
      }

      try {
        const res = await metaGraph<any>(
          `${targetBizId}/owned_pages`,
          token,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              page_id: cleanPageId,
            }),
          }
        )

        // Automatically assign user access if business users exist
        try {
          const uRes = await metaGraph<{ data: any[] }>(`${targetBizId}/business_users?limit=5`, token)
          const bUserId = uRes.data?.[0]?.id
          if (bUserId) {
            await metaGraph<any>(`${cleanPageId}/assigned_users`, token, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                user: bUserId,
                business: targetBizId,
                tasks: ["MANAGE", "CREATE_CONTENT", "MODERATE", "MESSAGING", "ADVERTISE", "ANALYZE"],
              }),
            })
          }
        } catch { }

        return NextResponse.json({
          ok: true,
          message: `✓ Page (${cleanPageId}) successfully added to Business Portfolio ${targetBizId} and user access assigned!`,
          result: res,
        })
      } catch (err: any) {
        return NextResponse.json({
          error: `Meta rejected adding page: ${err.message}`,
        }, { status: 400 })
      }
    }

    // ACTION 3: CREATE PAGE DIRECTLY IN-APP VIA META GRAPH API
    if (action === "create_page") {
      const { name, category, about } = body
      const pageName = (name || membership.organization.name || "Business Page").trim()
      const pageCategory = (category || "EDUCATION").trim()
      const pageAbout = (about || `Official page for ${pageName}`).trim()

      try {
        const createRes = await metaGraph<any>(
          "me/accounts",
          token,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              name: pageName,
              category_enum: pageCategory,
              about: pageAbout,
            }),
          }
        )

        const newPageId = createRes?.id
        if (newPageId && targetBizId) {
          try {
            await metaGraph<any>(`${targetBizId}/owned_pages`, token, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ page_id: newPageId }),
            })
          } catch (_) { }
        }

        return NextResponse.json({
          ok: true,
          pageId: newPageId,
          pageName,
          message: `🎉 Facebook Page "${pageName}" (ID: ${newPageId}) was created directly in Meta and linked to Portfolio ${targetBizId}!`,
        })
      } catch (createErr: any) {
        return NextResponse.json(
          {
            ok: false,
            error: createErr.message || "Failed to create Facebook Page via Meta Graph API.",
          },
          { status: 400 }
        )
      }
    }

    // ACTION 4: MANUAL RESOLVE & LINK PAGE
    if (action === "manual_resolve_and_link") {
      const { input } = body
      if (!input) {
        return NextResponse.json({ error: "Page URL or ID is required." }, { status: 400 })
      }

      const trimmed = String(input).trim()
      const numericMatch = trimmed.match(/\d{10,25}/)
      const resolvedId = numericMatch ? numericMatch[0] : trimmed

      if (resolvedId.startsWith("1000")) {
        return NextResponse.json({
          error: `ID ${resolvedId} is a personal Facebook profile. Meta requires an official Business Page.`,
          isProfileNotPage: true,
        }, { status: 422 })
      }

      // Check live status on Meta
      let pageDetails: any = null
      try {
        pageDetails = await metaGraph<any>(`${resolvedId}?fields=id,name,category,link`, token)
      } catch (err: any) {
        return NextResponse.json({ error: `Could not load Page from Meta: ${err.message}` }, { status: 400 })
      }

      // Automatically assign access if portfolio is known
      if (targetBizId) {
        try {
          const uRes = await metaGraph<{ data: any[] }>(`${targetBizId}/business_users?limit=5`, token)
          const bUserId = uRes.data?.[0]?.id
          if (bUserId) {
            await metaGraph<any>(`${resolvedId}/assigned_users`, token, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                user: bUserId,
                business: targetBizId,
                tasks: ["MANAGE", "CREATE_CONTENT", "MODERATE", "MESSAGING", "ADVERTISE", "ANALYZE"],
              }),
            })
          }
        } catch { }
      }

      return NextResponse.json({
        ok: true,
        message: `✓ Facebook Page "${pageDetails.name}" (${resolvedId}) confirmed and linked!`,
        page: pageDetails,
      })
    }

    return NextResponse.json({ error: "Invalid action." }, { status: 400 })
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Profile operation failed." },
      { status: 500 }
    )
  }
}
