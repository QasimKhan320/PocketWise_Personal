import {Entry,paisas} from "./book"
import type {Progress} from "./ocr"
import {readImage,readPdf} from "./statementPdf"
import {inferOrder,clean,mapped,complete,detect,Mapping,normalize,Statement,validate} from "./statement"

export type Fixes=Record<number,Record<number,string>>
export class RowProblem extends Error{
 constructor(message:string,readonly row:number,readonly cells:{label:string,column:number,value:string}[]){
  super(message)
 }
}
async function spreadsheet(file:File,order:string,mapping?:Mapping,fixes:Fixes={}){
 let rows:unknown[][]
 if(/\.xlsx$/i.test(file.name)){
  // Inspect declared expansion before the spreadsheet reader allocates worksheet XML.
  const {unzipSync}=await import("fflate")
  let expanded=0,files=0
  unzipSync(new Uint8Array(await file.arrayBuffer()),{filter:entry=>{
   expanded+=entry.originalSize
   if(++files>500||expanded>16000000)throw Error("The expanded workbook exceeds the import limit. Export one sheet as CSV.")
   return false
  }})
  const {readSheet}=await import("read-excel-file/browser")
  rows=await readSheet(file,1)
 }else if(/\.csv$/i.test(file.name)){
  const {default:csv}=await import("papaparse")
  const parsed=csv.parse<string[]>(await file.text(),{skipEmptyLines:"greedy",delimitersToGuess:[",",";","\t","|"]})
  if(parsed.errors.some(e=>e.code!=="UndetectableDelimiter"))throw Error("Malformed CSV.")
  rows=parsed.data
 }else throw Error("Choose CSV, XLSX PDF, PNG or JPEG.")
 if(!rows.length)throw Error("No spreadsheet rows found.")
 const first=rows.slice(0,30).findIndex(row=>complete(detect(row.map(clean))))
 const index=mapping?.row??(first<0?0:first)
 const headers=Array.from(rows[index],(v,i)=>clean(v)||"Column "+(i+1))
 const c=mapped(headers,index,mapping)
 const data=rows.slice(index+1)
 for(const [number,changes] of Object.entries(fixes)){
  const row=data[Number(number)-index-2]
  if(row)for(const [column,value] of Object.entries(changes))row[Number(column)]=value
 }
 const resolved=inferOrder(data.map(r=>r[c.date!]),order)
 const lines=data.flatMap((row,i)=>{
  if(row.every(x=>!clean(x))||row.map(clean).join("|")===headers.join("|"))return []
  if(row.length>headers.length&&row.slice(headers.length).some(x=>clean(x)))throw Error("Extra fields at spreadsheet row "+(i+index+2))
  const number=i+index+2
  try{return [normalize(row,c,"Row "+number,resolved)]}
  catch(e){
   throw new RowProblem((e as Error).message,number,Object.entries(c).flatMap(([label,column])=>
    column==null?[]:[{label,column,value:row[column] instanceof Date?row[column].toISOString().slice(0,10):clean(row[column])}]))
  }
 })
 return validate({format:mapping?"Mapped spreadsheet":"Spreadsheet",lines})
}

export async function preview(file:File,account:string,prior:Entry[],linked:string[]=[],order="",password="",mapping?:Mapping,force=false,progress?:Progress,signal?:AbortSignal,fixes?:Fixes){
 const image=/\.(png|jpe?g)$/i.test(file.name),pdf=/\.pdf$/i.test(file.name)
 const mb=image||pdf?12:2
 if(file.size>mb*1000000)throw Error("Maximum file size is "+mb+" MB.")
 const statement:Statement=image?await readImage(file,order,mapping,progress,signal):
  pdf?await readPdf(file,order,password,mapping,force,progress,signal):await spreadsheet(file,order,mapping,fixes)
 const fileKey=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",await file.arrayBuffer())))
 const savedIds=new Set([...linked,...prior.map(e=>e.id)])
 const indexBySide=new Map<string,Entry[]>()
 for(const e of prior){
  if(e.source!==account&&e.destination!==account)continue
  const debit=e.source===account
  const key=[debit?e.day:e.destinationDay||e.day,e.amount,debit].join("/")
  const group=indexBySide.get(key)??[]
  group.push(e)
  indexBySide.set(key,group)
 }
 const seen=new Set<string>()
 const key=(e:Entry)=>JSON.stringify([e.day,e.description,e.amount,e.source,e.destination])
 for(const e of prior)seen.add(key(e))
 const rows=await Promise.all(statement.lines.map(async({day,description,signed,page,balance},index)=>{
  const debit=signed.startsWith("-")
  const amount=paisas(signed.replace(/^-/,""))
  const e:Entry={id:"",day,description,amount,source:debit?account:null,destination:debit?null:account,kind:debit?"Expense":"Income"}
  const signature=key(e)
  const possible=seen.has(signature)
  seen.add(signature)
  async function observation(identity:string){
   const bytes=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(JSON.stringify([identity,index,fileKey])))
   const hex=Array.from(new Uint8Array(bytes),x=>x.toString(16).padStart(2,"0")).join("").slice(0,32)
   return hex.replace(/(.{8})(.{4})(.{4})(.{4})(.{12})/,"$1-$2-$3-$4-$5")
  }
  // Keep a file position stable across manual edits and preserve pre-V6 replay detection.
  e.id=await observation(account)
  const saved=savedIds.has(e.id)||(savedIds.size>0&&savedIds.has(await observation(signature)))
  const candidates=indexBySide.get([day,amount,debit].join("/"))??[]
  const likely=possible||candidates.length>0
  // Wording suggests a transfer but cannot establish ownership or the credit date.
  const uncertain=!saved&&!likely&&/\b(?:raast|ibft|transfer(?:red)?|top[ -]?up)\b/i.test(description)
  return {entry:e,uncertain,journal:crypto.randomUUID(),otherDay:"",possible:likely,saved,candidates,choice:uncertain?"pending":"",checked:!likely&&!saved,page,balance}
 }))
 return {rows,statement}
}
