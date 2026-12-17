"use client"

import Link from "next/link"
import { useEffect, useRef, useState } from "react"

const links = [
  { href: "/app/settings", icon: "💬", label: "WhatsApp Profile" },
  { href: "/app/developers", icon: "⌘", label: "Developer Settings" },
  { href: "/app/contacts", icon: "👤", label: "Contact Settings" },
  { href: "/app/contacts#tags", icon: "🏷️", label: "Manage Tags" },
  { href: "/app/inbox/settings", icon: "🎧", label: "Agent Settings" },
  { href: "/app/team#role-permissions", icon: "🔑", label: "Role Permissions" },
  { href: "/app/team#team-members", icon: "👥", label: "Manage Teams" },
  { href: "/app/billing#invoices", icon: "🧾", label: "Invoices" },
  { href: "/app/billing#subscription", icon: "💳", label: "Manage Subscription" },
  { href: "/app/inbox/settings#quick-replies", icon: "⚡", label: "Quick Replies" },
]

export function SettingsMenu() {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const close = (event: MouseEvent) => { if (!ref.current?.contains(event.target as Node)) setOpen(false) }
    const escape = (event: KeyboardEvent) => { if (event.key === "Escape") setOpen(false) }
    document.addEventListener("mousedown", close)
    document.addEventListener("keydown", escape)
    return () => { document.removeEventListener("mousedown", close); document.removeEventListener("keydown", escape) }
  }, [open])

  return <div ref={ref} style={{ position: "relative" }}>
    <button type="button" aria-label="Settings" title="Settings" aria-haspopup="menu" aria-expanded={open}
      onClick={() => setOpen(value => !value)}
      style={{ width: 38, height: 38, borderRadius: 10, border: "1px solid rgba(255,255,255,.24)", background: "rgba(255,255,255,.08)", color: "#fff", fontSize: 21, cursor: "pointer" }}>⚙</button>
    {open && <div role="menu" aria-label="Settings" style={{ position: "absolute", right: 0, top: "calc(100% + 10px)", width: 470, maxWidth: "calc(100vw - 24px)", maxHeight: "min(72vh, 650px)", overflowY: "auto", padding: 12,
      display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 10, background: "#fff", border: "1px solid #e2e8f0", borderRadius: 16,
      boxShadow: "0 16px 40px rgba(15,23,42,.22)", zIndex: 90 }}>
      {links.map(item => <Link key={item.label} role="menuitem" href={item.href} onClick={() => setOpen(false)}
        style={{ minHeight: 82, display: "flex", flexDirection: "column", justifyContent: "center", gap: 10, padding: "12px 14px", border: "1px solid #edf0f4", borderRadius: 12,
          background: "#fbfcfd", color: "#0f172a", textDecoration: "none", fontSize: 14, fontWeight: 600 }}>
        <span aria-hidden="true" style={{ display: "grid", placeItems: "center", width: 34, height: 34, borderRadius: 10, background: "#dcf8c6", color: "#075e54", fontSize: 18 }}>{item.icon}</span>
        {item.label}
      </Link>)}
    </div>}
  </div>
}
