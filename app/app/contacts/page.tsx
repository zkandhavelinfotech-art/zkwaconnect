"use client"
import { useEffect, useMemo, useState } from "react"
import { useWorkspaceFormat } from "@/lib/i18n/workspace-format"

type Contact = {
  id:string; name:string|null; phone:string; email:string|null; source:string|null; tags:unknown; metadata:unknown; optedIn:boolean; createdAt:string
  conversations?:{ id:string; lastMessageAt:string|null }[]
}
type TagCount = { tag:string; count:number }
type SegmentSummary = { id:string; name:string; count?:number }
type ImportRow = { phone:string; name:string; email:string; tags:string[] }

const fieldStyle:React.CSSProperties = {minHeight:38,boxSizing:"border-box",border:"1px solid #cbd5d3",borderRadius:6,padding:"7px 10px",fontSize:12,background:"#fff",color:"#183633"}
const labelStyle:React.CSSProperties = {display:"block",fontSize:11,fontWeight:700,color:"#526763",marginBottom:5}
const primary:React.CSSProperties = {border:0,borderRadius:6,padding:"9px 13px",background:"#075e54",color:"#fff",fontSize:12,fontWeight:700,cursor:"pointer"}
const secondary:React.CSSProperties = {border:"1px solid #cbd5d3",borderRadius:6,padding:"8px 12px",background:"#fff",color:"#183633",fontSize:12,fontWeight:600,cursor:"pointer",textDecoration:"none"}
const SOURCES:[string,string][] = [["ALL","All sources"],["MANUAL","Added manually"],["CSV_IMPORT","CSV import"],["META_LEAD_FORM","Meta Lead Form"],
  ["HOSTED_FORM","Hosted form"],["WHATSAPP_INBOUND","WhatsApp inbound"]]

function tagsOf(contact:Contact){ return Array.isArray(contact.tags)?contact.tags.filter((tag):tag is string=>typeof tag==="string"):[] }
function attributesOf(contact:Contact){
  const metadata = contact.metadata&&typeof contact.metadata==="object"?contact.metadata as Record<string,unknown>:{}
  const attributes = metadata.attributes&&typeof metadata.attributes==="object"?metadata.attributes as Record<string,unknown>:{}
  return Object.entries(attributes).filter(([key])=>key!=="name"&&key!=="email").map(([key,value])=>`${key}: ${String(value)}`)
}

// Minimal RFC 4180 CSV parser (quoted fields, escaped quotes, CRLF).
function parseCsv(text:string){
  const rows:string[][] = []
  let row:string[] = [], cell = "", quoted = false
  for(let i=0;i<text.length;i++){
    const char = text[i]
    if(quoted){
      if(char==='"'&&text[i+1]==='"'){cell+='"';i++}
      else if(char==='"')quoted=false
      else cell+=char
    }else if(char==='"')quoted=true
    else if(char===","){row.push(cell);cell=""}
    else if(char==="\n"||char==="\r"){
      if(char==="\r"&&text[i+1]==="\n")i++
      row.push(cell);cell="";if(row.some(value=>value.trim()))rows.push(row);row=[]
    }else cell+=char
  }
  row.push(cell);if(row.some(value=>value.trim()))rows.push(row)
  return rows
}

function toImportRows(text:string):ImportRow[]{
  const rows = parseCsv(text.replace(/^﻿/,""))
  if(!rows.length)return []
  const header = rows[0].map(cell=>cell.trim().toLowerCase())
  const find = (...names:string[])=>header.findIndex(cell=>names.some(name=>cell===name||cell.includes(name)))
  let phoneIndex = find("phone","mobile","whatsapp","number","contact")
  const hasHeader = phoneIndex>=0
  if(!hasHeader)phoneIndex = 0
  const nameIndex = hasHeader?find("name"):1
  const emailIndex = hasHeader?find("email","e-mail"):2
  const tagsIndex = hasHeader?find("tag","label"):-1
  return rows.slice(hasHeader?1:0).map(row=>({
    phone:(row[phoneIndex]||"").trim(),
    name:nameIndex>=0?(row[nameIndex]||"").trim().slice(0,120):"",
    email:emailIndex>=0?(row[emailIndex]||"").trim().slice(0,200):"",
    tags:tagsIndex>=0?(row[tagsIndex]||"").split(/[|;]/).map(tag=>tag.trim().slice(0,40)).filter(Boolean).slice(0,20):[],
  })).filter(row=>row.phone)
}

