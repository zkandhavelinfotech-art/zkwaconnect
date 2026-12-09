"use client"

import { useEffect, useRef, useState } from "react"

declare global { interface Window { turnstile?: { render: (element: HTMLElement, options: Record<string, unknown>) => string; remove: (id: string) => void } } }

function cleanSiteKey(value: string | null | undefined): string {
  const cleaned = (value || "").trim().replace(/^["']|["']$/g, "")
  if (!cleaned || /^your[-_]/i.test(cleaned)) return ""
  return cleaned
}

export function Turnstile({ onToken }: { onToken: (token: string) => void }) {
  const [sitekey, setSitekey] = useState<string>(() => cleanSiteKey(process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY))
  const [lookupDone, setLookupDone] = useState<boolean>(() => Boolean(cleanSiteKey(process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY)))
  const [loadError, setLoadError] = useState<string>("")
  const host = useRef<HTMLDivElement>(null)
  const callback = useRef(onToken)
  callback.current = onToken

  useEffect(() => {
    if (sitekey) return
    let active = true
    fetch("/api/health", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((body: { turnstileSiteKey?: string | null } | null) => {
        if (!active) return
        const runtimeKey = cleanSiteKey(body?.turnstileSiteKey)
        if (runtimeKey) setSitekey(runtimeKey)
        setLookupDone(true)
      })
      .catch(() => {
        if (active) setLookupDone(true)
      })
    return () => { active = false }
  }, [sitekey])

  useEffect(() => {
    if (!sitekey || !host.current) return
    setLoadError("")
    let widget = ""
    const render = () => {
      if (host.current && window.turnstile && !widget) {
        widget = window.turnstile.render(host.current, {
          sitekey,
          callback: (token: string) => callback.current(token),
          "expired-callback": () => callback.current(""),
          "error-callback": () => {
            callback.current("")
            setLoadError("Cloudflare verification failed to initialize. Refresh the page and verify zkwaconnect.in is listed in Cloudflare Turnstile Hostname Management.")
          },
          theme: "light",
        })
      }
    }
    const existing = document.querySelector<HTMLScriptElement>('script[data-zk-turnstile="1"]')
    if (existing) {
      if (window.turnstile) {
        render()
        return () => { if (widget) window.turnstile?.remove(widget) }
      }
      const timer = window.setInterval(() => { if (window.turnstile) { window.clearInterval(timer); render() } }, 100)
      const failTimer = window.setTimeout(() => {
        if (!window.turnstile) {
          window.clearInterval(timer)
          setLoadError("Unable to load Cloudflare anti-bot verification script. Allow challenges.cloudflare.com or refresh the page.")
        }
      }, 10000)
      return () => {
        window.clearInterval(timer)
        window.clearTimeout(failTimer)
        if (widget) window.turnstile?.remove(widget)
      }
    }
    const script = document.createElement("script")
    script.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit"
    script.async = true
    script.defer = true
    script.dataset.zkTurnstile = "1"
    script.onload = render
    script.onerror = () => setLoadError("Unable to load Cloudflare anti-bot verification script. Allow challenges.cloudflare.com or refresh the page.")
    document.head.appendChild(script)
    return () => { if (widget) window.turnstile?.remove(widget) }
  }, [sitekey])

  if (!sitekey) {
    if (!lookupDone) {
      return (
        <div className="rounded-lg border border-border bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
          Loading anti-bot verification...
        </div>
      )
    }
    return (
      <div className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900">
        Anti-bot verification widget could not load because <strong>NEXT_PUBLIC_TURNSTILE_SITE_KEY</strong> is missing in production environment variables. Add both <code>NEXT_PUBLIC_TURNSTILE_SITE_KEY</code> and <code>TURNSTILE_SECRET_KEY</code> and restart the Node.js app.
      </div>
    )
  }

  return (
    <div className="space-y-1.5">
      <div ref={host} style={{ minHeight: 65 }} />
      {loadError ? (
        <div className="rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-xs text-red-800">{loadError}</div>
      ) : null}
    </div>
  )
}
