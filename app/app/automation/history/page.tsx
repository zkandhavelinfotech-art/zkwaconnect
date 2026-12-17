"use client"
import { useEffect, useState } from "react"
import Link from "next/link"
import { useWorkspaceFormat } from "@/lib/i18n/workspace-format"

type Execution = { id:string; workflowId:string; conversationId:string; triggerType:string; status:string; error:string|null; startedAt:string; finishedAt:string|null; durationMs:number|null; retrySafe:boolean
  workflow:{name:string}; conversation:{contact:{name:string|null;phone:string};assignedUser:{name:string}|null} }
const elapsed = (ms:number|null) => ms == null ? "—" : ms < 1000 ? `${ms} ms` : ms < 60_000 ? `${(ms/1000).toFixed(1)} s` : `${Math.floor(ms/60_000)}m ${Math.floor((ms%60_000)/1000)}s`
const badge = (status:string):React.CSSProperties => ({ display:"inline-block", borderRadius:12, padding:"3px 8px", fontSize:11, fontWeight:700,
  color:status==="FAILED"?"#991b1b":status==="COMPLETED"?"#166534":status==="WAITING"?"#1d4ed8":"#92400e",
  background:status==="FAILED"?"#fee2e2":status==="COMPLETED"?"#dcfce7":status==="WAITING"?"#dbeafe":"#fef3c7" })

export default function AutomationHistoryPage(){
  const format=useWorkspaceFormat()
  const [rows,setRows]=useState<Execution[]>([]),[error,setError]=useState(""),[loading,setLoading]=useState(true)
  const [retrying,setRetrying]=useState<string|null>(null)
  useEffect(()=>{const workflowId=new URLSearchParams(window.location.search).get("workflowId")||"";fetch(`/api/workflows/executions${workflowId?`?workflowId=${encodeURIComponent(workflowId)}`:""}`)
    .then(async response=>{const body=await response.json();if(!response.ok)throw new Error(body.error||"Could not load history.");setRows(body.executions||[])})
    .catch(reason=>setError(reason instanceof Error?reason.message:"Could not load history." )).finally(()=>setLoading(false))},[])
  async function retry(id:string){setRetrying(id);setError("");try{const response=await fetch(`/api/workflows/executions/${encodeURIComponent(id)}/retry`,{method:"POST"});const body=await response.json();if(!response.ok)throw new Error(body.error||"Retry failed.");setRows(current=>current.map(row=>row.id===id?{...row,status:"RETRIED",retrySafe:false}:row))}catch(reason){setError(reason instanceof Error?reason.message:"Retry failed.")}finally{setRetrying(null)}}
  return <main style={{maxWidth:1100,margin:"0 auto",padding:24,color:"#173b37"}}>
    <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:12,flexWrap:"wrap",marginBottom:18}}>
      <div><h1 style={{fontSize:22,margin:0}}>Automation execution history</h1><p style={{fontSize:13,color:"#64748b",margin:"5px 0"}}>Recent workflow outcomes, failures, and agent handoffs for this workspace.</p></div>
      <Link href="/app/automation" style={{color:"#075e54",fontWeight:700}}>← Automations</Link>
    </div>
    {error&&<div role="alert" style={{background:"#fff1f0",color:"#991b1b",padding:12,borderRadius:6}}>{error}</div>}
    {loading?<p>Loading execution history…</p>:!rows.length?<div style={{padding:24,border:"1px solid #e2e8f0",borderRadius:8,color:"#64748b"}}>No automation runs recorded yet. New workflow runs will appear here.</div>:
      <div style={{overflowX:"auto",border:"1px solid #e2e8f0",borderRadius:8,background:"white"}}><table style={{width:"100%",borderCollapse:"collapse",fontSize:12,minWidth:780}}>
        <thead><tr>{["Started","Workflow","Trigger","Contact","Outcome","Duration","Agent","Details"].map(item=><th key={item} style={{textAlign:"left",padding:11,borderBottom:"1px solid #e2e8f0",color:"#475569"}}>{item}</th>)}</tr></thead>
        <tbody>{rows.map(row=><tr key={row.id}>
          <td style={{padding:11,borderBottom:"1px solid #f1f5f9",whiteSpace:"nowrap"}}>{format.dateTime(row.startedAt)}</td>
          <td style={{padding:11,borderBottom:"1px solid #f1f5f9"}}>{row.workflow.name}</td>
          <td style={{padding:11,borderBottom:"1px solid #f1f5f9"}}>{row.triggerType}</td>
          <td style={{padding:11,borderBottom:"1px solid #f1f5f9"}}>{row.conversation.contact.name||row.conversation.contact.phone}</td>
          <td style={{padding:11,borderBottom:"1px solid #f1f5f9"}}><span style={badge(row.status)}>{row.status}</span></td>
          <td style={{padding:11,borderBottom:"1px solid #f1f5f9"}}>{elapsed(row.durationMs)}</td>
          <td style={{padding:11,borderBottom:"1px solid #f1f5f9"}}>{row.conversation.assignedUser?.name||"Unassigned"}</td>
          <td style={{padding:11,borderBottom:"1px solid #f1f5f9",maxWidth:280}}>{row.error?<span style={{color:"#991b1b"}}>{row.error}</span>:<Link href={`/app/inbox?c=${encodeURIComponent(row.conversationId)}`} style={{color:"#075e54",fontWeight:700}}>Open chat</Link>}{row.retrySafe&&<button disabled={Boolean(retrying)} onClick={()=>void retry(row.id)} style={{display:"block",marginTop:6,border:0,borderRadius:5,padding:"5px 8px",background:"#dcfce7",color:"#166534",fontWeight:700,cursor:"pointer"}}>{retrying===row.id?"Retrying…":"Retry safely"}</button>}</td>
        </tr>)}</tbody>
      </table></div>}
  </main>
}
