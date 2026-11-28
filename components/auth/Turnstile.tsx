"use client"

import { useEffect, useRef } from "react"

declare global { interface Window { turnstile?: { render: (element: HTMLElement, options: Record<string, unknown>) => string; remove: (id: string) => void } } }

export function Turnstile({ onToken }: { onToken: (token: string) => void }) {
  const sitekey = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY
  const host = useRef<HTMLDivElement>(null)
  const callback = useRef(onToken)
  callback.current = onToken
  useEffect(() => {
    if (!sitekey || !host.current) return
    let widget = ""
    const render = () => { if (host.current && window.turnstile && !widget) widget = window.turnstile.render(host.current, {
      sitekey, callback: (token: string) => callback.current(token), "expired-callback": () => callback.current(""), "error-callback": () => callback.current(""), theme: "light",
    }) }
    const existing = document.querySelector<HTMLScriptElement>('script[data-zk-turnstile="1"]')
    if (existing) { const timer = window.setInterval(() => { if (window.turnstile) { window.clearInterval(timer); render() } }, 100); return () => { window.clearInterval(timer); if (widget) window.turnstile?.remove(widget) } }
    const script = document.createElement("script"); script.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit"; script.async = true; script.defer = true; script.dataset.zkTurnstile = "1"; script.onload = render; document.head.appendChild(script)
    return () => { if (widget) window.turnstile?.remove(widget) }
  }, [sitekey])
  if (!sitekey) return null
  return <div ref={host} style={{ minHeight: 65 }} />
}
