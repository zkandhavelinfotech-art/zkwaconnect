"use client"
import { useCallback, useEffect, useRef, useState } from "react"
import { ProductPicker } from "@/components/inbox/ProductPicker"
import { InteractiveMessageComposer } from "@/components/inbox/InteractiveMessageComposer"
import { SendPaymentLinkModal } from "@/components/commerce/SendPaymentLinkModal"
import { useWorkspaceFormat } from "@/lib/i18n/workspace-format"

type Status = "OPEN"|"PENDING"|"RESOLVED"|"AFTER_HOURS"
type ListItem = {
  id:string; status:Status; unreadCount:number; lastMessageAt:string|null; channel?:string; instagramAccount?:{username:string}|null
  responseState?:{awaitingAgent:boolean;waitingMs:number|null}
  contact:{id:string;name:string|null;phone:string;tags?:unknown}
  phoneNumber?:{id:string;phoneNumber:string;displayName:string|null}|null
  assignedUser:{id:string;name:string}|null
  messages:{content:string|null;type:string;direction:string;createdAt:string}[]
  awayMessageAt?:string|null
}
type Message = {
  id:string; direction:"INBOUND"|"OUTBOUND"|"NOTE"; type:string; content:string|null; status:string|null; createdAt:string; sentAt:string|null
  senderUser:{name:string}|null; media:{filename:string|null;mime:string|null}|null; error?:string|null
}
type QuickReply = {id:string;shortcut:string;content:string}
type AdReferral = {sourceType:string;sourceId:string|null;sourceUrl:string|null;headline:string|null;body:string|null;createdAt:string}
type AssignmentHistory = {id:string;fromName:string;toName:string;changedByName:string;reason:string;createdAt:string}
type AccessIssue = {title:string;action:string;code:number|null;subcode:number|null;retryable:boolean}
type Detail = {
  conversation:{
    id:string; status:Status; assignedUser:{id:string;name:string}|null; channel?:string; instagramAccount?:{username:string}|null
    contact:{id:string;name:string|null;phone:string;email:string|null;tags:unknown;metadata:unknown;optedIn:boolean;source:string|null;createdAt:string}
    phoneNumber:{phoneNumber:string;displayName:string|null}|null
    messages:Message[]
  }
  windowOpen:boolean; windowEndsAt:string|null; responseMetric?:{inboundAt:string|null;responseAt:string|null;waitingMs:number|null}
  templates:{id:string;wabaId:string;name:string;language:string;content:string|null;components?:any;mediaAssets?:any}[]
  quickReplies:QuickReply[]; adReferral:AdReferral|null; assignmentHistory:AssignmentHistory[]
}

const STATUS_STYLE:Record<Status,{bg:string;border:string;color:string}> = {
  OPEN:{bg:"#f0fdf4",border:"#bbf7d0",color:"#15803d"},
  PENDING:{bg:"#fffbeb",border:"#fde68a",color:"#b45309"},
  RESOLVED:{bg:"#eff6ff",border:"#bfdbfe",color:"#1d4ed8"},
  AFTER_HOURS:{bg:"#fef3c7",border:"#fde68a",color:"#92400e"},
}
const COLORS = ["#075E54","#1d4ed8","#7c3aed","#d97706","#dc2626","#0891b2"]
const TYPE_LABEL:Record<string,string> = {IMAGE:"📷 Photo",VIDEO:"🎥 Video",AUDIO:"🎤 Voice message",DOCUMENT:"📄 Document",STICKER:"Sticker",
  LOCATION:"📍 Location",REQUEST_WELCOME:"👋 Opened the chat for the first time",CONTACTS:"👤 Contact card",REACTION:"Reaction",UNSUPPORTED:"Unsupported message"}

function initials(name:string|null,phone:string){ return (name||phone).replace(/[^\p{L}\p{N} ]/gu,"").split(" ").filter(Boolean).slice(0,2).map(part=>part[0]).join("").toUpperCase()||"#" }
function durationLabel(milliseconds:number|null|undefined){
  if(milliseconds==null)return "No customer message yet"
  const minutes=Math.floor(milliseconds/60_000)
  if(minutes<1)return "under 1 min"
  if(minutes<60)return `${minutes} min`
  const hours=Math.floor(minutes/60), remainder=minutes%60
  return remainder?`${hours}h ${remainder}m`:`${hours}h`
}
function colorFor(id:string){ let hash=0;for(const char of id)hash=(hash*31+char.charCodeAt(0))|0;return COLORS[Math.abs(hash)%COLORS.length] }
function preview(message?:{content:string|null;type:string;direction:string}){
  if(!message)return "No messages yet"
  if(message.direction==="NOTE")return `📝 Note: ${message.content||""}`
  return `${message.direction==="OUTBOUND"?"You: ":""}${message.content||TYPE_LABEL[message.type]||message.type.toLowerCase()}`
}
function shortTime(value:string|null){
  if(!value)return ""
  const date=new Date(value), now=new Date()
  if(date.toDateString()===now.toDateString())return date.toLocaleTimeString([], {hour:"numeric",minute:"2-digit"})
  return date.toLocaleDateString([], {day:"numeric",month:"short"})
}
function waitingLabel(ms:number|null){
  if(ms===null)return "Awaiting reply"
  const minutes=Math.floor(ms/60_000)
  if(minutes<1)return "Awaiting reply · now"
  if(minutes<60)return `Awaiting reply · ${minutes}m`
  const hours=Math.floor(minutes/60)
  return `Awaiting reply · ${hours}h${minutes%60?` ${minutes%60}m`:""}`
}
function ticks(status:string|null){
  switch(status){
    case "READ": return <span style={{color:"#53bdeb"}}>✓✓</span>
    case "DELIVERED": return "✓✓"
    case "SENT": return "✓"
    case "FAILED": return <span style={{color:"#dc2626"}}>⚠ Failed</span>
    default: return "🕓"
  }
}

