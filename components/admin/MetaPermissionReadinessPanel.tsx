"use client"

import { useEffect, useState } from "react"

type PermissionStatus = { permission: string; description: string; approvalStatus: "APPROVED_LIVE" | "UNAPPROVED" | "NOT_RETURNED"; directSubmissionUrl: string }
type Snapshot = { appId: string; appName: string; businessId: string; permissionsStatus: PermissionStatus[]; errorNote: string | null; appDetailsError: string | null }

export default function MetaPermissionReadinessPanel({ configuredAppId }: { configuredAppId: string }) {
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null)
  const [error, setError] = useState("")
  useEffect(() => {
    let active = true
    fetch("/api/meta/permissions-request", { cache: "no-store" }).then(async response => {
      const body = await response.json()
      if (!response.ok) throw new Error(body.error || "Could not read Meta permission status.")
      if (active) setSnapshot(body)
    }).catch(reason => { if (active) setError(reason instanceof Error ? reason.message : "Could not read Meta permission status.") })
    return () => { active = false }
  }, [])
  const id = snapshot?.appId || configuredAppId
  return <section style={{ background: "#172235", border: "1px solid rgba(255,255,255,.12)", borderRadius: 10, padding: 16, marginBottom: 16 }}>
    <h4 style={{ color: "#fff", fontSize: 14, margin: "0 0 6px" }}>Live Meta permission readiness</h4>
    <p style={{ color: "#cbd5e1", fontSize: 12, lineHeight: 1.55, margin: "0 0 12px" }}>
      App {id || "not configured"}. This checks the permission approval status Meta returns. It does not confirm that the app is active, that a tenant granted each scope, or that Tech Provider verification is current.
    </p>
    {error ? <div role="alert" style={{ color: "#fecaca", background: "rgba(127,29,29,.3)", padding: 10, borderRadius: 7, fontSize: 12 }}>{error}</div>
      : !snapshot ? <div style={{ color: "#94a3b8", fontSize: 12 }}>Checking Meta…</div>
      : <>
        {snapshot.errorNote && <div style={{ color: "#fde68a", fontSize: 12, marginBottom: 10 }}>Permission status could not be read: {snapshot.errorNote}</div>}
        {snapshot.appDetailsError && <div style={{ color: "#fde68a", fontSize: 12, marginBottom: 10 }}>App details could not be read: {snapshot.appDetailsError}</div>}
        <div style={{ display: "grid", gap: 8 }}>
          {snapshot.permissionsStatus.map(permission => {
            const approved = permission.approvalStatus === "APPROVED_LIVE"
            const label = approved ? "META: LIVE" : permission.approvalStatus === "UNAPPROVED" ? "META: UNAPPROVED" : "META: NOT RETURNED"
            return <div key={permission.permission} style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", background: "rgba(15,23,42,.6)", border: "1px solid rgba(148,163,184,.15)", borderRadius: 7, padding: "9px 10px" }}>
              <code style={{ color: "#bae6fd", fontSize: 11 }}>{permission.permission}</code>
              <span style={{ color: approved ? "#86efac" : "#fde68a", fontSize: 10, fontWeight: 800 }}>{label}</span>
              <a href={permission.directSubmissionUrl} target="_blank" rel="noreferrer" style={{ color: "#93c5fd", fontSize: 11, fontWeight: 700, marginLeft: "auto" }}>Review in Meta ↗</a>
            </div>
          })}
        </div>
        <p style={{ color: "#94a3b8", fontSize: 11, lineHeight: 1.5, margin: "12px 0 0" }}>
          ZKWAConnect can inspect permissions and manage tenant OAuth/assets when Meta permits it. Meta’s app activation, Advanced Access review, and Tech Provider verification are controlled by Meta; the API does not expose an in-app approval operation.
        </p>
      </>}
  </section>
}
