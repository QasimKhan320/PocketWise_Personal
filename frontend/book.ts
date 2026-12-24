export type Account={id:string,name:string,kind:string,archived?:boolean,currency?:string}
export type Entry={destinationDay?:string|null,covered?:number,category?:string,salary?:boolean,pocket?:string|null,id:string,kind:string,day:string,description:string,amount:number,source:string|null,destination:string|null}
export type Book={accounts:Account[],entries:Entry[],statements?:{account:string,day:string,closing:string,reviewed:boolean}[],pending?:Pending[]}
export type Pending={account:string,row_id:string,day:string,debit:boolean,amount:number,description:string}
export const today=()=>new Intl.DateTimeFormat("sv-SE",{timeZone:"Asia/Karachi"}).format(new Date())
export function paisas(input:string){
 const text=input.trim()
 if(!/^\d{1,12}(\.\d{1,2})?$/.test(text)) throw Error("Use a positive PKR amount with at most two decimals.")
 const [a,b=""]=text.split(".")
 return Number(a)*100+Number(b.padEnd(2,"0"))
}
export const decimal=(v:bigint)=> (v<0n?"-":"")+(v<0n?-v:v)/100n+"."+String((v<0n?-v:v)%100n).padStart(2,"0")
export function money(v:bigint){
 const [n,p]=decimal(v).split(".")
 return n.replace(/\B(?=(\d{3})+(?!\d))/g,",")+(p==="00"?"":"."+p)
}
export function report(book:Book,scope:string,start:string,end:string){
 const selected=(id:string|null)=>!!id&&(!scope||scope===id)
 let opening=0n,income=0n,expenses=0n,transfers=0n,principal=0n,initial=0n
 let openingTransit=0n,closingTransit=0n
 const rows=[]
 for(const e of book.entries){
  const debit=selected(e.source),credit=selected(e.destination)
  if(!debit&&!credit)continue
  const amount=BigInt(e.amount),received=e.destinationDay||e.day
  if(!scope&&e.kind==="Transfer"){
   if(e.day<start&&received>=start)openingTransit+=amount
   if(e.day<=end&&received>end)closingTransit+=amount
  }
  if(debit&&e.day<start)opening-=amount
  if(credit&&received<start)opening+=amount
  const outgoing=debit&&e.day>=start&&e.day<=end
  const incoming=credit&&received>=start&&received<=end
  if(!outgoing&&!incoming)continue
  const change=(incoming?amount:0n)-(outgoing?amount:0n)
  if(e.kind==="Income")income+=change
  if(e.kind==="Expense"||e.kind==="Refund")expenses-=change
  if(e.kind==="Transfer")transfers+=change
  if(["Borrowed","Collected","Lent","Repaid"].includes(e.kind))principal+=change
  if(e.kind==="Opening")initial+=change
  const dates=!scope&&received!==e.day?e.day+" → "+received:incoming?received:e.day
  rows.push({...e,day:incoming?received:e.day,dates,change})
 }
 rows.sort((a,b)=>b.day.localeCompare(a.day))
 const closing=opening+principal+initial+income-expenses+transfers
 return {opening,openingTransit,openingOwned:opening+openingTransit,income,expenses,transfers,principal,initial,
  closing,closingTransit,closingOwned:closing+closingTransit,rows}
}
export function download(r:ReturnType<typeof report>,name:string,start:string,end:string,all=true){
 const safe=(s:string)=>/^[\s\u0000-\u001f]*[=+@-]/.test(s.normalize("NFKC"))?"'"+s:s
 const categories=new Map<string,bigint>()
 for(const e of r.rows)if(["Expense","Refund"].includes(e.kind)){
  const name=(e.category||"Uncategorized").toLowerCase()
  categories.set(name,(categories.get(name)||0n)-e.change)
 }
 const rows=[["Scope",safe(name)],["From",start||"Beginning"],["Through",end],["Currency","PKR"],
 ...Object.entries(r).filter(([k])=>k!=="rows"&&(!/(Transit|Owned)$/.test(k)||all)).map(([k,v])=>[k,decimal(v as bigint)]),
 ["Net change",decimal(r.closing-r.opening)],[],["Category","Net spending"],...[...categories].map(([n,v])=>[safe(n),decimal(v)]),[],["Date","Description","Type","Category","Amount","Net change"],...r.rows.map(e=>[e.dates,safe(e.description),e.kind,safe(e.category||""),decimal(BigInt(e.amount)),decimal(e.change)])]
 const csv=rows.map(row=>row.map(x=>'"'+x.replaceAll('"','""')+'"').join(",")).join("\r\n")
 const link=document.createElement("a")
 link.href=URL.createObjectURL(new Blob(["\uFEFF"+csv],{type:"text/csv;charset=utf-8"}))
 link.download="PocketWise-"+end+".csv";link.click()
 setTimeout(()=>URL.revokeObjectURL(link.href),1000)
}
