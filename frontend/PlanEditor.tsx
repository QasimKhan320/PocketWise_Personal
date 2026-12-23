import {useEffect,useRef,useState,FormEvent} from "react"
import {decimal,paisas,today} from "./book"
import type {Write} from "./Access"
import {Bill,Goal,Budget,PersonalBook,categoryList,portion,rs} from "./planning"

export type Editor={type:"budget",month:string,b?:Budget}|{type:"goal",goal?:Goal}|
 {type:"salary"}|{type:"bill",bill?:Bill}|{type:"confirm",bill:Bill}
const value=(amount?:number)=>amount?decimal(BigInt(amount)):""

export function SalaryPreview({book,amount}:{book:PersonalBook,amount:number}){
 const {rules}=book.plan
 const allocated=rules.reduce((total,r)=>total+portion(amount,r.bps),0n)
 return <div className="splitPreview">
 {rules.map(r=><div className="bar" key={r.pocket}><span>{book.pockets.items.find(p=>p.id===r.pocket)?.name} · {r.bps/100}%</span><b>{rs(portion(amount,r.bps))}</b></div>)}
 <div className="bar"><span>Unassigned</span><b>{rs(BigInt(amount)-allocated)}</b></div>
 {!rules.length&&<small>Set a split in Planning before recording a salary to allocate it automatically.</small>}
 </div>
}

