import {decimal,paisas,today} from "./book"
import {clean,dateOf} from "./statement"
import {localReader,photo,Progress,ScanLine} from "./ocr"

const label=/^(grand total|net total|net amount|(?:amount )?payable within due date|net payable|amount payable|bill total|amount due|total due|total paid|total(?: amount| bill)?|amount paid|paid|cash(?: tendered)?|change)\b\s*:?\s*(.*)$/i
const price=/^(?:(PKR|Rs\.?)\s*)?(\d{1,12}|\d{1,3}(?:,\d{3}){1,3})(\.\d{1,2})?$/i
const datePattern=/\b(?:\d{4}[-/]\d{1,2}[-/]\d{1,2}|\d{1,2}[-/.\s](?:[A-Za-z]{3,9}|\d{1,2})[-/.\s]\d{4})\b/g
const caution=/\b(?:unpaid|outstanding|pending|due|payable|refund\w*|return\w*|void\w*|cancel\w*|revers\w*|credit note|not paid|partial\w*|balance|quotation|estimate|pro\s*forma|USD|AED|INR|EUR|GBP|SAR|CAD|AUD|BDT)\b|[$€£₹]/i
type Reading={value:number,clear:boolean,pkr:boolean}
function analyze(lines:ScanLine[]){
 const totals:Reading[]=[],paid:Reading[]=[],cash:Reading[]=[],change:Reading[]=[]
 const dates:string[]=[]
 let issues=false
 for(const {text,confidence} of lines){
  const s=clean(text)
  if(caution.test(s))issues=true
  for(const token of s.match(datePattern)??[]){
   const day=dateOf(token)
   if(!day||!Number.isFinite(Date.parse(day))||new Date(day).toISOString().slice(0,10)!==day||day>today()){
    issues=true
    continue
   }
   dates.push(day)
   if(!/^(?:(?:payment|transaction|sale) )?date\s*:?\s*\d/i.test(s)||!(confidence>=85)||/^(?:0?[1-9]|1[012])[./-]\d{1,2}[./-]\d{4}$/.test(token))issues=true
  }
  const m=s.match(label)
  if(!m){
   if(/\b(?:total|paid)\b/i.test(s)&&!/^sub\s*total\b/i.test(s))issues=true
   continue
  }
  const v=m[2].match(price)
  if(!v){issues=true;continue}
  const amount=paisas(v[2].replaceAll(",","")+(v[3]||""))
  const list=/paid/i.test(m[1])?paid:/cash/i.test(m[1])?cash:/change/i.test(m[1])?change:totals
  list.push({value:amount,clear:confidence>=85&&v[3]?.length===3,pkr:v[1]?.toUpperCase()==="PKR"})
 }
 const total=totals[0]
 const value=total&&totals.every(t=>t.value===total.value)?total.value:0
 const day=dates.length===1?dates[0]:""
 const corroborated=paid.length===1&&paid[0].value===value&&paid[0].clear
 const consistentCash=(!cash.length&&!change.length)||(cash.length===1&&change.length===1&&cash[0].value-change[0].value===value&&cash[0].clear&&change[0].clear)
 const verified=!!(value&&day&&!issues&&totals.length===1&&total.clear&&total.pkr&&corroborated&&consistentCash)
 return {value,day,verified}
}

export function compare(first:ScanLine[],second:ScanLine[]){
 const a=analyze(first),b=analyze(second)
 const conflict=a.value&&b.value&&a.value!==b.value
 const value=conflict?0:a.value||b.value
 const day=a.day&&b.day&&a.day!==b.day?"":a.day||b.day
 const verified=!!(a.verified&&b.verified&&day&&value)
 const reason=conflict?"The two scans disagree on the total. Enter it from the image.":
  !value?"No single purchase total found. Enter the total from the image.":
  !day?"Check the payment date. The scan could not verify a single date.":
  !verified?"Check the total, currency and payment status. The scan could not verify every field.":
  "Both scans found the same date, PKR total and paid amount."
 const name=clean(first[0]?.text)
 const description=/^[A-Za-z][A-Za-z &'.-]{2,59}$/.test(name)&&!label.test(name)?name:"Receipt"
 return {description,day,amount:value?decimal(BigInt(value)):"",verified,reason,
  text:first.map(l=>l.text).join("\n"),second:second.map(l=>l.text).join("\n")}
}

export async function receiptId(file:File){
 if(file.size>12000000)throw Error("Choose a photo up to 12 MB.")
 const digest=await crypto.subtle.digest("SHA-256",await file.arrayBuffer())
 return Array.from(new Uint8Array(digest).slice(0,16),b=>b.toString(16).padStart(2,"0")).join("")
  .replace(/(.{8})(.{4})(.{4})(.{4})(.{12})/,"$1-$2-$3-$4-$5")
}

export async function readReceipt(file:File,progress:Progress,signal?:AbortSignal){
 const canvas=await photo(file)
 const reader=localReader(signal)
 try{
  progress("Reading the receipt on this device · 1 of 2")
  const first=await reader.scan(canvas,"receipt")
  progress("Checking the total and payment · 2 of 2")
  const second=await reader.scan(canvas,"verify")
  return compare(first.lines,second.lines)
 }finally{canvas.width=0;await reader.close()}
}
