import {FormEvent,useState} from "react"
import {today,report,paisas,decimal} from "./book"
import {PersonalBook,rs} from "./planning"
import type {Write} from "./Access"
export function Reconcile({book,write}:{book:PersonalBook,write:Write}){
 const [account,pick]=useState(book.accounts[0].id),[day,date]=useState(today),[raw,value]=useState("")
 const [busy,lock]=useState(false),[message,notice]=useState("")
 const actual=report(book,account,"",day)
 let closing:bigint|undefined
 try{closing=BigInt(paisas(raw.replace(/^-/,"")))*(raw.startsWith("-")?-1n:1n)}catch{}
 const delta=closing===undefined?null:closing-actual.closing
 const history=book.statements.filter(s=>s.account===account)
 async function submit(e:FormEvent){
  e.preventDefault()
  if(delta!==0n)return
  lock(true)
  try{await write("reconcile",{account,day,closing:String(closing)});notice("Closing balance verified.")}
  catch{notice("Could not confirm. Refresh the ledger and check the balance again.")}
  finally{lock(false)}
 }
 return <div className="planner"><section className="card">
 <h2>Check a closing balance</h2>
 <p>Import or enter the statement transactions first. Compare the ending balance for this account through the closing date.</p>
 <form onSubmit={submit} onChange={()=>notice("")}>
 <label>Statement account<select value={account} onChange={e=>{pick(e.target.value);value("")}}>{book.accounts.map(a=><option value={a.id} key={a.id}>{a.name}</option>)}</select></label>
 <label>Closing date<input type="date" max={today()} required value={day} onChange={e=>date(e.target.value)}/></label>
 <label>Statement closing balance (PKR)<input required inputMode="decimal" value={raw} onChange={e=>value(e.target.value)}/></label>
 <div className="splitPreview"><div className="bar">Recorded balance <b>{rs(actual.closing)}</b></div><div className="bar">Statement minus ledger <b>{delta===null?"—":rs(delta)}</b></div></div>
 {delta!==null&&delta!==0n&&<small>Review missing or duplicated entries below. No adjustment will be posted.</small>}
 <button className="primary" disabled={busy||!day||delta!==0n}>Verify statement</button>
 {message&&<p role="status">{message}</p>}
 </form></section>
 <section className="card"><h2>Verification history</h2>
 <p>Later entries dated on or before a verified closing date reopen the affected statement.</p>
 {history.map(s=><div key={s.day} className="bar planItem"><span>{s.day} · {rs(s.closing)}<strong>{s.reviewed?"Verified":"Review again"}</strong></span>
 <button onClick={()=>{date(s.day);value(decimal(BigInt(s.closing)));notice("")}}>Review</button></div>)}
 {!history.length&&<p>No verified statements yet.</p>}</section>
 <section className="card wide"><h2>Account entries through {day}</h2>
 {actual.rows.map(e=><div key={e.id} className="bar planItem"><div>{e.description}<small>{e.day} · {e.kind}</small></div><b>{rs(e.change)}</b></div>)}
 {!actual.rows.length&&<p>No recorded transactions.</p>}</section></div>
}
