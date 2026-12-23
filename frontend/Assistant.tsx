import {useState} from "react"
import {Sparkles} from "lucide-react"
import {today,Entry} from "./book"
import {PersonalBook,rs} from "./planning"
import {monthly,offset,categoriesOf,health,exposure} from "./finance"

// A small in-memory nearest-neighbour classifier. Inverse document frequency
// reduces the contribution of words common to multiple training examples.
const tokens=(text:string)=>Array.from(new Set(text.toLowerCase().match(/[\p{L}]+/gu)||[]))
 .filter(t=>t.length>1&&!["what","which","how","do","did","my","much","is","the","are","to","in","this","last","month","me","have","for","on","of","and"].includes(t))
export function classify(text:string,examples:string[][]){
 const docs=examples.map(([label,line])=>({label,words:tokens(line)}))
 const freq=new Map<string,number>()
 for(const d of docs)for(const w of d.words)freq.set(w,(freq.get(w)||0)+1)
 const weight=(w:string)=>(1+Math.log((docs.length+1)/(1+(freq.get(w)||0))))**2
 const q=tokens(text).filter(t=>freq.has(t))
 const norm=(words:string[])=>Math.sqrt(words.reduce((a,w)=>a+weight(w),0))
 const length=norm(q)
 let best="",score=0.2
 if(!length)return ""
 for(const d of docs){
  const similarity=d.words.filter(t=>q.includes(t)).reduce((v,t)=>v+weight(t),0)/(length*norm(d.words)||1)
  if(similarity>score){score=similarity;best=d.label}
 }
 return best
}
const examples=[
 ["Groceries","supermarket grocery groceries mart milk fruit vegetables"],
 ["Transport","petrol fuel careem indrive uber bus train ride"],
 ["Subscriptions","netflix spotify subscription streaming"],
 ["Dining","coffee foodpanda restaurant cafe takeaway lunch dinner"],
 ["Rent","rent landlord apartment"],["Health","pharmacy doctor hospital medicine"],
 ["Bills","electricity gas internet broadband utilities bill"],
 ["Education","tuition school books college university"]]
export function suggest(description:string,entries:Entry[]){
 const prior=entries.filter(e=>e.kind==="Expense"&&e.category&&e.category!=="Uncategorized")
 .slice(0,500).map(e=>[e.category!,e.description])
 return classify(description,[...prior,...examples])
}

