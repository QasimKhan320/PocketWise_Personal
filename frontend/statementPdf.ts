import {localReader,pageScale,photo,Progress} from "./ocr"
import {Columns,inferOrder,clean,complete,detect,field,dateOf,mapped,Mapping,Line,normalize,parseMoney,Statement,validate} from "./statement"

export type Piece={x:number,y:number,w:number,h:number,text:string}
export type Page={pieces:Piece[],height:number}
type Row={y:number,parts:Piece[]}
const center=(p:Piece)=>p.x+p.w/2
function linesOf(page:Page){
 const lines:Row[]=[]
 const sorted=page.pieces.filter(p=>clean(p.text)).sort((a,b)=>a.y-b.y||a.x-b.x)
 for(const p of sorted){
  const last=lines.at(-1)
  if(!last||Math.abs(last.y-p.y)>Math.max(1.1,p.h*.4))lines.push({y:p.y,parts:[p]})
  else last.parts.push(p)
 }
 for(const line of lines){
  const cells:Piece[]=[]
  for(const p of line.parts.sort((a,b)=>a.x-b.x)){
   const prev=cells.at(-1)
   const gap=prev?p.x-prev.x-prev.w:Infinity
   if(prev&&gap<Math.max(p.h,prev.h)*.95){
    prev.text+= (gap>p.h*.14?" ":"")+p.text
    prev.w=Math.max(prev.w,p.x+p.w-prev.x)
   }else cells.push({...p})
  }
  line.parts=cells
 }
 return lines
}
const text=(r:Row)=>clean(r.parts.map(p=>p.text).join(" "))
const error="Unrecognized statement columns. Use a CSV or XLSX export and map its columns, or try a selectable-text statement."
function summaryValue(lines:Row[],label:string){
 for(let i=0;i<lines.length;i++){
  const cell=lines[i].parts.find(p=>clean(p.text).toLowerCase()===label)
  if(!cell)continue
  const next=lines[i+1]
  if(!next||next.y-lines[i].y>cell.h*3)continue
  const value=next.parts.find(p=>Math.min(Math.abs(p.x+p.w-cell.x-cell.w),Math.abs(p.x-cell.x),Math.abs(center(p)-center(cell)))<cell.h*2.5)
  if(value&&/^[\d,.]+$/.test(clean(value.text)))return parseMoney(value.text,label)?.value
  if(value&&/^(?:[+-]\s*)?(?:PKR|Rs\.?)\s*[-+\d]/i.test(clean(value.text)))
   return parseMoney(value.text,label)?.value
 }
}

// Only offer headings immediately above dated, numeric rows. Metadata at the
// top of a statement must never be mistaken for a transaction table.
function inferHeader(rows:Row[],order:string){
 const first=rows.findIndex(r=>r.parts.length>=3&&r.parts.some(p=>dateOf(p.text,order))&&
    r.parts.some(p=>/\d[,.]\d{2}$/.test(clean(p.text))))
 if(first<1)return -1
 const labels=rows[first-1].parts
 if(labels.length<3||labels.length>15||labels.some(p=>!/[a-z]/i.test(p.text)||/\d{4}/.test(p.text)))return -1
 return first-1
}

