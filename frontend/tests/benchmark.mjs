// Run only against a fresh local fixture. Creates ten fictional owners and 100,000 journals.
import {request} from "@playwright/test"
import {randomUUID} from "node:crypto"
import {performance} from "node:perf_hooks"

if(process.env.PW_BROWSER_FIXTURE!=="yes"||process.env.PW_LOAD_FIXTURE!=="yes")
 throw Error("Requires an isolated fixture with PW_BROWSER_FIXTURE=yes and PW_LOAD_FIXTURE=yes")
const baseURL="http://127.0.0.1:8080/api/"
async function ok(response){
 if(!response.ok())throw Error(response.url()+" "+response.status())
 return response
}
const clients=await Promise.all(Array.from({length:10},async (_,index)=>{
 const client=await request.newContext({baseURL,timeout:60000})
 const data={username:"load_"+index+"_"+Date.now(),password:randomUUID()}
 const headers=async()=>({"X-CSRF-TOKEN":(await (await ok(await client.get("auth/csrf"))).json()).csrf})
 await ok(await client.post("auth/register",{data,headers:await headers()}))
 await ok(await client.post("auth/login",{form:data,headers:await headers()}))
 const auth=await headers()
 await ok(await client.post("accounts",{headers:auth,data:{name:"Synthetic "+index,kind:"Bank",opening:0,day:"2025-01-01"}}))
 const {accounts:[{id}]}=await (await ok(await client.get("book"))).json()
 for(let batch=0;batch<10;batch++){
  const entries=Array.from({length:1000},(_,i)=>({
   id:randomUUID(),source:id,day:"2025-01-"+String(i%28+1).padStart(2,"0"),
   kind:"Expense",description:"Synthetic "+(i+batch*1000),category:"Food",amount:100+i
  }))
  await ok(await client.post("entries",{headers:auth,data:{entries}}))
 }
 return {client,id}
}))
console.log("Seeded 10 × 10,000")
for(const route of (process.env.PW_BENCH_ROUTES||"book,book?compact=true").split(",")){
 const times=[]
 let bytes
 for(let round=0;round<7;round++){
  await Promise.all(clients.map(async ({client,id})=>{
   const start=performance.now()
   const response=await ok(await client.get(route))
   const body=await response.body()
   if(round>=2)times.push(performance.now()-start)
   bytes=body.length
   const parsed=JSON.parse(body)
   if(parsed.accounts.length!==1||parsed.accounts[0].id!==id||route.startsWith("book")&&parsed.entries.length!==10000)
    throw Error("Fixture isolation or count failed")
   await response.dispose()
  }))
 }
 times.sort((a,b)=>a-b)
 const p95=times[Math.ceil(times.length*.95)-1]
 console.log({route,bytes,n:times.length,p50:Math.round(times[24]),p95:Math.round(p95),pass:p95<500})
}
await Promise.all(clients.map(({client})=>client.dispose()))