const intents=[
 ["expenses","spending spend spent expenses purchases cost total"],
 ["income","earn earned salary income received pay"],
 ["savings","save saved saving savings rate surplus"],
 ["debt","owe borrowed debt debts repay liabilities"],
 ["loans","owed lent collect lending receivables"],
 ["balance","account balance cash assets money available"],
 ["category","largest expense biggest category top categories most where"],
 ["trend","compare spending trend changed increase decreased comparison"],
 ["budget","budget budgets over limit limits exceeded"],
 ["health","score financial health habits"],
 ["free","unassigned free pockets allocated remaining"],
 ["due","bills upcoming subscriptions due reminders"]
]
export function answer(book:PersonalBook,question:string){
 const now=today().slice(0,7)
 const when=question.match(/\b(19\d\d|20\d\d)-(0[1-9]|1[012])\b/)?.[0]||(/last month/i.test(question)?offset(now,-1):now)
 const m=monthly(book,"",when)
 const prev=monthly(book,"",offset(when,-1))
 const intent=classify(question,intents)
 const normalized=question.toLowerCase()
 const named=Array.from(new Set([...examples.map(([label])=>label),...book.entries.filter(e=>e.kind==="Expense").map(e=>e.category||"Uncategorized")]))
  .sort((a,b)=>b.length-a.length).find(label=>label.length>=3&&normalized.includes(label.toLowerCase()))
 if(named&&/spent|spend|cost|paid|expense|compare|trend/i.test(question)){
  const amount=(entries:Entry[])=>categoriesOf(entries).find(([label])=>label===named.toLowerCase())?.[1]??0n
  const thisPeriod=amount(m.rows),baseline=amount(prev.rows)
  return {text:when+(when===now?" to date":"")+" · All accounts · Net "+named+" spending was "+rs(thisPeriod)+". "+
     (prev.rows.length?"The previous calendar month totaled "+rs(baseline)+".":"No activity recorded for the previous month."),source:"Analytics"}
 }
 const h=health(book)
 const biggest=categoriesOf(m.rows).filter(([,n])=>n>0n)[0]
 const due=book.plan.schedules.filter(s=>s.status==="Active")[0]
 const source=intent==="debt"||intent==="loans"?"Udhaar":intent==="due"||intent==="budget"?"Planning":"Analytics"
 const delta=m.expenses-prev.expenses
 const replies:Record<string,string>={
  expenses:"Net spending was "+rs(m.expenses)+" after refunds.",
  income:"Recorded income was "+rs(m.income)+". Borrowed principal is excluded.",
  savings:"Income less spending was "+rs(m.income-m.expenses)+". "+(m.income?"Savings rate · "+Number((m.income-m.expenses)*1000n/m.income)/10+"%.":"No income recorded, so there’s no savings rate."),
  debt:"You owe "+rs(exposure(book,"Borrowed"))+" in outstanding principal.",
  loans:"You’re owed "+rs(exposure(book,"Lent"))+" in outstanding principal.",
  balance:"Your recorded closing balance was "+rs(m.closing)+", including cash and wallets.",
  category:biggest?"The largest net category was "+biggest[0]+" at "+rs(biggest[1])+".":"No positive spending category is recorded.",
  trend:!prev.rows.length||!m.rows.length?"Both months need recorded activity for a comparison.":"Net spending "+(delta===0n?"was unchanged":delta>0n?"rose by "+rs(delta):"fell by "+rs(-delta))+" compared with "+offset(when,-1)+".",
  budget:h.over.length?"Over budget · "+h.over.map(b=>b.category).join(", ")+".":"No recorded budget overruns.",
  health:h.score===null?"There isn’t enough data to calculate a score.":"Your current health score is "+h.score+"/100. Expand the breakdown in Analytics to inspect each factor.",
  free:"Your unassigned balance is "+rs(book.pockets.unassigned)+".",
  due:due?due.name+" is next on the schedule for "+due.due+" at "+rs(due.amount)+".":"There are no active scheduled bills."
 }
 const dated=["expenses","income","savings","category","trend","balance"].includes(intent)
 if(!intent||/\b(delete|pay now|transfer|send|change|invest|buy|sell)\b/i.test(question))
  return {text:"I can answer questions about your records. Try a prompt below. I can’t move money or offer investment advice.",source:""}
 return {text:(dated?when+(when===now?" to date":""):"Current")+" · All accounts · "+replies[intent],source}
}
export function Assistant({book,enabled,toggle,go}:{book:PersonalBook,enabled:boolean,toggle:(b:boolean)=>void,go:(tab:string)=>void}){
 const [query,type]=useState(""),[history,set]=useState<string[]>([])
 function ask(q:string){if(q.trim()){set([q.trim(),...history].slice(0,8));type("")}}
 return <section className="card assistant"><div className="bar"><h2><Sparkles/> PocketWise assistant</h2>
 <button onClick={()=>{set([]);toggle(!enabled)}}>{enabled?"Turn off":"Enable locally"}</button></div>
 <p>Optional, on-device text classification. Questions stay in this tab. The assistant uses recorded totals across all accounts, and suggests categories when you enter expenses. It cannot post transactions.</p>
 {enabled&&<>
 <form onSubmit={e=>{e.preventDefault();ask(query)}}><label>Ask about your records<input value={query} required maxLength={180} placeholder="How much did I spend last month?" onChange={e=>type(e.target.value)}/></label>
 <button className="primary">Ask</button></form>
 <small>Try a question below, or add a month such as 2026-04. Check the interpreted topic and period before using an answer.</small>
 <div className="actions">{["Compare my spending","How much did I spend on groceries?","Biggest category?","How much did I save?","What do I owe?","Upcoming bills","Health score"].map(q=><button key={q} onClick={()=>ask(q)}>{q}</button>)}</div>
 <div aria-live="polite">{history.map((q,i)=>{const result=answer(book,q)
 return <div key={i} className="planItem"><strong>{q}</strong><p>{result.text}</p>{result.source&&<button className="link" onClick={()=>go(result.source)}>Inspect {result.source} →</button>}</div>})}</div>
 </>}
 </section>
}
