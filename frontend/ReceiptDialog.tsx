import {FormEvent,useEffect,useRef,useState} from "react"
import {ReceiptText} from "lucide-react"
import type {Write} from "./Access"
import {money,paisas,today} from "./book"
import {categoryList,PersonalBook} from "./planning"
import {readReceipt,receiptId} from "./receipt"
import "./receipt.css"

type Draft=Awaited<ReturnType<typeof readReceipt>> & {id:string}
export function Receipt({book,write}:{book:PersonalBook,write:Write}){
 const scan=useRef<AbortController|null>(null)
 const input=useRef<HTMLInputElement>(null)
 const dialog=useRef<HTMLDialogElement>(null)
 const [file,select]=useState<File>(),[url,preview]=useState("")
 const [account,choose]=useState(""),[draft,edit]=useState<Draft>()
 const [busy,status]=useState(""),[error,fail]=useState(""),[saved,success]=useState("")
 useEffect(()=>{
  const src=file?URL.createObjectURL(file):""
  preview(src)
  return ()=>{if(src)URL.revokeObjectURL(src)}
 },[file])
 function reset(){
  if(input.current)input.current.value=""
  select(undefined);edit(undefined);choose("");fail("");success("")
 }
 function possible(source:string,day:string,value:string){
  let amount
  try{amount=paisas(value)}catch{return false}
  return book.entries.some(e=>e.source===source&&e.day===day&&e.amount===amount)
 }
 const duplicate=draft&&possible(account,draft.day,draft.amount)
 async function submit(event:FormEvent<HTMLFormElement>){
  event.preventDefault()
  if(!file||busy)return
  const data=new FormData(event.currentTarget)
  fail("");status("Checking the image…")
  try{
   const row=draft
   if(!row){
    const id=await receiptId(file)
    if(book.entries.some(e=>e.id===id) || book.corrections.some(c=>c.original===id))throw Error("This receipt is already recorded. No additional expense was added.")
    scan.current=new AbortController()
    const reading=await readReceipt(file,status,scan.current.signal)
    if(scan.current.signal.aborted)throw Error("Scan canceled. Nothing was saved.")
    edit({...reading,id})
    return
   }
   if(!data.has("paid"))throw Error("Confirm the payment date and amount before saving.")
   const amount=paisas(row.amount)
   if(!amount||!row.description.trim()||!row.day||row.day>today())throw Error("Check the payment date, description and positive total.")
   if(possible(account,row.day,row.amount)&&!data.has("distinct"))throw Error("Confirm this is a separate purchase.")
   status("Saving expense…")
   await write("entries",{entries:[{id:row.id,kind:"Expense",source:account,destination:null,
    description:row.description.trim(),day:row.day,amount,category:String(data.get("category")||""),
    pocket:data.get("pocket")||null,salary:false}]})
   const name=book.accounts.find(a=>a.id===account)?.name
   success("Recorded Rs. "+money(BigInt(amount))+" from "+name+" on "+row.day+".")
   select(undefined);edit(undefined)
  }catch(e){fail(e instanceof Error?e.message:"Could not read this receipt.")}
  finally{status("");scan.current=null}
 }
 return <>
 <button onClick={()=>dialog.current?.showModal()}><ReceiptText size={16}/>Scan receipt</button>
 <dialog className="statementDialog receipt" ref={dialog} onClose={reset} onCancel={e=>{if(busy)e.preventDefault()}}>
 <form onSubmit={submit}>
 <h2>{saved?"Expense saved":draft?"Check your receipt":"Scan a receipt or bill"}</h2>
 {saved?<><p role="status">{saved}</p><button className="primary" type="button" onClick={()=>dialog.current?.close()}>Done</button></>:<>
 {!draft&&<small>Use one upright, well-lit English receipt in PKR. Photos stay in this browser. Saving reduces your PocketWise balance only.</small>}
 {!draft&&<label>Receipt image<input ref={input} type="file" accept="image/png,image/jpeg" disabled={!!busy} onChange={e=>{const photo=e.target.files?.[0];select(photo);fail("")}}/></label>}
 {url&&<details open={!!draft}><summary>View original · {file?.name}</summary><img src={url} alt="Original receipt"/></details>}
 <label>Paid from<select required value={account} onChange={e=>choose(e.target.value)} disabled={!!busy}>
 <option value="">Choose the paying account</option>{book.accounts.map(a=><option key={a.id} value={a.id}>{a.name}</option>)}</select></label>
 {draft&&<>
 <div className="splitPreview"><strong>{draft.reason}</strong>
 <details><summary>Compare both readings</summary><pre>{draft.text||"No text found"}</pre><hr/><pre>{draft.second||"No text found"}</pre></details></div>
 <label>Description<input required maxLength={100} disabled={!!busy} value={draft.description} onChange={e=>edit({...draft,description:e.target.value})}/></label>
 <div className="pair"><label>Total (PKR)<input required inputMode="decimal" disabled={!!busy} value={draft.amount} onChange={e=>edit({...draft,amount:e.target.value})}/></label>
 <label>Payment date<input type="date" required max={today()} disabled={!!busy} value={draft.day} onChange={e=>edit({...draft,day:e.target.value})}/></label></div>
 </>}
 <div className="pair"><label>Category<input name="category" disabled={!!busy} maxLength={48} list="receipt-categories" placeholder="Uncategorized"/></label>
 <datalist id="receipt-categories">{categoryList(book).map(c=><option key={c} value={c}/>)}</datalist>
 <label>Spend from<select name="pocket" disabled={!!busy}><option value="">Unassigned</option>
 {book.pockets.items.map(p=><option key={p.id} value={p.id}>{p.name} · Rs. {money(BigInt(p.balance))}</option>)}</select></label></div>
 {draft&&<>{duplicate&&<label className="tick" key={account+draft.day+draft.amount}><input type="checkbox" required name="distinct"/>Possible duplicate. This is a separate purchase for the same amount and day.</label>}
 <label className="tick" key={"paid"+account+draft.day+draft.amount}><input type="checkbox" name="paid" required/>I paid this bill and checked the date and total.</label></>}
 {!draft&&<small>PNG or JPEG up to 12 MB. Review the date and total before saving.</small>}
 {busy&&<p role="status">{busy}</p>}{busy&&scan.current&&<button type="button" onClick={()=>scan.current?.abort()}>Stop scan</button>}{error&&<p role="alert">{error}</p>}
 <div className="actions"><button className="primary" disabled={!file||!!busy}>{draft?"Save expense":"Read receipt"}</button>
 <button type="button" disabled={!!busy} onClick={()=>dialog.current?.close()}>Cancel</button></div>
 </>}
 </form></dialog></>
}
