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
import {preview,RowProblem,Fixes} from "../imports"
import {Statement,Mapping,MappingNeeded,AmbiguousDate} from "../statement"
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
 const [problem,repair]=useState<RowProblem>()
 const edits=useRef<Fixes>({})
 const [statement,report]=useState<Statement>()
 const [mapping,mapColumns]=useState<Mapping>()
 const scan=useRef<AbortController|null>(null)
 const [progress,setProgress]=useState("")
 const [locked,unlock]=useState(false),[ambiguous,ask]=useState("")
 const [exceptions,onlyExceptions]=useState(false),[limit,more]=useState(40)
 const [sequence,orderRows]=useState("")
 const [quick,quickMode]=useState(false)
 function clearImport(){edits.current={};repair(undefined);review([]);report(undefined);mapColumns(undefined);unlock(false);ask("");orderRows("");more(40);onlyExceptions(false);fail("")}
 const dialog=useRef<HTMLDialogElement>(null)
 const form=useRef<HTMLFormElement>(null)
 const [requestId,setRequestId]=useState("")
 const [account,chooseAccount]=useState("")
 useEffect(()=>{
  if(requestId)dialog.current?.showModal()
 },[requestId])
 useEffect(()=>{
  if(statement&&dialog.current)dialog.current.scrollTop=0
 },[statement])
 const lastActive=useRef(Date.now())
 const channel=useRef<BroadcastChannel|null>(null)
 async function load(){
  const res=await fetch("/api/book?compact=true",{cache:"no-store"})
  if(res.status===401||res.status===403){set(null);review([]);return}
  if(!res.ok)throw Error("Could not open Personal. Check the local API and reload.")
  lastActive.current=Date.now()
  const snapshot=await res.json()
  if(snapshot.entryFormat==="compact-v1"){
   type Row=[string,string,string,string,number,string|null,string|null,string|null,string|null,string,boolean,number]
   snapshot.entries=snapshot.entries.map(([id,day,kind,description,amount,source,destination,destinationDay,pocket,category,salary,covered]:Row):Entry=>
    ({id,day,kind,description,amount,source,destination,destinationDay,pocket,category,salary,covered}))
  }
  set(snapshot)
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
  if(res.status===422)throw Error("Insufficient funds in the affected pockets. Refresh to see current balances.")
  if(res.status===409&&idempotencyKey)throw Error("This entry changed or is linked to another record. Refresh and check its history.")
  if(res.status===409)throw Error("Check for duplicates or linked plans. Refresh if this record has changed.")
  if(!res.ok)throw Error("Unable to save. Check the details and try again.")
  await load()
 }
 if(book===undefined)return <main className="wrap heading"><h1>PocketWise Personal</h1><p>{error||"Opening your ledger…"}</p></main>
 if(book===null)return <Access refresh={async()=>{await load();channel.current?.postMessage("login")}}/>
 if(!book.accounts.length)return <Onboard write={write} exit={exit}/>
 const active={...book,accounts:book.accounts.filter(a=>!a.archived)}
 const selectedAccount=active.accounts.find(a=>a.id===account)
 function open(name:string,scope="",fast=false){
  // A form owns its selection until closed. Reopening starts from the current Overview.
  const initial=scope?active.accounts.find(a=>a.id===scope):
   active.accounts.length===1?active.accounts[0]:undefined
  chooseAccount(initial?.id??"")
  quickMode(fast)
  mark(false);changeAmount(0);clearImport();change(name);fail("");type("Expense")
  setRequestId(crypto.randomUUID())
 }
 async function submit(event:FormEvent<HTMLFormElement>){
  event.preventDefault()
  if(busy)return
  if(mode!=="Account"&&!selectedAccount){fail("Choose an active account first.");return}
  const data=new FormData(event.currentTarget)
  const field=(name:string)=>String(data.get(name)??"")
  fail("");lock(true)
  try{
   let body
   if(mode==="Account"){
    body={requestKey:requestId,name:field("name"),kind:field("kind"),opening:paisas(field("amount")),day:field("day")}
   }else if(mode==="Import"){
    if(!rows.length){
     if(problem){
      const values=edits.current[problem.row]??={}
      for(const cell of problem.cells){
       const value=field("repair-"+cell.column)
       if(value!==cell.value)values[cell.column]=value
      }
     }
     scan.current=new AbortController()
     const result=await preview(data.get("file") as File,account,book!.entries,[
      ...book!.pending.filter(p=>p.account===account).map(p=>p.row_id),
      ...book!.links.filter(l=>l.account===account).map(l=>l.row_id),
      ...book!.corrections.filter(c=>c.source===account||c.destination===account).map(c=>c.original)
     ],field("order"),field("password"),mapping,false,setProgress,scan.current.signal,edits.current)
     if(scan.current.signal.aborted)throw Error("Scan canceled.")
     const password=form.current?.elements.namedItem("password") as HTMLInputElement|null
     if(password)password.value=""
     report(result.statement);review(result.rows)
     onlyExceptions(result.rows.some(r=>(r.uncertain||r.possible)&&!r.saved))
     orderRows(result.statement.sequence==="ambiguous"?"":result.statement.sequence||"")
     return
    }
    const selected=rows.filter(r=>r.checked)
    if(!sequence&&selected.filter(r=>!r.choice&&(r.entry.pocket||r.entry.salary)).length>1)
     throw Error("Confirm the posting order before applying pocket allocations.")
    if(sequence==="reverse")selected.reverse()
    const pending=selected.filter(r=>r.choice==="pending").map(({entry:e})=>({
     row:e.id,day:e.day,description:e.description,amount:e.amount,debit:!!e.source}))
    const matches=selected.filter(r=>r.choice.startsWith("match:")).map(({entry,choice})=>({
     row:entry.id,journal:choice.slice(6),day:entry.day,amount:entry.amount,debit:!!entry.source}))
    const posts=selected.filter(r=>!r.choice.startsWith("match:")&&r.choice!=="pending")
    const entries=posts.map(({entry,choice,otherDay,journal})=>{
     if(!entry.description.trim())throw Error("Each selected row needs a description.")
     if(!choice)return {...entry,id:journal}
     const other=choice.slice(9)
     if(!otherDay)throw Error("Confirm the other posting date or leave this transfer pending.")
     const day=entry.source?entry.day:otherDay,destinationDay=entry.source?otherDay:entry.day
     if(day>destinationDay)throw Error("The receiving account cannot be credited before the debit.")
     return {...entry,id:journal,day,destinationDay,kind:"Transfer",source:entry.source||other,destination:entry.destination||other,category:"",salary:false,pocket:null}
    })
    body={account,matches,entries,pending,observations:posts.map(r=>r.entry.id),requestKey:requestId}
   }else{
    const entry:Entry={id:requestId,kind,day:field("day"),description:field("name"),amount:paisas(field("amount")),
     destinationDay:kind==="Transfer"?field("destinationDay")||field("day"):null,
     pocket:kind==="Expense"?field("pocket")||null:null,category:field("category"),salary:kind==="Income"&&salary,
     source:kind==="Income"||kind==="Refund"?null:account,destination:kind==="Expense"?null:kind==="Transfer"?field("to"):account}
    if(entry.destinationDay&&entry.destinationDay<entry.day)throw Error("Credit date must be on or after the debit.")
    if(!entry.amount||entry.source===entry.destination)throw Error("Choose different accounts and a positive amount.")
    body={entries:[entry]}
   }
   await write(mode==="Account"?"accounts":mode==="Import"?"imports":"entries",body)
   dialog.current?.close()
  }catch(e){if(e instanceof MappingNeeded)mapColumns(e.mapping);if(e instanceof RowProblem)repair(e);if(e instanceof AmbiguousDate)ask(e.sample);if(e instanceof Error&&e.message.includes("PDF is locked"))unlock(true);fail(e instanceof Error?e.message:"Could not save.")}
  finally{lock(false);setProgress("");scan.current=null}
 }
 const options=active.accounts.map(a=><option key={a.id} value={a.id}>{a.name}</option>)
 const shown=rows.map((r,i)=>({r,i})).filter(({r})=>!exceptions||(r.uncertain||r.possible)&&!r.saved)
 const splits=rows.filter(r=>r.checked&&!r.choice&&(r.entry.pocket||r.entry.salary)).length
 async function archive(id:string){
  if(!confirm("Archive this account? Its history will remain available."))return
  try{await write("accounts/"+id,undefined,"DELETE")}catch{alert("Check for a nonzero balance, a scheduled payment or a pending transfer.")}
 }
 return <Dashboard book={book} archive={archive} correct={correct} install={<Install/>}
 sections={{Udhaar:<Udhaar book={active} write={write}/>,Analytics:<Analytics book={book}/>,Reconcile:<Reconcile book={book} write={write}/>}}
 count={alerts(book).length} planning={<Planning book={active} write={write}/>} notifications={<Notifications book={book} write={write}/>} exit={exit} pockets={<SmartPockets pool={book.pockets} write={write}/>} actions={scope=><>
 <button className="primary" disabled={!options.length} onClick={()=>open("Transaction",scope,true)}>Quick expense</button>
 <button onClick={()=>open("Account")}>+ Account</button>
 <button disabled={!options.length} onClick={()=>open("Transaction",scope)}>+ Transaction</button>
 <button disabled={!options.length} onClick={()=>open("Import",scope)}>Import</button>
 {correction&&<CorrectExpense book={book} entry={correction} write={write} close={()=>correct(undefined)}/> }
 {!!options.length&&<Receipt book={active} write={write}/>}
 <dialog className={mode==="Import"?statement?"statementDialog reviewing":"statementDialog":""} ref={dialog} onClose={()=>{if(mode==="Import"){form.current?.reset();clearImport()}}} onCancel={e=>{if(busy)e.preventDefault()}}>
 <form key={requestId} ref={form} onSubmit={submit} onKeyDown={e=>{
  if(rows.length&&e.key==="Enter"&&e.target instanceof HTMLInputElement)e.preventDefault()
 }}>
 <h2>{statement?"Review · "+selectedAccount?.name:quick?"Quick expense":mode}</h2>
 {mode==="Account"?<label>Type<select name="kind"><option>Bank</option><option>Wallet</option><option>Cash</option></select></label>:<>
 {mode==="Transaction"&&!quick&&<label>Type<select value={kind} onChange={e=>type(e.target.value)}><option>Expense</option><option>Income</option><option>Transfer</option><option>Refund</option></select></label>}
 <datalist id="transaction-categories">{categoryList(book).map(c=><option key={c} value={c}/>)}</datalist>
 {mode==="Transaction"&&!quick&&(kind==="Expense"||kind==="Refund")&&<label>Category<input name="category" placeholder="Uncategorized" maxLength={48} list="transaction-categories"/></label>}
 {mode==="Transaction"&&kind==="Income"&&<label className="tick"><input type="checkbox" checked={salary} onChange={e=>mark(e.target.checked)}/> Salary · apply automatic split</label>}
 {!statement&&<label>Account<select name="account" required value={account} onChange={e=>chooseAccount(e.target.value)} disabled={busy}>
 {!account&&<option value="" disabled>Choose an account</option>}{options}
 </select></label>}
 {mode==="Transaction"&&kind==="Expense"&&<><label>Spend from<select name="pocket"><option value="">Unassigned</option>{book.pockets.items.map(p=><option value={p.id} key={p.id}>{p.name} · Rs. {money(BigInt(p.balance))}</option>)}</select></label><small>Any shortfall comes from unassigned money.</small></>}
 {kind==="Transfer"&&<label>To<select name="to" key={account} required defaultValue="">
 <option value="" disabled>Choose a destination</option>{active.accounts.filter(a=>a.id!==account).map(a=><option value={a.id} key={a.id}>{a.name}</option>)}</select></label>}</>}
 {mode==="Import"?<>
 {!rows.length&&<><p>Use a Meezan or HBL text PDF, mapped CSV or XLSX. Experimental scans accept a clear PNG or JPEG up to 12 MB, or CSV or XLSX up to 2 MB. Images and PDF pages without text are read locally with English OCR. Include all column headings.</p>
 <input type="file" aria-label="Statement" name="file" required disabled={busy} accept=".csv,.xlsx,.pdf,.png,.jpg,.jpeg" onChange={e=>{clearImport()}}/>
 {ambiguous&&<label>How should we read {ambiguous}?<select name="order" required defaultValue=""><option disabled value="">Choose the date order</option><option value="DMY">Day first</option><option value="MDY">Month first</option></select></label>}
 {locked&&<label>PDF password<input type="password" autoComplete="off" name="password" disabled={busy}/></label>}
 {progress&&<><p role="status">{progress}</p><button type="button" onClick={()=>scan.current?.abort()}>Stop scan</button></>}
 {problem&&<fieldset key={problem.row}><legend>Correct row {problem.row} and review again</legend>
 {problem.cells.map(c=><label key={c.column}>{c.label}<input name={"repair-"+c.column} defaultValue={c.value}/></label>)}</fieldset>}
 {mapping&&<MappingFields mapping={mapping} update={mapColumns}/>}
 <small>The file and document password stay in this browser. Only confirmed transaction fields and matches are submitted.</small></>}
 {statement&&<>
 <ReviewSummary statement={statement} rows={rows}/>
 <div className="bar">
 <small>Showing {Math.min(shown.length,limit)} of {shown.length} {exceptions?"exceptions":"rows"}</small>
 {rows.some(r=>(r.uncertain||r.possible)&&!r.saved)&&<button type="button" aria-pressed={exceptions} onClick={()=>{onlyExceptions(!exceptions);more(40)}}>{exceptions?"Show all rows":"Show exceptions"}</button>}
 </div>
 <div className="statementRows" key={String(exceptions)} role="region" aria-label="Transaction preview" tabIndex={0}>
 {shown.slice(0,limit).map(({r,i})=><div className="statementLine" key={r.entry.id}>
 {r.page&&<small>Page {r.page} · Row {i+1}{r.balance!=null?" · Balance Rs. "+money(r.balance):""}</small>}<label><input type="checkbox" disabled={busy||r.saved} checked={r.checked} onChange={()=>review(rows.map((x,j)=>j===i?{...x,checked:!x.checked}:x))}/> {r.entry.day} · {r.entry.description} · {r.entry.kind} {money(BigInt(r.entry.amount))} {r.saved?"(saved)":r.possible?"(possible duplicate)":r.choice==="pending"?"(pending)":""}</label>
 {r.checked&&!r.choice.startsWith("match:")&&!r.saved&&<input aria-label={"Description "+(i+1)} required maxLength={100} value={r.entry.description} onChange={e=>review(rows.map((x,j)=>j===i?{...x,entry:{...x.entry,description:e.target.value}}:x))}/>}
 {!r.saved&&<select aria-label={"Action for "+r.entry.description} disabled={busy} value={r.choice} onChange={e=>review(rows.map((x,j)=>j===i?{...x,choice:e.target.value,checked:true}:x))}>
 <option value="pending">Pending transfer · review later</option>
 <option value="">Post as {r.entry.kind.toLowerCase()}</option>
 {r.candidates.map(c=><option value={"match:"+c.id} key={c.id}>Match {c.kind} · {c.description}</option>)}
 {active.accounts.filter(a=>a.id!==(r.entry.source||r.entry.destination)).map(a=><option key={a.id} value={"transfer:"+a.id}>Transfer {r.entry.source?"to":"from"} {a.name}</option>)}
 </select>}
 {r.checked&&r.choice.startsWith("transfer:")&&<label>{r.entry.source?"Confirmed credit date":"Confirmed debit date"}<input type="date" required min={r.entry.source?r.entry.day:undefined} max={r.entry.source?today():r.entry.day} value={r.otherDay} onChange={e=>review(rows.map((x,j)=>i===j?{...x,otherDay:e.target.value}:x))}/></label>}
 {r.checked&&!r.choice&&r.entry.kind==="Expense"&&<input aria-label={"Category for "+r.entry.description} list="transaction-categories" placeholder="Category" maxLength={48} value={r.entry.category||""} onChange={e=>review(rows.map((x,j)=>j===i?{...x,entry:{...x.entry,category:e.target.value}}:x))}/>}
 {r.checked&&!r.choice&&r.entry.kind==="Income"&&<><label className="tick"><input type="checkbox" checked={!!r.entry.salary} onChange={e=>review(rows.map((x,j)=>j===i?{...x,entry:{...x.entry,salary:e.target.checked}}:x))}/> Salary · apply automatic split</label>
 {r.entry.salary&&<SalaryPreview book={book} amount={r.entry.amount}/>}</>}
 {r.checked&&!r.choice&&r.entry.kind==="Expense"&&book.pockets.items.length>0&&<select aria-label={"Pocket for "+r.entry.description} disabled={busy} value={r.entry.pocket||""} onChange={e=>review(rows.map((x,j)=>j===i?{...x,entry:{...x.entry,pocket:e.target.value||null}}:x))}>
 <option value="">Unassigned</option>{book.pockets.items.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}
 </select>}</div>)}
 {shown.length>limit&&<button type="button" onClick={()=>more(limit+40)}>Show more rows</button>}
 </div>
 {statement.ocr&&<label className="tick"><input type="checkbox" required/>I compared the scanned rows, dates, amounts and totals with the original. OCR can miss rows or misread digits.</label>}
 </>}
 {statement?.sequence==="ambiguous"&&splits>1&&<label>Which transaction happened first?<select required value={sequence} onChange={e=>orderRows(e.target.value)}><option value="">Choose order for pocket splits</option><option value="forward">First row</option><option value="reverse">Last row</option></select></label>}
 </>:<>
 <label>{mode==="Account"?"Name":"Description"}<input name="name" required maxLength={mode==="Account"?60:100}/></label>
 <label>{mode==="Account"?"Opening balance":"Amount"} (PKR)<input key={mode} name="amount" onChange={e=>{try{changeAmount(paisas(e.target.value))}catch{changeAmount(0)}}} required inputMode="decimal" defaultValue={mode==="Account"?"0":""}/></label>
 {salary&&kind==="Income"&&<SalaryPreview book={book} amount={amount}/>}
 {quick?<input type="hidden" name="day" value={today()}/>:<label>Date<input name="day" type="date" required defaultValue={today()} max={today()}/></label>}
 {kind==="Transfer"&&<label>Credit date (blank for same day)<input name="destinationDay" type="date" max={today()}/></label>}</>}
 {error&&<p role="alert">{error}</p>}
 <div className="actions">{statement&&<span className="selectionCount">{rows.filter(r=>r.checked).length} selected</span>}
 <button className="primary" disabled={busy||!!rows.length&&!rows.some(r=>r.checked)}>{busy?"Working…":mode==="Import"?rows.length?"Confirm selected":"Review":"Save"}</button>
 <button type="button" disabled={busy} onClick={()=>dialog.current?.close()}>Cancel</button></div>
 </form></dialog></>}/>
}
