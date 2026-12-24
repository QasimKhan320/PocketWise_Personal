import {decimal,paisas,today} from "./book"

export type Field="date"|"description"|"credit"|"debit"|"amount"|"balance"
export type Columns=Partial<Record<Field,number>>
export type Mapping={headers:string[],row:number,columns:Columns}
export class MappingNeeded extends Error {
 constructor(readonly mapping:Mapping){
  super("Choose the matching columns, then review again.")
 }
}
export function mapped(headers:string[],index:number,mapping?:Mapping){
 const c=mapping?.columns??detect(headers)
 const fields=Object.values(c).filter(v=>v!=null)
 if(mapping&&mapping.headers.map(clean).join("|")!==headers.map(clean).join("|"))
  throw Error("The column headings changed between pages. Review the spreadsheet export instead.")
 if(!complete(c)||new Set(fields).size!==fields.length)
  throw new MappingNeeded({headers,row:index,columns:c})
 return c
}
export type Line={day:string,description:string,signed:string,balance?:bigint,page?:number}
export type Statement={lines:Line[],format:string,opening?:bigint,closing?:bigint,checks?:number,ocr?:boolean,sequence?:"forward"|"reverse"|"ambiguous"}

export function clean(value:unknown){
 return String(value??"").normalize("NFKC").replace(/[\u200b-\u200f\ufeff]/g,"").replace(/\s+/g," ").trim()
}
export function field(value:unknown):Field|undefined{
 const k=clean(value).toLowerCase().replace(/\b(pkr|rs)\b/g,"").replace(/[^a-z]/g,"")
 if(/^(booking|transaction|txn|posting|value|trans)?date(andtime|time)?$/.test(k))return "date"
 if(/^(transaction|txn|payment|trans)?(details?|description|narration|particulars|remarks|memo|merchant|purpose)$/.test(k))return "description"
 if(/^(credit|credits|cr|deposit|deposits|moneyin|inflow|received|amountreceived|cashin)(amount)?$/.test(k))return "credit"
 if(/^(debit|debits|dr|withdrawal|withdrawals|moneyout|outflow|sent|amountsent|cashout)(amount)?$/.test(k))return "debit"
 if(/^(amount|transactionamount|signedamount|netamount)$/.test(k))return "amount"
 if(/^(available|running|closing|current|account|remaining)?balance$/.test(k))return "balance"
}
export function complete(c:Columns){
 return c.date!=null&&c.description!=null&&
 ((c.credit!=null&&c.debit!=null&&c.amount==null)||(c.credit==null&&c.debit==null&&c.amount!=null))
}
export function detect(headers:string[]){
 const c:Columns={}
 for(const [i,h] of headers.entries()){
  const key=field(h)
  if(key){
   if(key==="date"&&c.date!=null){
    if(/value/i.test(h))continue
    if(!/value/i.test(headers[c.date]))return {}
   }else if(c[key]!=null)return {}
   c[key]=i
  }
 }
 return c
}

const months=["jan","feb","mar","apr","may","jun","jul","aug","sep","oct","nov","dec"]
export function dateOf(value:unknown,order="DMY"){
 if(value instanceof Date)return value.toISOString().slice(0,10)
 const text=clean(value).replace(/\s+\d{1,2}:\d{2}(:\d\d)?(\s*[ap]m)?$/i,"")
 if(/^\d{4}[-/]\d\d?[-/]\d\d?$/.test(text)){
  const [year,month,day]=text.split(/[-/]/)
  return [year,month.padStart(2,"0"),day.padStart(2,"0")].join("-")
 }
 const d=text.match(/^(\d{1,2})[\s./-]*([a-zA-Z]{3,9}|\d{1,2})[\s./-]*(\d{4})$/)
 if(!d)return ""
 const named=/[a-z]/i.test(d[2])
 if(!named&&/^\d+$/.test(text))return ""
 let day=Number(d[1]),month=named?months.indexOf(d[2].slice(0,3).toLowerCase())+1:Number(d[2])
 if(!named&&order==="MDY")[month,day]=[day,month]
 return [d[3],String(month).padStart(2,"0"),String(day).padStart(2,"0")].join("-")
}

export class AmbiguousDate extends Error{
 constructor(readonly sample:string){super("Which date does "+sample+" mean?")}
}
function validDay(day:string){
 return !!day && Number.isFinite(Date.parse(day)) && new Date(day).toISOString().slice(0,10)===day
}
export function inferOrder(values:unknown[],order=""){
 if(order==="DMY"||order==="MDY")return order
 let dmy=true,mdy=true,sample=""
 for(const v of values){
  const d=dateOf(v),m=dateOf(v,"MDY")
  if(d===m)continue
  if(!validDay(d))dmy=false
  if(!validDay(m))mdy=false
  sample ||= clean(v)
 }
 if(dmy&&mdy&&sample)throw new AmbiguousDate(sample)
 if(!dmy&&!mdy)throw Error("Mixed date formats or impossible dates. Check the date column.")
 return dmy?"DMY":"MDY"
}

