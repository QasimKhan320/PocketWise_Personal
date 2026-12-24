import {useState} from "react"
import {ArrowDownRight,ArrowUpRight,ChartNoAxesCombined,Scale} from "lucide-react"
import {download,today,money} from "./book"
import {PersonalBook,rs,balance} from "./planning"
import {health,exposure,offset,monthly,monthRange,categoriesOf} from "./finance"

export function Analytics({book}:{book:PersonalBook}){
 const current=today().slice(0,7)
 const [month,select]=useState(current),[account,scope]=useState(""),[filter,focus]=useState("")
 const result=monthly(book,account,month)
 const prior=monthly(book,account,offset(month,-1))
 const score=health(book)
 const name=book.accounts.find(a=>a.id===account)?.name||"All accounts"
 const months=Array.from({length:6},(_,i)=>offset(month,i-5))
 const series=months.map(m=>monthly(book,account,m))
 const biggest=Math.max(1,...series.flatMap(r=>[Number(r.income),Math.abs(Number(r.expenses))]))
 const categories=categoriesOf(result.rows)
 const rows=result.rows.filter(e=>!filter||(["Refund","Expense"].includes(e.kind)&&e.category?.toLowerCase()===filter))
 const debt=exposure(book,"Borrowed"),owed=exposure(book,"Lent")
 const fresh=book.accounts.filter(a=>!book.statements.some(s=>s.account===a.id&&s.reviewed))
 const delta=result.expenses-prior.expenses
 return <div className="planner insights">
 <section className="card wide pulse">
 <div className="healthRow"><div className="dial" style={{background:"conic-gradient(#72d6aa "+(score.score||0)+"%,#ffffff30 0)"}}>
 <b>{score.score??"—"}<small>out of 100</small></b></div>
 <div><h2>Financial health · {current}</h2>
 <p>{score.score===null?"Record monthly income, an expense and a plan to see a score.":"A snapshot of your recorded habits across all accounts. This is not a credit score."}</p>
 <span>{score.rate===null?"Savings rate unavailable":score.rate+"% savings rate"}{book.plan.budgets.length>0&&" · "+score.over.length+" budgets over limit"}</span>
 </div></div>
 <details><summary>How this score works</summary>
 <p>Each factor earns a share of its points. Missing factors are excluded and available weights scale to 100. The 20% savings target is a product default. Partial months and missing records can distort this estimate.</p>
 {score.parts.map(p=><p key={p.label}>{p.label} · {p.ratio===null?"No data":(p.weight*p.ratio).toFixed(1)+" / "+p.weight} · {p.detail}</p>)}</details>
 </section>
 <section className="card wide"><div className="bar"><h2><Scale/> Current position</h2><strong>{rs(score.now.closingOwned+owed-debt)} net</strong></div>
 <div className="facts">{[["Cash & accounts",score.now.closing],["Owed to me",owed],["I owe",debt],["Unassigned",book.pockets.unassigned]].map(([key,v])=><div key={String(key)}><small>{String(key)}</small><strong>{rs(v)}</strong></div>)}</div>
 <p>{fresh.length} accounts without a verified statement · {book.statements.filter(s=>!s.reviewed).length} reviews reopened</p>
 {!!book.plan.goals.length&&<details><summary>Goal progress</summary>{book.plan.goals.map(g=><p key={g.pocket}>{book.pockets.items.find(p=>p.id===g.pocket)?.name} · {rs(balance(book,g.pocket))} of {rs(g.target)}</p>)}</details>}
 </section>
 <section className="card wide">
 <div className="bar"><h2><ChartNoAxesCombined/> Cash flow</h2>
 <div className="actions"><label>Account<select value={account} onChange={e=>{scope(e.target.value);focus("")}}><option value="">All accounts</option>{book.accounts.map(a=><option key={a.id} value={a.id}>{a.name}</option>)}</select></label>
 <label>Month<input type="month" value={month} min="1901-01" max={current} onChange={e=>{if(e.target.validity.valid&&e.target.value){select(e.target.value);focus("")}}}/></label></div></div>
 <div className="facts"><div><small>Income</small><strong>{rs(result.income)}</strong></div><div><small>Net spending</small><strong>{rs(result.expenses)}</strong></div>
 <div><small>Income less spending</small><strong>{rs(result.income-result.expenses)}</strong></div>
 <div><small>Change in balance</small><strong>{rs(result.closing-result.opening)}</strong></div></div>
 <p>{result.rows.length===0?"No activity for this month.":prior.rows.length?"Net spending "+(delta<0n?"fell by "+rs(-delta):delta===0n?"was unchanged":"rose by "+rs(delta))+" compared with the previous month.":"No previous month to compare."} {month===current?"Current month is partial.":""}</p>
 <div className="trend">{series.map((r,i)=><button key={months[i]} aria-label={months[i]+" income "+money(r.income)+" spending "+money(r.expenses)} title={"Income "+rs(r.income)+" · Spending "+rs(r.expenses)} onClick={()=>{select(months[i]);focus("")}}>
 <span><i style={{height:(Number(r.income)*100/biggest)+"%"}}/><i style={{height:(Math.max(0,Number(r.expenses))*100/biggest)+"%"}}/></span>
 {months[i].slice(5)}/{months[i].slice(2,4)}</button>)}</div>
 <div className="legend"><span>Income</span><span>Net spending</span></div>
 <small>Choose a month to inspect it. Net refunds appear as zero on the chart.</small>
 </section>
 <section className="card"><h2>Spending by category</h2>
 {!categories.length&&<p>No expenses or refunds in this selection.</p>}
 {categories.map(([key,n])=><button className="categoryItem" key={key} aria-pressed={filter===key} onClick={()=>focus(filter===key?"":key)}><span>{key}</span><b>{rs(n)}</b></button>)}
 <p>Opening settled {rs(result.opening)} · Closing settled {rs(result.closing)} · Transfers {rs(result.transfers)}</p>
 {!account&&<p>In transit {rs(result.openingTransit)} → {rs(result.closingTransit)} · Total owned {rs(result.openingOwned)} → {rs(result.closingOwned)}</p>}
 <p>Choose a category to filter the records. Exports cover the selected account and month.</p>
 <button onClick={()=>download(result,name,month+"-01",monthRange(month)[1],!account)}>Export month CSV</button></section>
 <section className="card"><div className="bar"><h2>{filter||"Source records"}</h2>{filter&&<button onClick={()=>focus("")}>Clear</button>}</div>
 {rows.map(r=><div className="row" key={r.id}>{r.change<0n?<ArrowDownRight/>:<ArrowUpRight/>}<div>{r.description}<small>{r.dates} · {r.kind}</small></div><b>{r.change===0n?<>{rs(r.amount)}<small>Internal · no net change</small></>:rs(r.change)}</b></div>)}</section>
 </div>
}
