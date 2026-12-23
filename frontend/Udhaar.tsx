import {FormEvent,useState,useRef} from "react"
import {ArrowDownLeft,ArrowUpRight,Plus} from "lucide-react"
import {PersonalBook,rs} from "./planning"
import type {Write} from "./Access"
import {decimal,paisas,today} from "./book"
import {exposure} from "./finance"

export type Debt={id:string,alias:string,day:string,due:string|null,amount:number,outstanding:number,kind:string}
export function Udhaar({book,write}:{book:PersonalBook,write:Write}){
 const modal=useRef<HTMLDialogElement>(null)
 const [selected,pick]=useState<Debt>()
 const [key,request]=useState("")
 const [busy,lock]=useState(false),[error,fail]=useState("")
 const [date,setDate]=useState(today)
 function open(d?:Debt){
  pick(d);fail("");request(crypto.randomUUID());setDate(today());modal.current?.showModal()
 }
 async function submit(e:FormEvent<HTMLFormElement>){
  e.preventDefault()
  const data=new FormData(e.currentTarget)
  let amount:number
  try{amount=paisas(String(data.get("amount")))}catch{fail("Use up to two decimal places.");return}
  const cash={amount,day:date,id:key,account:data.get("account")}
  lock(true);fail("")
  try{
   if(!amount||selected&&amount>selected.outstanding)throw Error("Enter a positive amount within the outstanding balance.")
   if(selected)await write("debts/"+selected.id+"/payments",cash)
   else await write("debts",{cash,alias:data.get("alias"),kind:data.get("kind"),due:data.get("due")||null})
   modal.current?.close()
  }catch(err){fail((err as Error).message)}finally{lock(false)}
 }
 return <div className="planner">
 <section className="card"><h2><ArrowDownLeft/> Owed to me</h2><h3>{rs(exposure(book,"Lent"))}</h3></section>
 <section className="card"><h2><ArrowUpRight/> I owe</h2><h3>{rs(exposure(book,"Borrowed"))}</h3></section>
 <section className="card wide"><div className="bar"><h2>Loans & repayments</h2><button className="primary" onClick={()=>open()}><Plus/>Record loan</button></div>
 <p>Record principal that actually changed hands. This changes your cash balance without counting as income or spending.</p>
 {!book.debts.length&&<p>No loans recorded.</p>}
 {book.debts.map(d=>{
 const ids=new Set(book.payments.filter(p=>p.debt===d.id).map(p=>p.id))
 const history=book.entries.filter(e=>ids.has(e.id)||e.id===d.id)
 return <div className="planItem" key={d.id}><div className="bar"><div><strong>{d.kind==="Lent"?"Lent to":"Borrowed from"} {d.alias}</strong>
 <small>{d.day} · {rs(d.amount)} {d.due&&!!d.outstanding&&" · "+(d.due<today()?"Overdue ":"Due ")+d.due}</small></div>
 <strong>{d.outstanding?rs(d.outstanding)+" left":"Settled"}</strong>
 {!!d.outstanding&&<button onClick={()=>open(d)}>{d.kind==="Lent"?"Record collection":"Record repayment"}</button>}</div>
 <details><summary>History ({history.length})</summary>{history.map(e=><p key={e.id}>{e.day} · {e.kind} · {book.accounts.find(a=>a.id===(e.source||e.destination))?.name} · {rs(e.amount)}</p>)}</details>
 </div>})}</section>
 <dialog ref={modal} onCancel={e=>{if(busy)e.preventDefault()}}>
 <form key={key} onSubmit={submit}><h2>{selected?"Payment · "+selected.alias:"Record loan"}</h2>
 {!selected&&<><label>Direction<select name="kind"><option value="Lent">I lent money</option><option value="Borrowed">I borrowed money</option></select></label>
 <label>Contact alias<input name="alias" required maxLength={60}/></label></>}
 <label>Account<select name="account">{book.accounts.map(a=><option key={a.id} value={a.id}>{a.name}</option>)}</select></label>
 <label>Amount (PKR)<input name="amount" inputMode="decimal" required pattern="[0-9]{1,12}([.][0-9]{1,2})?" defaultValue={selected?decimal(BigInt(selected.outstanding)):""}/></label>
 <label>Date<input type="date" min={selected?.day} max={today()} required value={date} onChange={e=>setDate(e.target.value)}/></label>
 {!selected&&<label>Due date (optional)<input name="due" type="date" min={date}/></label>}
 {error&&<p role="alert">{error}</p>}
 <div className="actions"><button className="primary" disabled={busy}>Save</button><button type="button" disabled={busy} onClick={()=>modal.current?.close()}>Cancel</button></div></form></dialog>
 </div>
}
