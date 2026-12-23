import test from "node:test"
import assert from "node:assert/strict"
import { metaGraphAll } from "@/lib/meta/graph"

test("Meta Graph edge sync follows all pages without moving the token into the URL", async () => {
  const originalFetch = globalThis.fetch
  const requests: { url: string; authorization: string | null }[] = []
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input)
    const headers = new Headers(init?.headers)
    requests.push({ url, authorization: headers.get("Authorization") })
    const body = requests.length === 1
      ? { data: [{ id: "first" }], paging: { next: "https://graph.facebook.com/v27.0/123/message_templates?after=cursor" } }
      : { data: [{ id: "second" }] }
    return new Response(JSON.stringify(body), { status: 200, headers: { "Content-Type": "application/json" } })
  }) as typeof fetch

  try {
    const rows = await metaGraphAll<{ id: string }>("123/message_templates?limit=1", "server-secret")
    assert.deepEqual(rows.map(row => row.id), ["first", "second"])
    assert.equal(requests.length, 2)
    assert.deepEqual(requests.map(request => request.authorization), ["Bearer server-secret", "Bearer server-secret"])
    assert.ok(requests.every(request => !request.url.includes("access_token")))
  } finally {
    globalThis.fetch = originalFetch
  }
})

test("Meta Graph pagination stops rather than silently returning a partial edge", async () => {
  const originalFetch = globalThis.fetch
  globalThis.fetch = (async () => new Response(JSON.stringify({ data: [{ id: "page" }],
    paging: { next: "https://graph.facebook.com/v27.0/123/message_templates?after=cursor" } }), { status: 200 })) as typeof fetch
  try {
    await assert.rejects(() => metaGraphAll("123/message_templates?limit=1", "server-secret", 1), /pagination exceeded/)
  } finally {
    globalThis.fetch = originalFetch
  }
})
