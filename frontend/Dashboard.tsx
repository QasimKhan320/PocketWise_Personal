import {useState,ReactNode} from "react"
import {Wallet,ArrowDownLeft,ArrowUpRight,ArrowRightLeft,Landmark,Layers,Download,Printer,Moon,Sun,Pencil} from "lucide-react"
import {Book,Entry,report,today,money,download} from "./book"

export function Dashboard({book,actions,demo=false,pockets,exit,planning,notifications,count,sections,install,correct}:{correct?:(entry:Entry)=>void,sections?:Record<string,ReactNode>,install?:ReactNode,planning?:ReactNode,notifications?:ReactNode,count?:number,book:Book,actions:ReactNode,demo?:boolean,pockets?:ReactNode,exit?:()=>void}){
 const [tab,show]=useState("Overview")
 const [scope,select]=useState(""),[start,from]=useState(""),[end,to]=useState(today),[dark,toggle]=useState(false)
 const name=book.accounts.find(a=>a.id===scope)?.name||"All accounts"
 const result=report(book,scope,start,end)
 const {closing,income,expenses,transfers,rows}=result
 return <div className={dark?"shell night":"shell"}>
 <header><div className="wrap bar"><span className="brand"><Layers size={26}/> PocketWise</span>
 <span className="tag">{demo?"Simulator · Fictional data":"Personal · Local"}</span>
 {install}{exit&&<button onClick={exit}>Sign out</button>}<button aria-label="Switch theme" onClick={()=>toggle(!dark)}>{dark?<Sun/>:<Moon/>}</button></div></header>
 <main className="wrap">
 {planning&&<nav className="planNav">{["Overview","Planning",...Object.keys(sections||{}),"Notifications"].map(t=><button key={t} aria-pressed={tab===t} onClick={()=>show(t)}>{t}{t==="Notifications"&&!!count&&<b>{count}</b>}</button>)}</nav>}
 <section className="bar heading"><div><small>YOUR MONEY</small><h1>{tab}</h1></div>
 <div className="actions">{actions}</div></section>
 {sections?.[tab]??(tab==="Planning"?planning:tab==="Notifications"?notifications:<div className="grid-main">
 <aside><h2>Accounts</h2>
 {[{id:"",name:"All accounts",kind:"All"},...book.accounts].map(a=>{
 const Icon=a.id===""?Layers:a.kind==="Bank"?Landmark:Wallet
 return <button key={a.id} aria-pressed={a.id===scope} onClick={()=>select(a.id)}><Icon/><span>{a.name}<strong>Rs. {money(report(book,a.id,"",end).closing)}</strong></span></button>})}
 <p>{demo?"Synthetic activity only. Reload or reset to start over.":"Balances reflect recorded activity only. No live bank connection."}</p></aside>
 <article>
 <div className="hero"><div className="rings"/><div className="hero-text"><span>{name} · Recorded balance</span>
 <h2><em>PKR</em> {money(closing)}</h2><span>As of {end}</span></div>
 <div className="stats">{[["Income",income],["Expenses",expenses],["Net transfers",transfers]].map(([label,v])=><div key={String(label)}>{String(label)}<strong>{money(v as bigint)}</strong></div>)}</div></div>
 {pockets}<div className="card"><div className="bar"><h2>Activity</h2><div className="actions">
 <button onClick={()=>download(result,name,start,end)}><Download/>CSV</button>
 <button onClick={()=>window.print()}><Printer/>Print / PDF</button></div></div>
 <div className="dates"><label>From<input type="date" max={end} value={start} onChange={e=>{if(e.target.value<=end)from(e.target.value)}}/></label>
 <label>Through<input type="date" min={start} max={today()} value={end} onChange={e=>{if(e.target.value&&e.target.value>=start&&e.target.value<=today())to(e.target.value)}}/></label></div>
 <p>Opening Rs. {money(result.opening)} · New account balances Rs. {money(result.initial)} · Net principal Rs. {money(result.principal)} · Balance change Rs. {money(result.closing-result.opening)}</p>
 {!rows.length&&<p>{book.accounts.length?"No activity in this period.":"Add an account to start recording activity."}</p>}
 {rows.map(e=>{const Icon=e.kind==="Expense"?ArrowUpRight:e.kind==="Transfer"?ArrowRightLeft:ArrowDownLeft
 return <div className="row" key={e.id}><Icon/><div>{e.description}<small>{e.day} · {e.salary?"Salary":e.kind}{(e.kind==="Expense"||e.kind==="Refund")&&e.category?" · "+e.category:""}</small></div>
 <b>{e.change>0n?"+":""}{money(e.change===0n?BigInt(e.amount):e.change)}{e.change===0n&&<small>Internal</small>}</b>
 {correct && e.kind==="Expense" && <button type="button" aria-label={"Correct expense "+e.description} onClick={()=>correct(e)}>
  <Pencil size={16}/>
 </button>}
 </div>})}
 </div></article></div>)}
 </main></div>
}
