import { NextRequest, NextResponse } from "next/server"
import { getSession } from "@/lib/auth/session"
import { prisma } from "@/lib/db/prisma"
import { decryptMetaToken } from "@/lib/meta/token"
import { metaGraph } from "@/lib/meta/graph"
import { requireMember } from "@/lib/auth/member"
import { workspaceBusinessId } from "@/lib/meta/workspace-assets"
import { z } from "zod"

export const runtime = "nodejs"

async function getConnection(organizationId: string) {
  return prisma.metaConnection.findFirst({
    where: { organizationId, status: "CONNECTED", accessTokenEncrypted: { not: null } },
    orderBy: { updatedAt: "desc" },
  })
}

// GET /api/meta/facebook-pages
// Dynamically discovers all Facebook Pages and Business Portfolios accessible to the authenticated Meta token.
export async function GET(request: NextRequest) {
  try {
    const session = await getSession()
    if (!session?.user) {
      return NextResponse.json({ error: "Sign in to continue." }, { status: 401 })
    }

    const { organizationId } = await requireMember()
    const membership = session.user.memberships.find(item => item.organizationId === organizationId)

    const conn = await getConnection(organizationId)
    const token = conn?.accessTokenEncrypted ? decryptMetaToken(conn.accessTokenEncrypted) : null

    if (!token) {
      return NextResponse.json({
        connected: false,
        businessId: null,
        businessPortfolios: [],
        managedPages: [],
        message: "No active Meta connection. Please connect Meta in Settings.",
      })
    }

    const activeBizId = await workspaceBusinessId(organizationId)
    if (!activeBizId) return NextResponse.json({ connected: true, businessId: null, businessPortfolios: [], managedPages: [],
      message: "Choose this workspace’s Business Portfolio before viewing Facebook Pages." }, { status: 409 })

    // 1. Discover all Business Portfolios from Meta Graph API
    let rawBusinesses: any[] = []
    try {
      const bizRes = await metaGraph<{ data: any[] }>(
        "me/businesses?fields=id,name,verification_status,created_time,primary_page&limit=50",
        token
      )
      rawBusinesses = bizRes.data || []
    } catch (bizErr) {
      console.warn("[FB_PAGES_BIZ_DISCOVERY_NOTE]", bizErr)
    }
    rawBusinesses = rawBusinesses.filter(business => business.id === activeBizId)

    // Ensure activeBizId is represented if not in list
    if (activeBizId && !rawBusinesses.some(b => b.id === activeBizId)) {
      try {
        const directBiz = await metaGraph<any>(`${activeBizId}?fields=id,name,verification_status`, token)
        if (directBiz?.id) rawBusinesses.unshift(directBiz)
      } catch {
        rawBusinesses.unshift({ id: activeBizId, name: membership?.organization?.name || "Primary Portfolio" })
      }
    }

    // 2. Fetch User-Managed Pages directly from Facebook account
    let userPages: any[] = []
    try {
      const pagesRes = await metaGraph<{ data: any[] }>(
        "me/accounts?fields=id,name,category,link,tasks,is_published,access_token,instagram_business_account{id,username}&limit=100",
        token
      )
      userPages = pagesRes.data || []
    } catch (pagesErr) {
      console.warn("[FB_PAGES_USER_PAGES_NOTE]", pagesErr)
    }

    // 3. For each Business Portfolio, fetch owned and client pages
    const businessPortfolios = await Promise.all(
      rawBusinesses.map(async biz => {
        let ownedPages: any[] = []
        let clientPages: any[] = []

        try {
          const ownedRes = await metaGraph<{ data: any[] }>(
            `${biz.id}/owned_pages?fields=id,name,category,link,verification_status,tasks&limit=50`,
            token
          )
          ownedPages = ownedRes.data || []
        } catch {}

        try {
          const clientRes = await metaGraph<{ data: any[] }>(
            `${biz.id}/client_pages?fields=id,name,category,link,tasks&limit=50`,
            token
          )
          clientPages = clientRes.data || []
        } catch {}

        return {
          businessId: biz.id,
          businessName: biz.name || `Portfolio ${biz.id}`,
          verificationStatus: biz.verification_status || "UNKNOWN",
          ownedPages: ownedPages.map(p => ({
            id: p.id,
            name: p.name,
            category: p.category,
            link: p.link || `https://www.facebook.com/${p.id}`,
          })),
          clientPages: clientPages.map(p => ({
            id: p.id,
            name: p.name,
            category: p.category,
            link: p.link || `https://www.facebook.com/${p.id}`,
          })),
        }
      })
    )

    // 4. Map and Merge Managed Pages across User Account AND Business Portfolios
    const allDiscoveredPagesMap = new Map<string, any>()

    // First add user personal managed pages from me/accounts
    for (const p of userPages) {
      const tasks = Array.isArray(p.tasks) ? p.tasks : []
      const hasFullControl = tasks.includes("MANAGE") || tasks.includes("CREATE_CONTENT")
      allDiscoveredPagesMap.set(p.id, {
        id: p.id,
        name: p.name,
        category: p.category || "General",
        link: p.link || `https://www.facebook.com/${p.id}`,
        isPublished: Boolean(p.is_published ?? true),
        source: "personal_account",
        tasks,
        hasFullControl,
        instagram: p.instagram_business_account ? {
          id: p.instagram_business_account.id,
          username: p.instagram_business_account.username,
        } : null,
        approvalUrl: `https://business.facebook.com/latest/settings/pages?business_id=${activeBizId || rawBusinesses[0]?.id || ""}`,
      })
    }

    // Merge pages from all business portfolios so portfolio-owned pages are never missed
    for (const bp of businessPortfolios) {
      for (const p of (bp.ownedPages || [])) {
        if (!allDiscoveredPagesMap.has(p.id)) {
          allDiscoveredPagesMap.set(p.id, {
            id: p.id,
            name: p.name,
            category: p.category || "Business Asset",
            link: p.link || `https://www.facebook.com/${p.id}`,
            isPublished: true,
            source: "portfolio_owned",
            portfolioId: bp.businessId,
            portfolioName: bp.businessName,
            tasks: ["MANAGE"],
            hasFullControl: true,
            approvalUrl: `https://business.facebook.com/latest/settings/pages?business_id=${bp.businessId}`,
          })
        }
      }
      for (const p of (bp.clientPages || [])) {
        if (!allDiscoveredPagesMap.has(p.id)) {
          allDiscoveredPagesMap.set(p.id, {
            id: p.id,
            name: p.name,
            category: p.category || "Partner Client Asset",
            link: p.link || `https://www.facebook.com/${p.id}`,
            isPublished: true,
            source: "portfolio_client",
            portfolioId: bp.businessId,
            portfolioName: bp.businessName,
            tasks: ["ADVERTISE"],
            hasFullControl: false,
            approvalUrl: `https://business.facebook.com/latest/settings/pages?business_id=${bp.businessId}`,
          })
        }
      }
    }

    const selectedPortfolio = businessPortfolios[0]
    const allowedPageIds = new Set([...(selectedPortfolio?.ownedPages || []), ...(selectedPortfolio?.clientPages || [])].map(page => page.id))
    const managedPages = Array.from(allDiscoveredPagesMap.values()).filter(page => allowedPageIds.has(page.id))

    return NextResponse.json({
      connected: true,
      businessId: activeBizId || rawBusinesses[0]?.id || null,
      businessPortfolios,
      managedPages,
      userManagedPages: managedPages,
    })
  } catch (error: any) {
    console.error("[FB_PAGES_GET_ERROR]", error)
    return NextResponse.json(
      { error: error?.message || "Failed to load Facebook Pages." },
      { status: 500 }
    )
  }
}

