import {Book,Entry,report,today} from "./book"
import {PersonalBook,spend} from "./planning"

export function monthRange(month:string) {
 const [y,m]=month.split("-").map(Number)
 const end=new Date(Date.UTC(y,m,0)).toISOString().slice(0,10)
 return [month+"-01",end>today()?today():end] as const
}
export function offset(month:string,by:number){
 const [y,m]=month.split("-").map(Number)
 return new Date(Date.UTC(y,m-1+by,1)).toISOString().slice(0,7)
}
export function monthly(book:Book,account:string,month:string){
 return report(book,account,...monthRange(month))
}
export function categoriesOf(rows:Entry[]){
 const groups=new Map<string,bigint>()
 for(const e of rows){
  if(!["Expense","Refund"].includes(e.kind))continue
  const name=(e.category||"Uncategorized").toLowerCase()
  groups.set(name,(groups.get(name)||0n)+(e.kind==="Expense"?1n:-1n)*BigInt(e.amount))
 }
 return [...groups].sort((a,b)=>Number(b[1]-a[1]))
}
export function exposure(book:PersonalBook,kind:string){
 return book.debts.filter(d=>d.kind===kind).reduce((n,d)=>n+BigInt(d.outstanding),0n)
}
export function health(book:PersonalBook){
 const month=today().slice(0,7)
 const now=monthly(book,"",month)
 const rate=now.income?Number((now.income-now.expenses)*1000n/now.income)/10:null
 const budgets=book.plan.budgets.filter(b=>b.month.startsWith(month))
 const over=budgets.filter(b=>spend(book.entries,b)>BigInt(b.amount))
 const late=book.debts.filter(d=>d.kind==="Borrowed"&&d.outstanding&&d.due&&d.due<today())
 const missed=book.plan.schedules.filter(s=>s.status==="Active"&&s.due<today())
 const parts=[
  {label:"Monthly savings",weight:40,ratio:rate===null?null:Math.min(1,Math.max(0,rate/20)),detail:rate===null?"No recorded income":rate+"% saved · full points at 20%"},
  {label:"Budget adherence",weight:25,ratio:budgets.length?1-over.length/budgets.length:null,detail:budgets.length?over.length+" of "+budgets.length+" over budget":"No monthly limits"},
  {label:"Pocket coverage",weight:15,ratio:book.pockets.items.length?Number(BigInt(book.pockets.unassigned)>=0n):null,detail:book.pockets.items.length?"Full points if unassigned is nonnegative":"No pockets"},
  {label:"On-time payments",weight:20,ratio:book.plan.schedules.some(s=>s.status==="Active")||book.debts.some(d=>d.kind==="Borrowed"&&d.due&&d.outstanding)?Number(!late.length&&!missed.length):null,detail:(late.length+missed.length)+" overdue bills or debts"}
 ]
 const available=parts.reduce((n,p)=>n+(p.ratio===null?0:p.weight),0)
 const points=parts.reduce((n,p)=>n+(p.ratio??0)*p.weight,0)
 const score=rate===null||!now.rows.some(e=>e.kind==="Expense")||available===40?null:Math.round(100*points/available)
 return {now,rate,score,parts,over}
}
