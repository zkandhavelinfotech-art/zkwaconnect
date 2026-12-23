import { getSession } from "@/lib/auth/session"
import { prisma } from "@/lib/db/prisma"
import { decryptMetaToken } from "@/lib/meta/token"

export async function getOnboardingOrganizationId() {
  const session = await getSession()
  if (!session?.user || session.user.status !== "ACTIVE") return null
  return session.user.memberships[0]?.organizationId ?? null
}

export async function getMetaAccessToken(organizationId: string) {
  const validToken = { AND: [{ OR: [{ tokenExpiresAt: null }, { tokenExpiresAt: { gt: new Date() } }] }] }
  let connection = await prisma.metaConnection.findFirst({
    where: { organizationId, status: "CONNECTED", authorizationPurpose: "WHATSAPP", accessTokenEncrypted: { not: null }, ...validToken },
    orderBy: { updatedAt: "desc" },
    select: { accessTokenEncrypted: true },
  })
  connection ||= await prisma.metaConnection.findFirst({ where: { organizationId, status: "CONNECTED", OR: [{ authorizationPurpose: "META" }, { authorizationPurpose: null }],
    accessTokenEncrypted: { not: null }, ...validToken }, orderBy: { updatedAt: "desc" }, select: { accessTokenEncrypted: true } })

  if (!connection?.accessTokenEncrypted) return null
  return decryptMetaToken(connection.accessTokenEncrypted)
}

/** Use a purpose-specific Meta credential when present, falling back only to legacy shared rows. */
export async function getMetaAccessTokenForPurpose(organizationId: string, purpose: "WHATSAPP" | "META_ADS" | "META_SOCIAL" | "META_COMMERCE") {
  const validToken = { AND: [{ OR: [{ tokenExpiresAt: null }, { tokenExpiresAt: { gt: new Date() } }] }] }
  let connection = await prisma.metaConnection.findFirst({ where: { organizationId, status: "CONNECTED", authorizationPurpose: purpose,
    accessTokenEncrypted: { not: null }, ...validToken }, orderBy: { updatedAt: "desc" }, select: { accessTokenEncrypted: true } })
  if (!connection) {
    const candidates = await prisma.metaConnection.findMany({ where: { organizationId, status: "CONNECTED", accessTokenEncrypted: { not: null }, ...validToken },
      orderBy: { updatedAt: "desc" }, select: { accessTokenEncrypted: true, authorizationPurpose: true, grantedScopes: true } })
    const requiredScope = purpose === "WHATSAPP" ? "whatsapp_business_messaging" : purpose === "META_ADS" ? "ads_read"
      : purpose === "META_SOCIAL" ? "instagram_basic" : "catalog_management"
    connection = candidates.find(item => Array.isArray(item.grantedScopes) && item.grantedScopes.includes(requiredScope))
      || candidates.find(item => !item.authorizationPurpose || item.authorizationPurpose === "META")
      || null
  }
  return connection?.accessTokenEncrypted ? decryptMetaToken(connection.accessTokenEncrypted) : null
}

// Selects the token connected to the exact Business Portfolio that owns a WABA.
// A WABA with an assigned portfolio must never silently use a different portfolio's token.
export async function getMetaAccessTokenForWaba(organizationId: string, wabaId: string) {
  const waba = await prisma.waba.findFirst({ where: { organizationId, wabaId }, select: { metaBusinessId: true } })
  if (!waba) return null

  const validToken = { AND: [{ OR: [{ tokenExpiresAt: null }, { tokenExpiresAt: { gt: new Date() } }] }] }
  let connection = null
  if (waba.metaBusinessId) {
    connection = await prisma.metaConnection.findFirst({
      where: {
        organizationId,
        status: "CONNECTED",
        authorizationPurpose: "WHATSAPP",
        accessTokenEncrypted: { not: null },
        businessManagerId: waba.metaBusinessId,
        ...validToken,
      },
      orderBy: { updatedAt: "desc" },
      select: { accessTokenEncrypted: true },
    })
    connection ||= await prisma.metaConnection.findFirst({ where: { organizationId, status: "CONNECTED", OR: [{ authorizationPurpose: "META" }, { authorizationPurpose: null }],
      accessTokenEncrypted: { not: null }, businessManagerId: waba.metaBusinessId, ...validToken }, orderBy: { updatedAt: "desc" }, select: { accessTokenEncrypted: true } })
    if (!connection?.accessTokenEncrypted) return null
  }

  if (!connection?.accessTokenEncrypted) {
    connection = await prisma.metaConnection.findFirst({
      where: {
        organizationId,
        status: "CONNECTED",
        authorizationPurpose: "WHATSAPP",
        accessTokenEncrypted: { not: null },
        ...validToken,
      },
      orderBy: { updatedAt: "desc" },
      select: { accessTokenEncrypted: true },
    })
  }

  connection ||= await prisma.metaConnection.findFirst({ where: { organizationId, status: "CONNECTED", OR: [{ authorizationPurpose: "META" }, { authorizationPurpose: null }],
    accessTokenEncrypted: { not: null }, ...validToken }, orderBy: { updatedAt: "desc" }, select: { accessTokenEncrypted: true } })
  if (!connection?.accessTokenEncrypted) return null
  return decryptMetaToken(connection.accessTokenEncrypted)
}
