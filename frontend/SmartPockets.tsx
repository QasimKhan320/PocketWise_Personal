import {FormEvent,useState,useRef} from "react"
import {ArrowRightLeft,Pencil,Plus} from "lucide-react"
import {money,paisas} from "./book"
import type {Write} from "./Access"

export type Pocket={id:string,name:string,balance:string}
export type Pool={items:Pocket[],unassigned:string}
type Action="New pocket"|"Move money"|"Rename pocket"|"Archive pocket"

export function SmartPockets({pool,write}:{pool:Pool,write:Write}){
 const dialog=useRef<HTMLDialogElement>(null)
 const [mode,set]=useState<Action>("New pocket")
 const [selected,pick]=useState<Pocket>()
 const [source,from]=useState(""),[destination,to]=useState("")
 const [busy,lock]=useState(false),[error,fail]=useState("")
 const [id,request]=useState("")
 function open(action:Action,item?:Pocket){
  set(action);pick(item);fail("");request(crypto.randomUUID())
  from("");to(item?.id||pool.items[0]?.id||"")
  dialog.current?.showModal()
 }
 const available=BigInt(pool.items.find(p=>p.id===source)?.balance??pool.unassigned)
 const options=[{id:"",name:"Unassigned",balance:pool.unassigned},...pool.items]
 async function submit(e:FormEvent<HTMLFormElement>){
  e.preventDefault()
  const data=new FormData(e.currentTarget)
  lock(true);fail("")
  try{
   if(mode==="Move money"){
    const amount=paisas(String(data.get("amount")))
    if(!amount||source===destination)throw Error("Use a positive amount and two different locations.")
    if(BigInt(amount)>available)throw Error("There isn’t enough money in the source.")
    await write("pockets/moves",{id,source:source||null,destination:destination||null,amount})
   }else if(mode==="Archive pocket")await write("pockets/"+selected!.id,undefined,"DELETE")
   else await write(selected?"pockets/"+selected.id:"pockets",{name:data.get("name")},selected?"PATCH":"POST")
   dialog.current?.close()
  }catch(e){fail((e as Error).message)}
  finally{lock(false)}
 }
 return <section className="card pocketPanel">
 <div className="bar"><h2>Smart Pockets</h2><div className="actions">
 <button onClick={()=>open("New pocket")}><Plus/>New pocket</button>
 {!!pool.items.length&&<button onClick={()=>open("Move money")}><ArrowRightLeft/>Move money</button>}</div></div>
 <p>Current amounts across all accounts · Independent of report filters</p>
 <div className="pocketGrid">
 <div className="free"><span>Unassigned</span><strong>Rs. {money(BigInt(pool.unassigned))}</strong></div>
 {pool.items.map(p=><div key={p.id}><div className="bar"><span>{p.name}</span>
 <button aria-label={"Edit "+p.name} onClick={()=>open("Rename pocket",p)}><Pencil/></button></div>
 <strong>Rs. {money(BigInt(p.balance))}</strong>
 <button className="link" onClick={()=>open("Move money",p)}>Allocate</button></div>)}
 </div>
 {!pool.items.length&&<p>Start with a pocket for rent, food or savings. Moving money here won’t change your bank balance.</p>}
 {BigInt(pool.unassigned)<0n&&<p role="alert">Coverage gap Rs. {money(-BigInt(pool.unassigned))} · Rs. 0 available to allocate. Release money from a pocket or record missing income.</p>}
 <dialog ref={dialog} onCancel={e=>{if(busy)e.preventDefault()}}>
 <form key={id} onSubmit={submit}>
 <h2>{mode}</h2>
 {mode==="Move money"?<>
 <label>From pocket<select value={source} onChange={e=>{from(e.target.value);if(e.target.value===destination)to(source)}}>
 {options.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
 <small>Available Rs. {money(available>0n?available:0n)}</small>
 <label>To pocket<select value={destination} onChange={e=>to(e.target.value)}>{options.map(p=><option key={p.id} disabled={p.id===source} value={p.id}>{p.name}</option>)}</select></label>
 <label>Amount (PKR)<input required inputMode="decimal" name="amount"/></label>
 <small>Select Unassigned as the destination to release money.</small>
 </>:mode==="Archive pocket"?<p>Archive {selected?.name}? Past activity will be preserved.</p>:<>
 <label>Pocket name<input name="name" required maxLength={48} defaultValue={selected?.name} placeholder="Groceries"/></label>
 {selected&&<button disabled={busy||BigInt(selected.balance)!==0n} type="button" onClick={()=>set("Archive pocket")}>Archive empty pocket</button>}
 </>}
 {error&&<p role="alert">{error}</p>}
 <div className="actions"><button className="primary" disabled={busy}>{mode==="Archive pocket"?"Archive":"Save"}</button>
 <button type="button" disabled={busy} onClick={()=>dialog.current?.close()}>Cancel</button></div>
 </form></dialog>
 </section>
}
