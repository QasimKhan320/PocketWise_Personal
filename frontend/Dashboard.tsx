import {flushSync} from "react-dom"
import {categoriesOf} from "./finance"
import {useEffect,useState,useMemo,ReactNode}  from "react"
import {Wallet,ArrowDownLeft,ArrowUpRight,ArrowRightLeft,Landmark,Layers,Download,Printer,Moon,Sun,Pencil} from "lucide-react"
import {Book,Entry,report,today,money,download} from "./book"

export function Dashboard({book,archive,actions,demo=false,pockets,exit,planning,notifications,count,sections,install,correct}:{archive?:(id:string)=>void,correct?:(entry:Entry)=>void,sections?:Record<string,ReactNode>,install?:ReactNode,planning?:ReactNode,notifications?:ReactNode,count?:number,book:Book,actions:ReactNode|((scope:string)=>ReactNode),demo?:boolean,pockets?:ReactNode,exit?:()=>void}){
 const [tab,show]=useState("Overview")
 const [scope,select]=useState(""),[start,from]=useState(""),[end,to]=useState(today),[dark,toggle]=useState(false)
 const name=book.accounts.find(a=>a.id===scope)?.name||"All accounts"
 const [limit,more]=useState(60),[printing,print]=useState(false)
 const [filter,focus]=useState("")
 useEffect(()=>{
  const before=()=>flushSync(()=>print(true)),after=()=>print(false)
  window.addEventListener("beforeprint",before)
  window.addEventListener("afterprint",after)
  return ()=>{window.removeEventListener("beforeprint",before);window.removeEventListener("afterprint",after)}
 },[])
 const result=useMemo(()=>report(book,scope,start,end),[book,scope,start,end])
 const activity=useMemo(()=>report(book,scope,"",today()),[book,scope])
 const monthStart=today().slice(0,7)+"-01"
 const month=useMemo(()=>report(book,scope,monthStart,today()),[book,scope,monthStart])
 const cash=month.income-month.expenses
 const last=book.statements?.find(s=>s.reviewed&&(!scope||s.account===scope))
 const pending=book.pending?.filter(p=>(!scope||p.account===scope)&&p.day<=end)??[]
 const balances=useMemo(()=>{
  const sums=new Map<string,bigint>()
  for(const e of book.entries){
   if(e.source&&e.day<=end)sums.set(e.source,(sums.get(e.source)||0n)-BigInt(e.amount))
   if(e.destination&&(e.destinationDay||e.day)<=end)sums.set(e.destination,(sums.get(e.destination)||0n)+BigInt(e.amount))
  }
  return sums
 },[book,end])
 const current=book.accounts.find(a=>a.id===scope)
 const breakdown=categoriesOf(result.rows)
 const filtered=result.rows.filter(e=>!filter||[e.description,e.kind,e.category].join(" ").toLowerCase().includes(filter.toLowerCase()))
 const visible=printing?result.rows:filtered.slice(0,limit)
 const {closing,income,expenses,transfers,rows}=result
 return <div className={dark?"shell night":"shell"}>
 <header><div className="wrap bar"><span className="brand"><Layers size={26}/> PocketWise</span>
 <span className="tag">{demo?"Simulator · Fictional data":"Personal · Local"}</span>
 {install}{exit&&<button onClick={exit}>Sign out</button>}<button aria-label="Switch theme" onClick={()=>toggle(!dark)}>{dark?<Sun/>:<Moon/>}</button></div></header>
 <main className="wrap">
 {planning&&<nav className="planNav">{["Overview","Planning",...Object.keys(sections||{}),"Notifications"].map(t=><button key={t} aria-pressed={tab===t} onClick={()=>show(t)}>{t}{t==="Notifications"&&!!count&&<b>{count}</b>}</button>)}</nav>}
 <section className="bar heading"><div><small>YOUR MONEY</small><h1>{tab}</h1></div>
 <div className="actions">{typeof actions==="function"?actions(tab==="Overview"?scope:""):actions}</div></section>
 {sections?.[tab]??(tab==="Planning"?planning:tab==="Notifications"?notifications:<div className="grid-main">
 <aside><h2>Accounts</h2>
 {[{id:"",name:"All accounts",kind:"All",archived:false},...book.accounts].map(a=>{
 const Icon=a.id===""?Layers:a.kind==="Bank"?Landmark:Wallet
 return <button key={a.id} aria-pressed={a.id===scope} onClick={()=>{select(a.id);focus("")}}><Icon/><span>{a.name}{a.archived?" · Archived":""}<strong>Rs. {money(a.id?balances.get(a.id)||0n:report(book,"","",end).closing)}</strong></span></button>})}
 <p>{demo?"Synthetic activity only. Reload or reset to start over.":"Balances reflect recorded activity only. No live bank connection."}</p></aside>
 <article>
 <div className="hero"><div className="rings"/><div className="hero-text"><span>{name} · Recorded balance</span>
 <h2><em>PKR</em> {money(closing)}</h2><span>As of {end}</span></div>
 <div className="stats">{[["Income",income],["Expenses",expenses],["Net transfers",transfers]].map(([label,v])=><div key={String(label)}>{String(label)}<strong>{money(v as bigint)}</strong></div>)}</div></div>
 <section className="card currentPosition">
 <div className="bar"><h2>This month · {name}</h2><button onClick={()=>{from(monthStart);to(today());focus("")}}>Show month</button></div>
 <p>Net cash flow <b>Rs. {money(cash)}</b> · {month.income?String(Number(cash*1000n/month.income)/10)+"% savings rate":"Savings rate unavailable without income"}</p>
 <small>Income less net spending, divided by income for the savings rate. Transfers are excluded.</small>
 <p>Last activity {activity.rows[0]?.day||"—"} · Last verified close {last?.day||"—"}</p>
 {archive&&current&&!current.archived&&activity.closing===0n&&<button onClick={()=>archive(scope)}>Archive empty account</button>}
 </section>
 {pockets}<div className="card"><div className="bar"><h2>Activity</h2><div className="actions">
 <button onClick={()=>download(result,name,start,end,!scope)}><Download/>CSV</button>
 <button onClick={()=>{flushSync(()=>print(true));window.print();print(false)}}><Printer/>Print / PDF</button></div></div>
 <div className="dates"><label>From<input type="date" max={end} value={start} onChange={e=>{if(e.target.value<=end)from(e.target.value)}}/></label>
 <label>Through<input type="date" min={start} max={today()} value={end} onChange={e=>{if(e.target.value&&e.target.value>=start&&e.target.value<=today())to(e.target.value)}}/></label></div>
 <p>{name} · PKR · {start||"Beginning"} through {end}</p>
 {!!pending.length&&<p role="alert">{pending.length} unresolved transfer observations excluded. Check Reconcile before relying on this balance.</p>}
 {!scope&&<table className="positions"><thead><tr><th>PKR</th><th>Opening</th><th>Closing</th></tr></thead>
 <tbody>{[["Settled",result.opening,closing],["In transit",result.openingTransit,result.closingTransit],["Total owned",result.openingOwned,result.closingOwned]].map(([k,a,b])=><tr key={String(k)}><th>{String(k)}</th><td>{money(a as bigint)}</td><td>{money(b as bigint)}</td></tr>)}</tbody></table>}
 <p>Opening Rs. {money(result.opening)} · New account balances Rs. {money(result.initial)} · Net principal Rs. {money(result.principal)} · Balance change Rs. {money(result.closing-result.opening)}</p>
 {!rows.length&&<p>{book.accounts.length?"No activity in this period.":"Add an account to start recording activity."}</p>}
 {!!breakdown.length&&<div className="breakdown"><strong>Net spending</strong>{breakdown.map(([key,n])=><div className="bar" key={key}><span>{key}</span><b>Rs. {money(n)}</b></div>)}</div>}
 {rows.length>0&&<label className="screenOnly">Find activity by name, type or category<input type="search" value={filter} onChange={e=>focus(e.target.value)}/><small>Search narrows this list. Reports include the full account and period.</small></label>}
 {visible.map(e=>{const Icon=e.kind==="Expense"?ArrowUpRight:e.kind==="Transfer"?ArrowRightLeft:ArrowDownLeft
 return <div className="row" key={e.id}><Icon/><div>{e.description}<small>{e.dates} · {e.salary?"Salary":e.kind}{(e.kind==="Expense"||e.kind==="Refund")&&e.category?" · "+e.category:""}</small>{e.pocket&&e.amount>(e.covered||0)&&<small className="screenOnly">Uncovered Rs. {money(BigInt(e.amount-(e.covered||0)))}</small>}</div>
 <b>{e.change>0n?"+":""}{money(e.change===0n?BigInt(e.amount):e.change)}{e.change===0n&&<small>Internal</small>}</b>
 {correct && ["Expense","Income","Transfer","Refund"].includes(e.kind) && <button type="button" aria-label={"Correct "+e.kind.toLowerCase()+" "+e.description} onClick={()=>correct(book.entries.find(item=>item.id===e.id)!)}>
  <Pencil size={16}/>
 </button>}
 </div>})}
 {visible.length<filtered.length&&<button onClick={()=>more(limit+100)}>Show more activity</button>}
 </div></article></div>)}
 </main></div>
}
