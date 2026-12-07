"use client"
import { useEffect, useState } from "react"

type Client = { id: string; name: string }
type Schedule = { id: string; email: string; format: string; frequency: string; hourUtc: number; dayOfWeek: number | null; dayOfMonth: number | null; clientId: string | null; platform: string; status: string; nextRunAt: string; lastRunAt: string | null; lastError: string | null }
type Report = { filters: { dateFrom: string; dateTo: string; granularity: string }; totals: any; currencies: any[]; platforms: any[]; clients: any[]; trend: any[]; rows: any[]; reach: number; reachNote: string; warnings: string[] }
const card: React.CSSProperties = { background: "#fff", border: "1px solid #e2e8f0", borderRadius: 9, padding: 16, marginBottom: 14 }
const field: React.CSSProperties = { boxSizing: "border-box", minHeight: 38, padding: "7px 9px", border: "1px solid #cbd5d3", borderRadius: 6, background: "#fff", fontSize: 12 }
const button = (primary = false): React.CSSProperties => ({ border: primary ? 0 : "1px solid #cbd5d3", borderRadius: 6, padding: "8px 12px", background: primary ? "#075e54" : "#fff", color: primary ? "#fff" : "#075e54", cursor: "pointer", fontSize: 11, fontWeight: 700 })
const dayString = (date: Date) => date.toISOString().slice(0, 10)
const amount = (value: number, currency: string) => `${currency} ${Number(value || 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`

