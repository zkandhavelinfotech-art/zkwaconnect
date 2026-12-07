import PDFDocument from "pdfkit"
import type { AdReportRow } from "@/lib/partners/ad-reports"

type Report = { filters: { dateFrom: string; dateTo: string; platform?: string; granularity?: string }; rows: AdReportRow[]; currencies: any[]; totals: any; reach: number; warnings: string[] }
const xml = (value: unknown) => String(value ?? "").replace(/[<>&"']/g, char => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;", "'": "&apos;" })[char]!)

function crc32(buffer: Buffer) {
  let crc = 0xffffffff
  for (const byte of buffer) {
    crc ^= byte
    for (let i = 0; i < 8; i++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0)
  }
  return (crc ^ 0xffffffff) >>> 0
}

function zipStored(files: Array<{ name: string; content: string }>) {
  const locals: Buffer[] = [], central: Buffer[] = []
  let offset = 0
  for (const file of files) {
    const name = Buffer.from(file.name), data = Buffer.from(file.content), crc = crc32(data)
    const local = Buffer.alloc(30)
    local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(20, 4); local.writeUInt16LE(0, 6); local.writeUInt16LE(0, 8)
    local.writeUInt16LE(0, 10); local.writeUInt16LE(0, 12); local.writeUInt32LE(crc, 14); local.writeUInt32LE(data.length, 18); local.writeUInt32LE(data.length, 22)
    local.writeUInt16LE(name.length, 26); local.writeUInt16LE(0, 28)
    locals.push(local, name, data)
    const header = Buffer.alloc(46)
    header.writeUInt32LE(0x02014b50, 0); header.writeUInt16LE(20, 4); header.writeUInt16LE(20, 6); header.writeUInt16LE(0, 8)
    header.writeUInt16LE(0, 10); header.writeUInt16LE(0, 12); header.writeUInt32LE(crc, 16); header.writeUInt32LE(data.length, 20); header.writeUInt32LE(data.length, 24)
    header.writeUInt16LE(name.length, 28); header.writeUInt16LE(0, 30); header.writeUInt16LE(0, 32); header.writeUInt16LE(0, 34); header.writeUInt16LE(0, 36)
    header.writeUInt32LE(0, 38); header.writeUInt32LE(offset, 42)
    central.push(header, name)
    offset += local.length + name.length + data.length
  }
  const centralData = Buffer.concat(central), end = Buffer.alloc(22)
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(0, 4); end.writeUInt16LE(0, 6); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10)
  end.writeUInt32LE(centralData.length, 12); end.writeUInt32LE(offset, 16); end.writeUInt16LE(0, 20)
  return Buffer.concat([...locals, centralData, end])
}

function workbook(report: Report) {
  const headers = ["Date", "Platform", "Client", "Account", "Campaign", "Currency", "Spend", "Impressions", "Clicks", "Reach", "CTR %", "CPC", "Conversions", "Conversion value", "ROAS"]
  const dataRows = report.rows.map(row => [row.date, row.platform, row.clientName, row.accountName, row.campaignName, row.currency, row.spend, row.impressions, row.clicks,
    row.reach ?? "", row.impressions ? row.clicks / row.impressions * 100 : 0, row.clicks ? row.spend / row.clicks : 0, row.conversions,
    row.conversionValue ?? "", row.conversionValue && row.spend ? row.conversionValue / row.spend : ""])
  const all = [headers, ...dataRows]
  const sheetRows = all.map((values, rowIndex) => `<row r="${rowIndex + 1}">${values.map((value, columnIndex) => {
    let column = "", number = columnIndex + 1
    while (number) { const rem = (number - 1) % 26; column = String.fromCharCode(65 + rem) + column; number = Math.floor((number - 1) / 26) }
    const ref = `${column}${rowIndex + 1}`
    return typeof value === "number" ? `<c r="${ref}" t="n"><v>${Number.isFinite(value) ? value : 0}</v></c>` : `<c r="${ref}" t="inlineStr"><is><t>${xml(value)}</t></is></c>`
  }).join("")}</row>`).join("")
  return zipStored([
    { name: "[Content_Types].xml", content: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>` },
    { name: "_rels/.rels", content: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>` },
    { name: "xl/workbook.xml", content: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Campaign report" sheetId="1" r:id="rId1"/></sheets></workbook>` },
    { name: "xl/_rels/workbook.xml.rels", content: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>` },
    { name: "xl/worksheets/sheet1.xml", content: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${sheetRows}</sheetData></worksheet>` },
  ])
}

async function pdf(report: Report, title: string) {
  const document = new PDFDocument({ size: "A4", layout: "landscape", margin: 34 })
  const chunks: Buffer[] = []
  document.on("data", chunk => chunks.push(Buffer.from(chunk)))
  const finished = new Promise<Buffer>((resolve, reject) => { document.on("end", () => resolve(Buffer.concat(chunks))); document.on("error", reject) })
  document.fontSize(18).fillColor("#075e54").text(title)
  document.moveDown(.3).fontSize(9).fillColor("#475569").text(`${report.filters.dateFrom} to ${report.filters.dateTo} · ${report.filters.platform || "ALL PLATFORMS"} · ${report.rows.length} campaign-period rows`)
  document.moveDown().fontSize(11).fillColor("#0f172a").text("Summary by currency")
  report.currencies.forEach(item => document.fontSize(9).text(`${item.currency}: spend ${item.spend.toFixed(2)} · impressions ${item.impressions.toLocaleString()} · clicks ${item.clicks.toLocaleString()} · conversions ${item.conversions.toFixed(1)} · CTR ${item.ctr.toFixed(2)}% · CPC ${item.cpc.toFixed(2)} · CPA ${item.costPerConversion.toFixed(2)} · ROAS ${item.roas?.toFixed(2) ?? "—"}`))
  document.moveDown().fontSize(9).fillColor("#0f172a")
  const widths = [58, 44, 95, 140, 52, 58, 45, 42, 50, 50, 42, 42]
  const columns = ["Date", "Platform", "Client", "Campaign", "Currency", "Spend", "Impr.", "Clicks", "Reach", "Conv.", "CTR", "ROAS"]
  let y = document.y
  const header = () => { let x = 34; columns.forEach((label, i) => { document.font("Helvetica-Bold").text(label, x, y, { width: widths[i], lineBreak: false }); x += widths[i] }); y += 15 }
  header()
  for (const row of report.rows.slice(0, 2500)) {
    if (y > 545) { document.addPage(); y = 34; header() }
    let x = 34; const values = [row.date, row.platform, row.clientName.slice(0, 20), row.campaignName.slice(0, 32), row.currency, row.spend.toFixed(2), row.impressions.toLocaleString(), row.clicks.toLocaleString(), row.reach?.toLocaleString() || "—", row.conversions.toFixed(1), `${row.impressions ? (row.clicks / row.impressions * 100).toFixed(2) : "0.00"}%`, row.conversionValue && row.spend ? `${(row.conversionValue / row.spend).toFixed(2)}x` : "—"]
    document.font("Helvetica"); values.forEach((value, i) => { document.text(value, x, y, { width: widths[i], lineBreak: false, ellipsis: true }); x += widths[i] }); y += 13
  }
  if (report.rows.length > 2500) document.text(`Showing first 2,500 of ${report.rows.length} detail rows. Use Excel for the full export.`, 34, y + 8)
  document.end()
  return finished
}

export async function renderAdReport(report: Report, format: "PDF" | "XLSX", title = "Advertising performance report") {
  return format === "PDF" ? pdf(report, title) : workbook(report)
}
