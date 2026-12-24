import {FormEvent, useEffect, useRef, useState} from "react"
import type {Write} from "./Access"
import {today, decimal, Entry, paisas} from "./book"
import {categoryList, PersonalBook, rs} from "./planning"

type Props = {book: PersonalBook, entry: Entry, write: Write, close: () => void}

export function CorrectExpense({book, entry, write, close}: Props) {
 const dialog = useRef<HTMLDialogElement>(null)
 const [day,setDay]=useState(entry.day)
 const [credit,setCredit]=useState(entry.destinationDay||entry.day)
 const [amount, setAmount] = useState(decimal(BigInt(entry.amount)))
 const [description, setDescription] = useState(entry.description)
 const [category, setCategory] = useState(entry.category ?? "Uncategorized")
 const [busy, setBusy] = useState(false)
 const [error, setError] = useState("")
 const [key] = useState(() => crypto.randomUUID())
 useEffect(() => { dialog.current?.showModal() }, [])

 const account = book.accounts.find(a => a.id === (entry.source||entry.destination))
 const pocket = book.pockets.items.find(p => p.id === entry.pocket)
 const history = []
 const predecessors = new Map(book.corrections.map(c => [c.replacement,c]))
 let previous = predecessors.get(entry.id)
 while (previous) {
  history.push(previous)
  previous = predecessors.get(previous.original)
 }
 const blocked = book.accounts.some(a=>a.archived&&(a.id===entry.source||a.id===entry.destination))
  ? "This account is archived."
  : book.plan.paid.some(p => p.journal === entry.id)
  ? "This expense is linked to a scheduled payment."
  : book.links.some(l => l.journal === entry.id)
  ? "This entry is matched to a statement."
  : entry.pocket && !pocket ? "The original pocket is archived." : ""

 let value = 0
 try { value = paisas(amount) } catch { /* Show the format hint below. */ }
 const covered = Math.min(entry.covered ?? 0, value)
 const nextCategory = category.trim() || "Uncategorized"
 const changed = day!==entry.day || (entry.kind==="Transfer"&&credit!==(entry.destinationDay||entry.day)) || value !== entry.amount || description.trim() !== entry.description || nextCategory !== entry.category

 async function submit(event: FormEvent<HTMLFormElement>) {
  event.preventDefault()
  if (blocked || busy || !changed || !value || !description.trim()) return
  setBusy(true)
  setError("")
  try {
   await write("entries/"+entry.id+"/correct", {
    day, destinationDay:entry.kind==="Transfer"?credit:null, amount: value, description: description.trim(), category: nextCategory
   }, "POST", key)
   close()
  } catch (e) {
   if (e instanceof TypeError) {
    setError("Could not confirm the save. Retry with the same details to check the result safely.")
   } else {
    setError(e instanceof Error ? e.message : "Could not save the correction.")
   }
   setBusy(false)
  }
 }

 return <dialog ref={dialog} aria-labelledby="correction-title" onClose={close}
   onCancel={event => { if (busy) event.preventDefault() }}>
  <form onSubmit={submit}>
   <h2 id="correction-title">Correct {entry.kind.toLowerCase()}</h2>
   <section className="splitPreview">
    <strong>{entry.description} · {rs(entry.amount)}</strong>
    <p>{account?.name} · {entry.day}</p>
    {history.length > 0 && <details>
     <summary>Previous versions ({history.length})</summary>
     {history.map(h => <p key={h.original}>{h.day}{h.destinationDay?" → "+h.destinationDay:""} · {h.description} · {h.category} · {rs(h.amount)}</p>)}
    </details>}
   </section>
   {blocked ? <p>{blocked} Corrections are unavailable for this entry.</p> : <>
    <label>Posting date<input type="date" required value={day} max={today()} onChange={e=>setDay(e.target.value)}/></label>
    {entry.kind==="Transfer"&&<label>Credit date<input type="date" required min={day} max={today()} value={credit} onChange={e=>setCredit(e.target.value)}/></label>}
    {entry.salary&&<small>Uses the original split. A decrease requires enough money left in each pocket.</small>}
    <label>Corrected amount (PKR)
     <input required inputMode="decimal" value={amount} disabled={busy} onChange={e=>setAmount(e.target.value)}/>
    </label>
    <label>Description
     <input required maxLength={100} value={description} disabled={busy} onChange={e=>setDescription(e.target.value)}/>
    </label>
    <label>Category
     <input list="correction-categories" maxLength={48} value={category} disabled={busy} onChange={e=>setCategory(e.target.value)}/>
    </label>
    <datalist id="correction-categories">{categoryList(book).map(c=><option key={c} value={c}/>)}</datalist>
    {value > 0 ? <section className="splitPreview">
     <div className="bar">Account balance change <strong>{rs(entry.source?entry.amount-value:value-entry.amount)}</strong></div>
     {pocket && <p>New split · {rs(covered)} from {pocket.name} and {rs(value-covered)} from Unassigned</p>}
    </section> : <small>Enter a positive amount with up to two decimal places.</small>}
    <small>Saving reverses the original and records a replacement. Affected statements will need review.</small>
   </>}
   {error && <p role="alert">{error}</p>}
   <div className="actions">
    {!blocked && <button className="primary" disabled={busy || !value || !changed || !description.trim()}>
      {busy ? "Saving…" : "Save correction"}
    </button>}
    <button type="button" disabled={busy} onClick={close}>{blocked ? "Close" : "Cancel"}</button>
   </div>
  </form>
 </dialog>
}
