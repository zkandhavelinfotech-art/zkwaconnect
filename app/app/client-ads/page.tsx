"use client"
import { useEffect, useState } from "react"

type Row = { date: string; platform: "META" | "GOOGLE"; clientName: string; accountId: string; accountName: string; campaignId: string; campaignName: string; currency: string; spend: number; impressions: number; clicks: number; conversions: number; conversionValue: number | null }
type Campaign = { platform: "META" | "GOOGLE"; accountId: string; accountName: string; currency: string; id: string; name: string; status: string; objective: string; dailyBudget: number | null; startDate: string | null; endDate: string | null }
type Data = { report: any; campaigns: Campaign[]; platformAccess: { meta: { connected: boolean; accounts: { id: string; name: string; currency: string }[] }; google: { connected: boolean; accounts: { id: string; name: string; currency: string }[] } }; warnings: string[] }
const day = (date: Date) => date.toISOString().slice(0, 10)
const box: React.CSSProperties = { background: "white", border: "1px solid #e2e8f0", borderRadius: 10, padding: 16, marginBottom: 14 }
const field: React.CSSProperties = { minHeight: 38, border: "1px solid #cbd5d3", borderRadius: 6, padding: "7px 9px", background: "white", fontSize: 12 }
const money = (value: number, currency: string) => `${currency} ${Number(value || 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`

