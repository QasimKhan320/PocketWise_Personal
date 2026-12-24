import {test,expect} from "@playwright/test"
import {today,report} from "../book"
import {offset} from "../finance"

test("net principal changes assets without income or spending",()=>{
 const base={id:"a",day:today(),description:"Principal",source:null,destination:"a"}
 const r=report({accounts:[],entries:[{...base,kind:"Borrowed",amount:200},{...base,source:"a",destination:null,kind:"Repaid",amount:100}]},"","",today())
 expect([r.income,r.expenses,r.closing,r.principal]).toEqual([0n,0n,100n,100n])
})
test("Udhaar, reconciliation, analytics and offline privacy",async({page})=>{
 test.skip(process.env.PW_BROWSER_FIXTURE!=="yes")
 test.setTimeout(40000);page.setDefaultTimeout(5000)
 const root="http://127.0.0.1:3000"
 const req=page.request
 const headers=async()=>({"X-CSRF-TOKEN":(await (await req.get(root+"/api/auth/csrf")).json()).csrf})
 const login={username:"milestone_"+Date.now(),password:"Synthetic testing passphrase"}
 await req.post(root+"/api/auth/register",{headers:await headers(),data:login})
 await req.post(root+"/api/auth/login",{headers:await headers(),form:login})
 for(const name of ["Bank","Wallet"])await req.post(root+"/api/accounts",{headers:await headers(),data:{name,kind:name,day:today(),opening:0}})
 const book=async()=> (await (await req.get(root+"/api/book")).json())
 const [a,b]=(await book()).accounts
 const month=today().slice(0,7)
 const entries=[0,1,2,3,4,5].flatMap((n)=>[["Income",75000-n*3000,"Salary"],["Expense",14000-n*700,"Rent"],["Expense",9900+n*550,"Groceries"],["Expense",3600-n*200,"Transport"]].map(([kind,amount,category])=>({
  day:offset(month,-n)+"-01",id:crypto.randomUUID(),description:category,category,kind,amount:Number(amount)*100,source:kind==="Expense"?a.id:null,destination:kind==="Income"?a.id:null
 })))
 expect((await req.post(root+"/api/entries",{headers:await headers(),data:{entries}})).ok()).toBeTruthy()
 await req.put(root+"/api/plan/budget",{headers:await headers(),data:{month:month+"-01",category:"Rent",amount:1500000}})
 const click=(name:string)=>page.getByRole("button",{name,exact:true}).click({timeout:5000})
 const dialog=page.locator("dialog[open]")
 await page.goto(root)
 await click("Udhaar")
 await click("Record loan")
 await dialog.getByLabel("Contact alias").fill("Ali")
 await dialog.getByLabel("Amount (PKR)").fill("2000")
 await click("Save")
 await click("Record collection")
 await dialog.getByLabel("Amount (PKR)").fill("500")
 await click("Save")
 await expect(page.locator(".planner")).toContainText("1,500 left")
 const imported=async(account:string,amount:string,choice:string)=>{
  await click("Import")
  await dialog.getByRole("combobox",{name:"Account",exact:true}).selectOption(account)
  await dialog.getByLabel("Statement").setInputFiles({name:"test.csv",mimeType:"text/csv",buffer:Buffer.from("Date,Description,Amount\n"+today()+",Topup,"+amount)})
  await click("Review")
  await dialog.getByLabel("Action for Topup").selectOption({label:choice})
  if(choice.startsWith("Transfer"))await dialog.getByLabel("Confirmed credit date").fill(today())
  await click("Confirm selected")
  await expect(dialog).toHaveCount(0)
 }
 await imported(a.id,"-100","Transfer to Wallet")
 await imported(b.id,"100","Match Transfer · Topup")
 expect((await book()).entries.filter((e:{kind:string})=>e.kind==="Transfer")).toHaveLength(1)
 await click("Reconcile")
 await page.getByLabel("Statement account").selectOption(b.id)
 const closing=page.getByLabel("Statement closing balance (PKR)")
 await closing.fill("99")
 await expect(page.getByText("Verify statement")).toBeDisabled()
 await closing.fill("100")
 await click("Verify statement")
 await expect(page.getByText("Verified",{exact:true})).toBeVisible()
 await expect(page.getByRole("button",{name:"Assistant"})).toHaveCount(0)
 await click("+ Transaction")
 await dialog.getByRole("combobox",{name:"Account",exact:true}).selectOption(b.id)
 await dialog.getByLabel("Description").fill("Coffee")
 await dialog.getByLabel("Category").fill("Dining")
 await dialog.getByLabel("Amount (PKR)").fill("10")
 await click("Save")
 await expect(dialog).toHaveCount(0)
 await click("Reconcile")
 await page.getByLabel("Statement account").selectOption(b.id)
 await expect(page.getByText("Review again")).toBeVisible()
 await click("Analytics")
 await expect(page.locator(".dial b")).toContainText("100")
 await expect(page.locator(".facts")).toHaveCount(2)
 await expect(page.locator(".insights")).toContainText("27,510")
 if(process.env.PW_SCREENSHOTS)await page.screenshot({path:"../.tools/analytics.png",fullPage:true})
 await page.setViewportSize({width:360,height:810})
 for(const tab of ["Analytics","Udhaar","Reconcile","Overview"]){
  await click(tab)
  expect(await page.evaluate(()=>document.body.scrollWidth),tab).toBeLessThanOrEqual(360)
 }
 const assets=await page.evaluate(async()=>{
  await navigator.serviceWorker.ready
  return (await (await caches.open("pocketwise-public-v1")).keys()).map(r=>new URL(r.url).pathname)
 })
 expect(assets.sort()).toEqual(["/icon-192.png","/icon-512.png","/manifest.webmanifest","/offline.html"])
 await page.context().setOffline(true)
 await page.reload()
 await expect(page.getByText("PocketWise is offline")).toBeVisible()
})