export function parseMoney(value:unknown,where:string){
 const raw=clean(value).replace(/\s/g,"").replace(/[−–—]/g,"-").toUpperCase()
 if(!raw||raw==="-")return null
 const text=raw.replace(/^(?:PKR|RS\.?)(?=[+(\d-])/,"").replace(/^([+\-(])(?:PKR|RS\.?)/,"$1")
 const match=text.match(/^([+(-]?)(\d{1,12}|\d{1,3}(?:,\d{3})+)(\.\d{1,2})?(\)?)(CR|DR)?$/)
 if(!match||(match[1]==="(")!==!!match[4]||match[2].replaceAll(",","").length>12)
  throw Error(where+" · Unrecognized PKR amount. Check the amount columns.")
 const negative=match[1]==="-"||match[1]==="("
 if((negative&&match[5]==="CR")||(match[1]==="+"&&match[5]==="DR"))throw Error(where+" · Conflicting amount signs.")
 const n=BigInt(paisas(match[2].replaceAll(",","")+(match[3]||"")))
 return {value:(negative||match[5]==="DR")?-n:n,plus:match[1]==="+"||match[5]==="CR"}
}

export function normalize(row:unknown[],c:Columns,where:string,order="DMY"):Line{
 const day=dateOf(row[c.date!],order)
 if(!day||!Number.isFinite(Date.parse(day))||new Date(day).toISOString().slice(0,10)!==day||day>today())
  throw Error(where+" · Invalid or future date. Check day/month order.")
 const description=clean(row[c.description!])
 if(!description)throw Error(where+" · Missing description.")
 let amount=0n
 if(c.amount!=null)amount=parseMoney(row[c.amount],where)?.value??0n
 else {
  const debit=parseMoney(row[c.debit!],where),credit=parseMoney(row[c.credit!],where)
  if(debit?.value&&credit?.value)throw Error(where+" · Both debit and credit contain amounts.")
  if((credit?.value??0n)<0n||(debit?.value&&debit.plus))throw Error(where+" · Amount sign conflicts with the column.")
  const out=debit?.value??0n
  amount=credit?.value||(out>0n?-out:out)
 }
 if(!amount)throw Error(where+" · Expected one nonzero amount.")
 const balance=c.balance!=null?parseMoney(row[c.balance],where)?.value:undefined
 if(c.balance!=null&&balance==null)throw Error(where+" · Missing running balance.")
 return {day,description:description.slice(0,100),signed:decimal(amount),balance}
}

export function validate(s:Statement){
 if(!s.lines.length||s.lines.length>1000)throw Error("Expected 1–1,000 transactions.")
 const chronological=s.lines.every((l,i)=>!i||s.lines[i-1].day<=l.day)
 const reversed=s.lines.every((l,i)=>!i||s.lines[i-1].day>=l.day)
 if(s.lines[0].balance==null){
  s.sequence=chronological!==reversed&&new Set(s.lines.map(l=>l.day)).size===s.lines.length?
   chronological?"forward":"reverse":"ambiguous"
  return s
 }
 function mismatch(lines:Line[]){
  let previous=s.opening
  for(const row of lines){
   const amount=parseMoney(row.signed,"Row")!.value
   if(previous!=null&&row.balance!==previous+amount){
    const location=(row.page?"Page "+row.page+", ":"")+"row "+(s.lines.indexOf(row)+1)+" ("+row.day+")"
    return location+" · Running balances don’t reconcile. Previous PKR "+decimal(previous)+
     (amount<0n?" minus ":" plus ")+decimal(amount<0n?-amount:amount)+" gives PKR "+decimal(previous+amount)+
     ". Imported row balance is PKR "+decimal(row.balance!)+". Compare this row and the preceding transaction with the original."
   }
   previous=row.balance
  }
  if(s.closing!=null&&previous!==s.closing){
   return "Statement · Closing balances don’t reconcile. Last transaction balance is PKR "+decimal(previous!)+
    ". Statement closing balance is PKR "+decimal(s.closing)+". Check the last page and whether all transactions for this period were included."
  }
 }
 const forward=mismatch(s.lines),backward=mismatch([...s.lines].reverse())
 if(forward&&backward)throw Error((reversed&&!chronological?backward:forward)+" Nothing was saved.")
 s.sequence=forward?"reverse":backward?"forward":"ambiguous"
 s.checks=s.lines.length-1+Number(s.opening!=null)+Number(s.closing!=null)
 return s
}