export default function ClientAdvertisingPage() {
  const [to, setTo] = useState(day(new Date(Date.now() - 86400000)))
  const [from, setFrom] = useState(day(new Date(Date.now() - 30 * 86400000)))
  const [platform, setPlatform] = useState("ALL")
  const [data, setData] = useState<Data | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState("")
  async function load() {
    setLoading(true); setError("")
    try {
      const query = new URLSearchParams({ dateFrom: from, dateTo: to, platform, granularity: "daily" })
      const response = await fetch(`/api/client/advertising?${query}`, { cache: "no-store" }); const body = await response.json()
      if (!response.ok) throw new Error(body.error || "Could not load advertising activity.")
      setData(body)
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Could not load advertising activity.") }
    finally { setLoading(false) }
  }
  useEffect(() => { load() }, [])
  async function download(format: "pdf" | "xlsx") {
    setError("")
    const query = new URLSearchParams({ dateFrom: from, dateTo: to, platform, granularity: "daily", format })
    try {
      const response = await fetch(`/api/client/advertising?${query}`, { cache: "no-store" })
      if (!response.ok) { const body = await response.json(); throw new Error(body.error || "Report download failed.") }
      const blob = await response.blob(), url = URL.createObjectURL(blob), anchor = document.createElement("a")
      anchor.href = url; anchor.download = `advertising-report-${from}-to-${to}.${format}`; anchor.click(); URL.revokeObjectURL(url)
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Report download failed.") }
  }
  const report = data?.report, totals = report?.totals
  const currencies = report?.currencies || []
  const metricsByCampaign = new Map<string, { spend: number; impressions: number; clicks: number; conversions: number }>()
  for (const row of report?.rows || []) { const key = `${row.platform}:${row.accountId}:${row.campaignId}`; const metric = metricsByCampaign.get(key) || { spend: 0, impressions: 0, clicks: 0, conversions: 0 }; metric.spend += row.spend; metric.impressions += row.impressions; metric.clicks += row.clicks; metric.conversions += row.conversions; metricsByCampaign.set(key, metric) }
  return <main style={{ maxWidth: 1180, margin: "0 auto", padding: "20px 16px 44px", color: "#0f172a" }}>
    <header style={{ marginBottom: 16 }}><h1 style={{ fontSize: 22, margin: "0 0 4px" }}>Advertising activity</h1><p style={{ color: "#64748b", margin: 0, fontSize: 13 }}>Read-only performance and campaign reporting for your current business workspace.</p>{report?.clients?.[0]?.name && <div style={{ marginTop: 7, color: "#075e54", fontWeight: 700, fontSize: 13 }}>{report.clients[0].name}</div>}</header>
    {error && <div role="alert" style={{ ...box, background: "#fff1f0", color: "#9f2d22" }}>{error}</div>}
    <section style={{ ...box, display: "flex", flexWrap: "wrap", gap: 8, alignItems: "end" }}>
      <label style={{ display: "grid", gap: 4, fontSize: 11 }}>From<input type="date" value={from} max={to} onChange={event => setFrom(event.target.value)} style={field} /></label>
      <label style={{ display: "grid", gap: 4, fontSize: 11 }}>To<input type="date" value={to} min={from} max={day(new Date(Date.now() - 86400000))} onChange={event => setTo(event.target.value)} style={field} /></label>
      <label style={{ display: "grid", gap: 4, fontSize: 11 }}>Platform<select value={platform} onChange={event => setPlatform(event.target.value)} style={field}><option value="ALL">All connected</option><option value="META">Meta Ads</option><option value="GOOGLE">Google Ads</option></select></label>
      <button type="button" onClick={load} disabled={loading} style={{ ...field, background: "#075e54", color: "white", fontWeight: 700 }}>{loading ? "Loading…" : "Refresh report"}</button>
      <button type="button" onClick={() => download("pdf")} style={field}>Download PDF</button><button type="button" onClick={() => download("xlsx")} style={field}>Download Excel</button>
    </section>
    <section style={box}><h2 style={{ fontSize: 14, margin: "0 0 10px" }}>Connected advertising platforms</h2><div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(260px,1fr))", gap: 10 }}>
      {([ ["Meta Ads", data?.platformAccess.meta], ["Google Ads", data?.platformAccess.google] ] as const).map(([name, info]) => <div key={name} style={{ border: "1px solid #e2e8f0", borderRadius: 8, padding: 12 }}><b>{name}</b><span style={{ float: "right", color: info?.connected ? "#15803d" : "#64748b", fontSize: 11 }}>{info?.connected ? "Connected" : "Not connected"}</span><div style={{ color: "#64748b", fontSize: 11, marginTop: 6 }}>{info?.accounts.length ? info.accounts.map(account => `${account.name} (${account.currency})`).join(" · ") : "No authorized advertising accounts were found in this workspace."}</div></div> )}
    </div></section>
    {totals && <section style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(160px,1fr))", gap: 10, marginBottom: 14 }}>
      {[ ["Spend", currencies.length ? currencies.map((row: any) => money(row.spend, row.currency)).join(" · ") : "—"], ["Impressions", Number(totals.impressions).toLocaleString("en-IN")], ["Reach", report?.reach == null ? "—" : Number(report.reach).toLocaleString("en-IN")], ["Clicks", Number(totals.clicks).toLocaleString("en-IN")], ["CTR", `${Number(totals.ctr || 0).toFixed(2)}%`], ["Conversions", Number(totals.conversions).toLocaleString("en-IN")] ].map(([label, value]) => <div key={label} style={{ ...box, margin: 0 }}><div style={{ fontSize: 11, color: "#64748b", fontWeight: 700 }}>{label}</div><div style={{ marginTop: 6, fontSize: 18, fontWeight: 800 }}>{value}</div></div>)}
    </section>}
    {data && <section style={{ ...box, overflowX: "auto" }}><h2 style={{ fontSize: 14, margin: "0 0 10px" }}>Campaign status and performance</h2><table style={{ width: "100%", minWidth: 900, borderCollapse: "collapse", textAlign: "left", fontSize: 11 }}><thead><tr>{["Campaign", "Platform / account", "Status", "Objective", "Budget / day", "Spend", "Impressions", "Clicks", "Conversions"].map(label => <th key={label} style={{ color: "#64748b", padding: 8 }}>{label}</th>)}</tr></thead><tbody>{data.campaigns.map(campaign => { const metric = metricsByCampaign.get(`${campaign.platform}:${campaign.accountId}:${campaign.id}`) || { spend: 0, impressions: 0, clicks: 0, conversions: 0 }; return <tr key={`${campaign.platform}:${campaign.accountId}:${campaign.id}`} style={{ borderTop: "1px solid #edf1f0" }}><td style={{ padding: 8, fontWeight: 700 }}>{campaign.name}</td><td style={{ padding: 8 }}>{campaign.platform} · {campaign.accountName}</td><td style={{ padding: 8 }}>{campaign.status.replaceAll("_", " ")}</td><td style={{ padding: 8 }}>{campaign.objective || "—"}</td><td style={{ padding: 8 }}>{campaign.dailyBudget == null ? "—" : money(campaign.dailyBudget, campaign.currency)}</td><td style={{ padding: 8 }}>{money(metric.spend, campaign.currency)}</td><td style={{ padding: 8 }}>{metric.impressions.toLocaleString("en-IN")}</td><td style={{ padding: 8 }}>{metric.clicks.toLocaleString("en-IN")}</td><td style={{ padding: 8 }}>{metric.conversions.toLocaleString("en-IN")}</td></tr> })}</tbody></table>{!data.campaigns.length && <p style={{ color: "#64748b", fontSize: 12 }}>No campaigns were found for this date range and platform filter.</p>}</section>}
    {report && <section style={{ ...box, overflowX: "auto" }}><h2 style={{ fontSize: 14, margin: "0 0 8px" }}>Spending summary by platform</h2><table style={{ width: "100%", borderCollapse: "collapse", textAlign: "left", fontSize: 11 }}><thead><tr>{["Platform", "Currency", "Spend", "Impressions", "Clicks", "CTR", "Conversions", "Conversion value", "ROAS"].map(label => <th key={label} style={{ color: "#64748b", padding: 8 }}>{label}</th>)}</tr></thead><tbody>{(report.platforms || []).flatMap((platformRow: any) => (platformRow.byCurrency || []).map((row: any) => <tr key={`${platformRow.name}-${row.currency}`} style={{ borderTop: "1px solid #edf1f0" }}><td style={{ padding: 8 }}>{platformRow.name}</td><td style={{ padding: 8 }}>{row.currency}</td><td style={{ padding: 8 }}>{money(row.spend, row.currency)}</td><td style={{ padding: 8 }}>{Number(row.impressions).toLocaleString("en-IN")}</td><td style={{ padding: 8 }}>{Number(row.clicks).toLocaleString("en-IN")}</td><td style={{ padding: 8 }}>{Number(row.ctr).toFixed(2)}%</td><td style={{ padding: 8 }}>{Number(row.conversions).toLocaleString("en-IN")}</td><td style={{ padding: 8 }}>{row.conversionValue == null ? "—" : money(row.conversionValue, row.currency)}</td><td style={{ padding: 8 }}>{row.roas == null ? "—" : `${Number(row.roas).toFixed(2)}×`}</td></tr>))}</tbody></table></section>}
    {(data?.warnings || []).length > 0 && <details style={{ ...box, color: "#8a5a10", fontSize: 11 }}><summary>Reporting notices ({data?.warnings.length})</summary><ul>{data?.warnings.map((warning, index) => <li key={index}>{warning}</li>)}</ul></details>}
  </main>
}
