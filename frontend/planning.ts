import type {Debt} from "./Udhaar"
import {Book,Entry,money,today} from "./book"
import {Pool} from "./SmartPockets"

export type Budget={month:string,category:string,amount:number}
export type Goal={pocket:string,target:number,deadline:string|null}
export type Rule={pocket:string,bps:number}
export type Bill={id:string,name:string,amount:number,category:string,due:string,frequency:string,
 account:string,pocket:string|null,status:string,revision:number,subscription:boolean}
export type Plan={budgets:Budget[],goals:Goal[],rules:Rule[],schedules:Bill[],
 paid:{schedule:string,due:string,journal:string}[],hidden:string[]}
export type Correction = {day:string,destinationDay?:string,destination:string|null,original:string,reversal:string,replacement:string,amount:number,description:string,category:string,source:string|null}
export type PersonalBook=Book & {pending:import("./book").Pending[],corrections:Correction[],pockets:Pool,plan:Plan,debts:Debt[],payments:{id:string,debt:string}[],statements:{account:string,day:string,closing:string,reviewed:boolean}[],links:{account:string,row_id:string,journal:string}[]}
export const categories=["Groceries","Rent","Transport","Bills","Subscriptions","Health","Education","Shopping","Dining","Other","Uncategorized"]
export function categoryList(book:PersonalBook){
 return Array.from(new Set([...categories,...book.plan.budgets.map(b=>b.category),
 ...book.entries.map(e=>e.category||"Uncategorized"),...book.plan.schedules.map(s=>s.category)]))
}
export const rs=(n:bigint|number|string)=>"Rs. "+money(BigInt(n))
export const portion=(amount:number,bps:number)=>BigInt(amount)*BigInt(bps)/10000n
export const percent=(v:bigint,target:number)=>Math.max(0,Math.min(100,Number(v*100n/BigInt(target))))
export const balance=(book:PersonalBook,id:string)=>BigInt(book.pockets.items.find(p=>p.id===id)?.balance??0)
export function spend(entries:Entry[],b:Budget) {
 return entries.reduce((sum,e)=>e.day.slice(0,7)===b.month.slice(0,7)&&
 (e.category||"Uncategorized").toLowerCase()===b.category.toLowerCase()
 ?sum+(e.kind==="Expense"?BigInt(e.amount):e.kind==="Refund"?-BigInt(e.amount):0n):sum,0n)
}
export const groups=["Budgets","Goals","Payments","Udhaar"] as const
export function alerts(book:PersonalBook,day=today()){
 const list:{key:string,message:string}[]=[]
 const add=(group:string,key:string,message:string)=>{
  if(!book.plan.hidden.includes(group)&&!book.plan.hidden.includes(key))list.push({key,message})
 }
 for(const b of book.plan.budgets.filter(x=>x.month.slice(0,7)===day.slice(0,7))){
  const v=spend(book.entries,b)
  const status=v>BigInt(b.amount)?"over":v===BigInt(b.amount)?"at":v*5n>=BigInt(b.amount)*4n?"near":""
  if(status)add("Budgets",JSON.stringify(["budget",b.month,b.category,status]),b.category+" is "+status+" its monthly limit.")
 }
 const soon=(date:string)=>Date.parse(date)-Date.parse(day)<=7*86400000
 for(const g of book.plan.goals){
  const name=book.pockets.items.find(p=>p.id===g.pocket)?.name
  const state=balance(book,g.pocket)>=BigInt(g.target)?"reached":g.deadline&&soon(g.deadline)?g.deadline<day?"overdue":"due soon":""
  if(state)add("Goals",["goal",g.pocket,g.target,g.deadline,state].join(":"),name+" goal · "+state)
 }
 for(const b of book.plan.schedules)if(b.status==="Active"&&soon(b.due)){
  const state=b.due<day?"overdue":b.due===day?"due today":"due soon"
  add("Payments",["bill",b.id,b.due,state].join(":"),b.name+" · "+state+" ("+b.due+")")
 }
 for(const d of book.debts)if(d.outstanding&&d.due&&soon(d.due)){
  const status=d.due<day?"overdue":d.due===day?"due today":"due soon"
  add("Udhaar",["loan",d.id,d.due,status].join(":"),(d.kind==="Lent"?"Collection from ":"Payment to ")+d.alias+" · "+status+" ("+d.due+")")
 }
 return list
}
