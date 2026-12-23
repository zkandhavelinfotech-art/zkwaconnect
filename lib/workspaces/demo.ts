export const DEMO_WORKSPACE_SLUGS = [
  "demo-org",
  "muruga-homecare-service-demo",
  "sai-mangala-homecare-service-demo",
 ] as const

const DEMO_WORKSPACE_SLUG_SET: ReadonlySet<string> = new Set(DEMO_WORKSPACE_SLUGS)

export function isDemoWorkspaceSlug(slug: string | null | undefined): boolean {
  return Boolean(slug && DEMO_WORKSPACE_SLUG_SET.has(slug.trim().toLowerCase()))
}
