import { GET as getOpenApi } from "../openapi.json/route"

export const runtime = "nodejs"

export async function GET() {
  return getOpenApi()
}