// POST /api/meta/facebook-pages
// Handles page requests, agency partner assignment, claiming pages, and in-app creation.
export async function POST(request: NextRequest) {
  try {
    const { organizationId } = await requireMember({ manager: true })

    const conn = await getConnection(organizationId)
    const token = conn?.accessTokenEncrypted ? decryptMetaToken(conn.accessTokenEncrypted) : null

    if (!token) {
      return NextResponse.json({ error: "No active Meta connection found." }, { status: 409 })
    }

    const body = z.object({
      action: z.enum(["request_page_access", "assign_partner", "claim_page", "create_page"]),
      pageId: z.string().regex(/^\d+$/).optional(),
      businessId: z.string().regex(/^\d+$/).optional(),
      partnerBusinessId: z.string().regex(/^\d+$/).optional(),
      permittedTasks: z.array(z.enum(["MANAGE", "CREATE_CONTENT", "MODERATE", "MESSAGING", "ADVERTISE", "ANALYZE"])).optional(),
      name: z.string().trim().min(2).max(120).optional(),
      category: z.string().trim().max(80).optional(),
      about: z.string().trim().max(255).optional(),
    }).parse(await request.json())
    const { action } = body
    const targetBizId = await workspaceBusinessId(organizationId)
    if (!targetBizId) return NextResponse.json({ error: "Choose this workspace’s Business Portfolio before managing Pages." }, { status: 409 })
    if (body.businessId && body.businessId !== targetBizId)
      return NextResponse.json({ error: "That Business Portfolio is not linked to this client workspace." }, { status: 403 })

    // ACTION 1: REQUEST PAGE ACCESS
    if (action === "request_page_access") {
      const { pageId } = body
      if (!pageId) return NextResponse.json({ error: "Page ID is required." }, { status: 400 })

      const cleanPageId = pageId
      if (!targetBizId) return NextResponse.json({ error: "Select a Business Portfolio first." }, { status: 409 })
      const targetBiz = targetBizId

      try {
        const res = await metaGraph<any>(
          `${targetBiz}/pages`,
          token,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              page_id: cleanPageId,
              permitted_tasks: ["MANAGE", "CREATE_CONTENT", "MODERATE", "MESSAGING", "ADVERTISE", "ANALYZE"],
            }),
          }
        )

        return NextResponse.json({
          ok: true,
          pageId: cleanPageId,
          message: `✓ Page access request submitted successfully to Meta!`,
          result: res,
        })
      } catch (err: any) {
        return NextResponse.json({
          ok: false,
          error: `Meta rejected page access request: ${err.message}`,
        }, { status: 422 })
      }
    }

    // ACTION 2: ASSIGN PARTNER TO PAGE
    if (action === "assign_partner") {
      const { pageId, partnerBusinessId, permittedTasks } = body
      if (!pageId || !partnerBusinessId) {
        return NextResponse.json({ error: "Both Page ID and Partner Business ID are required." }, { status: 400 })
      }

      const tasksToAssign = Array.isArray(permittedTasks) && permittedTasks.length > 0
        ? permittedTasks
        : ["MANAGE", "CREATE_CONTENT", "MODERATE", "MESSAGING", "ADVERTISE", "ANALYZE"]

      try {
        const res = await metaGraph<any>(
          `${pageId}/assigned_partners`,
          token,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              business: partnerBusinessId,
              tasks: tasksToAssign,
            }),
          }
        )

        return NextResponse.json({
          ok: true,
          pageId,
          partnerBusinessId,
          message: `✓ Partner (${partnerBusinessId}) assigned to Page (${pageId}) successfully!`,
          result: res,
        })
      } catch (err: any) {
        return NextResponse.json({
          ok: false,
          error: `Meta rejected partner assignment: ${err.message}`,
        }, { status: 422 })
      }
    }

    // ACTION 3: CLAIM PAGE INTO BUSINESS PORTFOLIO
    if (action === "claim_page") {
      const { pageId, businessId } = body
      const bizId = businessId || targetBizId
      if (!pageId || !bizId) {
        return NextResponse.json({ error: "Page ID and Business Portfolio ID are required." }, { status: 400 })
      }

      try {
        const res = await metaGraph<any>(
          `${bizId}/owned_pages`,
          token,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ page_id: pageId }),
          }
        )

        return NextResponse.json({
          ok: true,
          message: `✓ Page ${pageId} successfully added to Business Portfolio ${bizId}!`,
          result: res,
        })
      } catch (err: any) {
        return NextResponse.json({
          ok: false,
          error: `Meta rejected claiming page: ${err.message}`,
        }, { status: 422 })
      }
    }

    // ACTION 4: CREATE PAGE IN-APP
    if (action === "create_page") {
      const { name, category, about } = body
      if (!name) return NextResponse.json({ error: "Page Name is required." }, { status: 400 })

      try {
        const res = await metaGraph<{ id: string }>(
          "me/accounts",
          token,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              name,
              category: category || "EDUCATION",
              about: about || `Official Facebook Page for ${name}`,
            }),
          }
        )

        // If targetBizId exists, claim the created page into the business portfolio
        if (targetBizId && res.id) {
          try {
            await metaGraph(`${targetBizId}/owned_pages`, token, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ page_id: res.id }),
            })
          } catch (claimErr) {
            console.warn("[AUTO_CLAIM_CREATED_PAGE_NOTE]", claimErr)
          }
        }

        return NextResponse.json({
          ok: true,
          pageId: res.id,
          pageName: name,
          message: `🎉 Facebook Page "${name}" created successfully (ID: ${res.id})!`,
        })
      } catch (err: any) {
        return NextResponse.json({
          ok: false,
          error: `Meta rejected page creation: ${err.message}`,
        }, { status: 422 })
      }
    }

    return NextResponse.json({ error: "Invalid action." }, { status: 400 })
  } catch (error: any) {
    console.error("[FB_PAGES_POST_ERROR]", error)
    return NextResponse.json(
      { error: error?.message || "Operation failed." },
      { status: 500 }
    )
  }
}