export function parsePages(pages:Page[],order="",mapping?:Mapping){
 const out:Statement={format:"Text PDF",lines:[]}
 let mode=""
 let hblHeads:Piece[]|undefined
 const raw:{cells:unknown[],columns:Columns,where:string,page:number}[]=[]
 for(const [index,page] of pages.entries()){
  const rows=linesOf(page),where="Page "+(index+1)
  if(!rows.length)throw Error(where+" · No selectable text. Use a clear, upright scan or a spreadsheet export.")
  let header=rows.findIndex(line=>complete(detect(line.parts.map(p=>p.text))))
  if(header<0&&hblHeads){
   // HBL internet banking omits headings on continuation pages.
   if(!rows.some(row=>row.parts.filter(p=>dateOf(p.text)).length>=2))throw Error(where+" · Expected HBL transactions.")
   rows.unshift({y:0,parts:hblHeads})
   header=0
  }
  if(header<0)header=inferHeader(rows,order)
  if(header<0){
   if(mode==="table")throw Error(where+" · Missing transaction headings. "+error)
   mode="plain"
   const start=out.lines.length
   for(const r of rows){
    if(/^Date\s+Description\s+Amount$/i.test(text(r)))continue
    const m=text(r).match(/^(\d{4}-\d\d-\d\d)\s+(.+?)\s+([+-]?[\d,.]+)$/)
    if(!m)throw Error(where+" · "+error)
    out.lines.push({...normalize(m.slice(1),{date:0,description:1,amount:2},where),page:index+1})
   }
   if(start===out.lines.length)throw Error(where+" · No transactions.")
   continue
  }
  if(mode==="plain")throw Error(where+" · The statement format changed between pages.")
  mode="table"
  const heads=rows[header].parts
  const columns=mapped(heads.map(p=>clean(p.text)),header,mapping)
  const meezan=columns.credit!=null&&columns.debit!=null&&columns.balance!=null&&
    /bookingdate/i.test(heads[columns.date!].text.replace(/\s/g,""))&&
    /availablebalance/i.test(heads[columns.balance].text.replace(/\s/g,""))
  const hbl=columns.credit!=null&&columns.debit!=null&&columns.balance!=null&&
   /transaction\s*date/i.test(heads[columns.date!].text)&&heads.some(h=>/value\s*date/i.test(h.text))
  if(hbl)hblHeads=heads
  if(index===0){
   out.format=hbl?"HBL-style statement":meezan?"Meezan-style statement":"Bank table PDF"
   if(meezan||hbl){
    out.opening=summaryValue(rows.slice(0,header),"opening balance")
    out.closing=summaryValue(rows.slice(0,header),"closing balance")
   }
  }
  const boundaries=heads.slice(1).map((right,i)=>{
   const left=heads[i]
   if(hbl&&field(left.text)==="description")return right.x-3*right.h
   // Dates occupy less horizontal space than wrapped transaction descriptions.
   const ratio=(meezan&&field(left.text)==="date") ? .36 : .5
   return center(left)+(center(right)-center(left))*ratio
  })
  const contents:unknown[][]=[]
  let footer=false
  for(const row of rows.slice(header+1)){
   const s=text(row)
   if(complete(detect(row.parts.map(p=>p.text))))continue
   if(/^(?:page\s+\d+|end of statement|statement generated|total(?:s|\s+debit|\s+credit)?\s+(?:PKR|[\d,.])|closing balance\b)/i.test(s)||
      (row.y>page.height*.88&&/^(?:\d+\s+)?\d{1,2}\s+[A-Za-z]{3}\s+\d{4},?\s+\d{1,2}:\d\d/.test(s))||
      (row.y>page.height*.9&&/^\d+(\s+of\s+\d+)?$/i.test(s))){
    footer=true
    continue
   }
   const cells=heads.map(()=>"")
   for(const p of row.parts){
    const idx=boundaries.filter(b=>center(p)>b).length
    cells[idx]=clean(cells[idx]+" "+p.text)
   }
   const date=cells[columns.date!]
   const description=cells[columns.description!]
   const numeric=[columns.credit,columns.debit,columns.balance,columns.amount].some(i=>i!=null&&cells[i])
   if(footer){
    if(numeric&&/\d/.test(date))throw Error(where+" · Unexpected transaction after footer.")
    continue
   }
   if(date||numeric){
    if(!date||!numeric)throw Error(where+" · Incomplete row near transaction "+(contents.length+1)+". Check the column layout.")
    contents.push(cells)
   }else if(description&&!contents.length&&hbl&&raw.length){
    const prior=raw.at(-1)!
    const col=prior.columns.description!
    prior.cells[col]=clean(prior.cells[col]+" "+description)
   }else if(description&&contents.length){
    const current=contents.at(-1)!
    current[columns.description!]=clean(current[columns.description!]+" "+description)
   }
  }
  if(!contents.length)throw Error(where+" · No readable transactions.")
  for(const [n,cells] of contents.entries()){
   raw.push({cells,columns,where:where+", transaction "+(n+1),page:index+1})
  }
 }
 const resolved=inferOrder(raw.map(r=>r.cells[r.columns.date!]),order)
 for(const r of raw)out.lines.push({...normalize(r.cells,r.columns,r.where,resolved),page:r.page})
 return validate(out)
}

export async function readImage(file:File,order:string,mapping?:Mapping,progress?:Progress,signal?:AbortSignal){
 progress?.("Reading statement image on this device…")
 const reader=localReader(signal)
 const canvas=await photo(file)
 try{
  const scan=await reader.scan(canvas,"table")
  const result=parsePages([scan],order,mapping)
  return {...result,format:"Statement image",ocr:true}
 }finally{canvas.width=0;await reader.close()}
}

export async function readPdf(file:File,order:string,password:string,mapping?:Mapping,force=false,progress?:Progress,signal?:AbortSignal){
 const reader=localReader(signal)
 let scanned=false
 const pdf=await import("pdfjs-dist")
 pdf.GlobalWorkerOptions.workerSrc="/pdf.worker.min.mjs"
 const task=pdf.getDocument({data:await file.arrayBuffer(),password,isEvalSupported:false} as Parameters<typeof pdf.getDocument>[0])
 try{
  const doc=await task.promise
  if(doc.numPages>30)throw Error("PDF exceeds 30 pages.")
  const pages:Page[]=[]
  for(let i=1;i<=doc.numPages;i++){
   signal?.throwIfAborted()
   const page=await doc.getPage(i)
   const viewport=page.getViewport({scale:1})
   const content=force?{items:[]}:await page.getTextContent()
   const pieces:Piece[]=[]
   for(const item of content.items){
    if(!("str" in item)||!item.str.trim())continue
    const [x,y]=viewport.convertToViewportPoint(item.transform[4],item.transform[5])
    pieces.push({x,y,w:item.width,h:item.height||9,text:item.str})
   }
   if(!pieces.length){
    scanned=true
    progress?.("Reading scanned page "+i+" of "+doc.numPages+" on this device…")
    const view=page.getViewport({scale:pageScale(viewport.width,viewport.height)})
    const canvas=document.createElement("canvas")
    canvas.width=Math.ceil(view.width)
    canvas.height=Math.ceil(view.height)
    try{
     await page.render({canvas,viewport:view}).promise
     pages.push(await reader.scan(canvas,"table"))
    }finally{canvas.width=0}
   }else pages.push({height:viewport.height,pieces})
   page.cleanup()
  }
  return {...parsePages(pages,order,mapping),ocr:scanned}
 }catch(e){
  if(e instanceof Error&&e.name==="PasswordException")throw Error("This PDF is locked. Enter its document password and retry locally.")
  throw e
 }finally{await reader.close();await task.destroy()}
}