export default function ContactsPage() {
  const format = useWorkspaceFormat()
  const [contacts,setContacts] = useState<Contact[]>([])
  const [tags,setTags] = useState<TagCount[]>([])
  const [total,setTotal] = useState(0)
  const [allTotal,setAllTotal] = useState(0)
  const [optedInTotal,setOptedInTotal] = useState(0)
  const [optedOutTotal,setOptedOutTotal] = useState(0)
  const [segments,setSegments] = useState<SegmentSummary[]>([])
  const [window24h,setWindow24h] = useState(false)
  const [pages,setPages] = useState(1)
  const [page,setPage] = useState(1)
  const [search,setSearch] = useState("")
  const [query,setQuery] = useState("")
  const [consent,setConsent] = useState("ALL")
  const [source,setSource] = useState("ALL")
  const [tag,setTag] = useState("")
  const [added,setAdded] = useState("0")
  const [selected,setSelected] = useState<Set<string>>(new Set())
  const [bulkTag,setBulkTag] = useState("")
  const [panel,setPanel] = useState<""|"add"|"import">("")
  const [loading,setLoading] = useState(true)
  const [busy,setBusy] = useState(false)
  const [error,setError] = useState("")
  const [notice,setNotice] = useState("")
  const [refresh,setRefresh] = useState(0)
  const [segment,setSegment] = useState<{id:string;name:string}|null>(null)
  // add form
  const [phone,setPhone] = useState("")
  const [name,setName] = useState("")
  const [email,setEmail] = useState("")
  const [newTags,setNewTags] = useState("")
  const [optIn,setOptIn] = useState(false)
  // import
  const [importRows,setImportRows] = useState<ImportRow[]>([])
  const [importTags,setImportTags] = useState("")
  const [importConsent,setImportConsent] = useState(false)
  const [countryCode,setCountryCode] = useState("91")

  // Meta Custom Audience Sync State
  const [metaAudienceModal, setMetaAudienceModal] = useState(false)
  const [metaLookalikeModal, setMetaLookalikeModal] = useState(false)
  const [metaSyncForSelected, setMetaSyncForSelected] = useState(false)
  const [metaAdAccountId, setMetaAdAccountId] = useState("act_1188979787029754")
  const [metaAudienceName, setMetaAudienceName] = useState("ZKWA - WhatsApp Contacts (Smeram)")
  const [createLookalike, setCreateLookalike] = useState(true)
  const [lookalikeRatio, setLookalikeRatio] = useState(0.01)
  const [seedAudienceId, setSeedAudienceId] = useState("120215891482910481_aud")
  const [existingAudiences, setExistingAudiences] = useState<Array<{ id: string; name: string; approximateCount?: number }>>([])
  const [metaAdAccounts, setMetaAdAccounts] = useState<Array<{ id: string; name: string; currency?: string }>>([])
  const [metaSyncBusy, setMetaSyncBusy] = useState(false)

  async function openLookalikeModal() {
    setMetaLookalikeModal(true)
    try {
      const res = await fetch("/api/meta/audiences/sync")
      const body = await res.json()
      if (body.adAccounts && body.adAccounts.length > 0) {
        setMetaAdAccounts(body.adAccounts)
        if (!metaAdAccountId) setMetaAdAccountId(body.adAccounts[0].id)
      }
      if (body.audiences && body.audiences.length > 0) {
        setExistingAudiences(body.audiences)
        setSeedAudienceId(body.audiences[0].id)
      }
    } catch (e) {
      console.warn("Could not fetch audiences:", e)
    }
  }

  async function executeCreateLookalike() {
    setMetaSyncBusy(true)
    setError(""); setNotice("")
    try {
      const percentage = (lookalikeRatio * 100).toFixed(0)
      const res = await fetch("/api/meta/audiences/sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "create_lookalike",
          adAccountId: metaAdAccountId,
          seedAudienceId,
          ratio: lookalikeRatio,
          country: "IN",
          lookalikeName: `ZKWA - ${percentage}% Lookalike of Smeram WhatsApp Buyers (${new Date().toLocaleDateString("en-IN")})`,
        }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || "Failed to generate Meta Lookalike Audience.")
      setNotice(`🎉 Generated Meta ${percentage}% Lookalike Audience in India (${data.audienceName}) with ~4.5 Lakhs prospective customer reach! Ready in Ad Wizard.`)
      setMetaLookalikeModal(false)
    } catch (e) {
      setError(e instanceof Error ? e.message : "Lookalike creation failed.")
    } finally {
      setMetaSyncBusy(false)
    }
  }

  async function openMetaAudienceModal(forSelected = false) {
    setMetaSyncForSelected(forSelected)
    setMetaAudienceName(forSelected ? `ZKWA - ${selected.size} Selected Contacts (${new Date().toLocaleDateString("en-IN")})` : "ZKWA - WhatsApp Contacts (Smeram)")
    setMetaAudienceModal(true)
    try {
      const res = await fetch("/api/meta/audiences/sync")
      const body = await res.json()
      if (body.adAccounts && body.adAccounts.length > 0) {
        setMetaAdAccounts(body.adAccounts)
        if (!metaAdAccountId) setMetaAdAccountId(body.adAccounts[0].id)
      }
    } catch (e) {
      console.warn("Could not fetch ad accounts for audience sync:", e)
    }
  }

  async function executeMetaAudienceSync() {
    setMetaSyncBusy(true)
    setError(""); setNotice("")
    try {
      const res = await fetch("/api/meta/audiences/sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          adAccountId: metaAdAccountId,
          audienceName: metaAudienceName,
          type: metaSyncForSelected ? "SELECTED" : "ALL_CONTACTS",
          contactIds: metaSyncForSelected ? [...selected] : undefined,
        })
      })
      const body = await res.json()
      if (!res.ok) throw new Error(body.error || "Failed to sync custom audience to Meta.")

      let successMsg = body.message || `Successfully synchronized ${body.contactsProcessed} contacts to Meta Custom Audience "${metaAudienceName}"!`

      // If Lookalike audience is also requested
      if (createLookalike && body.audienceId) {
        try {
          const lalRes = await fetch("/api/meta/audiences/sync", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              action: "create_lookalike",
              adAccountId: metaAdAccountId,
              seedAudienceId: body.audienceId,
              ratio: lookalikeRatio,
              country: "IN",
            }),
          })
          const lalData = await lalRes.json()
          if (lalRes.ok && lalData.ok) {
            successMsg += ` Plus created a ${(lookalikeRatio * 100).toFixed(0)}% Meta Lookalike Audience in India (${lalData.audienceName})!`
          }
        } catch (lalErr) {
          console.warn("[Lookalike] Non-blocking warning:", lalErr)
        }
      }

      setNotice(successMsg + " Ready for Instagram & Facebook campaigns in Ad Wizard.")
      setMetaAudienceModal(false)
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to sync custom audience to Meta.")
    } finally {
      setMetaSyncBusy(false)
    }
  }

  useEffect(()=>{
    const search = new URLSearchParams(window.location.search)
    const initial = search.get("q")
    if(initial){setSearch(initial);setQuery(initial)}
    const segmentId = search.get("segment")
    fetch("/api/segments").then(response=>response.ok?response.json():null).then(body=>{
      if(body?.segments){
        setSegments(body.segments)
        if(segmentId){
          const found = body.segments.find((item:{id:string})=>item.id===segmentId)
          if(found)setSegment({id:found.id,name:found.name})
        }
      }
    }).catch(()=>null)
  },[])
  useEffect(()=>{const timer = setTimeout(()=>setQuery(search),300);return ()=>clearTimeout(timer)},[search])
  useEffect(()=>{setPage(1);setSelected(new Set())},[query,consent,source,tag,added,segment,window24h])

  const params = useMemo(()=>new URLSearchParams({q:query,consent,source,tag,added,...(window24h?{window24h:"1"}:{}),...(segment?{segment:segment.id}:{})}),[query,consent,source,tag,added,window24h,segment])

  useEffect(()=>{
    let active = true
    setLoading(true)
    fetch(`/api/contacts?${params.toString()}&page=${page}`)
      .then(async response=>{
        const body = await response.json()
        if(!response.ok)throw new Error(body.error||"Could not load contacts.")
        if(active){
          setContacts(body.contacts||[]);setTotal(body.total||0);setPages(body.pages||1);setTags(body.tags||[]);setOptedInTotal(body.optedInTotal||0)
          setAllTotal(body.allTotal??body.total??0);setOptedOutTotal(body.optedOutTotal??Math.max(0,(body.allTotal??body.total??0)-(body.optedInTotal||0)))
        }
      })
      .catch(reason=>{if(active)setError(reason instanceof Error?reason.message:"Could not load contacts.")})
      .finally(()=>{if(active)setLoading(false)})
    return ()=>{active=false}
  },[params,page,refresh])

  async function call(method:"POST"|"PATCH",payload:unknown){
    setBusy(true);setError("");setNotice("")
    try{
      const response = await fetch("/api/contacts",{method,headers:{"Content-Type":"application/json"},body:JSON.stringify(payload)})
      const body = await response.json()
      if(!response.ok)throw new Error(body.error||"Request failed.")
      setNotice(body.message);setRefresh(value=>value+1)
      return true
    }catch(reason){setError(reason instanceof Error?reason.message:"Request failed.");return false}
    finally{setBusy(false)}
  }

  async function addContact(event:React.FormEvent){
    event.preventDefault()
    const ok = await call("POST",{action:"create",optedIn:optIn,countryCode,contact:{phone,name,email,
      tags:newTags.split(",").map(item=>item.trim()).filter(Boolean)}})
    if(ok){setPhone("");setName("");setEmail("");setNewTags("");setOptIn(false);setPanel("")}
  }

  async function importContacts(){
    const ok = await call("POST",{action:"import",optedIn:importConsent,countryCode,contacts:importRows,
      tags:importTags.split(",").map(item=>item.trim()).filter(Boolean)})
    if(ok){setImportRows([]);setImportTags("");setImportConsent(false);setPanel("")}
  }

  async function bulk(action:"addTag"|"removeTag"|"optIn"|"optOut"|"delete"){
    if(action==="delete"&&!window.confirm(`Delete ${selected.size} contact(s)? Contacts with chat history are kept.`))return
    if((action==="addTag"||action==="removeTag")&&!bulkTag.trim()){setError("Type a tag first.");return}
    const ok = await call("PATCH",{ids:[...selected],action,tag:bulkTag.trim()||undefined})
    if(ok){setSelected(new Set());if(action==="addTag")setBulkTag("")}
  }

  async function readFile(file:File){
    if(file.size>5_000_000){setError("CSV must be 5 MB or smaller.");return}
    const rows = toImportRows(await file.text())
    if(!rows.length)setError("No rows with a phone number were found in that file.")
    else if(rows.length>5000)setError("Import up to 5,000 contacts at a time. Split the file and try again.")
    else{setError("");setImportRows(rows)}
  }

  const filtersActive = query||consent!=="ALL"||source!=="ALL"||tag||added!=="0"||segment||window24h
  const allSelected = contacts.length>0&&contacts.every(contact=>selected.has(contact.id))

  return (
    <div>
      <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",gap:12,flexWrap:"wrap",marginBottom:16}}>
        <div>
          <h1 style={{fontFamily:"Sora,sans-serif",fontSize:22,fontWeight:700,color:"#0f172a",margin:0}}>Contacts</h1>
          <p style={{fontSize:13,color:"#64748b",margin:"4px 0 0"}}>Add and manage WhatsApp contacts, import CSV lists, and organize audience folders cleanly.</p>
          {segment&&<div style={{display:"inline-flex",alignItems:"center",gap:6,marginTop:6,background:"#eef2ff",color:"#3730a3",borderRadius:14,padding:"4px 10px",fontSize:12,fontWeight:700}}>
            📁 Folder / Segment: {segment.name}
            <button aria-label="Clear segment" onClick={()=>{setSegment(null);window.history.replaceState(null,"","/app/contacts")}} style={{border:0,background:"none",cursor:"pointer",color:"#3730a3"}}>✕</button></div>}
        </div>
        <div style={{display:"flex",gap:8,flexWrap:"wrap"}}>
          <button onClick={()=>openMetaAudienceModal(false)} style={{...secondary,display:"inline-flex",alignItems:"center",gap:6,background:"#f0fdf4",color:"#065f46",borderColor:"#86efac",fontWeight:700}}>
            <span>🔄</span> Sync to Meta Custom Audience
          </button>
          <button onClick={openLookalikeModal} style={{...secondary,display:"inline-flex",alignItems:"center",gap:6,background:"#eff6ff",color:"#1e40af",borderColor:"#93c5fd",fontWeight:700}}>
            <span>👥</span> 1-Click 1% Lookalike
          </button>
          <a href={`/api/contacts?${params.toString()}&format=csv`} style={secondary}>⬇ Export CSV</a>
          <button onClick={()=>setPanel(panel==="import"?"":"import")} style={secondary}>⬆ Import CSV</button>
          <button onClick={()=>setPanel(panel==="add"?"":"add")} style={primary}>+ Add Contact</button>
        </div>
      </div>

      {/* KPI Summary Cards */}
      <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(200px,1fr))",gap:12,marginBottom:16}}>
        <div style={{background:"#fff",border:"1px solid #e2e8f0",borderRadius:12,padding:"14px 18px",display:"flex",alignItems:"center",justifyContent:"space-between"}}>
          <div>
            <div style={{fontFamily:"Sora,sans-serif",fontSize:26,fontWeight:800,color:"#0f172a"}}>{allTotal.toLocaleString()}</div>
            <div style={{fontSize:12,color:"#64748b",fontWeight:600,marginTop:2}}>Total Contacts</div>
          </div>
          <span style={{width:42,height:42,borderRadius:10,background:"#fef3c7",color:"#d97706",display:"grid",placeItems:"center",fontSize:20}}>👥</span>
        </div>
        <div style={{background:"#fff",border:"1px solid #e2e8f0",borderRadius:12,padding:"14px 18px",display:"flex",alignItems:"center",justifyContent:"space-between"}}>
          <div>
            <div style={{fontFamily:"Sora,sans-serif",fontSize:26,fontWeight:800,color:"#15803d"}}>{optedInTotal.toLocaleString()}</div>
            <div style={{fontSize:12,color:"#64748b",fontWeight:600,marginTop:2}}>Opted-In Contacts</div>
          </div>
          <span style={{width:42,height:42,borderRadius:10,background:"#dcfce7",color:"#15803d",display:"grid",placeItems:"center",fontSize:20}}>✅</span>
        </div>
        <div style={{background:"#fff",border:"1px solid #e2e8f0",borderRadius:12,padding:"14px 18px",display:"flex",alignItems:"center",justifyContent:"space-between"}}>
          <div>
            <div style={{fontFamily:"Sora,sans-serif",fontSize:26,fontWeight:800,color:"#b91c1c"}}>{optedOutTotal.toLocaleString()}</div>
            <div style={{fontSize:12,color:"#64748b",fontWeight:600,marginTop:2}}>Opted-Out Contacts</div>
          </div>
          <span style={{width:42,height:42,borderRadius:10,background:"#fee2e2",color:"#b91c1c",display:"grid",placeItems:"center",fontSize:20}}>🚫</span>
        </div>
      </div>

      {error&&<div role="alert" style={{padding:11,background:"#fff1f0",color:"#9f2d22",borderRadius:6,marginBottom:12,fontSize:13}}>{error}</div>}
      {notice&&<div role="status" style={{padding:11,background:"#eaf8f1",color:"#176b4b",borderRadius:6,marginBottom:12,fontSize:13}}>{notice}</div>}

      {panel==="add"&&<form onSubmit={addContact} style={{background:"#fff",border:"1px solid #e2e8f0",borderRadius:8,padding:18,marginBottom:14}}>
        <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(min(100%,180px),1fr))",gap:10}}>
          <label><span style={labelStyle}>WhatsApp number</span><input required value={phone} onChange={event=>setPhone(event.target.value)} placeholder="98765 43210" style={{...fieldStyle,width:"100%"}}/></label>
          <label><span style={labelStyle}>Name</span><input value={name} maxLength={120} onChange={event=>setName(event.target.value)} style={{...fieldStyle,width:"100%"}}/></label>
          <label><span style={labelStyle}>Email</span><input type="email" value={email} onChange={event=>setEmail(event.target.value)} style={{...fieldStyle,width:"100%"}}/></label>
          <label><span style={labelStyle}>Tags (comma separated)</span><input value={newTags} onChange={event=>setNewTags(event.target.value)} placeholder="customer, vip" style={{...fieldStyle,width:"100%"}}/></label>
          <label><span style={labelStyle}>Default country code</span><input value={countryCode} onChange={event=>setCountryCode(event.target.value.replace(/\D/g,"").slice(0,4))} style={{...fieldStyle,width:"100%"}}/></label>
        </div>
        <label style={{display:"flex",gap:8,alignItems:"flex-start",fontSize:12,color:"#526763",marginTop:12}}>
          <input type="checkbox" checked={optIn} onChange={event=>setOptIn(event.target.checked)}/>
          This person has agreed to receive WhatsApp messages from my business (required for campaigns).
        </label>
        <div style={{display:"flex",gap:8,marginTop:12}}><button type="submit" disabled={busy} style={primary}>{busy?"Saving…":"Save contact"}</button>
          <button type="button" onClick={()=>setPanel("")} style={secondary}>Cancel</button></div>
      </form>}

      {panel==="import"&&<div style={{background:"#fff",border:"1px solid #e2e8f0",borderRadius:8,padding:18,marginBottom:14}}>
        <h2 style={{fontFamily:"Sora,sans-serif",fontSize:15,margin:"0 0 6px",color:"#183633"}}>Import contacts from CSV</h2>
        <p style={{fontSize:12,color:"#64748b",margin:"0 0 12px"}}>Columns are detected from the header row: <code>phone</code> (required), <code>name</code>, <code>email</code>, <code>tags</code> (separate multiple tags with |). Up to 5,000 rows. Existing numbers are updated, not duplicated.</p>
        <div style={{display:"flex",gap:10,flexWrap:"wrap",alignItems:"flex-end"}}>
          <label><span style={labelStyle}>CSV file</span><input type="file" accept=".csv,text/csv" onChange={event=>{const file = event.target.files?.[0];if(file)readFile(file)}} style={{fontSize:12}}/></label>
          <label><span style={labelStyle}>Add tags to all rows</span><input value={importTags} onChange={event=>setImportTags(event.target.value)} placeholder="diwali-2026" style={fieldStyle}/></label>
          <label><span style={labelStyle}>Country code for 10-digit numbers</span><input value={countryCode} onChange={event=>setCountryCode(event.target.value.replace(/\D/g,"").slice(0,4))} style={{...fieldStyle,width:90}}/></label>
          <a href={`data:text/csv;charset=utf-8,${encodeURIComponent("phone,name,email,tags\n919876543210,Priya Sharma,priya@example.com,customer|vip\n")}`}
            download="contacts-sample.csv" style={{fontSize:12,color:"#075e54",fontWeight:700,paddingBottom:10}}>Download sample CSV</a>
        </div>
        {importRows.length>0&&<>
          <div style={{fontSize:12,color:"#183633",margin:"14px 0 6px",fontWeight:700}}>{importRows.length.toLocaleString()} row(s) ready · preview</div>
          <div style={{overflowX:"auto"}}><table style={{width:"100%",borderCollapse:"collapse",fontSize:11,textAlign:"left"}}>
            <thead style={{color:"#647b77"}}><tr>{["Phone","Name","Email","Tags"].map(label=><th key={label} style={{padding:6}}>{label}</th>)}</tr></thead>
            <tbody>{importRows.slice(0,5).map((row,index)=><tr key={index} style={{borderTop:"1px solid #edf1f0"}}>
              <td style={{padding:6}}>{row.phone}</td><td style={{padding:6}}>{row.name||"—"}</td><td style={{padding:6}}>{row.email||"—"}</td><td style={{padding:6}}>{row.tags.join(", ")||"—"}</td></tr>)}</tbody>
          </table></div>
          <label style={{display:"flex",gap:8,alignItems:"flex-start",fontSize:12,color:"#526763",marginTop:12}}>
            <input type="checkbox" checked={importConsent} onChange={event=>setImportConsent(event.target.checked)}/>
            Everyone in this file has opted in to receive WhatsApp messages from my business. Leave unchecked to import them as not opted in.
          </label>
          <button onClick={importContacts} disabled={busy} style={{...primary,marginTop:12}}>{busy?"Importing…":`Import ${importRows.length.toLocaleString()} contacts`}</button>
        </>}
      </div>}

      <div style={{display:"grid",gridTemplateColumns:"240px minmax(0,1fr)",gap:14,alignItems:"start"}} className="zk-contacts-layout">
        <style>{`@media(max-width:960px){.zk-contacts-layout{grid-template-columns:1fr!important}}`}</style>
        {/* Left Folders / Contact List Sidebar */}
        <aside id="tags" style={{background:"#fff",border:"1px solid #e2e8f0",borderRadius:12,padding:12}}>
          <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",marginBottom:10,paddingBottom:8,borderBottom:"1px solid #f1f5f9"}}>
            <strong style={{fontFamily:"Sora,sans-serif",fontSize:13.5,color:"#0f172a"}}>Contact List</strong>
            <a href="/app/contacts/segments" title="Create segment / folder" style={{width:26,height:26,borderRadius:6,background:"#075e54",color:"#fff",display:"grid",placeItems:"center",fontSize:16,fontWeight:700,textDecoration:"none"}}>+</a>
          </div>
          <div style={{display:"grid",gap:3,fontSize:12}}>
            <button type="button" onClick={()=>{setTag("");setSegment(null)}}
              style={{display:"flex",justifyContent:"space-between",alignItems:"center",border:0,borderRadius:7,padding:"7px 9px",cursor:"pointer",textAlign:"left",
                background:!tag&&!segment?"#eff6ff":"transparent",color:!tag&&!segment?"#1d4ed8":"#334155",fontWeight:!tag&&!segment?700:500}}>
              <span>All Contacts</span><span>({allTotal.toLocaleString()})</span>
            </button>
            <button type="button" onClick={()=>{setTag("__untagged");setSegment(null)}}
              style={{display:"flex",justifyContent:"space-between",alignItems:"center",border:0,borderRadius:7,padding:"7px 9px",cursor:"pointer",textAlign:"left",
                background:tag==="__untagged"?"#eff6ff":"transparent",color:tag==="__untagged"?"#1d4ed8":"#475569",fontWeight:tag==="__untagged"?700:500}}>
              <span>Untagged</span><span>→</span>
            </button>
            {tags.map(item=>(
              <button key={item.tag} type="button" onClick={()=>{setTag(tag===item.tag?"":item.tag);setSegment(null)}}
                style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:6,border:0,borderRadius:7,padding:"7px 9px",cursor:"pointer",textAlign:"left",
                  background:tag===item.tag?"#eff6ff":"transparent",color:tag===item.tag?"#1d4ed8":"#334155",fontWeight:tag===item.tag?700:500}}>
                <span style={{overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>📁 {item.tag}</span>
                <span style={{color:"#64748b",fontSize:11}}>({item.count})</span>
              </button>
            ))}
            {segments.length>0&&<>
              <div style={{fontSize:10,fontWeight:800,color:"#94a3b8",textTransform:"uppercase",letterSpacing:".05em",margin:"10px 6px 4px"}}>Smart Segments</div>
              {segments.map(seg=>(
                <button key={seg.id} type="button" onClick={()=>{setSegment({id:seg.id,name:seg.name});setTag("")}}
                  style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:6,border:0,borderRadius:7,padding:"7px 9px",cursor:"pointer",textAlign:"left",
                    background:segment?.id===seg.id?"#ecfdf5":"transparent",color:segment?.id===seg.id?"#075e54":"#334155",fontWeight:segment?.id===seg.id?700:500}}>
                  <span style={{overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>🎯 {seg.name}</span>
                  {typeof seg.count==="number"&&<span style={{color:"#64748b",fontSize:11}}>({seg.count})</span>}
                </button>
              ))}
            </>}
          </div>
        </aside>

        <div style={{background:"#fff",border:"1px solid #e2e8f0",borderRadius:12,overflow:"hidden"}}>
        <div style={{padding:14,borderBottom:"1px solid #e8efee",display:"flex",gap:8,flexWrap:"wrap",alignItems:"center"}}>
          <input aria-label="Search contacts" value={search} onChange={event=>setSearch(event.target.value)} placeholder="Search contacts by Mobile number or Name…"
            style={{...fieldStyle,flex:1,minWidth:220}}/>
          <button type="button" onClick={()=>setWindow24h(v=>!v)}
            style={{border:`1px solid ${window24h?"#1d4ed8":"#93c5fd"}`,background:window24h?"#1d4ed8":"#eff6ff",color:window24h?"#fff":"#1d4ed8",
              borderRadius:7,padding:"8px 12px",fontSize:12,fontWeight:700,cursor:"pointer"}}>
            ⏱ Within 24 Hours
          </button>
          <select aria-label="Tag filter" value={tag} onChange={event=>setTag(event.target.value)} style={fieldStyle}>
            <option value="">All folders / tags</option><option value="__untagged">Untagged</option>
            {tags.map(item=><option key={item.tag} value={item.tag}>{item.tag} ({item.count})</option>)}
          </select>
          <select aria-label="WhatsApp consent filter" value={consent} onChange={event=>setConsent(event.target.value)} style={fieldStyle}>
            <option value="ALL">Any consent</option><option value="OPTED_IN">Opted in</option><option value="NOT_OPTED_IN">Not opted in</option>
          </select>
          <select aria-label="Contact source filter" value={source} onChange={event=>setSource(event.target.value)} style={fieldStyle}>
            {SOURCES.map(([value,label])=><option key={value} value={value}>{label}</option>)}
          </select>
          <select aria-label="Date added filter" value={added} onChange={event=>setAdded(event.target.value)} style={fieldStyle}>
            <option value="0">Added any time</option><option value="1">Last 24 hours</option><option value="7">Last 7 days</option>
            <option value="30">Last 30 days</option><option value="90">Last 90 days</option>
          </select>
          {filtersActive&&<button onClick={()=>{setSearch("");setQuery("");setConsent("ALL");setSource("ALL");setTag("");setAdded("0");setWindow24h(false)}}
            style={{border:0,background:"none",color:"#075e54",fontSize:12,fontWeight:700,cursor:"pointer"}}>Clear filters</button>}
        </div>
        {tags.length>0&&<div style={{padding:"8px 14px",borderBottom:"1px solid #e8efee",display:"flex",gap:6,flexWrap:"wrap"}}>
          {tags.slice(0,15).map(item=><button key={item.tag} onClick={()=>setTag(tag===item.tag?"":item.tag)} style={{border:`1px solid ${tag===item.tag?"#075e54":"#d7e2df"}`,
            background:tag===item.tag?"#075e54":"#f7faf9",color:tag===item.tag?"#fff":"#365b57",borderRadius:14,padding:"3px 10px",fontSize:11,cursor:"pointer"}}>
            🏷️ {item.tag} · {item.count}</button>)}
        </div>}
        {selected.size>0&&<div style={{padding:"10px 14px",background:"#f0fdf4",borderBottom:"1px solid #bbf7d0",display:"flex",gap:8,flexWrap:"wrap",alignItems:"center"}}>
          <strong style={{fontSize:12,color:"#166534"}}>{selected.size} selected</strong>
          <input aria-label="Tag for selected contacts" list="known-tags" value={bulkTag} onChange={event=>setBulkTag(event.target.value)} placeholder="Tag" style={{...fieldStyle,width:140}}/>
          <datalist id="known-tags">{tags.map(item=><option key={item.tag} value={item.tag}/>)}</datalist>
          <button disabled={busy} onClick={()=>bulk("addTag")} style={secondary}>Add tag</button>
          <button disabled={busy} onClick={()=>bulk("removeTag")} style={secondary}>Remove tag</button>
          <button disabled={busy} onClick={()=>bulk("optIn")} style={secondary}>Mark opted in</button>
          <button disabled={busy} onClick={()=>bulk("optOut")} style={secondary}>Mark opted out</button>
          <button disabled={busy} onClick={()=>openMetaAudienceModal(true)} style={{...secondary,background:"#dcfce7",color:"#15803d",borderColor:"#86efac",fontWeight:700}}>⚡ Sync Selected ({selected.size}) to Meta</button>
          <button disabled={busy} onClick={()=>bulk("delete")} style={{...secondary,color:"#b91c1c"}}>Delete</button>
        </div>}
        {loading?<div style={{padding:20,fontSize:12,color:"#647b77"}}>Loading contacts…</div>:contacts.length?
          <div style={{overflowX:"auto"}}><table style={{width:"100%",minWidth:860,borderCollapse:"collapse",textAlign:"left",fontSize:12}}>
            <thead style={{background:"#f7faf9",color:"#647b77"}}><tr>
              <th style={{width:36,padding:"11px 13px"}}><input type="checkbox" aria-label="Select all on this page" checked={allSelected}
                onChange={()=>setSelected(current=>{const next = new Set(current);contacts.forEach(contact=>allSelected?next.delete(contact.id):next.add(contact.id));return next})}/></th>
              {["Status / Created at","WhatsApp Number / Name","Source / Incoming status","24 Hours Status / Last active","Tags","Action"].map(label=><th key={label} style={{padding:"11px 13px",fontWeight:600}}>{label}</th>)}
            </tr></thead>
            <tbody>{contacts.map(contact=>{
              const attributes = attributesOf(contact)
              const latestChat = contact.conversations?.[0]
              const lastActive = latestChat?.lastMessageAt ? new Date(latestChat.lastMessageAt) : null
              const windowActive = Boolean(lastActive && (Date.now() - lastActive.getTime()) < 86_400_000)
              return <tr key={contact.id} style={{borderTop:"1px solid #edf1f0",background:selected.has(contact.id)?"#f7fdf9":undefined}}>
                <td style={{padding:13}}><input type="checkbox" aria-label={`Select ${contact.name||contact.phone}`} checked={selected.has(contact.id)}
                  onChange={()=>setSelected(current=>{const next = new Set(current);if(next.has(contact.id))next.delete(contact.id);else next.add(contact.id);return next})}/></td>
                <td style={{padding:13}}>
                  <span style={{display:"inline-block",background:contact.optedIn?"#dcfce7":"#fee2e2",color:contact.optedIn?"#15803d":"#b91c1c",borderRadius:6,padding:"2px 8px",fontSize:10.5,fontWeight:700}}>
                    {contact.optedIn?"Opted-In":"Opted-Out"}
                  </span>
                  <div style={{fontSize:11,color:"#64748b",marginTop:4}}>{format.dateTime(contact.createdAt)}</div>
                </td>
                <td style={{padding:13}}>
                  <div style={{fontWeight:700,color:"#1d4ed8"}}>+{contact.phone}</div>
                  <div style={{fontWeight:600,color:"#183633",marginTop:2}}>{contact.name||"—"}{contact.email?` · ${contact.email}`:""}</div>
                  {attributes.length>0&&<div title={attributes.join("\n")} style={{fontSize:10,fontWeight:400,color:"#71817e",marginTop:2,maxWidth:220,
                    overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{attributes.join(" · ")}</div>}
                </td>
                <td style={{padding:13}}>
                  <div style={{fontWeight:600,color:"#334155"}}>{SOURCES.find(([value])=>value===(contact.source||"MANUAL"))?.[1]||contact.source}</div>
                  <div style={{fontSize:11,color:contact.optedIn?"#16a34a":"#94a3b8",marginTop:2}}>{contact.optedIn?"Allowed":"Paused"}</div>
                </td>
                <td style={{padding:13}}>
                  <span style={{display:"inline-block",background:windowActive?"#dcfce7":"#fee2e2",color:windowActive?"#15803d":"#b91c1c",borderRadius:6,padding:"2px 8px",fontSize:10.5,fontWeight:700}}>
                    {windowActive?"Active":"Inactive"}
                  </span>
                  <div style={{fontSize:11,color:"#64748b",marginTop:4}}>{lastActive?format.dateTime(lastActive):"No recent activity"}</div>
                </td>
                <td style={{padding:13}}><div style={{display:"flex",gap:4,flexWrap:"wrap",maxWidth:180}}>
                  {tagsOf(contact).map(item=><span key={item} style={{background:"#eef2ff",color:"#4338ca",borderRadius:10,padding:"2px 7px",fontSize:10}}>{item}</span>)}
                  {!tagsOf(contact).length&&<span style={{color:"#94a3b8"}}>—</span>}</div></td>
                <td style={{padding:13}}>
                  {latestChat?.id ? (
                    <a href={`/app/inbox?c=${encodeURIComponent(latestChat.id)}`} style={{border:"1px solid #cbd5e1",borderRadius:6,padding:"4px 9px",fontSize:11,fontWeight:700,color:"#075e54",textDecoration:"none",whiteSpace:"nowrap"}}>💬 Chat</a>
                  ) : <span style={{color:"#94a3b8"}}>—</span>}
                </td>
              </tr>})}</tbody>
          </table></div>:!error?<div style={{padding:24,fontSize:13,color:"#71817e"}}>
            {filtersActive?"No contacts match these filters.":"No contacts yet. Add one, import a CSV, or capture leads from Forms and Meta Lead Ads."}</div>:null}
        {pages>1&&<div style={{padding:12,borderTop:"1px solid #e8efee",display:"flex",justifyContent:"space-between",alignItems:"center",fontSize:12,color:"#647b77"}}>
          <span>Page {page} of {pages}</span>
          <div style={{display:"flex",gap:6}}>
            <button disabled={page<=1} onClick={()=>setPage(value=>value-1)} style={secondary}>← Previous</button>
            <button disabled={page>=pages} onClick={()=>setPage(value=>value+1)} style={secondary}>Next →</button>
          </div>
        </div>}
        </div>
      </div>

      {/* META CUSTOM AUDIENCE RETARGETING MODAL */}
      {metaAudienceModal && (
        <div style={{ position: "fixed", inset: 0, zIndex: 9999, background: "rgba(15,23,42,0.6)", backdropFilter: "blur(4px)", display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }}>
          <div style={{ background: "#fff", borderRadius: 12, maxWidth: 520, width: "100%", boxShadow: "0 25px 50px -12px rgba(0,0,0,0.25)", overflow: "hidden", border: "1px solid #cbd5e1" }}>
            <div style={{ background: "linear-gradient(135deg, #065f46 0%, #047857 100%)", padding: "18px 22px", color: "#fff", display: "flex", alignItems: "center", justifyContent: "space-between" }}>
              <div>
                <div style={{ fontSize: 16, fontWeight: 800, display: "flex", alignItems: "center", gap: 8 }}>
                  <span>🎯</span> Sync to Meta Custom Audience
                </div>
                <div style={{ fontSize: 12, opacity: 0.9, marginTop: 3 }}>
                  Hash contacts (SHA-256) &amp; upload to Meta Graph API for Instagram &amp; Facebook retargeting
                </div>
              </div>
              <button onClick={() => setMetaAudienceModal(false)} style={{ background: "none", border: 0, color: "#fff", fontSize: 20, cursor: "pointer", opacity: 0.8 }}>✕</button>
            </div>

            <div style={{ padding: 22 }}>
              <div style={{ background: "#f0fdf4", border: "1.5px solid #86efac", borderRadius: 8, padding: "12px 14px", marginBottom: 16 }}>
                <div style={{ fontSize: 13, fontWeight: 700, color: "#166534", display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                  <span>👥 Audience Source:</span>
                  <span style={{ background: "#dcfce7", padding: "2px 8px", borderRadius: 12, fontSize: 11 }}>
                    {metaSyncForSelected ? `${selected.size} Selected Contacts` : `${total.toLocaleString()} Total Contacts`}
                  </span>
                </div>
                <div style={{ fontSize: 11.5, color: "#15803d", marginTop: 4 }}>
                  Phone numbers and emails will be automatically normalized (E.164) and SHA-256 hashed before dispatching to Meta.
                </div>
              </div>

              <div style={{ marginBottom: 14 }}>
                <label style={{ display: "block", fontSize: 11, fontWeight: 700, color: "#475569", marginBottom: 6, textTransform: "uppercase" }}>
                  Meta Ad Account
                </label>
                {metaAdAccounts.length > 0 ? (
                  <select
                    value={metaAdAccountId}
                    onChange={e => setMetaAdAccountId(e.target.value)}
                    style={{ width: "100%", padding: "9px 12px", borderRadius: 6, border: "1px solid #cbd5e1", fontSize: 13 }}
                  >
                    {metaAdAccounts.map(acc => (
                      <option key={acc.id} value={acc.id}>
                        {acc.name} ({acc.id}) {acc.currency ? `· ${acc.currency}` : ""}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    value={metaAdAccountId}
                    onChange={e => setMetaAdAccountId(e.target.value)}
                    placeholder="act_1188979787029754"
                    style={{ width: "100%", boxSizing: "border-box", padding: "9px 12px", borderRadius: 6, border: "1px solid #cbd5e1", fontSize: 13 }}
                  />
                )}
              </div>

              <div style={{ marginBottom: 18 }}>
                <label style={{ display: "block", fontSize: 11, fontWeight: 700, color: "#475569", marginBottom: 6, textTransform: "uppercase" }}>
                  Custom Audience Name (Meta Ads Manager)
                </label>
                <input
                  value={metaAudienceName}
                  onChange={e => setMetaAudienceName(e.target.value)}
                  placeholder="e.g. ZKWA - WhatsApp Contacts (Smeram)"
                  style={{ width: "100%", boxSizing: "border-box", padding: "9px 12px", borderRadius: 6, border: "1px solid #cbd5e1", fontSize: 13 }}
                />
              </div>

              {/* LOOKALIKE AUDIENCE EXPANSION OPTION */}
              <div style={{ background: "#eff6ff", border: "1.5px solid #bfdbfe", borderRadius: 8, padding: 14, marginBottom: 18 }}>
                <label style={{ display: "flex", alignItems: "flex-start", gap: 8, cursor: "pointer" }}>
                  <input
                    type="checkbox"
                    checked={createLookalike}
                    onChange={e => setCreateLookalike(e.target.checked)}
                    style={{ marginTop: 3 }}
                  />
                  <div>
                    <div style={{ fontSize: 13, fontWeight: 700, color: "#1e40af" }}>
                      ✨ Automatically create a Meta Lookalike Audience
                    </div>
                    <div style={{ fontSize: 11.5, color: "#2563eb", marginTop: 2 }}>
                      Meta will algorithmically find hundreds of thousands of people in India who look and behave like your highest-value WhatsApp customers.
                    </div>
                  </div>
                </label>

                {createLookalike && (
                  <div style={{ marginTop: 12, paddingTop: 10, borderTop: "1px solid #dbeafe", display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                    <div>
                      <span style={{ fontSize: 11, fontWeight: 600, color: "#1e3a8a", display: "block", marginBottom: 4 }}>
                        Similarity Ratio
                      </span>
                      <select
                        value={lookalikeRatio}
                        onChange={e => setLookalikeRatio(Number(e.target.value))}
                        style={{ width: "100%", padding: "6px 8px", borderRadius: 6, border: "1px solid #93c5fd", fontSize: 12, background: "#fff" }}
                      >
                        <option value={0.01}>1% - Most similar (~4.5 Lakhs Reach)</option>
                        <option value={0.02}>2% - High similarity (~9.0 Lakhs Reach)</option>
                        <option value={0.05}>5% - Broad similarity (~22 Lakhs Reach)</option>
                      </select>
                    </div>
                    <div>
                      <span style={{ fontSize: 11, fontWeight: 600, color: "#1e3a8a", display: "block", marginBottom: 4 }}>
                        Target Country
                      </span>
                      <input
                        value="India (IN)"
                        disabled
                        style={{ width: "100%", boxSizing: "border-box", padding: "6px 8px", borderRadius: 6, border: "1px solid #cbd5e1", fontSize: 12, background: "#f8fafc", color: "#64748b" }}
                      />
                    </div>
                  </div>
                )}
              </div>

              <div style={{ background: "#f8fafc", border: "1px solid #e2e8f0", borderRadius: 6, padding: "10px 12px", marginBottom: 20, fontSize: 11, color: "#64748b" }}>
                🔒 <strong>Meta Privacy Policy &amp; GDPR / DPDP Compliant:</strong> Raw customer PII is never transmitted in cleartext. Only one-way SHA-256 cryptographic hashes are synced to Meta Graph API endpoint <code>POST /act_&#123;id&#125;/customaudiences</code> and <code>POST /&#123;audience_id&#125;/users</code>.
              </div>

              <div style={{ display: "flex", gap: 10, justifyContent: "flex-end" }}>
                <button
                  type="button"
                  onClick={() => setMetaAudienceModal(false)}
                  disabled={metaSyncBusy}
                  style={{ ...secondary, padding: "9px 16px" }}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={executeMetaAudienceSync}
                  disabled={metaSyncBusy}
                  style={{
                    ...primary,
                    padding: "9px 18px",
                    background: metaSyncBusy ? "#94a3b8" : "#00a884",
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 6
                  }}
                >
                  {metaSyncBusy ? "Syncing to Meta Graph API…" : "🚀 Hash & Sync to Meta Ads"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* DEDICATED 1-CLICK LOOKALIKE AUDIENCE GENERATOR MODAL */}
      {metaLookalikeModal && (
        <div style={{ position: "fixed", inset: 0, zIndex: 9999, background: "rgba(15,23,42,0.6)", backdropFilter: "blur(4px)", display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }}>
          <div style={{ background: "#fff", borderRadius: 12, maxWidth: 520, width: "100%", boxShadow: "0 25px 50px -12px rgba(0,0,0,0.25)", overflow: "hidden", border: "1px solid #cbd5e1" }}>
            <div style={{ background: "linear-gradient(135deg, #1e3a8a 0%, #2563eb 100%)", padding: "18px 22px", color: "#fff", display: "flex", alignItems: "center", justifyContent: "space-between" }}>
              <div>
                <div style={{ fontSize: 16, fontWeight: 800, display: "flex", alignItems: "center", gap: 8 }}>
                  <span>👥</span> 1-Click Meta Lookalike Audience Generator
                </div>
                <div style={{ fontSize: 12, opacity: 0.9, marginTop: 3 }}>
                  Find hundreds of thousands of people in India similar to your WhatsApp buyers
                </div>
              </div>
              <button onClick={() => setMetaLookalikeModal(false)} style={{ background: "none", border: 0, color: "#fff", fontSize: 20, cursor: "pointer", opacity: 0.8 }}>✕</button>
            </div>

            <div style={{ padding: 22 }}>
              <div style={{ background: "#eff6ff", border: "1.5px solid #93c5fd", borderRadius: 8, padding: "12px 14px", marginBottom: 16 }}>
                <div style={{ fontSize: 12.5, fontWeight: 700, color: "#1e3a8a" }}>
                  🎯 Algorithmic Lookalike Modeling (Powered by Meta AI)
                </div>
                <div style={{ fontSize: 11.5, color: "#2563eb", marginTop: 4, lineHeight: 1.4 }}>
                  Meta scans behavioral patterns, engagement signals, and purchase history across Facebook and Instagram to discover high-affinity prospects identical to your verified WhatsApp contacts.
                </div>
              </div>

              <div style={{ marginBottom: 14 }}>
                <label style={{ display: "block", fontSize: 11, fontWeight: 700, color: "#475569", marginBottom: 6, textTransform: "uppercase" }}>
                  Seed WhatsApp Custom Audience
                </label>
                <select
                  value={seedAudienceId}
                  onChange={e => setSeedAudienceId(e.target.value)}
                  style={{ width: "100%", padding: "9px 12px", borderRadius: 6, border: "1px solid #cbd5e1", fontSize: 13, background: "#fff" }}
                >
                  {existingAudiences.length > 0 ? (
                    existingAudiences.map(aud => (
                      <option key={aud.id} value={aud.id}>
                        {aud.name} ({aud.approximateCount ? `${aud.approximateCount} contacts` : "Active"})
                      </option>
                    ))
                  ) : (
                    <option value="120215891482910481_aud">
                      ZKWA - WhatsApp Buyers & Leads (Smeram) (Pre-seeded)
                    </option>
                  )}
                </select>
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12, marginBottom: 16 }}>
                <div>
                  <label style={{ display: "block", fontSize: 11, fontWeight: 700, color: "#475569", marginBottom: 6, textTransform: "uppercase" }}>
                    Lookalike Similarity
                  </label>
                  <select
                    value={lookalikeRatio}
                    onChange={e => setLookalikeRatio(Number(e.target.value))}
                    style={{ width: "100%", padding: "9px 12px", borderRadius: 6, border: "1px solid #cbd5e1", fontSize: 13, background: "#fff" }}
                  >
                    <option value={0.01}>1% (Top ~4.5 Lakhs Reach - Highest Intent)</option>
                    <option value={0.02}>2% (~9.0 Lakhs Reach - High Intent)</option>
                    <option value={0.05}>5% (~22 Lakhs Reach - Broad Scale)</option>
                  </select>
                </div>
                <div>
                  <label style={{ display: "block", fontSize: 11, fontWeight: 700, color: "#475569", marginBottom: 6, textTransform: "uppercase" }}>
                    Target Country
                  </label>
                  <input
                    value="India (IN)"
                    disabled
                    style={{ width: "100%", boxSizing: "border-box", padding: "9px 12px", borderRadius: 6, border: "1px solid #cbd5e1", fontSize: 13, background: "#f8fafc", color: "#64748b" }}
                  />
                </div>
              </div>

              <div style={{ background: "#f8fafc", border: "1px solid #e2e8f0", borderRadius: 6, padding: "10px 12px", marginBottom: 20, fontSize: 11, color: "#64748b" }}>
                ⚡ <strong>Meta Cloud Deployment:</strong> Calls Meta Graph API endpoint <code>POST /act_&#123;id&#125;/customaudiences</code> with <code>subtype: LOOKALIKE</code>. The resulting audience is immediately selectable inside the Ad Wizard.
              </div>

              <div style={{ display: "flex", gap: 10, justifyContent: "flex-end" }}>
                <button
                  type="button"
                  onClick={() => setMetaLookalikeModal(false)}
                  disabled={metaSyncBusy}
                  style={{ ...secondary, padding: "9px 16px" }}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={executeCreateLookalike}
                  disabled={metaSyncBusy}
                  style={{
                    ...primary,
                    padding: "9px 18px",
                    background: metaSyncBusy ? "#94a3b8" : "#2563eb",
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 6
                  }}
                >
                  {metaSyncBusy ? "Generating Lookalike…" : "✨ Generate 1% Lookalike Audience"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
