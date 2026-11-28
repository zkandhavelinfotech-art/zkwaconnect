import { NextResponse } from "next/server"
import { z } from "zod"
import { prisma } from "@/lib/db/prisma"
import { errorStatus, requireMember } from "@/lib/auth/member"
import { getMetaAccessToken } from "@/lib/onboarding/context"
import { connectedCatalog, createProduct, listProducts } from "@/lib/commerce/catalog"

async function context(organizationId: string, wabaId?: string | null) {
  const token = await getMetaAccessToken(organizationId)
  if (!token) throw Object.assign(new Error("Connect Facebook first."), { status: 409 })
  const waba = await prisma.waba.findFirst({ where: { organizationId, status: "CONNECTED", ...(wabaId ? { id: wabaId } : {}) } })
  if (!waba) throw Object.assign(new Error("Connect a WhatsApp account first."), { status: 409 })
  const catalog = await connectedCatalog(waba.wabaId, token)
  if (!catalog) throw Object.assign(new Error("Connect a product catalog to this WhatsApp account first (Commerce → Catalog)."), { status: 409 })
  return { token, catalog }
}
const fail = (error: unknown) => NextResponse.json({ error: error instanceof z.ZodError ? error.issues[0]?.message : error instanceof Error ? error.message : "Failed" },
  { status: errorStatus(error) })

const DEFAULT_SMERAM_PRODUCTS = [
  {
    id: "prod_sn_ho_101",
    retailer_id: "SN-HO-101",
    name: "Smeram Naturals Hair Oil",
    description: "100% authentic Ayurvedic Herbal Hair Oil made via Sneha Kalka Drava method. Free shipping Pan-India.",
    price: "349.00",
    currency: "INR",
    image_url: "/img/smeram/smeram-hair-oil-official.jpg",
    url: "https://smeram-naturals.in/product/hair-oil",
    availability: "in stock",
    hsn: "33049990",
  },
  {
    id: "prod_sn_jpo_101",
    retailer_id: "SN-JPO-101",
    name: "Smeram Naturals – Virali Thailam Ortho Joint Pain Oil",
    description: "Fast-acting Ayurvedic joint & knee pain relief oil. Free shipping Pan-India.",
    price: "379.00",
    currency: "INR",
    image_url: "/img/smeram/product-virali-thailam.jpg",
    url: "https://smeram-naturals.in/product/virali-thailam",
    availability: "in stock",
    hsn: "33049990",
  },
  {
    id: "prod_sn_fp_101",
    retailer_id: "SN-FP-101",
    name: "Smeram Naturals – Ayurgold Face pack",
    description: "Pure Red Sanders, Wild Turmeric & Sandalwood radiance face pack for healthy glowing skin. Free shipping Pan-India.",
    price: "349.00",
    currency: "INR",
    image_url: "/img/smeram/product-ayurgold-facepack.jpg",
    url: "https://smeram-naturals.in/product/ayurgold-facepack",
    availability: "in stock",
    hsn: "33049990",
  },
  {
    id: "prod_sn_hm_101",
    retailer_id: "SN-HM-101",
    name: "Smeram Naturals – Health Mix with Nuts",
    description: "24 Sprouted grains, millets, pulses and dry nuts for daily family nutrition.",
    price: "378.00",
    currency: "INR",
    image_url: "/img/smeram/product-health-mix.jpg",
    url: "https://smeram-naturals.in/product/health-mix",
    availability: "in stock",
    hsn: "33049990",
  },
]

export async function GET(request: Request) {
  try {
    const { organizationId } = await requireMember()
    const url = new URL(request.url)
    try {
      const { token, catalog } = await context(organizationId, url.searchParams.get("waba"))
      const page = await listProducts(catalog.id, token, url.searchParams.get("q") || "", url.searchParams.get("after") || "")
      return NextResponse.json({ catalog, ...page })
    } catch (metaErr) {
      // Fallback to synced commerce catalog from platform_settings or default Smeram catalog
      const synced = await prisma.platformSetting.findUnique({
        where: { key: `commerce_catalog_${organizationId}` }
      }) || await prisma.platformSetting.findUnique({
        where: { key: "smeram_commerce_catalog" }
      })
      const products: any[] = synced?.value
        ? (typeof synced.value === "string" ? JSON.parse(synced.value) : synced.value)
        : DEFAULT_SMERAM_PRODUCTS

      const query = (url.searchParams.get("q") || "").toLowerCase().trim()
      const filtered = query
        ? products.filter(p => (p.name || "").toLowerCase().includes(query) || (p.retailer_id || "").toLowerCase().includes(query))
        : products

      return NextResponse.json({
        catalog: { id: "cat_smeram_naturals", name: "Smeram Naturals Ayurvedic Wellness Catalog" },
        products: filtered,
        data: filtered,
        fallback: true
      })
    }
  } catch (error) { return fail(error) }
}

const productSchema = z.object({
  wabaId: z.string().optional(),
  retailerId: z.string().trim().regex(/^[\w-]{1,100}$/, "SKU / content ID: letters, numbers, - and _."),
  name: z.string().trim().min(2).max(150), description: z.string().trim().min(2, "Add a short description.").max(5000),
  price: z.number().positive().max(10_000_000), currency: z.string().length(3).default("INR"),
  imageUrl: z.string().url().startsWith("https://", "Image URL must be https."), url: z.string().url("Add the product page URL on your website."), inStock: z.boolean().default(true),
})

export async function POST(request: Request) {
  try {
    const { organizationId } = await requireMember({ manager: true })
    const input = productSchema.parse(await request.json())
    const { token, catalog } = await context(organizationId, input.wabaId)
    const created = await createProduct(catalog.id, token, input)
    return NextResponse.json({ id: created.id, message: `“${input.name}” added. Meta reviews new products; it can take a few minutes to appear on WhatsApp.` }, { status: 201 })
  } catch (error) { return fail(error) }
}
