import {useState} from "react"
import {CalendarClock,Target,ChartPie,Repeat2,Plus} from "lucide-react"
import {today} from "./book"
import type {Write} from "./Access"
import {Editor,PlanEditor} from "./PlanEditor"
import {alerts,balance,groups,percent,PersonalBook,rs,spend} from "./planning"

type Props={book:PersonalBook,write:Write}
export function Notifications({book,write}:Props){
 const notices=alerts(book)
 const [error,fail]=useState("")
 const [pending,save]=useState<{key:string,hidden:boolean}>()
 async function hide(key:string,hidden:boolean){
  fail("");save({key,hidden})
  try{await write("plan/notification",{key,hidden},"PUT")}catch(e){fail((e as Error).message)}finally{save(undefined)}
 }
 return <section className="card inbox"><h2>Notifications</h2>
 <p>In-app reminders for your current month and the next seven days.</p>
 <div className="actions">{groups.map(g=><label key={g}><input type="checkbox" disabled={!!pending} checked={pending?.key===g?!pending.hidden:!book.plan.hidden.includes(g)} onChange={e=>hide(g,!e.target.checked)}/> {g}</label>)}</div>
 {error&&<p role="alert">{error}</p>}
 {!notices.length&&<p>No active reminders.</p>}
 {notices.map(n=><div className="bar notice" key={n.key}><span>{n.message}</span><button disabled={!!pending} onClick={()=>hide(n.key,true)}>Dismiss</button></div>)}
 </section>
}

export function Planning({book,write}:Props){
 const [month,select]=useState(today().slice(0,7))
 const [edit,open]=useState<Editor>()
 const {budgets,goals,rules,schedules}=book.plan
 const limits=budgets.filter(b=>b.month.slice(0,7)===month)
 const name=(id:string)=>book.pockets.items.find(p=>p.id===id)?.name
 const total=limits.reduce((v,b)=>v+BigInt(b.amount),0n)
 const spent=limits.reduce((v,b)=>v+spend(book.entries,b),0n)
 return <div className="planner">
 <div className="planBanner"><div><small>NET SPENDING IN BUDGETED CATEGORIES</small>
 <h2>{rs(spent)} <span>of {rs(total)}</span></h2></div>
 <label>Budget month<input type="month" value={month} onChange={e=>{if(e.target.value)select(e.target.value)}}/></label></div>
 <section className="card"><div className="bar"><h2><ChartPie/> Monthly budgets</h2>
 <button onClick={()=>open({type:"budget",month})}><Plus/>Set budget</button></div>
 {!limits.length&&<p>Add a category limit to compare this month’s spending with your plan.</p>}
 {limits.map(b=>{
 const used=spend(book.entries,b),left=BigInt(b.amount)-used
 return <div className="planItem" key={b.category}>
 <div className="bar"><strong>{b.category}</strong><button className="link" onClick={()=>open({type:"budget",month,b})}>Edit</button></div>
 <progress aria-label={b.category} className={left<0n?"over":""} value={percent(used,b.amount)} max={100}/>
 <div className="bar"><small>{rs(used)} of {rs(b.amount)}</small><small className={left<0n?"danger":""}>{left<0n?rs(-left)+" over":rs(left)+" left"}</small></div></div>
 })}
 </section>
 <section className="card"><div className="bar"><h2><Target/> Savings goals</h2>
 <button onClick={()=>open({type:"goal"})}><Plus/>New goal</button></div>
 {!goals.length&&<p>Give a pocket a target. Allocate or release money on Overview to update progress.</p>}
 {goals.map(goal=>{
 const amount=balance(book,goal.pocket)
 return <div className="planItem" key={goal.pocket}>
 <div className="bar"><strong>{name(goal.pocket)}</strong><button className="link" onClick={()=>open({type:"goal",goal})}>Edit</button></div>
 <progress aria-label={name(goal.pocket)} value={percent(amount,goal.target)} max={100}/>
 <div className="bar"><small>{rs(amount)} of {rs(goal.target)}</small><small>{amount>=BigInt(goal.target)?"Goal reached":percent(amount,goal.target)+"% saved"} {goal.deadline&&"· "+goal.deadline}</small></div>
 </div>})}</section>
 <section className="card"><div className="bar"><h2><Repeat2/> Salary allocation</h2>
 <button onClick={()=>open({type:"salary"})}>Set split</button></div>
 <p>Apply your split when you mark an income entry as salary.</p>
 <div className="splitPreview">{rules.map(r=><div className="bar" key={r.pocket}><span>{name(r.pocket)}</span><strong>{r.bps/100}%</strong></div>)}
 <div className="bar"><span>Unassigned</span><strong>{(10000-rules.reduce((n,r)=>n+r.bps,0))/100}%</strong></div></div></section>
 <section className="card wide"><div className="bar"><h2><CalendarClock/> Bills & subscriptions</h2>
 <button onClick={()=>open({type:"bill"})}><Plus/>New payment</button></div>
 {!schedules.length&&<p>Track recurring expenses and renewals. Each payment stays pending until you confirm or match it.</p>}
 {schedules.map(bill=><div className="bar planItem" key={bill.id}><div><strong>{bill.name} · {rs(bill.amount)}</strong>
 <small>{bill.subscription?"Subscription":"Bill"} · {bill.frequency} · {bill.status==="Paused"?"Paused":(bill.due<today()?"Overdue ":"Due ")+bill.due}</small></div>
 <div className="actions"><button onClick={()=>open({type:"bill",bill})}>Edit</button>
 {bill.status==="Active"&&<button className="primary" onClick={()=>open({type:"confirm",bill})}>Review payment</button>}</div></div>)}
 </section>
 {edit&&<PlanEditor book={book} write={write} edit={edit} close={()=>open(undefined)}/>}
 </div>
}
