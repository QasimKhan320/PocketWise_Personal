import {FormEvent,useState} from "react"
import {Layers,KeyRound,ArrowRight,Wallet,ShieldCheck} from "lucide-react"
import {today,paisas} from "./book"

type Mode="login"|"register"|"recover"
const titles={login:"Welcome back",register:"Create your profile",recover:"Reset your password"}
const labels={login:"Sign in",register:"Create profile",recover:"Reset password"}

export function Access({refresh}:{refresh:()=>Promise<void>}){
 const [mode,set]=useState<Mode>("login")
 const [username,name]=useState(""),[code,save]=useState("")
 const [error,fail]=useState(""),[busy,lock]=useState(false)
 function switchTo(next:Mode){set(next);fail("");save("")}
 async function submit(event:FormEvent<HTMLFormElement>){
  event.preventDefault()
  const data=new FormData(event.currentTarget)
  const fields={username,password:String(data.get("password"))}
  fail("");lock(true)
  try{
   const token=await fetch("/api/auth/csrf",{cache:"no-store"})
   if(!token.ok)throw Error("The Personal API is unavailable. Check that it is running.")
   const {csrf}=await token.json()
   const login=mode==="login"
   const res=await fetch("/api/auth/"+mode,{method:"POST",
    headers:{"X-CSRF-TOKEN":csrf,"Content-Type":login?"application/x-www-form-urlencoded":"application/json"},
    body:login?new URLSearchParams(fields):JSON.stringify({...fields,code:data.get("code")})})
   if(res.status===429)throw Error("Too many attempts. Please wait one minute.")
   if(res.status===409)throw Error("That username is unavailable. Choose another.")
   if(!res.ok)throw Error(res.status===401?(login?"Check your username and password.":"Check your username and recovery code."):"Check your entries and try again.")
   if(login){await refresh()}
   else save((await res.json()).code)
  }catch(e){fail(e instanceof Error?e.message:"Unable to reach Personal.")}
  finally{lock(false)}
 }
 return <main className="access"><section className="cover">
 <div className="brand"><Layers/> PocketWise</div>
 <div><small>PERSONAL &nbsp; / &nbsp; PKR</small>
 <h1>Every account.<br/>One spending plan.</h1>
 <p>Set aside money for the things that matter. Spend from any account and see what’s left in each pocket.</p>
 <div className="sample"><div className="bar"><span>Example allocation</span><b>Rs. 50,000</b></div>
 <div className="segments"><i/><i/><i/></div>
 <div className="bar"><span>Rent · 50%</span><span>Food · 30%</span><span>Free · 20%</span></div></div></div>
 <div className="hint"><ShieldCheck/> No bank login required</div></section>
 <section className="accessForm">{code?<div>
 <KeyRound/><h2>Save your recovery code</h2>
 <p>This is the only way to reset the password for <b>{username}</b>. Save it privately now. It appears once and is replaced after a reset.</p>
 <code>{code}</code>
 <button className="primary" onClick={()=>switchTo("login")}>I saved it · Sign in <ArrowRight/></button>
 </div>:<form key={mode} onSubmit={submit}>
 <h2>{titles[mode]}</h2>
 <p>{mode==="recover"?"Enter the recovery code you saved when you set up your profile.":mode==="login"?"Sign in to your private workspace.":"Use a unique password for PocketWise. Keep your bank details private."}</p>
 <label>Username<input name="username" value={username} onChange={e=>name(e.target.value)} required pattern="[A-Za-z0-9_]{3,32}" autoComplete="username" title="3–32 letters, numbers or underscores" /></label>
 {mode==="register"&&<small>3–32 letters, numbers or underscores.</small>}
 {mode==="recover"&&<label>Recovery code<input required name="code" autoComplete="off" maxLength={128}/></label>}
 <label>{mode==="recover"?"New password":"Password"}<input name="password" type="password" autoComplete={mode==="login"?"current-password":"new-password"} required minLength={15} maxLength={128}/></label>
 {mode!=="login"&&<small>Use at least 15 characters.</small>}
 {error&&<p role="alert">{error}</p>}
 <button className="primary" disabled={busy}>{busy?"Please wait…":labels[mode]} <ArrowRight/></button>
 <button type="button" disabled={busy} onClick={()=>switchTo(mode==="login"?"register":"login")}>{mode==="login"?"Create a profile":"Back to sign in"}</button>
 {mode==="login"&&<button type="button" className="link" disabled={busy} onClick={()=>switchTo("recover")}>Forgot password?</button>}
 </form>}</section></main>
}

export type Write=(path:string,body:unknown,method?:string,idempotencyKey?:string)=>Promise<void>

export function Onboard({write,exit}:{write:Write,exit:()=>void}){
 const [requestKey]=useState(()=>crypto.randomUUID())
 const [busy,lock]=useState(false),[error,fail]=useState("")
 async function create(e:FormEvent<HTMLFormElement>){
  e.preventDefault()
  const form=new FormData(e.currentTarget)
  lock(true);fail("")
  try{await write("accounts",{requestKey,kind:form.get("kind"),name:form.get("name"),day:form.get("day"),opening:paisas(String(form.get("amount")))})}
  catch(e){fail((e as Error).message)}
  finally{lock(false)}
 }
 return <main className="setup"><section><div className="bar"><span className="brand"><Layers/> PocketWise</span><button onClick={exit}>Sign out</button></div>
 <form onSubmit={create}>
 <Wallet/><h1>Add your first account</h1>
 <p>Use a nickname and a starting balance in PKR. This records money you already have. You can split it into pockets next.</p>
 <label>Account type<select name="kind"><option>Bank</option><option>Wallet</option><option>Cash</option></select></label>
 <label>Account name<input name="name" placeholder="Everyday account" required maxLength={60}/></label>
 <label>Opening balance (PKR)<input inputMode="decimal" name="amount" placeholder="0.00" required/></label>
 <label>Opening date<input type="date" name="day" max={today()} defaultValue={today()} required/></label>
 {error&&<p role="alert">{error}</p>}
 <button className="primary" disabled={busy}>Open my dashboard <ArrowRight/></button>
 </form></section></main>
}