export function AgencyReports({ canManageSchedules = true }: { canManageSchedules?: boolean }) {
  const initialTo = dayString(new Date(Date.now() - 86_400_000))
  const initialFrom = dayString(new Date(Date.now() - 30 * 86_400_000))
  const [clients, setClients] = useState<Client[]>([])
  const [clientId, setClientId] = useState("ALL")
  const [platform, setPlatform] = useState("ALL")
  const [dateFrom, setDateFrom] = useState(initialFrom)
  const [dateTo, setDateTo] = useState(initialTo)
  const [granularity, setGranularity] = useState("daily")
  const [report, setReport] = useState<Report | null>(null)
  const [schedules, setSchedules] = useState<Schedule[]>([])
  const [scheduleEmail, setScheduleEmail] = useState("")
  const [scheduleFormat, setScheduleFormat] = useState("PDF")
  const [scheduleFrequency, setScheduleFrequency] = useState("WEEKLY")
  const [scheduleHour, setScheduleHour] = useState("9")
  const [scheduleDay, setScheduleDay] = useState("1")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const [notice, setNotice] = useState("")

  async function loadClients() {
    const response = await fetch("/api/partner")
    const body = await response.json()
    if (response.ok) setClients((body.clients || []).map((item: Client) => ({ id: item.id, name: item.name })))
  }
  async function loadSchedules() {
    const response = await fetch("/api/partner/report-schedules")
    const body = await response.json()
    if (response.ok) setSchedules(body.schedules || [])
  }
  useEffect(() => { loadClients(); if (canManageSchedules) loadSchedules() }, [canManageSchedules])

  const params = () => new URLSearchParams({ dateFrom, dateTo, platform, granularity, ...(clientId !== "ALL" ? { clientId } : {}) })
  async function generate() {
    setBusy(true); setError(""); setNotice("")
    try {
      const response = await fetch(`/api/partner/reports?${params()}`)
      const body = await response.json()
      if (!response.ok) throw new Error(body.error || "Could not generate report.")
      setReport(body); setNotice(`Report generated with ${body.rows.length.toLocaleString()} campaign-period rows.`)
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Could not generate report.") }
    finally { setBusy(false) }
  }
  async function createSchedule(event: React.FormEvent) {
    event.preventDefault(); setBusy(true); setError(""); setNotice("")
    try {
      const response = await fetch("/api/partner/report-schedules", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email: scheduleEmail,
        format: scheduleFormat, frequency: scheduleFrequency, hourUtc: Number(scheduleHour), ...(scheduleFrequency === "WEEKLY" ? { dayOfWeek: Number(scheduleDay) } : {}),
        ...(scheduleFrequency === "MONTHLY" ? { dayOfMonth: Number(scheduleDay) } : {}), ...(clientId !== "ALL" ? { clientId } : {}), platform }) })
      const body = await response.json()
      if (!response.ok) throw new Error(body.error || "Could not schedule report.")
      setNotice(body.message); setScheduleEmail(""); await loadSchedules()
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Could not schedule report.") }
    finally { setBusy(false) }
  }
  async function scheduleAction(schedule: Schedule, action: "pause" | "resume" | "delete") {
    setBusy(true); setError("")
    try {
      const response = action === "delete" ? await fetch(`/api/partner/report-schedules?id=${encodeURIComponent(schedule.id)}`, { method: "DELETE" })
        : await fetch("/api/partner/report-schedules", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: schedule.id, status: action === "pause" ? "PAUSED" : "ACTIVE" }) })
      const body = await response.json()
      if (!response.ok) throw new Error(body.error || "Could not update report schedule.")
      setNotice(body.message); await loadSchedules()
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Could not update report schedule.") }
    finally { setBusy(false) }
  }
  const exportUrl = (format: string) => `/api/partner/reports?${params()}&format=${format}`

  return <div>
    <div style={{ ...card, display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10 }}>
      <div><h2 style={{ margin: 0, fontSize: 17 }}>Advertising reports</h2><p style={{ margin: "4px 0 0", fontSize: 11, color: "#64748b" }}>Custom range, client and platform analysis across campaign delivery and attributed conversions.</p></div>
      <div style={{ display: "flex", gap: 7 }}><button type="button" disabled={!report || busy} onClick={() => window.location.href = exportUrl("pdf")} style={button()}>Export PDF</button><button type="button" disabled={!report || busy} onClick={() => window.location.href = exportUrl("xlsx")} style={button()}>Export Excel</button></div>
    </div>
    <section style={{ ...card, display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(145px,1fr))", alignItems: "end", gap: 9 }}>
      <label style={{ display: "grid", gap: 4, fontSize: 11 }}>Client<select value={clientId} onChange={event => setClientId(event.target.value)} style={field}><option value="ALL">All clients</option>{clients.map(client => <option key={client.id} value={client.id}>{client.name}</option>)}</select></label>
      <label style={{ display: "grid", gap: 4, fontSize: 11 }}>Platform<select value={platform} onChange={event => setPlatform(event.target.value)} style={field}><option value="ALL">All platforms</option><option value="META">Meta</option><option value="GOOGLE">Google Ads</option></select></label>
      <label style={{ display: "grid", gap: 4, fontSize: 11 }}>From<input type="date" value={dateFrom} max={dateTo} onChange={event => setDateFrom(event.target.value)} style={field} /></label>
      <label style={{ display: "grid", gap: 4, fontSize: 11 }}>To<input type="date" value={dateTo} min={dateFrom} max={initialTo} onChange={event => setDateTo(event.target.value)} style={field} /></label>
      <label style={{ display: "grid", gap: 4, fontSize: 11 }}>Trend granularity<select value={granularity} onChange={event => setGranularity(event.target.value)} style={field}><option value="daily">Daily</option><option value="weekly">Weekly</option><option value="monthly">Monthly</option></select></label>
      <button type="button" disabled={busy || !dateFrom || !dateTo} onClick={generate} style={button(true)}>{busy ? "Working…" : "Generate report"}</button>
    </section>
    {error && <div role="alert" style={{ ...card, background: "#fff1f0", color: "#9f2d22", fontSize: 12 }}>{error}</div>}
    {notice && <div role="status" style={{ ...card, background: "#eaf8f1", color: "#176b4b", fontSize: 12 }}>{notice}</div>}
    {report && <>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(190px,1fr))", gap: 9, marginBottom: 14 }}>
        {[["Impressions", report.totals.impressions.toLocaleString("en-IN")], ["Reach (Meta)", report.reach.toLocaleString("en-IN")], ["Clicks", report.totals.clicks.toLocaleString("en-IN")], ["CTR", `${report.totals.ctr.toFixed(2)}%`], ["Conversions", report.totals.conversions.toLocaleString("en-IN")], ["Conversion rate", `${report.totals.conversionRate.toFixed(2)}%`]].map(([label, value]) => <div key={label} style={{ ...card, margin: 0 }}><div style={{ fontSize: 10, color: "#64748b", fontWeight: 700 }}>{label}</div><div style={{ fontSize: 17, fontWeight: 800, marginTop: 6 }}>{value}</div></div>)}
      </div>
      <section style={{ ...card, overflowX: "auto" }}><h3 style={{ margin: "0 0 10px", fontSize: 14 }}>Spend and conversion value by currency</h3><table style={{ width: "100%", borderCollapse: "collapse", textAlign: "left", fontSize: 11 }}><thead><tr>{["Currency", "Spend", "CPC", "Cost / conversion", "Conversion value", "ROAS"].map(item => <th key={item} style={{ padding: 8, color: "#64748b" }}>{item}</th>)}</tr></thead><tbody>{report.currencies.map(row => <tr key={row.currency} style={{ borderTop: "1px solid #edf1f0" }}><td style={{ padding: 8, fontWeight: 700 }}>{row.currency}</td><td style={{ padding: 8 }}>{amount(row.spend, row.currency)}</td><td style={{ padding: 8 }}>{amount(row.cpc, row.currency)}</td><td style={{ padding: 8 }}>{amount(row.costPerConversion, row.currency)}</td><td style={{ padding: 8 }}>{row.conversionValue == null ? "—" : amount(row.conversionValue, row.currency)}</td><td style={{ padding: 8 }}>{row.roas == null ? "—" : `${row.roas.toFixed(2)}×`}</td></tr>)}</tbody></table></section>
      <section style={{ ...card, overflowX: "auto" }}><h3 style={{ margin: "0 0 10px", fontSize: 14 }}>Platform comparison</h3><table style={{ width: "100%", borderCollapse: "collapse", textAlign: "left", fontSize: 11 }}><thead><tr>{["Platform", "Spend by currency", "Impressions", "Clicks", "CTR", "Conversions"].map(item => <th key={item} style={{ padding: 8, color: "#64748b" }}>{item}</th>)}</tr></thead><tbody>{report.platforms.map(row => <tr key={row.name} style={{ borderTop: "1px solid #edf1f0" }}><td style={{ padding: 8, fontWeight: 700 }}>{row.name}</td><td style={{ padding: 8 }}>{row.byCurrency.map((c: any) => `${c.currency} ${c.spend.toFixed(2)}`).join(" · ") || "—"}</td><td style={{ padding: 8 }}>{row.impressions.toLocaleString("en-IN")}</td><td style={{ padding: 8 }}>{row.clicks.toLocaleString("en-IN")}</td><td style={{ padding: 8 }}>{row.ctr.toFixed(2)}%</td><td style={{ padding: 8 }}>{row.conversions.toLocaleString("en-IN")}</td></tr>)}</tbody></table></section>
      <section style={{ ...card, overflowX: "auto" }}><h3 style={{ margin: "0 0 10px", fontSize: 14 }}>Client-wise advertising results</h3><table style={{ width: "100%", borderCollapse: "collapse", textAlign: "left", fontSize: 11 }}><thead><tr>{["Client", "Spend by currency", "Impressions", "Reach", "Clicks", "CTR", "Conversions"].map(item => <th key={item} style={{ padding: 8, color: "#64748b" }}>{item}</th>)}</tr></thead><tbody>{report.clients.map(row => <tr key={row.clientId} style={{ borderTop: "1px solid #edf1f0" }}><td style={{ padding: 8, fontWeight: 700 }}>{row.clientName}</td><td style={{ padding: 8 }}>{row.byCurrency.map((c: any) => `${c.currency} ${c.spend.toFixed(2)}`).join(" · ") || "—"}</td><td style={{ padding: 8 }}>{row.impressions.toLocaleString("en-IN")}</td><td style={{ padding: 8 }}>{row.reach.toLocaleString("en-IN") || "—"}</td><td style={{ padding: 8 }}>{row.clicks.toLocaleString("en-IN")}</td><td style={{ padding: 8 }}>{row.ctr.toFixed(2)}%</td><td style={{ padding: 8 }}>{row.conversions.toLocaleString("en-IN")}</td></tr>)}</tbody></table></section>
      <section style={{ ...card, overflowX: "auto" }}><h3 style={{ margin: "0 0 4px", fontSize: 14 }}>Campaign trend analysis</h3><p style={{ color: "#64748b", fontSize: 10, margin: "0 0 8px" }}>Currency totals stay separate; conversion value and ROAS are reported only when available.</p><table style={{ width: "100%", borderCollapse: "collapse", textAlign: "left", fontSize: 11 }}><thead><tr>{["Period", "Currency", "Spend", "Impressions", "Clicks", "CTR", "Conversions", "Value", "ROAS"].map(item => <th key={item} style={{ padding: 7, color: "#64748b" }}>{item}</th>)}</tr></thead><tbody>{report.trend.flatMap(period => period.byCurrency.map((row: any) => <tr key={`${period.date}-${row.currency}`} style={{ borderTop: "1px solid #edf1f0" }}><td style={{ padding: 7 }}>{period.date}</td><td style={{ padding: 7 }}>{row.currency}</td><td style={{ padding: 7 }}>{amount(row.spend, row.currency)}</td><td style={{ padding: 7 }}>{row.impressions.toLocaleString("en-IN")}</td><td style={{ padding: 7 }}>{row.clicks.toLocaleString("en-IN")}</td><td style={{ padding: 7 }}>{row.ctr.toFixed(2)}%</td><td style={{ padding: 7 }}>{row.conversions.toLocaleString("en-IN")}</td><td style={{ padding: 7 }}>{row.conversionValue == null ? "—" : amount(row.conversionValue, row.currency)}</td><td style={{ padding: 7 }}>{row.roas == null ? "—" : `${row.roas.toFixed(2)}×`}</td></tr>))}</tbody></table></section>
      <section style={{ ...card, overflowX: "auto" }}><h3 style={{ margin: "0 0 10px", fontSize: 14 }}>Campaign performance details</h3><table style={{ width: "100%", minWidth: 1050, borderCollapse: "collapse", textAlign: "left", fontSize: 10 }}><thead><tr>{["Date", "Platform", "Client", "Campaign", "Currency", "Spend", "Impressions", "Reach", "Clicks", "CTR", "Conversions", "Value", "ROAS"].map(item => <th key={item} style={{ padding: 7, color: "#64748b" }}>{item}</th>)}</tr></thead><tbody>{report.rows.slice(0, 1000).map((row: any, index: number) => <tr key={`${row.date}-${row.platform}-${row.accountId}-${row.campaignId}-${index}`} style={{ borderTop: "1px solid #edf1f0" }}><td style={{ padding: 7 }}>{row.date}</td><td style={{ padding: 7 }}>{row.platform}</td><td style={{ padding: 7 }}>{row.clientName}</td><td style={{ padding: 7 }}>{row.campaignName}</td><td style={{ padding: 7 }}>{row.currency}</td><td style={{ padding: 7 }}>{amount(row.spend, row.currency)}</td><td style={{ padding: 7 }}>{row.impressions.toLocaleString("en-IN")}</td><td style={{ padding: 7 }}>{row.reach == null ? "—" : row.reach.toLocaleString("en-IN")}</td><td style={{ padding: 7 }}>{row.clicks.toLocaleString("en-IN")}</td><td style={{ padding: 7 }}>{row.impressions ? `${(row.clicks / row.impressions * 100).toFixed(2)}%` : "0.00%"}</td><td style={{ padding: 7 }}>{row.conversions.toLocaleString("en-IN")}</td><td style={{ padding: 7 }}>{row.conversionValue == null ? "—" : amount(row.conversionValue, row.currency)}</td><td style={{ padding: 7 }}>{row.conversionValue && row.spend ? `${(row.conversionValue / row.spend).toFixed(2)}×` : "—"}</td></tr>)}</tbody></table>{report.rows.length > 1000 && <p style={{ fontSize: 10, color: "#64748b" }}>Showing 1,000 rows in the browser. Exports contain the full report.</p>}</section>
      <p style={{ color: "#64748b", fontSize: 10 }}>{report.reachNote}</p>
      {report.warnings.length > 0 && <details style={{ ...card, color: "#8a5a10", fontSize: 11 }}><summary>{report.warnings.length} account report warnings</summary><ul>{report.warnings.map((warning, index) => <li key={index}>{warning}</li>)}</ul></details>}
    </>}

    {canManageSchedules && <section style={card}><h3 style={{ margin: "0 0 5px", fontSize: 14 }}>Scheduled report generation</h3><p style={{ color: "#64748b", fontSize: 11, margin: "0 0 10px" }}>Sends the previous day, week, or month by email at the selected UTC hour. The hourly report cron must be configured.</p>
      <form onSubmit={createSchedule} style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(135px,1fr))", gap: 8, alignItems: "end" }}>
        <label style={{ display: "grid", gap: 4, fontSize: 10 }}>Email<input required type="email" value={scheduleEmail} onChange={event => setScheduleEmail(event.target.value)} style={field} /></label>
        <label style={{ display: "grid", gap: 4, fontSize: 10 }}>Frequency<select value={scheduleFrequency} onChange={event => setScheduleFrequency(event.target.value)} style={field}><option value="DAILY">Daily</option><option value="WEEKLY">Weekly</option><option value="MONTHLY">Monthly</option></select></label>
        {scheduleFrequency !== "DAILY" && <label style={{ display: "grid", gap: 4, fontSize: 10 }}>{scheduleFrequency === "WEEKLY" ? "Weekday" : "Day of month"}<select value={scheduleDay} onChange={event => setScheduleDay(event.target.value)} style={field}>{scheduleFrequency === "WEEKLY" ? ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"].map((name, index) => <option key={name} value={index}>{name}</option>) : Array.from({ length: 28 }, (_, index) => <option key={index + 1} value={index + 1}>{index + 1}</option>)}</select></label>}
        <label style={{ display: "grid", gap: 4, fontSize: 10 }}>Hour (UTC)<select value={scheduleHour} onChange={event => setScheduleHour(event.target.value)} style={field}>{Array.from({ length: 24 }, (_, hour) => <option key={hour} value={hour}>{String(hour).padStart(2, "0")}:00 UTC</option>)}</select></label>
        <label style={{ display: "grid", gap: 4, fontSize: 10 }}>Format<select value={scheduleFormat} onChange={event => setScheduleFormat(event.target.value)} style={field}><option value="PDF">PDF</option><option value="XLSX">Excel (.xlsx)</option></select></label>
        <button type="submit" disabled={busy} style={button(true)}>Schedule report</button>
      </form>
      {schedules.length > 0 && <div style={{ overflowX: "auto", marginTop: 12 }}><table style={{ width: "100%", borderCollapse: "collapse", textAlign: "left", fontSize: 11 }}><thead><tr>{["Recipient", "Frequency", "Format", "Filter", "Next run (UTC)", "Status", ""].map(item => <th key={item} style={{ padding: 7, color: "#64748b" }}>{item}</th>)}</tr></thead><tbody>{schedules.map(schedule => <tr key={schedule.id} style={{ borderTop: "1px solid #edf1f0" }}><td style={{ padding: 7 }}>{schedule.email}</td><td style={{ padding: 7 }}>{schedule.frequency}{schedule.frequency === "WEEKLY" ? ` · weekday ${schedule.dayOfWeek}` : schedule.frequency === "MONTHLY" ? ` · day ${schedule.dayOfMonth}` : ""} · {String(schedule.hourUtc).padStart(2, "0")}:00</td><td style={{ padding: 7 }}>{schedule.format}</td><td style={{ padding: 7 }}>{schedule.platform}{schedule.clientId ? ` · ${clients.find(item => item.id === schedule.clientId)?.name || "client"}` : " · all clients"}</td><td style={{ padding: 7 }}>{new Date(schedule.nextRunAt).toLocaleString("en-IN", { timeZone: "UTC", timeZoneName: "short" })}</td><td style={{ padding: 7 }}>{schedule.status}{schedule.lastError ? <div title={schedule.lastError} style={{ color: "#b91c1c" }}>Last run failed</div> : ""}</td><td style={{ padding: 7, whiteSpace: "nowrap" }}><button type="button" disabled={busy} onClick={() => scheduleAction(schedule, schedule.status === "ACTIVE" ? "pause" : "resume")} style={button()}>{schedule.status === "ACTIVE" ? "Pause" : "Resume"}</button> <button type="button" disabled={busy} onClick={() => scheduleAction(schedule, "delete")} style={button()}>Delete</button></td></tr>)}</tbody></table></div>}
    </section>}
  </div>
}
