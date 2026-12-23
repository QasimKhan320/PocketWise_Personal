import {Entry,paisas} from "./book"
import type {Progress} from "./ocr"
import {readImage,readPdf} from "./statementPdf"
import {clean,mapped,complete,detect,Mapping,normalize,Statement,validate} from "./statement"

async function spreadsheet(file:File,order:string,mapping?:Mapping){
 let rows:unknown[][]
 if(/\.xlsx$/i.test(file.name)){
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
 const lines=rows.slice(index+1).flatMap((row,i)=>{
  if(row.every(x=>!clean(x))||row.map(clean).join("|")===headers.join("|"))return []
  if(row.length>headers.length&&row.slice(headers.length).some(x=>clean(x)))throw Error("Extra fields at spreadsheet row "+(i+index+2))
  return [normalize(row,c,"Row "+(i+index+2),order)]
 })
 return validate({format:mapping?"Mapped spreadsheet":"Spreadsheet",lines})
}

export async function preview(file:File,account:string,prior:Entry[],linked:string[]=[],order="DMY",password="",mapping?:Mapping,force=false,progress?:Progress,signal?:AbortSignal){
 const image=/\.(png|jpe?g)$/i.test(file.name),pdf=/\.pdf$/i.test(file.name)
 const mb=image||pdf?12:2
 if(file.size>mb*1000000)throw Error("Maximum file size is "+mb+" MB.")
 const statement:Statement=image?await readImage(file,order,mapping,progress,signal):
  pdf?await readPdf(file,order,password,mapping,force,progress,signal):await spreadsheet(file,order,mapping)
 const fileKey=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",await file.arrayBuffer())))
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
  const bytes=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(JSON.stringify([signature,index,fileKey])))
  const hex=Array.from(new Uint8Array(bytes),x=>x.toString(16).padStart(2,"0")).join("").slice(0,32)
  e.id=hex.replace(/(.{8})(.{4})(.{4})(.{4})(.{12})/,"$1-$2-$3-$4-$5")
  const saved=linked.includes(e.id)||prior.some(p=>p.id===e.id)
  const candidates=prior.filter(p=>p.day===day&&p.amount===amount&&(debit?p.source:p.destination)===account)
  const likely=possible||candidates.length>0
  return {entry:e,possible:likely,saved,candidates,choice:"",checked:!likely&&!saved,page,balance}
 }))
 return {rows,statement}
}