export function PlanEditor({book,edit,write,close}:{book:PersonalBook,edit:Editor,write:Write,close:()=>void}){
 const ref=useRef<HTMLDialogElement>(null)
 const [busy,lock]=useState(false),[error,fail]=useState("")
 const [match,choose]=useState("")
 const [newId]=useState(()=>crypto.randomUUID())
 const [shares,setShares]=useState<Record<string,number>>(()=>Object.fromEntries(book.plan.rules.map(r=>[r.pocket,r.bps])))
 const [sample,example]=useState("100000")
 const total=Object.values(shares).reduce((a,b)=>a+b,0)
 const {items}=book.pockets
 const s=edit.type==="bill"?edit.bill:undefined
 const g=edit.type==="goal"?edit.goal:undefined
 const b=edit.type==="budget"?edit.b:undefined
 const pay=edit.type==="confirm"?edit.bill:undefined
 const matches=pay?book.entries.filter(e=>e.kind==="Expense"&&e.source===pay.account&&e.amount===pay.amount&&!book.plan.paid.some(x=>x.journal===e.id)):[]
 const rules=Object.entries(shares).filter(([,v])=>v>0).map(([pocket,bps])=>({pocket,bps}))
 let salary=0
 try{salary=paisas(sample)}catch{}
 useEffect(()=>{ref.current?.showModal()},[])
 async function submit(e:FormEvent<HTMLFormElement>){
  e.preventDefault()
  const data=new FormData(e.currentTarget)
  const field=(k:string)=>String(data.get(k)||"").trim()
  const remove=(e.nativeEvent as SubmitEvent).submitter?.getAttribute("value")==="remove"
  lock(true);fail("")
  try{
   const amount=remove||pay||edit.type==="salary"?0:paisas(field("amount"))
   if(!remove&&!pay&&edit.type!=="salary"&&!amount)throw Error("Enter an amount above zero.")
   if(edit.type==="budget")await write("plan/budget",{category:field("category"),amount,month:edit.month+"-01"},"PUT")
   if(edit.type==="goal")await write("plan/goal",{pocket:field("pocket"),target:amount,deadline:field("deadline")||null},"PUT")
   if(edit.type==="salary"){
    if(total>10000)throw Error("The total must be at most 100%.")
    await write("plan/rules",{items:rules},"PUT")
   }
   if(edit.type==="bill")await write("plan/schedules",{
    id:s?.id||newId,revision:s?.revision,name:field("name"),category:field("category"),amount,frequency:field("frequency"),
    account:field("account"),pocket:field("pocket")||null,due:field("due"),status:s?field("status"):"Active",subscription:field("type")==="Subscription"
   },"PUT")
   if(pay)await write("plan/schedules/"+pay.id+"/confirm",{due:pay.due,revision:pay.revision,day:field("day")||today(),match:match||null})
   close()
  }catch(e){fail((e as Error).message)}finally{lock(false)}
 }
 const goalOptions=items.filter(p=>g?p.id===g.pocket:!book.plan.goals.some(goal=>goal.pocket===p.id))
 const titles={budget:b?"Edit budget":"Set budget",goal:g?"Edit goal":"New goal",salary:"Salary allocation",bill:s?"Edit recurring payment":"New recurring payment",confirm:"Confirm payment"}
 return <dialog ref={ref} onCancel={ev=>{ev.preventDefault();if(!busy)close()}}>
 <form onSubmit={submit}><h2>{titles[edit.type]}</h2>
 {edit.type==="bill"&&<>
 <label>Payment name<input name="name" defaultValue={s?.name} maxLength={80} required/></label>
 <div className="pair"><label>Payment type<select name="type" defaultValue={s?.subscription?"Subscription":"Bill"}><option>Bill</option><option>Subscription</option></select></label>
 <label>Frequency<select name="frequency" defaultValue={s?.frequency||"Monthly"}><option>Weekly</option><option>Monthly</option><option>Yearly</option></select></label></div>
 <label>Next due date<input type="date" name="due" defaultValue={s?.due||today()} required/></label>
 <div className="pair"><label>Paying account<select name="account" defaultValue={s?.account}>{book.accounts.map(a=><option key={a.id} value={a.id}>{a.name}</option>)}</select></label>
 <label>Pocket<select name="pocket" defaultValue={s?.pocket||""}><option value="">Unassigned</option>{items.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label></div>
 {s&&<label>Status<select name="status" defaultValue={s.status}><option>Active</option><option>Paused</option><option value="Ended">End permanently</option></select></label>}
 <small>A reminder only. Confirm or match each payment when it happens.</small>
 </>}
 {edit.type==="budget"&&<small>{edit.month} · Limits track net spending without reserving money.</small>}
 {(edit.type==="budget"||edit.type==="bill")&&<label>Category<input list="plan-categories" name="category" required maxLength={48} readOnly={!!b} defaultValue={b?.category||s?.category}/></label>}
 <datalist id="plan-categories">{categoryList(book).map(c=><option key={c} value={c}/>)}</datalist>
 {edit.type==="goal"&&<>
 <label>Goal pocket<select name="pocket" required>{goalOptions.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
 {!goalOptions.length&&<small>Create a new Smart Pocket on Overview first. Each goal uses its own pocket.</small>}
 <label>Deadline (optional)<input name="deadline" type="date" defaultValue={g?.deadline||""}/></label>
 </>}
 {edit.type!=="salary"&&!pay&&<label>{g||edit.type==="goal"?"Target":edit.type==="budget"?"Limit":"Amount"} (PKR)<input name="amount" required inputMode="decimal" defaultValue={value(b?.amount||g?.target||s?.amount)}/></label>}
 {edit.type==="salary"&&<>
 <small>Set each pocket’s percentage. Use zero to remove a rule. Only income marked Salary will be split.</small>
 <label>Example salary (PKR)<input inputMode="decimal" value={sample} onChange={e=>example(e.target.value)}/></label>
 {!items.length&&<p>Create a Smart Pocket on Overview to start allocating.</p>}
 {items.map(p=><label className="share" key={p.id}>{p.name} (%)
 <input type="number" min="0" max="100" step=".01" defaultValue={(shares[p.id]||0)/100} onChange={e=>setShares({...shares,[p.id]:Math.round(Number(e.target.value)*100)})}/></label>)}
 <strong>Total · {total/100}%</strong>
 {total>10000?<p role="alert">Reduce the split to 100% or less.</p>:<SalaryPreview book={{...book,plan:{...book.plan,rules}}} amount={salary}/>}
 </>}
 {pay&&<>
 <strong>{pay.name} · {rs(pay.amount)}</strong><small>Due {pay.due} · {book.accounts.find(a=>a.id===pay.account)?.name}</small>
 <label>Record or match<select value={match} onChange={e=>choose(e.target.value)}>
 <option value="">Record a new expense</option>
 {matches.map(m=><option key={m.id} value={m.id}>Match {m.day} · {m.description}</option>)}</select></label>
 {match?<p>The existing transaction keeps its original category and pocket. No money will be deducted again.</p>:<>
 <label>Payment date<input name="day" type="date" max={today()} defaultValue={today()} required/></label>
 <small>{matches.length?"Matching amounts found. Check the list above to avoid a duplicate. ":""}Confirm only if you have already paid.</small></>}
 </>}
 {error&&<p role="alert">{error}</p>}
 <div className="actions">
 <button className="primary" disabled={busy||total>10000||(edit.type==="goal"&&!goalOptions.length)}>{pay?match?"Match expense":"Record expense":"Save"}</button>
 {(b||g)&&<button value="remove" formNoValidate disabled={busy}>Remove</button>}
 <button type="button" disabled={busy} onClick={close}>Cancel</button></div>
 </form></dialog>
}

