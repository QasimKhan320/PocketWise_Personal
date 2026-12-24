import {FormEvent,useState} from "react"
import {Pending,today,report,paisas,decimal} from "./book"
import {PersonalBook,rs} from "./planning"
import type {Write} from "./Access"
export function Reconcile({book,write}:{book:PersonalBook,write:Write}){
 const [account,pick]=useState(book.accounts[0].id),[day,date]=useState(today),[raw,value]=useState("")
 const [busy,lock]=useState(false),[message,notice]=useState("")
 const actual=report(book,account,"",day)
 let closing:bigint|undefined
 try{closing=BigInt(paisas(raw.replace(/^-/,"")))*(raw.startsWith("-")?-1n:1n)}catch{}
 const delta=closing===undefined?null:closing-actual.closing
 const pending=book.pending.filter(p=>p.account===account)
 const blocked=pending.some(p=>p.day<=day)
 const history=book.statements.filter(s=>s.account===account)
 async function submit(e:FormEvent){
  e.preventDefault()
  if(blocked||delta!==0n)return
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
 {blocked&&<p role="alert">Resolve pending transfers through this date before verifying.</p>}
 <button className="primary" disabled={busy||blocked||!day||delta!==0n}>Verify statement</button>
 {message&&<p role="status">{message}</p>}
 </form></section>
 <section className="card"><h2>Verification history</h2>
 <p>Later entries dated on or before a verified closing date reopen the affected statement.</p>
 {history.map(s=><div key={s.day} className="bar planItem"><span>{s.day} · {rs(s.closing)}<strong>{s.reviewed?"Verified":"Review again"}</strong></span>
 <button onClick={()=>{date(s.day);value(decimal(BigInt(s.closing)));notice("")}}>Review</button></div>)}
 {!history.length&&<p>No verified statements yet.</p>}</section>
 {pending.map(item=><Resolve key={item.row_id} item={item} book={book} write={write}/>)}
 <section className="card wide"><h2>Account entries through {day}</h2>
 {actual.rows.map(e=><div key={e.id} className="bar planItem"><div>{e.description}<small>{e.day} · {e.kind}</small></div><b>{rs(e.change)}</b></div>)}
 {!actual.rows.length&&<p>No recorded transactions.</p>}</section></div>
}

function Resolve({item,book,write}:{item:Pending,book:PersonalBook,write:Write}){
 const [key]=useState(()=>crypto.randomUUID())
 const [choice,choose]=useState("")
 const [busy,lock]=useState(false),[error,fail]=useState("")
 const {day,amount,account,debit,row_id,description}=item
 const matches=book.entries.filter(e=>e.amount===amount&&(debit?e.source===account&&day===e.day:
  e.destination===account&&day===(e.destinationDay||e.day)))
 async function resolve(event:FormEvent<HTMLFormElement>){
  event.preventDefault()
  const otherDay=String(new FormData(event.currentTarget).get("date")||day)
  const other=choice.slice(9)
  const matching=choice.startsWith("match:")
  const transfer=choice.startsWith("transfer:")
  const entries=matching?[]:[{id:key,amount,description,kind:transfer?"Transfer":debit?"Expense":"Income",
   day:debit?day:otherDay,destinationDay:transfer?(debit?otherDay:day):null,
   source:debit?account:other||null,destination:debit?other||null:account}]
  lock(true);fail("")
  try{
   await write("imports",{account,requestKey:key,entries,observations:matching?[]:[row_id],
    matches:matching?[{row:row_id,journal:choice.slice(6),day,amount,debit}]:[]})
  }catch(e){fail((e as Error).message)}
  finally{lock(false)}
 }
 return <section className="card wide"><h2>Pending transfer</h2>
 <p>{day} · {description} · {debit?"Out":"In"} {rs(amount)}</p>
 <form onSubmit={resolve}>
 <label>Resolution<select required value={choice} onChange={e=>choose(e.target.value)}>
 <option value="">Choose after checking both accounts</option>
 {matches.map(e=><option key={e.id} value={"match:"+e.id}>Match {e.kind} · {e.description}</option>)}
 {book.accounts.filter(a=>!a.archived&&a.id!==account).map(a=><option key={a.id} value={"transfer:"+a.id}>Transfer {debit?"to":"from"} {a.name}</option>)}
 <option value="post">Record as {debit?"expense":"income"}</option>
 </select></label>
 {choice.startsWith("transfer:")&&<label>Confirmed {debit?"credit":"debit"} date
 <input type="date" required name="date" min={debit?day:undefined} max={debit?today():day}/></label>}
 {error&&<p role="alert">{error}</p>}
 <button disabled={busy||!choice}>Resolve observation</button></form></section>
}
