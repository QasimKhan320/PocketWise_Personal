"use client"
import {useEffect,useState,useRef,FormEvent} from "react"
import {CorrectExpense} from "../CorrectExpense"
import {Receipt} from "../ReceiptDialog"
import {Udhaar} from "../Udhaar"
import {Analytics} from "../Analytics"
import {Reconcile} from "../Reconcile"
import {Install} from "../Install"
import {Dashboard} from "../Dashboard"
import {Entry,today,paisas,money} from "../book"
import {preview} from "../imports"
import {Statement,Mapping,MappingNeeded} from "../statement"
import {MappingFields,ReviewSummary} from "../StatementReview"

import {Access,Onboard} from "../Access"
import {SmartPockets} from "../SmartPockets"

import {Planning,Notifications} from "../PlanningPanel"
import {alerts,categoryList,PersonalBook} from "../planning"
import {SalaryPreview} from "../PlanEditor"
type State=PersonalBook & {csrf:string}
export default function Personal(){
 const [book,set]=useState<State|null>(),[error,fail]=useState(""),[mode,change]=useState("Account")
 const [correction,correct]=useState<Entry>()
 const [salary,mark]=useState(false),[amount,changeAmount]=useState(0)
 const [kind,type]=useState("Expense"),[busy,lock]=useState(false)
 const [rows,review]=useState<Awaited<ReturnType<typeof preview>>["rows"]>([])
 const [statement,report]=useState<Statement>()
 const [mapping,mapColumns]=useState<Mapping>()
 const scan=useRef<AbortController|null>(null)
 const [progress,setProgress]=useState("")
 const [isPdf,pdfFile]=useState(false)
 function clearImport(){review([]);report(undefined);mapColumns(undefined);pdfFile(false);fail("")}
 const dialog=useRef<HTMLDialogElement>(null)
 const form=useRef<HTMLFormElement>(null)
 const requestId=useRef("")
 const lastActive=useRef(Date.now())
 const channel=useRef<BroadcastChannel|null>(null)
 async function load(){
  const res=await fetch("/api/book",{cache:"no-store"})
  if(res.status===401||res.status===403){set(null);review([]);return}
  if(!res.ok)throw Error("Could not open Personal. Check the local API and reload.")
  lastActive.current=Date.now()
  set(await res.json())
 }
 useEffect(()=>{
  if(process.env.NODE_ENV==="production"&&"serviceWorker" in navigator)navigator.serviceWorker.register("/sw.js").catch(()=>{})
  const sync=new BroadcastChannel("pw-session")
  channel.current=sync
  sync.onmessage=()=>location.reload()
  const checkSession=()=>{if(!document.hidden&&Date.now()-lastActive.current>29*60*1000)location.reload()}
  const timer=setInterval(checkSession,30000)
  document.addEventListener("visibilitychange",checkSession)
  const resume=(event:PageTransitionEvent)=>{if(event.persisted)location.reload()}
  window.addEventListener("pageshow",resume)
  load().catch(e=>fail(e.message))
  return ()=>{clearInterval(timer);document.removeEventListener("visibilitychange",checkSession);sync.close();window.removeEventListener("pageshow",resume)}
 },[])
 async function exit(){
  try{
   const res=await fetch("/api/auth/logout",{method:"POST",headers:{"X-CSRF-TOKEN":book!.csrf}})
   if(!res.ok){location.reload();return}
   channel.current?.postMessage("logout")
   location.replace("/")
  }catch{alert("Could not sign out. Check your connection and try again.")}
 }
 async function write(path:string,body:unknown,method="POST",idempotencyKey?:string){
  const headers:Record<string,string>={"Content-Type":"application/json","X-CSRF-TOKEN":book!.csrf}
  if(idempotencyKey)headers["Idempotency-Key"]=idempotencyKey
  const res=await fetch("/api/"+path,{method,headers,body:JSON.stringify(body)})
  if(res.status===401||res.status===403){location.reload();throw Error("Session expired.")}
  if(res.status===422)throw Error("Insufficient funds. Refresh to see current balances.")
  if(res.status===409&&idempotencyKey)throw Error("This expense changed or is linked to another record. Refresh and check its history.")
  if(res.status===409)throw Error("Check for duplicates or linked plans. Refresh if this record has changed.")
  if(!res.ok)throw Error("Unable to save. Check the details and try again.")
  await load()
 }
 if(book===undefined)return <main className="wrap heading"><h1>PocketWise Personal</h1><p>{error||"Opening your ledger…"}</p></main>
 if(book===null)return <Access refresh={async()=>{await load();channel.current?.postMessage("login")}}/>
 if(!book.accounts.length)return <Onboard write={write} exit={exit}/>
 function open(name:string){
  mark(false);changeAmount(0);form.current?.reset();clearImport();change(name);fail("");type("Expense")
  requestId.current=crypto.randomUUID();dialog.current?.showModal()
 }
 async function submit(event:FormEvent<HTMLFormElement>){
  event.preventDefault()
  const data=new FormData(event.currentTarget)
  const field=(name:string)=>String(data.get(name)??"")
  const account=mode==="Import"&&rows.length?(rows[0].entry.source||rows[0].entry.destination)!:field("account")
  fail("");lock(true)
  try{
   let body
   if(mode==="Account"){
    body={name:field("name"),kind:field("kind"),opening:paisas(field("amount")),day:field("day")}
   }else if(mode==="Import"){
    if(!rows.length){
     scan.current=new AbortController()
     const result=await preview(data.get("file") as File,account,book!.entries,[
      ...book!.links.filter(l=>l.account===account).map(l=>l.row_id),
      ...book!.corrections.filter(c=>c.source===account).map(c=>c.original)
     ],field("order"),field("password"),mapping,data.has("force"),setProgress,scan.current.signal)
     if(scan.current.signal.aborted)throw Error("Scan canceled.")
     const password=form.current?.elements.namedItem("password") as HTMLInputElement|null
     if(password)password.value=""
     report(result.statement);review(result.rows)
     return
    }
    const selected=rows.filter(r=>r.checked)
    const matches=selected.filter(r=>r.choice.startsWith("match:")).map(({entry,choice})=>({
     row:entry.id,journal:choice.slice(6),day:entry.day,amount:entry.amount,debit:!!entry.source}))
    const entries=selected.filter(r=>!r.choice.startsWith("match:")).map(({entry,choice})=>{
     if(!choice)return entry
     const other=choice.slice(9)
     return {...entry,kind:"Transfer",source:entry.source||other,destination:entry.destination||other,category:"",salary:false,pocket:null}
    })
    body={account,matches,entries}
   }else{
    const entry:Entry={id:requestId.current,kind,day:field("day"),description:field("name"),amount:paisas(field("amount")),
     pocket:kind==="Expense"?field("pocket")||null:null,category:field("category"),salary:kind==="Income"&&salary,
     source:kind==="Income"||kind==="Refund"?null:account,destination:kind==="Expense"?null:kind==="Transfer"?field("to"):account}
    if(!entry.amount||entry.source===entry.destination)throw Error("Choose different accounts and a positive amount.")
    body={entries:[entry]}
   }
   await write(mode==="Account"?"accounts":mode==="Import"?"imports":"entries",body)
   dialog.current?.close()
  }catch(e){if(e instanceof MappingNeeded)mapColumns(e.mapping);fail(e instanceof Error?e.message:"Could not save.")}
  finally{lock(false);setProgress("");scan.current=null}
 }
 const options=book.accounts.map(a=><option key={a.id} value={a.id}>{a.name}</option>)
 return <Dashboard book={book} correct={correct} install={<Install/>}
 sections={{Udhaar:<Udhaar book={book} write={write}/>,Analytics:<Analytics book={book}/>,Reconcile:<Reconcile book={book} write={write}/>}}
 count={alerts(book).length} planning={<Planning book={book} write={write}/>} notifications={<Notifications book={book} write={write}/>} exit={exit} pockets={<SmartPockets pool={book.pockets} write={write}/>} actions={<>
 <button onClick={()=>open("Account")}>+ Account</button>
 <button disabled={!options.length} onClick={()=>open("Transaction")}>+ Transaction</button>
 <button disabled={!options.length} onClick={()=>open("Import")}>Import</button>
 {correction&&<CorrectExpense book={book} entry={correction} write={write} close={()=>correct(undefined)}/> }
 <Receipt book={book} write={write}/>
 <dialog className={mode==="Import"?"statementDialog":""} ref={dialog} onClose={()=>{if(mode==="Import"){form.current?.reset();clearImport()}}} onCancel={e=>{if(busy)e.preventDefault()}}>
 <form ref={form} onSubmit={submit}><h2>{mode}</h2>
 {mode==="Account"?<label>Type<select name="kind"><option>Bank</option><option>Wallet</option><option>Cash</option></select></label>:<>
 {mode==="Transaction"&&<label>Type<select value={kind} onChange={e=>type(e.target.value)}><option>Expense</option><option>Income</option><option>Transfer</option><option>Refund</option></select></label>}
 <datalist id="transaction-categories">{categoryList(book).map(c=><option key={c} value={c}/>)}</datalist>
 {mode==="Transaction"&&(kind==="Expense"||kind==="Refund")&&<label>Category<input name="category" placeholder="Uncategorized" maxLength={48} list="transaction-categories"/></label>}
 {mode==="Transaction"&&kind==="Income"&&<label className="tick"><input type="checkbox" checked={salary} onChange={e=>mark(e.target.checked)}/> Salary · apply automatic split</label>}
 <label>Account<select name="account" disabled={busy||!!rows.length}>{options}</select></label>
 {mode==="Transaction"&&kind==="Expense"&&<><label>Spend from<select name="pocket"><option value="">Unassigned</option>{book.pockets.items.map(p=><option value={p.id} key={p.id}>{p.name} · Rs. {money(BigInt(p.balance))}</option>)}</select></label><small>Any shortfall comes from unassigned money.</small></>}
 {kind==="Transfer"&&<label>To<select name="to">{options}</select></label>}</>}
 {mode==="Import"?<>
 {!rows.length&&<><p>Choose a PDF or a clear PNG or JPEG up to 12 MB, or CSV or XLSX up to 2 MB. Images and PDF pages without text are read locally with English OCR. Include all column headings.</p>
 <input type="file" aria-label="Statement" name="file" required disabled={busy} accept=".csv,.xlsx,.pdf,.png,.jpg,.jpeg" onChange={e=>{mapColumns(undefined);fail("");pdfFile(/\.pdf$/i.test(e.target.files?.[0]?.name||""))}}/>
 <label>Numeric date order<select name="order" disabled={busy}><option value="DMY">Day first · 25/12/2025</option><option value="MDY">Month first · 12/25/2025</option></select></label>
 {isPdf&&<label>PDF password (only if locked)<input type="password" autoComplete="off" name="password" disabled={busy}/></label>}
 {isPdf&&<label className="tick"><input type="checkbox" name="force" disabled={busy} onChange={()=>mapColumns(undefined)}/>Scan all pages with OCR if the PDF text is incomplete</label>}
 {progress&&<><p role="status">{progress}</p><button type="button" onClick={()=>scan.current?.abort()}>Stop scan</button></>}
 {mapping&&<MappingFields mapping={mapping} update={mapColumns}/>}
 <small>The file and document password stay in this browser. Only confirmed transaction fields and matches are submitted.</small></>}
 {statement&&<><ReviewSummary statement={statement} rows={rows}/>{statement.ocr&&<label className="tick"><input type="checkbox" required/>I compared the scanned rows, dates, amounts and totals with the original. OCR can miss rows or misread digits.</label>}<small>Edit or remove sensitive details before confirming. Possible matches start unchecked. Choose a match or a transfer for payments between your accounts.</small></>} {rows.map((r,i)=><div className="statementLine" key={r.entry.id}>
 {r.page&&<small>Page {r.page} · Row {i+1}{r.balance!=null?" · Balance Rs. "+money(r.balance):""}</small>}<label><input type="checkbox" disabled={busy||r.saved} checked={r.checked} onChange={()=>review(rows.map((x,j)=>j===i?{...x,checked:!x.checked}:x))}/> {r.entry.day} · {r.entry.description} · {r.entry.kind} {money(BigInt(r.entry.amount))} {r.saved?"(saved)":r.possible?"(possible duplicate)":""}</label>
 {r.checked&&!r.choice&&!r.saved&&<input aria-label={"Description "+(i+1)} required maxLength={100} value={r.entry.description} onChange={e=>review(rows.map((x,j)=>j===i?{...x,entry:{...x.entry,description:e.target.value}}:x))}/>}
 {!r.saved&&<select aria-label={"Action for "+r.entry.description} disabled={busy} value={r.choice} onChange={e=>review(rows.map((x,j)=>j===i?{...x,choice:e.target.value,checked:true}:x))}>
 <option value="">Post as {r.entry.kind.toLowerCase()}</option>
 {r.candidates.map(c=><option value={"match:"+c.id} key={c.id}>Match {c.kind} · {c.description}</option>)}
 {book.accounts.filter(a=>a.id!==(r.entry.source||r.entry.destination)).map(a=><option key={a.id} value={"transfer:"+a.id}>Transfer {r.entry.source?"to":"from"} {a.name}</option>)}
 </select>}
 {r.checked&&!r.choice&&r.entry.kind==="Expense"&&<input aria-label={"Category for "+r.entry.description} list="transaction-categories" placeholder="Category" maxLength={48} value={r.entry.category||""} onChange={e=>review(rows.map((x,j)=>j===i?{...x,entry:{...x.entry,category:e.target.value}}:x))}/>}
 {r.checked&&!r.choice&&r.entry.kind==="Income"&&<><label className="tick"><input type="checkbox" checked={!!r.entry.salary} onChange={e=>review(rows.map((x,j)=>j===i?{...x,entry:{...x.entry,salary:e.target.checked}}:x))}/> Salary · apply automatic split</label>
 {r.entry.salary&&<SalaryPreview book={book} amount={r.entry.amount}/>}</>}
 {r.checked&&!r.choice&&r.entry.kind==="Expense"&&book.pockets.items.length>0&&<select aria-label={"Pocket for "+r.entry.description} disabled={busy} value={r.entry.pocket||""} onChange={e=>review(rows.map((x,j)=>j===i?{...x,entry:{...x.entry,pocket:e.target.value||null}}:x))}>
 <option value="">Unassigned</option>{book.pockets.items.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}
 </select>}</div>)}
 </>:<>
 <label>{mode==="Account"?"Name":"Description"}<input name="name" required maxLength={mode==="Account"?60:100}/></label>
 <label>{mode==="Account"?"Opening balance":"Amount"} (PKR)<input key={mode} name="amount" onChange={e=>{try{changeAmount(paisas(e.target.value))}catch{changeAmount(0)}}} required inputMode="decimal" defaultValue={mode==="Account"?"0":""}/></label>
 {salary&&kind==="Income"&&<SalaryPreview book={book} amount={amount}/>}
 <label>Date<input name="day" type="date" required defaultValue={today()} max={today()}/></label></>}
 {error&&<p role="alert">{error}</p>}
 <div className="actions"><button className="primary" disabled={busy||!!rows.length&&!rows.some(r=>r.checked)}>{busy?"Working…":mode==="Import"?rows.length?"Confirm selected":"Review":"Save"}</button>
 <button type="button" disabled={busy} onClick={()=>dialog.current?.close()}>Cancel</button></div>
 </form></dialog></>}/>
}
