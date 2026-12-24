import {Mapping,Field,Statement} from "./statement"
import {Entry,money} from "./book"

export function MappingFields({mapping,update}:{mapping:Mapping,update:(m:Mapping)=>void}){
 const fields:Field[]=["date","description","amount","debit","credit","balance"]
 return <fieldset className="mapping"><legend>Map statement columns</legend>
 <small>Choose date and description. For money, choose a signed amount or separate debit and credit columns. Running balance is optional.</small>
 <div className="pair">{fields.map(k=><label key={k}>{k[0].toUpperCase()+k.slice(1)}
 <select value={mapping.columns[k]??""} onChange={e=>update({...mapping,columns:{...mapping.columns,[k]:e.target.value===""?undefined:Number(e.target.value)}})}>
 <option value="">Unused</option>{mapping.headers.map((v,i)=><option key={i} value={i}>{v}</option>)}
 </select></label>)}</div></fieldset>
}

export function ReviewSummary({statement,rows}:{statement:Statement,rows:{entry:Entry,checked:boolean,choice:string}[]}){
 const totals=rows.reduce((r,{entry})=>{
  r[entry.kind==="Income"?0:1]+=BigInt(entry.amount)
  return r
 },[0n,0n])
 const matched=rows.filter(r=>r.checked&&r.choice.startsWith("match:")).length
 return <section className="splitPreview"><strong>{statement.format} · {rows.length} rows</strong>
 <small>{statement.checks?statement.checks+" balance checks passed":"No running balance checks available"} · {matched} matched to existing records</small>
 <details><summary>Statement totals and review tips</summary>
 <div className="bar"><span>Credits</span><b>Rs. {money(totals[0])}</b></div>
 <div className="bar"><span>Debits</span><b>Rs. {money(totals[1])}</b></div>
 {statement.opening!=null&&<div className="bar">Opening balance <b>Rs. {money(statement.opening)}</b></div>}
 {statement.closing!=null&&<div className="bar">Closing balance <b>Rs. {money(statement.closing)}</b></div>}
 <small>Totals cover the whole file. Edit sensitive descriptions before saving. Possible matches start unchecked. Transfer wording starts as pending until you choose an action.</small>
 </details>
 </section>
}