export default function InboxPage() {
  const format = useWorkspaceFormat()
  const [status,setStatus] = useState<Status|"ALL">("OPEN")
  const [mine,setMine] = useState(false)
  const [within24h,setWithin24h] = useState(false)
  const [awaitingReplyOnly,setAwaitingReplyOnly] = useState(false)
  const [drawerOpen,setDrawerOpen] = useState<{custom:boolean;general:boolean;payment:boolean}>({custom:true,general:true,payment:false})
  const [businessHours,setBusinessHours] = useState<{openNow:boolean;summary:string;nextOpenTime:string}|null>(null)
  const [selectedPhoneId,setSelectedPhoneId] = useState<string>("ALL")
  const [phoneNumbers,setPhoneNumbers] = useState<{id:string;phoneNumber:string;displayName:string|null;status?:string;wabaId:string}[]>([])
  const [availableTemplates,setAvailableTemplates] = useState<{id:string;wabaId:string;name:string;language:string;content:string|null;components?:any;mediaAssets?:any}[]>([])
  const [newChatOpen,setNewChatOpen] = useState(false)
  const [contactPickerQuery,setContactPickerQuery] = useState("")
  const [contactPickerResults,setContactPickerResults] = useState<{id:string;name:string|null;phone:string;optedIn:boolean}[]>([])
  const [contactPickerLoading,setContactPickerLoading] = useState(false)
  const [newChatPhone,setNewChatPhone] = useState("")
  const [newChatName,setNewChatName] = useState("")
  const [newChatPhoneId,setNewChatPhoneId] = useState("")
  const [newChatWithTemplate,setNewChatWithTemplate] = useState(false)
  const [newChatTemplateId,setNewChatTemplateId] = useState("")
  const [newChatTemplateParams,setNewChatTemplateParams] = useState<string[]>([])
  const [newChatHeaderFile,setNewChatHeaderFile] = useState<{dataUrl:string;name:string}|null>(null)
  const [newChatHeaderUrl,setNewChatHeaderUrl] = useState("")
  const [creatingChat,setCreatingChat] = useState(false)
  const [search,setSearch] = useState("")
  const [query,setQuery] = useState("")
  const [list,setList] = useState<ListItem[]>([])
  const [counts,setCounts] = useState<Record<string,number>>({})
  const [members,setMembers] = useState<{id:string;name:string}[]>([])
  const [currentUserId,setCurrentUserId] = useState<string|null>(null)
  const [selectedId,setSelectedId] = useState<string|null>(null)
  const [detail,setDetail] = useState<Detail|null>(null)
  const [text,setText] = useState("")
  const [templateId,setTemplateId] = useState("")
  const [templateParams,setTemplateParams] = useState<string[]>([])
  const [headerFile,setHeaderFile] = useState<{dataUrl:string;name:string}|null>(null)
  const [headerUrl,setHeaderUrl] = useState("")
  const [showTemplates,setShowTemplates] = useState(false)
  const [loadingList,setLoadingList] = useState(true)
  const [sending,setSending] = useState(false)
  const [retryingId,setRetryingId] = useState<string|null>(null)
  const [error,setError] = useState("")
  const [mode,setMode] = useState<"reply"|"note">("reply")
  const [file,setFile] = useState<File|null>(null)
  const [quickOpen,setQuickOpen] = useState(false)
  const [productsOpen,setProductsOpen] = useState(false)
  const [interactiveOpen,setInteractiveOpen] = useState(false)
  const [paymentModalOpen,setPaymentModalOpen] = useState(false)
  const [accessIssue,setAccessIssue] = useState<AccessIssue|null>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const endRef = useRef<HTMLDivElement>(null)
  const lastMessageId = useRef("")
  const inboxBootstrapped = useRef(false)
  const detailBootstrappedFor = useRef<string|null>(null)

  const loadList = useCallback(async()=>{
    const params = new URLSearchParams({
      status, q:query,
      ...(!inboxBootstrapped.current?{}:{bootstrap:"0"}),
      ...(mine?{mine:"1"}:{}),
      ...(selectedPhoneId&&selectedPhoneId!=="ALL"?{phoneNumberId:selectedPhoneId}:{})
    })
    const response = await fetch(`/api/inbox?${params.toString()}`)
    const body = await response.json()
    if(!response.ok)throw new Error(body.error||"Could not load conversations.")
    setList(body.conversations)
    setCounts(body.counts||{})
    setMembers(body.members||[])
    if(body.me)setCurrentUserId(body.me)
    if(body.phoneNumbers)setPhoneNumbers(body.phoneNumbers)
    if(body.templates)setAvailableTemplates(body.templates)
    inboxBootstrapped.current = true
  },[status,query,mine,selectedPhoneId])

  const loadDetail = useCallback(async(id:string)=>{
    const refreshing = detailBootstrappedFor.current === id
    const response = await fetch(`/api/inbox?conversationId=${encodeURIComponent(id)}${refreshing?"&refresh=1":""}`)
    const body = await response.json()
    if(!response.ok)throw new Error(body.error||"Could not load conversation.")
    detailBootstrappedFor.current = id
    setDetail(current => current?.conversation.id === id ? { ...current, ...body } : body)
  },[])

  useEffect(()=>{const timer = setTimeout(()=>setQuery(search.trim()),300);return ()=>clearTimeout(timer)},[search])
  useEffect(()=>{
    if(!newChatOpen)return
    let active=true
    const timer=setTimeout(()=>{
      setContactPickerLoading(true)
      const params=new URLSearchParams({q:contactPickerQuery.trim(),page:"1"})
      fetch(`/api/contacts?${params.toString()}`,{cache:"no-store"})
        .then(async response=>{
          const body=await response.json()
          if(!response.ok)throw new Error(body.error||"Could not search contacts.")
          if(active)setContactPickerResults(body.contacts||[])
        })
        .catch(()=>{if(active)setContactPickerResults([])})
        .finally(()=>{if(active)setContactPickerLoading(false)})
    },250)
    return ()=>{active=false;clearTimeout(timer)}
  },[newChatOpen,contactPickerQuery])
  useEffect(()=>{ const id = new URLSearchParams(window.location.search).get("c"); if(id){ setStatus("ALL"); setSelectedId(id) } },[])
  useEffect(()=>{
    fetch("/api/inbox/settings")
      .then(r=>r.json())
      .then(data=>{
        if(data.settings){
          setBusinessHours({
            openNow:Boolean(data.openNow),
            summary:data.summary||"Mon–Sat 9AM–7PM IST",
            nextOpenTime:data.nextOpenTime||"",
          })
        }
      })
      .catch(()=>null)
  },[])

  // Poll for new messages: the list every 8s, the open chat every 4s.
  useEffect(()=>{
    const run = ()=>loadList().catch(reason=>setError(reason.message)).finally(()=>setLoadingList(false))
    run()
    const timer = setInterval(run,8000)
    return ()=>clearInterval(timer)
  },[loadList])
  useEffect(()=>{
    if(!selectedId)return
    const run = ()=>loadDetail(selectedId).catch(reason=>setError(reason.message))
    run()
    const timer = setInterval(run,4000)
    return ()=>clearInterval(timer)
  },[selectedId,loadDetail])

  useEffect(()=>{
    const last = detail?.conversation.messages.at(-1)?.id||""
    if(last!==lastMessageId.current){lastMessageId.current = last;endRef.current?.scrollIntoView({block:"end"})}
  },[detail])

  function open(id:string){
    setSelectedId(id);setDetail(null);setText("");setShowTemplates(false);setTemplateId("");setHeaderFile(null);setHeaderUrl("");setError("");setMode("reply");setFile(null);setQuickOpen(false)
    lastMessageId.current = ""
  }

  async function patch(data:{status?:Status;assignedUserId?:string|null;claim?:boolean}){
    if(!selectedId)return
    const response = await fetch("/api/inbox",{method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify({conversationId:selectedId,...data})})
    const body = await response.json()
    if(!response.ok){
      if(response.status===409||data.claim) await Promise.all([loadList(),loadDetail(selectedId)]).catch(()=>{})
      setError(body.error||"Update failed.");return
    }
    await Promise.all([loadList(),loadDetail(selectedId)]).catch(reason=>setError(reason.message))
  }

  async function send(payload:Record<string,unknown>){
    if(!selectedId)return false
    setSending(true);setError("");setAccessIssue(null)
    try{
      const response = await fetch("/api/inbox",{
        method:"POST",
        headers:{"Content-Type":"application/json"},
        body:JSON.stringify({ conversationId: selectedId, ...payload })
      })
      const body = await response.json()
      if(!response.ok){
        if(body.resolution) setAccessIssue(body.resolution)
        if(response.status===409&&/assigned to another|another teammate claimed|conversation changed while/i.test(body.error||""))
          await Promise.all([loadList(),loadDetail(selectedId)]).catch(()=>{})
        throw new Error(body.error||"Message could not be sent.")
      }
      await loadDetail(selectedId)
      return true
    }catch(reason){
      setError(reason instanceof Error?reason.message:"Message could not be sent.")
      return false
    }
    finally{setSending(false)}
  }

  async function sendText(){
    const value = text.trim()
    if(file)return sendFile()
    if(!value)return
    const payload = mode==="note"
      ? { note:value }
      : { text:value }
    if(await send(payload)) setText("")
  }

  async function handleRetryMessage(messageId: string) {
    if (!selectedId) return
    setRetryingId(messageId)
    setError("");setAccessIssue(null)
    try {
      const response = await fetch("/api/inbox", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ conversationId: selectedId, retryMessageId: messageId }),
      })
      const body = await response.json()
      if (!response.ok) {
        if(body.resolution) setAccessIssue(body.resolution)
        if(response.status===409&&/assigned to another|another teammate claimed|conversation changed while/i.test(body.error||""))
          await loadList().catch(()=>{})
        throw new Error(body.error || "Retry failed.")
      }
      await loadDetail(selectedId)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Retry failed.")
      await loadDetail(selectedId)
    } finally {
      setRetryingId(null)
    }
  }

  async function sendFile(){
    if(!selectedId||!file)return
    setSending(true);setError("")
    try{
      const form = new FormData()
      form.append("conversationId",selectedId);form.append("file",file);form.append("caption",text.trim())
      const response = await fetch("/api/inbox",{method:"POST",body:form})
      const body = await response.json()
      if(!response.ok){
        if(response.status===409&&/assigned to another|another teammate claimed|conversation changed while/i.test(body.error||""))
          await Promise.all([loadList(),loadDetail(selectedId)]).catch(()=>{})
        throw new Error(body.error||"File could not be sent.")
      }
      setFile(null);setText("");if(fileRef.current)fileRef.current.value=""
      await loadDetail(selectedId)
    }catch(reason){setError(reason instanceof Error?reason.message:"File could not be sent.")}
    finally{setSending(false)}
  }

  function pickFile(event:React.ChangeEvent<HTMLInputElement>){
    const chosen = event.target.files?.[0]
    if(!chosen)return
    const limits:[RegExp,number,string][] = [[/^image\//,5,"Images"],[/^(video|audio)\//,16,"Videos and audio"],[/./,25,"Documents"]]
    const [,mb,label] = limits.find(([pattern])=>pattern.test(chosen.type))!
    if(chosen.size>mb*1024*1024){setError(`${label} can be up to ${mb} MB on WhatsApp.`);event.target.value="";return}
    setFile(chosen);setMode("reply");setError("")
  }

  // "/shortcut" at the start of the box suggests quick replies.
  const slash = text.startsWith("/")?text.slice(1).toLowerCase():null
  const quickMatches = (detail?.quickReplies||[]).filter(item=>slash===null?quickOpen:item.shortcut.includes(slash)||item.content.toLowerCase().includes(slash)).slice(0,8)
  function useQuickReply(item:QuickReply){
    const name = detail?.conversation.contact.name||"there"
    setText(item.content.replace(/\{\{\s*name\s*\}\}/gi,name));setQuickOpen(false)
  }

  const templatesList = detail ? detail.templates : availableTemplates
  const welcomeTemplate = templatesList.find(item => /welcome|greeting|hello/i.test(item.name))
  useEffect(() => {
    if (!detail || detail.windowOpen || templateId || !templatesList.length) return
    // Use an already Meta-approved welcome template as the re-engagement default.
    // The server only returns approved templates here; never fabricate approval locally.
    setTemplateId((welcomeTemplate || templatesList[0]).id)
  }, [detail?.conversation.id, detail?.windowOpen, templateId, templatesList, welcomeTemplate])
  const selectedNewChatWabaId = phoneNumbers.find(phone => phone.id === newChatPhoneId)?.wabaId
  const newChatTemplates = availableTemplates.filter(template => template.wabaId === selectedNewChatWabaId)
  const template = templatesList.find(item=>item.id===templateId)
  const templateVars = [...new Set([...(template?.content||"").matchAll(/\{\{(\d+)\}\}/g)].map(match=>Number(match[1])))].sort((a,b)=>a-b)
  const headerComponent = ((template?.components as any[]) || []).find(
    (c: any) => c.type?.toUpperCase() === "HEADER" && ["IMAGE", "VIDEO", "DOCUMENT"].includes(c.format?.toUpperCase())
  )
  const headerKind = headerComponent?.format?.toLowerCase() as "image" | "video" | "document" | undefined
  const storedHeader = (template?.mediaAssets as any)?.header

  async function sendTemplate(){
    if(!template)return
    const paramsToSend = templateVars.map((number, idx) => {
      const val = templateParams[number-1] || templateParams[idx]
      return (val && val.trim()) ? val.trim() : (detail?.conversation.contact.name || "Customer")
    })
    const headerMedia = headerFile ? headerFile : (headerUrl.trim() ? { url: headerUrl.trim() } : undefined)
    if(await send({templateId, parameters:paramsToSend, ...(headerMedia ? { headerMedia } : {}) })){
      setTemplateId("");setTemplateParams([]);setShowTemplates(false);setHeaderFile(null);setHeaderUrl("")
    }
  }

  const conversation = detail?.conversation
  const contact = conversation?.contact
  const tags = Array.isArray(contact?.tags)?(contact!.tags as unknown[]).filter((tag):tag is string=>typeof tag==="string"):[]
  const metadata = contact?.metadata&&typeof contact.metadata==="object"?contact.metadata as Record<string,unknown>:{}
  const attributes = metadata.attributes&&typeof metadata.attributes==="object"?Object.entries(metadata.attributes as Record<string,unknown>):[]
  const hoursLeft = detail?.windowEndsAt?Math.max(0,Math.round((new Date(detail.windowEndsAt).getTime()-Date.now())/3_600_000)):0
  const lastMsgAt = conversation?.messages?.length ? (conversation.messages[conversation.messages.length - 1].sentAt || conversation.messages[conversation.messages.length - 1].createdAt) : null
  const visibleList = [...(within24h
    ? list.filter(item => item.lastMessageAt && (Date.now() - new Date(item.lastMessageAt).getTime()) < 86_400_000)
    : list)].filter(item=>!awaitingReplyOnly||item.responseState?.awaitingAgent).sort((a,b)=>{
      const waitingA=a.responseState?.awaitingAgent?1:0, waitingB=b.responseState?.awaitingAgent?1:0
      if(waitingA!==waitingB)return waitingB-waitingA
      if(waitingA&&waitingB)return (b.responseState?.waitingMs||0)-(a.responseState?.waitingMs||0)
      return new Date(b.lastMessageAt||0).getTime()-new Date(a.lastMessageAt||0).getTime()
    })

  async function handleCreateNewChat(e: React.FormEvent) {
    e.preventDefault()
    if (!newChatPhone.trim()) return
    setCreatingChat(true)
    setError("")
    try {
      const headerMedia = (newChatWithTemplate && newChatTemplateId)
        ? (newChatHeaderFile ? newChatHeaderFile : (newChatHeaderUrl.trim() ? { url: newChatHeaderUrl.trim() } : undefined))
        : undefined

      const res = await fetch("/api/inbox", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          newChat: true,
          phone: newChatPhone.trim(),
          name: newChatName.trim() || undefined,
          phoneNumberId: newChatPhoneId || undefined,
          templateId: (newChatWithTemplate && newChatTemplateId) ? newChatTemplateId : undefined,
          parameters: (newChatWithTemplate && newChatTemplateId) ? newChatTemplateParams : undefined,
          headerMedia,
        }),
      })
      const body = await res.json()
      if (!res.ok) throw new Error(body.error || "Could not start conversation.")
      setNewChatOpen(false)
      setNewChatPhone("")
      setNewChatName("")
      setNewChatTemplateId("")
      setNewChatTemplateParams([])
      setNewChatHeaderFile(null)
      setNewChatHeaderUrl("")
      setNewChatWithTemplate(false)
      await loadList()
      if (body.conversationId) open(body.conversationId)
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not start conversation.")
    } finally {
      setCreatingChat(false)
    }
  }

  return (
    <div className={`zk-inbox${selectedId?" has-chat":""}`} style={{display:"flex",height:"calc(100vh - 104px)",minHeight:520,background:"#fff",border:"1px solid #e2e8f0",borderRadius:12,overflow:"hidden"}}>
      <style>{`@media(max-width:760px){
        .zk-inbox{height:calc(100dvh - 92px) !important;min-height:0 !important;border-radius:8px !important}
        .zk-inbox .zk-inbox-list{width:100% !important;border-right:0 !important}
        .zk-inbox.has-chat .zk-inbox-list{display:none !important}
        .zk-inbox:not(.has-chat) .zk-inbox-chat{display:none !important}
        .zk-inbox .zk-inbox-contact{display:none !important}
        .zk-inbox .zk-inbox-back{display:inline-flex !important}
      }`}</style>
      {/* Conversation list */}
      <div className="zk-inbox-list" style={{width:300,flexShrink:0,borderRight:"1px solid #e2e8f0",display:"flex",flexDirection:"column"}}>
        <div style={{padding:12,borderBottom:"1px solid #e2e8f0"}}>
          {/* Business Hours Live Status Banner */}
          <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:8,padding:"5px 8px",background:businessHours?.openNow?"#f0fdf4":"#fffbeb",borderRadius:6,border:`1px solid ${businessHours?.openNow?"#bbf7d0":"#fde68a"}`}}>
            <span style={{fontSize:11,fontWeight:700,color:businessHours?.openNow?"#166534":"#92400e",display:"inline-flex",alignItems:"center",gap:5}}>
              <span>{businessHours?.openNow ? "●" : "🌙"}</span>
              {businessHours ? (businessHours.openNow ? "Open (9AM–7PM IST)" : "After Hours (Closed)") : "Business Hours"}
            </span>
            <a href="/app/inbox/settings" style={{fontSize:10,fontWeight:700,color:"#075e54",textDecoration:"none",display:"inline-flex",alignItems:"center",gap:2}}>
              {businessHours && !businessHours.openNow && businessHours.nextOpenTime ? `Opens ${businessHours.nextOpenTime.split(" ")[0]} ⚙️` : "Config ⚙️"}
            </a>
          </div>

          {/* Multi-Number Phone Line Selector & New Chat Action */}
          <div style={{display:"flex",gap:6,marginBottom:8,alignItems:"center"}}>
            <select
              aria-label="Filter by WhatsApp Phone Line"
              value={selectedPhoneId}
              onChange={e=>setSelectedPhoneId(e.target.value)}
              style={{flex:1,fontSize:11,fontWeight:600,border:"1px solid #cbd5e1",borderRadius:6,padding:"5px 8px",background:"#f8fafc",color:"#0f172a",outline:"none"}}
            >
              <option value="ALL">📱 All Phone Lines ({phoneNumbers.length||"0"})</option>
              {phoneNumbers.map(p=>(
                <option key={p.id} value={p.id}>
                  📱 {p.displayName||p.phoneNumber} (+{p.phoneNumber})
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={()=>{
                setNewChatOpen(true)
                if(phoneNumbers.length&&!newChatPhoneId)setNewChatPhoneId(phoneNumbers[0].id)
              }}
              title="Start a new WhatsApp chat with custom phone line"
              style={{border:0,background:"#075e54",color:"#fff",borderRadius:6,padding:"5px 10px",fontSize:11,fontWeight:700,cursor:"pointer",whiteSpace:"nowrap"}}
            >
              + New
            </button>
          </div>

          <input aria-label="Search conversations by contact or message" value={search} onChange={event=>setSearch(event.target.value)} placeholder="🔍 Search name, number or message"
            style={{width:"100%",boxSizing:"border-box",border:"1px solid #e2e8f0",borderRadius:8,padding:"8px 12px",fontSize:13,outline:"none"}}/>
          <div style={{display:"grid",gridTemplateColumns:"repeat(5, 1fr)",gap:3,marginTop:8}}>
            {(["OPEN","AFTER_HOURS","PENDING","RESOLVED","ALL"] as const).map(item=>{
              const on = status===item
              const label = item === "AFTER_HOURS" ? "🌙 Queue" : item
              const count = item === "AFTER_HOURS" ? counts.AFTER_HOURS : counts[item]
              return <button key={item} onClick={()=>setStatus(item)} style={{padding:"5px 1px",borderRadius:6,fontSize:9.5,fontWeight:700,cursor:"pointer",
                background:on?"#075e54":"#f8fafc",border:`1px solid ${on?"#075e54":"#e2e8f0"}`,color:on?"#fff":"#64748b",textAlign:"center"}}>
                {label}{count?` ${count}`:""}</button>
            })}
          </div>
          <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",marginTop:8,gap:6,flexWrap:"wrap"}}>
            <label style={{display:"flex",alignItems:"center",gap:5,fontSize:11,color:"#64748b"}}>
              <input type="checkbox" checked={mine} onChange={event=>setMine(event.target.checked)}/> Assigned to me
            </label>
            <button type="button" aria-pressed={awaitingReplyOnly} onClick={()=>setAwaitingReplyOnly(value=>!value)}
              style={{border:`1px solid ${awaitingReplyOnly?"#d97706":"#fde68a"}`,background:awaitingReplyOnly?"#d97706":"#fffbeb",
                color:awaitingReplyOnly?"#fff":"#92400e",borderRadius:6,padding:"3px 8px",fontSize:10.5,fontWeight:700,cursor:"pointer"}}>
              ◷ Awaiting human reply{awaitingReplyOnly?` (${visibleList.length})`:""}
            </button>
            <button type="button" onClick={()=>setWithin24h(v=>!v)}
              style={{border:`1px solid ${within24h?"#1d4ed8":"#bfdbfe"}`,background:within24h?"#1d4ed8":"#eff6ff",
                color:within24h?"#fff":"#1d4ed8",borderRadius:6,padding:"3px 8px",fontSize:10.5,fontWeight:700,cursor:"pointer"}}>
              ⏱ Within 24h
            </button>
            <a href="/app/inbox/settings" title="Quick replies, auto-assignment, business hours" style={{fontSize:11,color:"#075e54",fontWeight:700,textDecoration:"none"}}>⚙ Rules</a>
          </div>
        </div>
        <div style={{flex:1,overflowY:"auto"}}>
          {loadingList?<div style={{padding:16,fontSize:12,color:"#64748b"}}>Loading conversations…</div>:
            visibleList.length?visibleList.map(item=><button key={item.id} onClick={()=>open(item.id)} style={{display:"flex",gap:10,width:"100%",textAlign:"left",padding:12,
              border:0,borderBottom:"1px solid #f1f5f9",background:selectedId===item.id?"#f0fdf4":"#fff",cursor:"pointer"}}>
              <span style={{width:38,height:38,borderRadius:"50%",background:colorFor(item.contact.id),color:"#fff",flexShrink:0,
                display:"flex",alignItems:"center",justifyContent:"center",fontSize:13,fontWeight:700}}>{initials(item.contact.name,item.contact.phone)}</span>
              <span style={{flex:1,minWidth:0}}>
                <span style={{display:"flex",justifyContent:"space-between",gap:6}}>
                  <span style={{fontSize:13,fontWeight:item.unreadCount?700:600,color:"#0f172a",overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>
                    {item.channel==="INSTAGRAM"&&<span title="Instagram" style={{marginRight:4}}>📸</span>}{item.contact.name||(item.channel==="INSTAGRAM"?"Instagram user":`+${item.contact.phone}`)}</span>
                  <span style={{fontSize:10,color:item.unreadCount?"#15803d":"#94a3b8",flexShrink:0}}>{shortTime(item.lastMessageAt)}</span>
                </span>
                <span style={{display:"flex",justifyContent:"space-between",gap:6,marginTop:2}}>
                  <span style={{fontSize:12,color:"#64748b",overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{preview(item.messages[0])}</span>
                  {item.unreadCount>0&&<span style={{background:"#25D366",color:"#fff",borderRadius:10,minWidth:18,height:18,padding:"0 5px",boxSizing:"border-box",
                    display:"flex",alignItems:"center",justifyContent:"center",fontSize:10,fontWeight:700,flexShrink:0}}>{item.unreadCount}</span>}
                </span>
                <div style={{display:"flex",alignItems:"center",gap:5,marginTop:3,flexWrap:"wrap"}}>
                  {item.lastMessageAt&&(Date.now()-new Date(item.lastMessageAt).getTime())<86_400_000&&
                    <span title="24h customer window open" style={{width:7,height:7,borderRadius:"50%",background:"#22c55e",display:"inline-block"}}/>}
                  {item.phoneNumber&&<span style={{fontSize:9,fontWeight:700,background:"#ecfdf5",color:"#065f46",border:"1px solid #a7f3d0",borderRadius:4,padding:"1px 5px"}}>📱 {item.phoneNumber.displayName||item.phoneNumber.phoneNumber}</span>}
                  {(Array.isArray(item.contact?.tags) && (item.contact.tags as any[]).some(t => ["vip", "high value", "enterprise", "wholesale", "premium"].includes(String(t).toLowerCase()))) && (
                    <span style={{fontSize:9,fontWeight:800,background:"#fef3c7",color:"#92400e",border:"1px solid #fde68a",borderRadius:4,padding:"1px 5px"}}>⭐ VIP Line</span>
                  )}
                  {(item.awayMessageAt || (Array.isArray(item.contact?.tags) && item.contact.tags.includes("After Hours"))) && (
                    <span style={{fontSize:9,fontWeight:700,background:"#fef3c7",color:"#92400e",border:"1px solid #fde68a",borderRadius:4,padding:"1px 5px"}}>🌙 After Hours</span>
                  )}
                  {item.assignedUser&&<span style={{fontSize:10,color:"#94a3b8"}}>👤 {item.assignedUser.name}</span>}
                  {item.responseState?.awaitingAgent&&<span role="status" title="A customer message arrived after the last human reply" style={{fontSize:9,fontWeight:800,color:"#92400e",background:"#fef3c7",border:"1px solid #fde68a",borderRadius:5,padding:"2px 5px"}}>◷ {waitingLabel(item.responseState.waitingMs)}</span>}
                </div>
              </span>
            </button>):
            <div style={{padding:20,fontSize:12,color:"#64748b",lineHeight:1.6}}>
              {awaitingReplyOnly?"No conversations are currently waiting for a human reply.":within24h?"No conversations active within the last 24 hours.":search?"No conversations match your search.":`No ${status==="ALL"?"":status==="AFTER_HOURS"?"after-hours queued ":status.toLowerCase()+" "}conversations. New WhatsApp messages appear here automatically.`}</div>}
        </div>
      </div>

      {/* Chat */}
      <div className="zk-inbox-chat" style={{flex:1,display:"flex",flexDirection:"column",minWidth:0,background:"#efeae2"}}>
        {!selectedId?<div style={{flex:1,display:"flex",flexDirection:"column",alignItems:"center",justifyContent:"center",color:"#64748b",gap:8,padding:20,textAlign:"center"}}>
          <div style={{fontSize:44}}>💬</div>
          <div style={{fontFamily:"Sora,sans-serif",fontSize:16,fontWeight:700,color:"#0f172a"}}>Select a conversation</div>
          <div style={{fontSize:13,maxWidth:340}}>Reply to customers, send templates, assign chats to teammates and mark them resolved. The inbox refreshes automatically.</div>
        </div>:!conversation?<div style={{padding:20,fontSize:12,color:"#64748b"}}>Loading conversation…</div>:<>
          <div style={{background:"#fff",padding:"10px 16px",borderBottom:"1px solid #e2e8f0",display:"flex",alignItems:"center",gap:12,flexWrap:"wrap"}}>
            <button className="zk-inbox-back" onClick={()=>{setSelectedId(null);setDetail(null)}} aria-label="Back to conversations"
              style={{display:"none",border:0,background:"none",fontSize:20,cursor:"pointer",color:"#075e54",padding:0}}>←</button>
            <span style={{width:36,height:36,borderRadius:"50%",background:colorFor(contact!.id),color:"#fff",display:"flex",alignItems:"center",
              justifyContent:"center",fontWeight:700,fontSize:13}}>{initials(contact!.name,contact!.phone)}</span>
            <div style={{minWidth:0}}>
              <div style={{fontSize:14,fontWeight:700,color:"#0f172a"}}>{contact!.name||`+${contact!.phone}`}</div>
              <div style={{fontSize:12,color:"#64748b"}}>{conversation.channel==="INSTAGRAM"
                ?<>📸 Instagram · @{conversation.instagramAccount?.username||"account"}</>
                :<>+{contact!.phone} · via {conversation.phoneNumber?.displayName||conversation.phoneNumber?.phoneNumber}</>}</div>
              {conversation.channel !== "INSTAGRAM" && (
                <div style={{
                  marginTop: 4,
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 6,
                  fontSize: 11,
                  fontWeight: 700,
                  borderRadius: 12,
                  padding: "2px 8px",
                  background: detail.windowOpen ? "rgba(34, 197, 94, 0.12)" : "rgba(239, 68, 68, 0.12)",
                  color: detail.windowOpen ? "#15803d" : "#b91c1c",
                  border: `1px solid ${detail.windowOpen ? "#bbf7d0" : "#fecaca"}`,
                }}>
                  <span style={{ width: 6, height: 6, borderRadius: "50%", background: detail.windowOpen ? "#22c55e" : "#ef4444" }} />
                  {detail.windowOpen
                    ? `🟢 24h Window Active (${hoursLeft > 0 ? `${hoursLeft}h left` : "closing soon"})`
                    : "🔴 24h Window Expired · Approved Template Required"}
                </div>
              )}
              {detail.adReferral&&<div title={detail.adReferral.body||""} style={{display:"inline-block",marginTop:3,fontSize:10,fontWeight:700,color:"#1d4ed8",background:"#eff6ff",borderRadius:10,padding:"2px 8px"}}>
                📣 From {detail.adReferral.sourceType==="ad"?"ad":"post"}{detail.adReferral.headline?`: ${detail.adReferral.headline}`:""}</div>}
              {detail.responseMetric?.inboundAt&&<div title="Measured from the latest customer message to the first agent reply" style={{display:"inline-flex",alignItems:"center",gap:4,marginTop:4,marginLeft:5,fontSize:10,fontWeight:700,color:detail.responseMetric.responseAt?"#166534":"#92400e",background:detail.responseMetric.responseAt?"#f0fdf4":"#fffbeb",borderRadius:10,padding:"2px 8px"}}>
                {detail.responseMetric.responseAt?`First reply ${durationLabel(detail.responseMetric.waitingMs)} after customer message`:`Waiting ${durationLabel(detail.responseMetric.waitingMs)} for reply`}
              </div>}
            </div>
            <div style={{marginLeft:"auto",display:"flex",gap:6,flexWrap:"wrap",alignItems:"center"}}>
              {conversation.channel!=="INSTAGRAM"&&<a href={`/app/calls?contact=${contact!.id}`} title="WhatsApp call" aria-label="WhatsApp call"
                style={{fontSize:13,border:"1px solid #e2e8f0",borderRadius:6,padding:"4px 8px",background:"#fff",textDecoration:"none"}}>📞</a>}
              {currentUserId && !conversation.assignedUser && (
                <button
                  type="button"
                  onClick={()=>patch({assignedUserId:currentUserId,claim:true})}
                  title="Claim and assign this conversation to yourself"
                  style={{
                    fontSize:11,
                    fontWeight:700,
                    borderRadius:6,
                    padding:"5px 9px",
                    background:"#eff6ff",
                    color:"#1d4ed8",
                    border:"1px solid #bfdbfe",
                    cursor:"pointer",
                    display:"inline-flex",
                    alignItems:"center",
                    gap:3,
                  }}
                >
                  <span>🙋</span> Claim Chat
                </button>
              )}
              {currentUserId && conversation.assignedUser?.id === currentUserId && (
                <span
                  style={{
                    fontSize:11,
                    fontWeight:700,
                    borderRadius:6,
                    padding:"4px 8px",
                    background:"#f0fdf4",
                    color:"#166534",
                    border:"1px solid #bbf7d0",
                    display:"inline-flex",
                    alignItems:"center",
                    gap:3,
                  }}
                >
                  <span>✓</span> Assigned to you
                </span>
              )}
              <select aria-label="Assign conversation" value={conversation.assignedUser?.id||""} onChange={event=>patch({assignedUserId:event.target.value||null})}
                style={{fontSize:12,border:"1px solid #e2e8f0",borderRadius:6,padding:"5px 8px",background:"#fff"}}>
                <option value="">Unassigned</option>{members.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}
              </select>
              {(["OPEN","PENDING","RESOLVED"] as const).map(item=>{
                const on = conversation.status===item, style = STATUS_STYLE[item]
                return <button key={item} onClick={()=>patch({status:item})} aria-pressed={on} style={{fontSize:11,fontWeight:700,borderRadius:6,padding:"5px 10px",cursor:"pointer",
                  background:on?style.bg:"#fff",border:`1px solid ${on?style.border:"#e2e8f0"}`,color:on?style.color:"#64748b"}}>{item}</button>
              })}
            </div>
          </div>

          {detail.assignmentHistory?.length>0&&<details style={{padding:"0 14px 8px",fontSize:11,color:"#475569"}}>
            <summary style={{cursor:"pointer",fontWeight:700}}>Assignment history ({detail.assignmentHistory.length})</summary>
            <div style={{display:"grid",gap:4,padding:"7px 4px 2px"}}>
              {detail.assignmentHistory.map(item=><div key={item.id} style={{display:"flex",gap:6,flexWrap:"wrap",alignItems:"baseline"}}>
                <strong>{item.fromName} → {item.toName}</strong><span>by {item.changedByName}</span>
                <span style={{color:"#94a3b8"}}>{item.reason.toLowerCase().replaceAll("_"," ")} · {format.date(item.createdAt,{dateStyle:"medium",timeStyle:"short"})}</span>
              </div>)}
            </div>
          </details>}

          <div style={{flex:1,overflowY:"auto",padding:16,display:"flex",flexDirection:"column",gap:6}}>
            {conversation.messages.map((message,index)=>{
              const at = message.sentAt||message.createdAt
              const previous = conversation.messages[index-1]
              const newDay = !previous||new Date(previous.sentAt||previous.createdAt).toDateString()!==new Date(at).toDateString()
              const outbound = message.direction==="OUTBOUND"
              const note = message.direction==="NOTE"
              const src = `/api/inbox/media/${message.id}`
              const media = message.media&&(message.type==="IMAGE"||message.type==="STICKER"?<a href={src} target="_blank" rel="noreferrer"><img src={src} alt={message.content||"Photo"} loading="lazy"
                  style={{display:"block",maxWidth:260,maxHeight:260,borderRadius:6,marginBottom:message.content?4:0,background:"#f1f5f9"}}/></a>
                :message.type==="VIDEO"?<video src={src} controls preload="none" style={{display:"block",maxWidth:280,borderRadius:6,marginBottom:4}}/>
                :message.type==="AUDIO"?<audio src={src} controls preload="none" style={{display:"block",maxWidth:260,marginBottom:4}}/>
                :<a href={src} target="_blank" rel="noreferrer" style={{display:"flex",alignItems:"center",gap:8,background:"rgba(0,0,0,.04)",borderRadius:6,padding:"8px 10px",
                  color:"#075e54",fontWeight:700,textDecoration:"none",marginBottom:4}}>📄 {message.media.filename||"Document"}</a>)
              if(note)return <div key={message.id} style={{alignSelf:"flex-end",maxWidth:"72%",background:"#fef9c3",border:"1px dashed #eab308",borderRadius:10,padding:"7px 10px",
                fontSize:13,color:"#422006",whiteSpace:"pre-wrap",overflowWrap:"anywhere"}}>
                <div style={{fontSize:10,fontWeight:700,color:"#a16207",marginBottom:2}}>📝 Internal note{message.senderUser?` · ${message.senderUser.name}`:""} · only your team sees this</div>
                {message.content}
                <div style={{fontSize:10,color:"#a16207",textAlign:"right",marginTop:2}}>{format.date(at, {hour:"numeric",minute:"2-digit"})}</div>
              </div>
              return <div key={message.id} style={{display:"contents"}}>
                {newDay&&<div style={{alignSelf:"center",background:"#fff",color:"#54656f",fontSize:11,borderRadius:6,padding:"3px 10px",margin:"6px 0",boxShadow:"0 1px 1px rgba(0,0,0,.06)"}}>
                  {format.date(at, {weekday:"short",day:"numeric",month:"short",year:"numeric"})}</div>}
                <div style={{alignSelf:outbound?"flex-end":"flex-start",maxWidth:"72%"}}>
                  <div style={{background:outbound?"#d9fdd3":"#fff",borderRadius:outbound?"10px 10px 2px 10px":"10px 10px 10px 2px",padding:"7px 10px",
                    fontSize:13,color:"#111b21",whiteSpace:"pre-wrap",overflowWrap:"anywhere",boxShadow:"0 1px 1px rgba(0,0,0,.08)"}}>
                    {outbound&&(message.senderUser||message.type==="TEMPLATE")&&<div style={{fontSize:10,fontWeight:700,color:"#075e54",marginBottom:2}}>
                      {message.type==="TEMPLATE"?"📋 Template":""}{message.senderUser?`${message.type==="TEMPLATE"?" · ":""}${message.senderUser.name}`:""}</div>}
                    {media}
                    {message.content||(!media&&<em style={{color:"#54656f"}}>{TYPE_LABEL[message.type]||message.type.toLowerCase()}</em>)}
                    <div style={{fontSize:10,color:"#667781",textAlign:"right",marginTop:2,display:"flex",alignItems:"center",justifyContent:"flex-end",gap:6,flexWrap:"wrap"}}>
                      <span>{format.date(at, {hour:"numeric",minute:"2-digit"})}</span>
                      {outbound&&(
                        <span>
                          {message.status==="FAILED"?(
                            <span style={{display:"inline-flex",alignItems:"center",gap:4}}>
                              <span style={{color:"#dc2626",fontWeight:700}} title={message.error||"Message delivery failed"}>
                                ⚠ Failed
                              </span>
                              <button
                                type="button"
                                onClick={()=>handleRetryMessage(message.id)}
                                disabled={retryingId===message.id}
                                title={message.error?`Error: ${message.error}. Click to retry.`:"Click to retry sending this message"}
                                style={{
                                  background:"#fee2e2",
                                  color:"#b91c1c",
                                  border:"1px solid #fecaca",
                                  borderRadius:4,
                                  padding:"1px 6px",
                                  fontSize:10,
                                  fontWeight:800,
                                  cursor:retryingId===message.id?"not-allowed":"pointer",
                                  display:"inline-flex",
                                  alignItems:"center",
                                  gap:2,
                                }}
                              >
                                <span>{retryingId===message.id?"⏳":"🔄"}</span>
                                {retryingId===message.id?"Retrying…":"Retry"}
                              </button>
                            </span>
                          ):ticks(message.status)}
                        </span>
                      )}
                    </div>
                    {outbound&&message.status==="FAILED"&&message.error&&(
                      <div style={{marginTop:4,fontSize:10,color:"#991b1b",background:"#fef2f2",border:"1px solid #fecaca",borderRadius:4,padding:"3px 6px",lineHeight:1.3,textAlign:"left"}}>
                        🚨 {message.error}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            })}
            {!conversation.messages.length&&<div style={{alignSelf:"center",fontSize:12,color:"#54656f"}}>No messages yet.</div>}
            <div ref={endRef}/>
          </div>

          {error&&<div role="alert" style={{background:"#fef2f2",color:"#991b1b",fontSize:12,padding:"9px 16px",borderTop:"1px solid #fecaca"}}>
            <strong>{accessIssue?.title||"Message not sent"}:</strong> {error}
            {accessIssue&&<div style={{marginTop:4,color:"#7f1d1d",lineHeight:1.5}}>
              {accessIssue.action}{accessIssue.code?` (Meta Code ${accessIssue.code}${accessIssue.subcode?` / ${accessIssue.subcode}`:""})`:""}{" "}
              <a href="/app/meta-account" style={{color:"#075e54",fontWeight:800,textDecoration:"underline",marginLeft:6}}>Fix access &amp; view status →</a>
              {accessIssue.code === 1 && (
                <a
                  href="https://business.facebook.com/latest/whatsapp_manager/payment_settings?business_id=1185206983626614"
                  target="_blank"
                  rel="noopener noreferrer"
                  style={{display:"inline-block",marginLeft:10,background:"#075e54",color:"#fff",padding:"2px 8px",borderRadius:4,fontSize:11,fontWeight:700,textDecoration:"none"}}
                >
                  💳 Add Card in WhatsApp Manager ↗
                </a>
              )}
            </div>}
          </div>}
          <div style={{background:"#fff",padding:"10px 16px",borderTop:"1px solid #e2e8f0",overflowY:"auto",maxHeight:"60vh",flexShrink:0}}>
            <div role="tablist" style={{display:"flex",gap:4,marginBottom:8,alignItems:"center",justifyContent:"space-between",flexWrap:"wrap"}}>
              <div style={{display:"flex",gap:4}}>
                {([["reply","💬 Reply"],["note","📝 Internal note"]] as const).map(([value,label])=><button key={value} role="tab" aria-selected={mode===value}
                  onClick={()=>{setMode(value);setShowTemplates(false);if(value==="note")setFile(null)}}
                  style={{border:0,borderRadius:6,padding:"4px 10px",fontSize:11,fontWeight:700,cursor:"pointer",
                    background:mode===value?(value==="note"?"#fef9c3":"#dcfce7"):"#f1f5f9",color:mode===value?(value==="note"?"#854d0e":"#166534"):"#64748b"}}>{label}</button>)}
              </div>
              {currentUserId&&!conversation.assignedUser&&(
                <button type="button" onClick={()=>patch({assignedUserId:currentUserId,claim:true})}
                  style={{border:"1px solid #bfdbfe",background:"#eff6ff",color:"#1d4ed8",borderRadius:7,padding:"4px 11px",fontSize:11,fontWeight:800,cursor:"pointer"}}>
                  🙋 Intervene &amp; Claim
                </button>
              )}
            </div>
            {mode==="reply"&&!detail.windowOpen?(
              <div style={{background:"#fffbeb",border:"1.5px solid #f59e0b",borderRadius:10,padding:14,marginBottom:6,maxHeight:"50vh",overflowY:"auto"}}>
                <div style={{display:"flex",justifyContent:"space-between",alignItems:"flex-start",gap:10,flexWrap:"wrap",marginBottom:10}}>
                  <div>
                    <div style={{fontSize:13,fontWeight:800,color:"#92400e",display:"flex",alignItems:"center",gap:6}}>
                      <span>⚠️</span> 24-Hour Customer Window Expired (Meta Policy #131047)
                    </div>
                    <div style={{fontSize:12,color:"#78350f",marginTop:2,lineHeight:1.4}}>
                      Customer has not messaged your WhatsApp number in the past 24 hours. Free-form text and attachments are blocked by Meta Cloud API. <strong>Select an approved Template below to re-open the conversation:</strong>
                    </div>
                  </div>
                </div>

                <div style={{background:"#fff",border:"1px solid #fed7aa",borderRadius:8,padding:12}}>
                  <label style={{display:"block",fontSize:11,fontWeight:700,color:"#475569",marginBottom:6}}>
                    Approved WhatsApp Template ({templatesList.length} available){welcomeTemplate && templateId === welcomeTemplate.id ? " · Welcome selected by default" : ""}:
                  </label>
                  <select
                    aria-label="Approved Template"
                    value={templateId}
                    onChange={event=>{setTemplateId(event.target.value);setTemplateParams([]);setHeaderFile(null);setHeaderUrl("")}}
                    style={{width:"100%",border:"1.5px solid #cbd5e1",borderRadius:8,padding:"8px 10px",fontSize:13,fontWeight:600,color:"#0f172a",outline:"none",marginBottom:10}}
                  >
                    <option value="">-- Choose an approved template --</option>
                    {templatesList.map(item=><option key={item.id} value={item.id}>{item.name} ({item.language})</option>)}
                  </select>

                  {template?(
                    <div>
                      {headerKind && (
                        <div style={{ background: "#f8fafc", border: "1.5px dashed #cbd5e1", borderRadius: 8, padding: "10px 12px", marginBottom: 12 }}>
                          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
                            <span style={{ fontSize: 11, fontWeight: 700, color: "#1e293b", display: "flex", alignItems: "center", gap: 5 }}>
                              {headerKind === "image" ? "📷" : headerKind === "video" ? "🎥" : "📄"}
                              Template Header {headerKind.toUpperCase()} (Required by Meta):
                            </span>
                            {storedHeader && !headerFile && (
                              <span style={{ fontSize: 10, background: "#dcfce7", color: "#166534", padding: "1px 6px", borderRadius: 4, fontWeight: 700 }}>
                                ✓ Stored: {storedHeader.name}
                              </span>
                            )}
                          </div>

                          <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                            <label style={{ background: "#fff", border: "1px solid #cbd5e1", borderRadius: 6, padding: "5px 10px", fontSize: 11, fontWeight: 600, color: "#0f172a", cursor: "pointer", display: "inline-flex", alignItems: "center", gap: 4 }}>
                              <span>📁 {headerFile ? "Change File" : storedHeader ? "Replace Stored File" : "Upload " + headerKind.toUpperCase()}</span>
                              <input
                                type="file"
                                hidden
                                accept={headerKind === "image" ? "image/jpeg,image/png" : headerKind === "video" ? "video/mp4,video/3gpp" : "application/pdf"}
                                onChange={e => {
                                  const f = e.target.files?.[0]
                                  if (!f) return
                                  const reader = new FileReader()
                                  reader.onload = ev => {
                                    if (typeof ev.target?.result === "string") {
                                      setHeaderFile({ dataUrl: ev.target.result, name: f.name })
                                    }
                                  }
                                  reader.readAsDataURL(f)
                                }}
                              />
                            </label>

                            {headerFile && (
                              <span style={{ fontSize: 11, color: "#0f172a", fontWeight: 600, display: "flex", alignItems: "center", gap: 4 }}>
                                📎 {headerFile.name}
                                <button type="button" onClick={() => setHeaderFile(null)} style={{ border: 0, background: "none", color: "#dc2626", cursor: "pointer", fontSize: 12 }}>✕</button>
                              </span>
                            )}

                            <span style={{ fontSize: 11, color: "#64748b" }}>or Media URL:</span>
                            <input
                              placeholder={`https://example.com/asset.${headerKind === "image" ? "jpg" : headerKind === "video" ? "mp4" : "pdf"}`}
                              value={headerUrl}
                              onChange={e => setHeaderUrl(e.target.value)}
                              style={{ flex: 1, minWidth: 160, border: "1px solid #cbd5e1", borderRadius: 6, padding: "5px 8px", fontSize: 11 }}
                            />
                          </div>
                        </div>
                      )}

                      {templateVars.length>0&&(
                        <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(160px,1fr))",gap:8,marginBottom:10}}>
                          {templateVars.map(number=>(
                            <div key={number}>
                              <span style={{fontSize:10,fontWeight:700,color:"#64748b"}}>Variable {"{{" + number + "}}"}:</span>
                              <input
                                placeholder={`Value for {{${number}}}`}
                                value={templateParams[number-1]||""}
                                onChange={event=>setTemplateParams(curr=>{const n=[...curr];n[number-1]=event.target.value;return n})}
                                style={{width:"100%",boxSizing:"border-box",border:"1px solid #cbd5e1",borderRadius:6,padding:"6px 8px",fontSize:12}}
                              />
                            </div>
                          ))}
                        </div>
                      )}
                      <div style={{fontSize:12,color:"#1e293b",background:"#f8fafc",border:"1px solid #e2e8f0",borderRadius:6,padding:"8px 12px",marginBottom:12,whiteSpace:"pre-wrap",maxHeight:140,overflowY:"auto",lineHeight:1.5}}>
                        {(template.content||template.name).replace(/\{\{(\d+)\}\}/g,(match,number)=>templateParams[Number(number)-1]||match)}
                      </div>
                      <div style={{display:"flex",justifyContent:"flex-end",position:"sticky",bottom:0,background:"#fff",paddingTop:8,borderTop:"1px solid #fed7aa",zIndex:2}}>
                        <button
                          type="button"
                          onClick={sendTemplate}
                          disabled={sending||templateVars.some(number=>!templateParams[number-1]?.trim())||Boolean(headerKind && !storedHeader && !headerFile && !headerUrl.trim())}
                          style={{background:"#075e54",color:"#fff",border:0,borderRadius:8,padding:"10px 20px",fontSize:13,fontWeight:800,cursor:"pointer",display:"inline-flex",alignItems:"center",gap:6,boxShadow:"0 2px 6px rgba(7,94,84,0.3)"}}
                        >
                          {sending?"Dispatching…":"📤 Send Approved Template →"}
                        </button>
                      </div>
                    </div>
                  ):(
                    <div style={{fontSize:12,color:"#64748b",fontStyle:"italic"}}>
                      {templatesList.length
                        ? "Choose an approved template above to preview variables and dispatch."
                        : <>No approved template is available for this number yet. <a href="/app/templates" style={{color:"#075e54",fontWeight:700}}>Create or sync a welcome template</a>, then wait for Meta approval.</>}
                    </div>
                  )}
                </div>
              </div>
            ):null}
            {mode==="reply"&&showTemplates&&detail.windowOpen?<div>
              <div style={{display:"flex",gap:8,alignItems:"center",marginBottom:8}}>
                <select aria-label="Template" value={templateId} onChange={event=>{setTemplateId(event.target.value);setTemplateParams([]);setHeaderFile(null);setHeaderUrl("")}}
                  style={{flex:1,border:"1px solid #cbd5e1",borderRadius:8,padding:"8px 10px",fontSize:13}}>
                  <option value="">{templatesList.length?`Choose an approved template (${templatesList.length} available)`:"No approved templates for this number"}</option>
                  {templatesList.map(item=><option key={item.id} value={item.id}>{item.name} · {item.language}</option>)}
                </select>
                <button onClick={()=>setShowTemplates(false)} style={{border:"1px solid #e2e8f0",borderRadius:8,background:"#fff",padding:"8px 10px",fontSize:12,cursor:"pointer"}}>Cancel</button>
              </div>
              {template&&<>
                {headerKind && (
                  <div style={{ background: "#f8fafc", border: "1.5px dashed #cbd5e1", borderRadius: 8, padding: "8px 10px", marginBottom: 8 }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 4 }}>
                      <span style={{ fontSize: 11, fontWeight: 700, color: "#1e293b" }}>
                        {headerKind === "image" ? "📷" : headerKind === "video" ? "🎥" : "📄"} Header {headerKind.toUpperCase()} (Required):
                      </span>
                      {storedHeader && !headerFile && (
                        <span style={{ fontSize: 10, background: "#dcfce7", color: "#166534", padding: "1px 5px", borderRadius: 4, fontWeight: 700 }}>
                          ✓ Stored: {storedHeader.name}
                        </span>
                      )}
                    </div>
                    <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
                      <label style={{ background: "#fff", border: "1px solid #cbd5e1", borderRadius: 6, padding: "4px 8px", fontSize: 11, fontWeight: 600, color: "#0f172a", cursor: "pointer" }}>
                        <span>📁 {headerFile ? "Change File" : storedHeader ? "Replace File" : "Upload " + headerKind.toUpperCase()}</span>
                        <input
                          type="file"
                          hidden
                          accept={headerKind === "image" ? "image/jpeg,image/png" : headerKind === "video" ? "video/mp4,video/3gpp" : "application/pdf"}
                          onChange={e => {
                            const f = e.target.files?.[0]
                            if (!f) return
                            const reader = new FileReader()
                            reader.onload = ev => {
                              if (typeof ev.target?.result === "string") {
                                setHeaderFile({ dataUrl: ev.target.result, name: f.name })
                              }
                            }
                            reader.readAsDataURL(f)
                          }}
                        />
                      </label>
                      {headerFile && (
                        <span style={{ fontSize: 11, color: "#0f172a", fontWeight: 600 }}>
                          📎 {headerFile.name} <button type="button" onClick={() => setHeaderFile(null)} style={{ border: 0, background: "none", color: "#dc2626", cursor: "pointer" }}>✕</button>
                        </span>
                      )}
                      <input
                        placeholder={`or URL (https://.../${headerKind === "image" ? "img.jpg" : "file.pdf"})`}
                        value={headerUrl}
                        onChange={e => setHeaderUrl(e.target.value)}
                        style={{ flex: 1, minWidth: 140, border: "1px solid #cbd5e1", borderRadius: 6, padding: "4px 6px", fontSize: 11 }}
                      />
                    </div>
                  </div>
                )}
                {templateVars.length>0&&<div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(140px,1fr))",gap:6,marginBottom:8}}>
                  {templateVars.map(number=><input key={number} aria-label={`Variable ${number}`} placeholder={`{{${number}}}`} value={templateParams[number-1]||""}
                    onChange={event=>setTemplateParams(current=>{const next = [...current];next[number-1] = event.target.value;return next})}
                    style={{border:"1px solid #cbd5e1",borderRadius:6,padding:"7px 9px",fontSize:12}}/>)}
                </div>}
                <div style={{fontSize:12,color:"#334155",background:"#f8fafc",borderRadius:8,padding:"8px 10px",marginBottom:8,whiteSpace:"pre-wrap",maxHeight:140,overflowY:"auto",lineHeight:1.5}}>
                  {(template.content||template.name).replace(/\{\{(\d+)\}\}/g,(match,number)=>templateParams[Number(number)-1]||match)}</div>
                <button onClick={sendTemplate} disabled={sending||templateVars.some(number=>!templateParams[number-1]?.trim())||Boolean(headerKind && !storedHeader && !headerFile && !headerUrl.trim())}
                  style={{border:0,borderRadius:8,padding:"9px 16px",background:"#075e54",color:"#fff",fontSize:13,fontWeight:700,cursor:"pointer"}}>
                  {sending?"Sending…":"Send template"}</button>
              </>}
            </div>:(mode==="note"||detail.windowOpen)?<div style={{position:"relative"}}>
              {mode==="reply"&&quickMatches.length>0&&(slash!==null||quickOpen)&&<div role="listbox" aria-label="Quick replies" style={{position:"absolute",bottom:"100%",left:0,right:0,marginBottom:6,
                background:"#fff",border:"1px solid #e2e8f0",borderRadius:10,boxShadow:"0 8px 24px rgba(15,23,42,.12)",maxHeight:240,overflowY:"auto",zIndex:5}}>
                {quickMatches.map(item=><button key={item.id} role="option" aria-selected={false} onClick={()=>useQuickReply(item)} style={{display:"block",width:"100%",textAlign:"left",border:0,
                  borderBottom:"1px solid #f1f5f9",background:"#fff",padding:"8px 12px",cursor:"pointer"}}>
                  <span style={{fontSize:12,fontWeight:700,color:"#075e54"}}>/{item.shortcut}</span>
                  <span style={{display:"block",fontSize:12,color:"#475569",overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{item.content}</span>
                </button>)}
              </div>}
              {mode==="reply"&&productsOpen&&selectedId&&<ProductPicker conversationId={selectedId} onClose={()=>setProductsOpen(false)}
                onSent={()=>{setProductsOpen(false);if(selectedId)loadDetail(selectedId).catch(()=>null)}}/>}
              {mode==="reply"&&interactiveOpen&&<InteractiveMessageComposer onClose={()=>setInteractiveOpen(false)} onSend={async payload=>{
                const sent=await send(payload)
                if(!sent)setInteractiveOpen(false)
                return sent
              }}/>}
              {file&&<div style={{display:"flex",alignItems:"center",gap:8,background:"#f0fdf4",border:"1px solid #bbf7d0",borderRadius:8,padding:"6px 10px",marginBottom:8,fontSize:12}}>
                📎 <strong style={{overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{file.name}</strong>
                <span style={{color:"#64748b"}}>{(file.size/1024/1024).toFixed(1)} MB · the text below becomes the caption</span>
                <button onClick={()=>{setFile(null);if(fileRef.current)fileRef.current.value=""}} aria-label="Remove file" style={{marginLeft:"auto",border:0,background:"none",cursor:"pointer",color:"#b91c1c"}}>✕</button>
              </div>}
              {/* ⚡ Fast 1-Click Canned Response Pills (Interakt / Wati Parity) */}
              {mode === "reply" && detail?.quickReplies && detail.quickReplies.length > 0 && (
                <div style={{ display: "flex", gap: 5, overflowX: "auto", paddingBottom: 4, marginBottom: 4 }}>
                  <span style={{ fontSize: 10, color: "#64748b", fontWeight: 700, alignSelf: "center", textTransform: "uppercase", marginRight: 2 }}>Quick:</span>
                  {detail.quickReplies.slice(0, 6).map(qr => (
                    <button
                      key={qr.id}
                      type="button"
                      onClick={() => useQuickReply(qr)}
                      style={{
                        border: "1px solid #cbd5e1", borderRadius: 14, background: "#f8fafc",
                        padding: "2px 8px", fontSize: 10.5, color: "#334155", cursor: "pointer",
                        whiteSpace: "nowrap", display: "inline-flex", alignItems: "center", gap: 3,
                        fontWeight: 600
                      }}
                      title={qr.content}
                    >
                      <span style={{ color: "#075e54" }}>/{qr.shortcut}</span>
                    </button>
                  ))}
                </div>
              )}
              <div style={{display:"flex",gap:8,alignItems:"flex-end"}}>
                {mode==="reply"&&conversation.channel!=="INSTAGRAM"&&<>
                  <input ref={fileRef} type="file" hidden onChange={pickFile}
                    accept="image/jpeg,image/png,video/mp4,video/3gpp,audio/aac,audio/mpeg,audio/mp4,audio/ogg,audio/amr,application/pdf,text/plain,text/csv,.doc,.docx,.xls,.xlsx,.ppt,.pptx"/>
                  <button onClick={()=>fileRef.current?.click()} aria-label="Attach a file" title="Attach photo, video, audio or document"
                    style={{border:"1px solid #e2e8f0",background:"#fff",borderRadius:10,padding:"9px 11px",fontSize:15,cursor:"pointer"}}>📎</button>
                </>}
                <textarea aria-label={mode==="note"?"Internal note":"Message"} rows={1} value={text} onChange={event=>setText(event.target.value)}
                  placeholder={mode==="note"?"Write a team note. Mention a teammate with @email@example.com…":file?"Add a caption (optional)…":"Type a message, or / for quick replies… (Enter to send)"}
                  onKeyDown={event=>{
                    if(event.key==="Escape"){setQuickOpen(false);if(slash!==null)setText("")}
                    if(event.key==="Enter"&&!event.shiftKey){event.preventDefault()
                      if(mode==="reply"&&slash!==null&&quickMatches.length){useQuickReply(quickMatches[0]);return}
                      sendText()}
                  }}
                  style={{flex:1,border:`1.5px solid ${mode==="note"?"#eab308":"#e2e8f0"}`,borderRadius:12,padding:"10px 14px",fontSize:13,fontFamily:"inherit",resize:"none",outline:"none",
                    maxHeight:120,minHeight:42,background:mode==="note"?"#fefce8":"#fff"}}/>
                <button onClick={sendText} disabled={sending||(!text.trim()&&!file)} aria-label={mode==="note"?"Save note":"Send"} style={{background:mode==="note"?"#ca8a04":"#25D366",border:0,borderRadius:12,
                  padding:"10px 18px",color:"#fff",fontSize:mode==="note"?12:16,fontWeight:700,cursor:"pointer",opacity:sending||(!text.trim()&&!file)?.5:1}}>{sending?"…":mode==="note"?"Save note":"➤"}</button>
              </div>
              {mode==="reply"&&<div style={{display:"flex",justifyContent:"space-between",gap:8,marginTop:6,fontSize:11,color:"#64748b",flexWrap:"wrap"}}>
                <span style={{display:"flex",gap:6,visibility:conversation.channel==="INSTAGRAM"?"hidden":"visible"}}>
                  <button onClick={()=>setShowTemplates(true)} style={{border:"1px solid #e2e8f0",borderRadius:6,background:"#f8fafc",padding:"3px 9px",fontSize:11,color:"#475569",cursor:"pointer"}}>📋 Template</button>
                  <button onClick={()=>setProductsOpen(value=>!value)} style={{border:"1px solid #e2e8f0",borderRadius:6,background:"#f8fafc",padding:"3px 9px",fontSize:11,color:"#475569",cursor:"pointer"}}>🛍️ Products</button>
                  <button onClick={()=>setPaymentModalOpen(true)} style={{border:"1.5px solid #86efac",borderRadius:6,background:"#f0fdf4",padding:"3px 9px",fontSize:11,color:"#166534",fontWeight:700,cursor:"pointer"}}>💳 Pay Link</button>
                  {conversation.channel!=="INSTAGRAM"&&detail.windowOpen&&<button onClick={()=>setInteractiveOpen(true)} style={{border:"1px solid #e2e8f0",borderRadius:6,background:"#f8fafc",padding:"3px 9px",fontSize:11,color:"#475569",cursor:"pointer"}}>☷ Interactive</button>}
                  <button onClick={()=>setQuickOpen(value=>!value)} style={{border:"1px solid #e2e8f0",borderRadius:6,background:"#f8fafc",padding:"3px 9px",fontSize:11,color:"#475569",cursor:"pointer"}}>
                    ⚡ Quick replies{detail.quickReplies.length?` (${detail.quickReplies.length})`:""}</button>
                </span>
                <span>Reply window open · closes in ~{hoursLeft}h</span>
              </div>}
              {mode==="reply"&&quickOpen&&!detail.quickReplies.length&&<div style={{fontSize:11,color:"#64748b",marginTop:6}}>
                No quick replies yet. <a href="/app/inbox/settings" style={{color:"#075e54",fontWeight:700}}>Create some →</a></div>}
            </div>:null}
          </div>
        </>}
      </div>

      {/* Contact details & attributes inspector */}
      {conversation&&<aside className="zk-inbox-contact" style={{width:278,flexShrink:0,borderLeft:"1px solid #e2e8f0",padding:14,overflowY:"auto",fontSize:12,color:"#334155",background:"#fcfcfd"}}>
        {/* Contact Header Card */}
        <div style={{background:"#fff",border:"1px solid #e2e8f0",borderRadius:10,padding:12,marginBottom:12}}>
          <div style={{display:"flex",alignItems:"center",gap:10}}>
            <span style={{width:40,height:40,borderRadius:"50%",background:colorFor(contact!.id),color:"#fff",display:"grid",placeItems:"center",fontWeight:800,fontSize:14,flexShrink:0}}>
              {initials(contact!.name,contact!.phone)}
            </span>
            <div style={{minWidth:0}}>
              <div style={{fontFamily:"Sora,sans-serif",fontSize:13.5,fontWeight:700,color:"#0f172a",overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{contact!.name||`+${contact!.phone}`}</div>
              <div style={{fontSize:11,color:"#64748b"}}>{conversation.channel==="INSTAGRAM"?"Instagram DM":`+${contact!.phone}`}</div>
            </div>
          </div>
          <div style={{marginTop:9,display:"flex",gap:6,flexWrap:"wrap",alignItems:"center"}}>
            <span style={{background:contact!.optedIn?"#dcfce7":"#fef3c7",color:contact!.optedIn?"#15803d":"#92400e",borderRadius:6,padding:"2px 8px",fontSize:10.5,fontWeight:700}}>
              {contact!.optedIn?"✓ Allowed & Opt-In":"⚠ Not Opted In"}
            </span>
            {conversation.assignedUser?(
              <span style={{background:"#eff6ff",color:"#1d4ed8",borderRadius:6,padding:"2px 8px",fontSize:10.5,fontWeight:700}}>
                👤 {conversation.assignedUser.name}
              </span>
            ):(
              <span style={{background:"#f1f5f9",color:"#475569",borderRadius:6,padding:"2px 8px",fontSize:10.5,fontWeight:600}}>
                🤖 Bot / Unassigned
              </span>
            )}
          </div>
        </div>

        {/* Contact Info & 24h SLA */}
        <div style={{background:"#fff",border:"1px solid #e2e8f0",borderRadius:10,padding:12,marginBottom:12}}>
          <div style={{fontSize:11,fontWeight:800,color:"#0f172a",marginBottom:8}}>Contact Info</div>
          <div style={{marginBottom:8}}>
            <div style={{fontSize:10,color:"#94a3b8",fontWeight:700,textTransform:"uppercase"}}>Last Message</div>
            <div style={{fontSize:11.5,color:"#1e293b",marginTop:1}}>{lastMsgAt?new Date(lastMsgAt).toLocaleString("en-IN",{dateStyle:"medium",timeStyle:"short"}):"—"}</div>
          </div>
          <div style={{marginBottom:8}}>
            <div style={{fontSize:10,color:"#94a3b8",fontWeight:700,textTransform:"uppercase"}}>24 Hours Status</div>
            <div style={{fontSize:11.5,fontWeight:700,color:detail.windowOpen?"#15803d":"#b91c1c",marginTop:1}}>
              {detail.windowOpen?`● Active (${hoursLeft}h left)`:"● Expired (Template needed)"}
            </div>
          </div>
          <div>
            <div style={{fontSize:10,color:"#94a3b8",fontWeight:700,textTransform:"uppercase"}}>SLA Status</div>
            <div style={{fontSize:11.5,color:"#475569",marginTop:1}}>{conversation.status==="RESOLVED"?"Resolved":detail.windowOpen?"Within 24h Reply SLA":"Re-open via Template"}</div>
          </div>
        </div>

        {/* Collapsible Accordions */}
        <div style={{background:"#fff",border:"1px solid #e2e8f0",borderRadius:10,overflow:"hidden",marginBottom:12}}>
          <button type="button" onClick={()=>setDrawerOpen(d=>({...d,custom:!d.custom}))}
            style={{width:"100%",border:0,background:"#fff",padding:"10px 12px",display:"flex",justifyContent:"space-between",alignItems:"center",cursor:"pointer",fontSize:11.5,fontWeight:700,color:"#0f172a"}}>
            <span>Contact Custom Fields ({attributes.length})</span><span>{drawerOpen.custom?"▾":"▸"}</span>
          </button>
          {drawerOpen.custom&&<div style={{padding:"0 12px 10px",borderTop:"1px solid #f1f5f9"}}>
            {attributes.length>0?attributes.map(([key,value])=><div key={key} style={{marginTop:6,fontSize:11.5}}>
              <span style={{color:"#64748b"}}>{key}:</span> <strong>{String(value)}</strong>
            </div>):<div style={{marginTop:6,fontSize:11,color:"#94a3b8"}}>No custom attributes collected yet.</div>}
          </div>}

          <button type="button" onClick={()=>setDrawerOpen(d=>({...d,general:!d.general}))}
            style={{width:"100%",border:0,borderTop:"1px solid #e2e8f0",background:"#fff",padding:"10px 12px",display:"flex",justifyContent:"space-between",alignItems:"center",cursor:"pointer",fontSize:11.5,fontWeight:700,color:"#0f172a"}}>
            <span>General Details &amp; Tags</span><span>{drawerOpen.general?"▾":"▸"}</span>
          </button>
          {drawerOpen.general&&<div style={{padding:"0 12px 10px",borderTop:"1px solid #f1f5f9"}}>
            {[["Email",contact!.email||"—"],["Source",contact!.source||"Manual"],["Joined",new Date(contact!.createdAt).toLocaleDateString("en-IN")]].map(([l,v])=>
              <div key={l} style={{marginTop:6}}><span style={{fontSize:10,color:"#94a3b8",textTransform:"uppercase"}}>{l}:</span> <span style={{fontSize:11.5,overflowWrap:"anywhere"}}>{v}</span></div>)}
            <div style={{marginTop:8,display:"flex",gap:4,flexWrap:"wrap"}}>
              {tags.length?tags.map(t=><span key={t} style={{background:"#eef2ff",color:"#4338ca",borderRadius:10,padding:"2px 8px",fontSize:10}}>{t}</span>):<span style={{fontSize:11,color:"#94a3b8"}}>No tags</span>}
            </div>
          </div>}

          <button type="button" onClick={()=>setDrawerOpen(d=>({...d,payment:!d.payment}))}
            style={{width:"100%",border:0,borderTop:"1px solid #e2e8f0",background:"#fff",padding:"10px 12px",display:"flex",justifyContent:"space-between",alignItems:"center",cursor:"pointer",fontSize:11.5,fontWeight:700,color:"#0f172a"}}>
            <span>Payment &amp; Actions</span><span>{drawerOpen.payment?"▾":"▸"}</span>
          </button>
          {drawerOpen.payment&&<div style={{padding:"8px 12px 12px",borderTop:"1px solid #f1f5f9",display:"grid",gap:6}}>
            <button type="button" onClick={()=>setPaymentModalOpen(true)} style={{border:"1px solid #86efac",background:"#f0fdf4",color:"#166534",borderRadius:7,padding:"6px 10px",fontSize:11.5,fontWeight:700,cursor:"pointer"}}>
              💳 Send Payment Link
            </button>
            <a href={`/app/contacts?q=${encodeURIComponent(contact!.phone)}`} style={{border:"1px solid #cbd5e1",background:"#fff",color:"#075e54",borderRadius:7,padding:"6px 10px",fontSize:11.5,fontWeight:700,textDecoration:"none",textAlign:"center"}}>
              Open Contact Profile →
            </a>
          </div>}
        </div>

        {detail.adReferral&&<div style={{background:"#eff6ff",border:"1px solid #bfdbfe",borderRadius:10,padding:10}}>
          <div style={{fontWeight:700,color:"#1d4ed8"}}>{detail.adReferral.sourceType==="ad"?"📣 Click-to-WhatsApp Ad":"📌 Facebook/Instagram Post"}</div>
          {detail.adReferral.headline&&<div style={{marginTop:3,fontSize:11.5}}>{detail.adReferral.headline}</div>}
          {detail.adReferral.sourceId&&<div style={{color:"#64748b",marginTop:3,fontSize:10.5}}>ID {detail.adReferral.sourceId}</div>}
          {detail.adReferral.sourceUrl&&<a href={detail.adReferral.sourceUrl} target="_blank" rel="noreferrer" style={{color:"#1d4ed8",fontSize:11,fontWeight:700}}>View {detail.adReferral.sourceType==="ad"?"ad":"post"} ↗</a>}
        </div>}
      </aside>}

      {/* New Chat Modal with Outgoing Phone Line Selector */}
      {newChatOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Start new conversation"
          onClick={()=>setNewChatOpen(false)}
          style={{
            position:"fixed",inset:0,background:"rgba(15,23,42,.6)",backdropFilter:"blur(3px)",
            zIndex:90,display:"flex",alignItems:"center",justifyContent:"center",padding:16
          }}
        >
          <div
            onClick={e=>e.stopPropagation()}
            style={{background:"#fff",borderRadius:14,padding:22,width:"100%",maxWidth:420,boxShadow:"0 20px 40px rgba(0,0,0,.2)"}}
          >
            <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:14}}>
              <h3 style={{fontFamily:"Sora,sans-serif",fontSize:16,fontWeight:700,color:"#0f172a",margin:0}}>
                💬 Start New WhatsApp Chat
              </h3>
              <button onClick={()=>setNewChatOpen(false)} style={{border:0,background:"none",fontSize:16,cursor:"pointer",color:"#64748b"}}>✕</button>
            </div>

            <form onSubmit={handleCreateNewChat}>
              <div style={{marginBottom:12}}>
                <label style={{display:"block",fontSize:11,fontWeight:700,color:"#475569",marginBottom:4}}>
                  Send From WhatsApp Line
                </label>
                <select
                  value={newChatPhoneId}
                  onChange={e=>{
                    const nextPhoneId = e.target.value
                    const nextWabaId = phoneNumbers.find(phone => phone.id === nextPhoneId)?.wabaId
                    setNewChatPhoneId(nextPhoneId)
                    setNewChatTemplateId(availableTemplates.find(template => template.wabaId === nextWabaId)?.id || "")
                    setNewChatTemplateParams([])
                  }}
                  style={{width:"100%",boxSizing:"border-box",border:"1px solid #cbd5e1",borderRadius:8,padding:"9px 11px",fontSize:13,background:"#fff"}}
                >
                  {phoneNumbers.map(p=>(
                    <option key={p.id} value={p.id}>
                      📱 {p.displayName||p.phoneNumber} (+{p.phoneNumber})
                    </option>
                  ))}
                </select>
                <div style={{fontSize:10,color:"#94a3b8",marginTop:3}}>Customer will see messages coming from this phone number.</div>
              </div>

              <div style={{marginBottom:12}}>
                <label style={{display:"block",fontSize:11,fontWeight:700,color:"#475569",marginBottom:4}}>
                  Choose an existing contact
                </label>
                <input
                  value={contactPickerQuery}
                  onChange={e=>setContactPickerQuery(e.target.value)}
                  placeholder="Search contacts by name or phone"
                  style={{width:"100%",boxSizing:"border-box",border:"1px solid #cbd5e1",borderRadius:8,padding:"9px 11px",fontSize:13}}
                />
                <div style={{maxHeight:132,overflowY:"auto",border:"1px solid #e2e8f0",borderRadius:8,marginTop:5}}>
                  {contactPickerLoading ? (
                    <div style={{padding:9,fontSize:11,color:"#64748b"}}>Searching contacts…</div>
                  ) : contactPickerResults.length ? contactPickerResults.map(contact=>(
                    <button
                      key={contact.id}
                      type="button"
                      onClick={()=>{setNewChatPhone(contact.phone);setNewChatName(contact.name||"")}}
                      style={{display:"block",width:"100%",textAlign:"left",border:0,borderBottom:"1px solid #f1f5f9",background:newChatPhone===contact.phone?"#ecfdf5":"#fff",padding:"8px 10px",cursor:"pointer"}}
                    >
                      <span style={{display:"block",fontSize:12,fontWeight:700,color:"#0f172a"}}>{contact.name||"Unnamed contact"}</span>
                      <span style={{fontSize:11,color:"#64748b"}}>+{contact.phone} · {contact.optedIn?"Opted in":"No recorded opt-in"}</span>
                    </button>
                  )) : (
                    <div style={{padding:9,fontSize:11,color:"#64748b"}}>{contactPickerQuery?"No matching contacts found.":"No contacts found. You can enter a number below."}</div>
                  )}
                </div>
                <div style={{fontSize:10,color:"#64748b",marginTop:4}}>Selecting a contact fills in the recipient below. Only contact records in this workspace are shown.</div>
              </div>

              <div style={{marginBottom:12}}>
                <label style={{display:"block",fontSize:11,fontWeight:700,color:"#475569",marginBottom:4}}>
                  Customer WhatsApp Number <span style={{color:"#dc2626"}}>*</span>
                </label>
                <input
                  required
                  value={newChatPhone}
                  onChange={e=>setNewChatPhone(e.target.value)}
                  placeholder="e.g. +1 555 123 4567"
                  style={{width:"100%",boxSizing:"border-box",border:"1px solid #cbd5e1",borderRadius:8,padding:"9px 11px",fontSize:13}}
                />
              </div>

              <div style={{marginBottom:16}}>
                <label style={{display:"block",fontSize:11,fontWeight:700,color:"#475569",marginBottom:4}}>
                  Customer Name (Optional)
                </label>
                <input
                  value={newChatName}
                  onChange={e=>setNewChatName(e.target.value)}
                  placeholder="e.g. John Doe"
                  style={{width:"100%",boxSizing:"border-box",border:"1px solid #cbd5e1",borderRadius:8,padding:"9px 11px",fontSize:13}}
                />
              </div>

              <div style={{marginBottom:14,background:"#f8fafc",border:"1px solid #e2e8f0",borderRadius:8,padding:10}}>
                <label style={{display:"flex",alignItems:"center",gap:6,fontSize:12,fontWeight:700,color:"#075e54",cursor:"pointer"}}>
                  <input
                    type="checkbox"
                    checked={newChatWithTemplate}
                    onChange={e=>{
                      const next = e.target.checked
                      setNewChatWithTemplate(next)
                      if(next && newChatTemplates.length && !newChatTemplateId){
                        setNewChatTemplateId(newChatTemplates[0].id)
                      }
                    }}
                  />
                  <span>📋 Send Approved Template Immediately (Recommended)</span>
                </label>
                <div style={{fontSize:10,color:"#64748b",marginTop:3,marginLeft:20}}>
                  WhatsApp Cloud API requires an approved template to start a chat with a new customer.
                </div>

                {newChatWithTemplate && (
                  <div style={{marginTop:10}}>
                    <label style={{display:"block",fontSize:11,fontWeight:700,color:"#334155",marginBottom:4}}>
                      Select Approved Template ({newChatTemplates.length} available):
                    </label>
                    <select
                      value={newChatTemplateId}
                      onChange={e=>{
                        setNewChatTemplateId(e.target.value)
                        setNewChatTemplateParams([])
                      }}
                      style={{width:"100%",boxSizing:"border-box",border:"1px solid #cbd5e1",borderRadius:6,padding:"7px 9px",fontSize:12,marginBottom:8}}
                    >
                      {newChatTemplates.map(t=>(
                        <option key={t.id} value={t.id}>{t.name} ({t.language})</option>
                      ))}
                    </select>

                    {(() => {
                      const sel = newChatTemplates.find(t=>t.id===newChatTemplateId)
                      if (!sel) return null
                      const vars = [...new Set([...(sel.content||"").matchAll(/\{\{(\d+)\}\}/g)].map(m=>Number(m[1])))].sort((a,b)=>a-b)
                      const selHeader = ((sel.components as any[]) || []).find((c: any) => c.type?.toUpperCase() === "HEADER" && ["IMAGE", "VIDEO", "DOCUMENT"].includes(c.format?.toUpperCase()))
                      const selHeaderKind = selHeader?.format?.toLowerCase() as "image" | "video" | "document" | undefined
                      const selStoredHeader = (sel.mediaAssets as any)?.header

                      return (
                        <div>
                          {selHeaderKind && (
                            <div style={{ background: "#fff", border: "1.5px dashed #cbd5e1", borderRadius: 6, padding: "8px 10px", marginBottom: 8 }}>
                              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 4, fontSize: 11, fontWeight: 700, color: "#1e293b" }}>
                                <span>{selHeaderKind === "image" ? "📷" : selHeaderKind === "video" ? "🎥" : "📄"} Header {selHeaderKind.toUpperCase()} Required:</span>
                                {selStoredHeader && !newChatHeaderFile && (
                                  <span style={{ fontSize: 10, background: "#dcfce7", color: "#166534", padding: "1px 5px", borderRadius: 4 }}>
                                    ✓ Stored: {selStoredHeader.name}
                                  </span>
                                )}
                              </div>
                              <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
                                <label style={{ background: "#f8fafc", border: "1px solid #cbd5e1", borderRadius: 6, padding: "4px 8px", fontSize: 10.5, fontWeight: 600, color: "#0f172a", cursor: "pointer" }}>
                                  <span>📁 {newChatHeaderFile ? "Change" : selStoredHeader ? "Replace" : "Upload " + selHeaderKind.toUpperCase()}</span>
                                  <input
                                    type="file"
                                    hidden
                                    accept={selHeaderKind === "image" ? "image/jpeg,image/png" : selHeaderKind === "video" ? "video/mp4,video/3gpp" : "application/pdf"}
                                    onChange={e => {
                                      const f = e.target.files?.[0]
                                      if (!f) return
                                      const reader = new FileReader()
                                      reader.onload = ev => {
                                        if (typeof ev.target?.result === "string") {
                                          setNewChatHeaderFile({ dataUrl: ev.target.result, name: f.name })
                                        }
                                      }
                                      reader.readAsDataURL(f)
                                    }}
                                  />
                                </label>
                                {newChatHeaderFile && (
                                  <span style={{ fontSize: 10.5, color: "#0f172a", fontWeight: 600 }}>
                                    📎 {newChatHeaderFile.name} <button type="button" onClick={() => setNewChatHeaderFile(null)} style={{ border: 0, background: "none", color: "#dc2626", cursor: "pointer" }}>✕</button>
                                  </span>
                                )}
                                <input
                                  placeholder="or media URL (https://...)"
                                  value={newChatHeaderUrl}
                                  onChange={e => setNewChatHeaderUrl(e.target.value)}
                                  style={{ flex: 1, minWidth: 120, border: "1px solid #cbd5e1", borderRadius: 6, padding: "4px 6px", fontSize: 10.5 }}
                                />
                              </div>
                            </div>
                          )}

                          {vars.length > 0 && (
                            <div style={{display:"grid",gap:6,marginBottom:6}}>
                              {vars.map(v => (
                                <input
                                  key={v}
                                  placeholder={`Variable {{${v}}} (defaults to customer name if blank)`}
                                  value={newChatTemplateParams[v-1] || ""}
                                  onChange={e=>{
                                    const next = [...newChatTemplateParams]
                                    next[v-1] = e.target.value
                                    setNewChatTemplateParams(next)
                                  }}
                                  style={{width:"100%",boxSizing:"border-box",border:"1px solid #cbd5e1",borderRadius:6,padding:"6px 8px",fontSize:11}}
                                />
                              ))}
                            </div>
                          )}
                          <div style={{fontSize:11,color:"#475569",background:"#fff",border:"1px solid #e2e8f0",borderRadius:6,padding:"6px 8px",whiteSpace:"pre-wrap"}}>
                            {(sel.content || sel.name).replace(/\{\{(\d+)\}\}/g, (match, number) => newChatTemplateParams[Number(number)-1] || newChatName || match)}
                          </div>
                        </div>
                      )
                    })()}
                  </div>
                )}
              </div>

              <div style={{display:"flex",gap:8}}>
                <button
                  type="submit"
                  disabled={creatingChat||!newChatPhone.trim()}
                  style={{
                    flex:1,border:0,borderRadius:8,padding:"11px 14px",background:"#075e54",color:"#fff",
                    fontWeight:700,fontSize:13,cursor:"pointer",opacity:creatingChat||!newChatPhone.trim()?.6:1
                  }}
                >
                  {creatingChat?"Starting chat…":"Start Conversation →"}
                </button>
                <button
                  type="button"
                  onClick={()=>setNewChatOpen(false)}
                  style={{border:"1px solid #cbd5e1",background:"#fff",borderRadius:8,padding:"11px 14px",color:"#64748b",fontWeight:700,fontSize:13,cursor:"pointer"}}
                >
                  Cancel
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {paymentModalOpen && conversation && (
        <SendPaymentLinkModal
          order={{
            id: `temp-${Date.now()}`,
            orderNumber: `WA-${Date.now().toString(36).toUpperCase()}`,
            total: 0,
            currency: "INR",
            customerName: contact?.name || null,
            customerPhone: contact?.phone || null,
            conversationId: conversation.id,
          }}
          onClose={() => setPaymentModalOpen(false)}
          onSuccess={() => {
            setPaymentModalOpen(false)
            if (selectedId) loadDetail(selectedId).catch(() => null)
          }}
        />
      )}
    </div>
  )
}
