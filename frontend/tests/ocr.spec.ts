import {test,expect,Page} from "@playwright/test"
import {compare} from "../receipt"

const receipt=["CORNER MARKET","Date 2025-01-25","Subtotal 100.00","Tax 25.50","TOTAL PKR 125.50","PAID PKR 125.50"]
const scan=(text:string[])=>text.map(text=>({text,confidence:96}))
test("receipt safeguards reject ambiguous, unpaid and contradictory readings",()=>{
 const a=scan(receipt)
 expect(compare(a,a)).toMatchObject({amount:"125.50",verified:true,day:"2025-01-25"})
 const other=scan(receipt.map(s=>s.replace("125.50","725.50")))
 expect(compare(a,other)).toMatchObject({amount:"",verified:false})
 for(const extra of ["UNPAID","Refund","Amount Due 125.50","Cash 200.00","Total 5.50","USD 125.50","25 Jan 2025","Total PKR 1O0.00"]){
  expect(compare(a,scan([...receipt,extra])).verified,extra).toBe(false)
 }
 const bill=scan(["Power Company","Amount Payable Within Due Date PKR 1,234.56"])
 expect(compare(bill,bill)).toMatchObject({amount:"1234.56",verified:false})
 const ambiguous=scan(receipt.map(s=>s.replace("2025-01-25","01/02/2025")))
 expect(compare(ambiguous,ambiguous).verified).toBe(false)
 const weak=scan(receipt)
 weak[4].confidence=71
 expect(compare(weak,a).verified).toBe(false)
 const cash=scan(["Shop","Date 2025-01-25","Subtotal 450","Tax 50","Grand Total Rs. 500.00","Cash 1000","Change 500"])
 expect(compare(cash,cash)).toMatchObject({amount:"500.00",verified:false})
 const missing=scan(["Subtotal 450","Tax 50","Cash 1000","Change 500"])
 expect(compare(missing,missing).amount).toBe("")
})

const root="http://127.0.0.1:3000"
async function session(page:Page){
 test.setTimeout(120000)
 const req=page.request
 const headers=async()=>({"X-CSRF-TOKEN":(await (await req.get(root+"/api/auth/csrf")).json()).csrf})
 const login={username:"ocr_"+Date.now(),password:"Synthetic test profile password"}
 await req.post(root+"/api/auth/register",{headers:await headers(),data:login})
 await req.post(root+"/api/auth/login",{headers:await headers(),form:login})
 const create=await req.post(root+"/api/accounts",{headers:await headers(),data:{name:"Test bank",kind:"Bank",day:"2025-01-01",opening:100000}})
 expect(create.ok()).toBeTruthy()
 await page.goto(root)
 const dialog=page.locator("dialog[open]")
 const book=async()=> (await (await req.get(root+"/api/book")).json())
 const click=(name:string)=>page.getByRole("button",{name,exact:true}).click({timeout:10000})
 return {dialog,book,click}
}
async function image(page:Page,rows:string[][]){
 const data=await page.evaluate(rows=>{
  const canvas=document.createElement("canvas")
  const table=rows[0].length>1
  canvas.width=table?1800:950
  canvas.height=120+rows.length*90
  const ctx=canvas.getContext("2d")!
  ctx.fillStyle="white";ctx.fillRect(0,0,canvas.width,canvas.height)
  if(table){ctx.fillStyle="#6f207f";ctx.fillRect(20,46,1760,64)}
  ctx.font=table?"bold 31px Arial":"42px Arial"
  ctx.textAlign=table?"center":"left"
  rows.forEach((row,i)=>row.forEach((cell,j)=>{
   ctx.fillStyle=table&&!i?"white":table&&j===2?"#09b676":table&&j===3?"#f74444":"black"
   ctx.fillText(cell,table?[185,565,916,1235,1575][j]:80,90+i*90)
  }))
  return canvas.toDataURL().split(",")[1]
 },rows)
 return {buffer:Buffer.from(data,"base64"),mimeType:"image/png",name:"sample.png"}
}

test("local receipt OCR, mandatory confirmation, replay and possible duplicates",async({page})=>{
 test.skip(process.env.PW_BROWSER_FIXTURE!=="yes")
 const {dialog,book,click}=await session(page)
 await page.setViewportSize({width:390,height:844})
 const photo=await image(page,receipt.map(s=>[s]))
 const scanPhoto=async(file:typeof photo)=>{
  await click("Scan receipt")
  await dialog.getByLabel("Receipt image").setInputFiles(file)
  await dialog.getByLabel("Paid from").selectOption({label:"Test bank"})
  await expect(dialog.getByLabel(/Auto-save/)).toHaveCount(0)
  await click("Read receipt")
  await expect(dialog.getByRole("heading")).not.toHaveText("Scan a receipt or bill",{timeout:35000})
 }
 await click("Scan receipt")
 await dialog.getByLabel("Receipt image").setInputFiles(photo)
 await dialog.getByLabel("Paid from").selectOption({label:"Test bank"})
 await click("Read receipt")
 await click("Stop scan")
 await expect(dialog).toContainText("Scan canceled")
 await click("Cancel")
 await scanPhoto(photo)
 await expect(dialog.getByLabel("Total (PKR)")).toHaveValue("125.50")
 await expect(dialog).toContainText("Both scans found")
 expect(await dialog.evaluate(el=>el.scrollWidth<=el.clientWidth)).toBeTruthy()
 if(process.env.PW_SCREENSHOTS)await page.screenshot({path:"../.tools/receipt-mobile.png"})
 expect((await book()).entries).toHaveLength(1)
 await click("Save expense")
 await expect(dialog).toBeVisible()
 expect((await book()).entries).toHaveLength(1)
 await dialog.getByLabel(/I paid this bill/).check()
 await click("Save expense")
 await expect(dialog).toContainText("Recorded Rs. 125.50 from Test bank")
 await click("Done")
 await expect(page.locator(".hero h2")).toContainText("874.50")
 const record=(await book()).entries.find((e:{kind:string})=>e.kind==="Expense")
 expect(record).toMatchObject({amount:12550,day:"2025-01-25",description:"CORNER MARKET"})
 await click("Scan receipt")
 await dialog.getByLabel("Receipt image").setInputFiles(photo)
 await dialog.getByLabel("Paid from").selectOption({label:"Test bank"})
 await click("Read receipt")
 await expect(dialog).toContainText("already recorded")
 await click("Cancel")
 await scanPhoto(await image(page,[...receipt,"THANK YOU"].map(s=>[s])))
 await expect(dialog).toContainText("Possible duplicate")
 await click("Cancel")
 await scanPhoto(await image(page,[...receipt,"UNPAID"].map(s=>[s])))
 await expect(dialog).toContainText("Possible duplicate")
 await dialog.getByLabel("Total (PKR)").fill("125.25")
 await dialog.getByLabel(/I paid this bill/).check()
 await click("Save expense")
 await expect(dialog).toContainText("Recorded Rs. 125.25")
 expect((await book()).entries).toHaveLength(3)
})

test("scanned bank image and image-only PDF both require review and reconcile",async({page,context})=>{
 test.skip(process.env.PW_BROWSER_FIXTURE!=="yes")
 const {dialog,book,click}=await session(page)
 const photo=await image(page,[["Booking Date","Description","Credit","Debit","Available Balance"],
  ["25 Jan 2025","Deposit","+ PKR1,500.00","","PKR2,500.00"],["26 Jan 2025","Taxi","","- PKR100.00","PKR2,400.00"]])
 const print=await context.newPage()
 await print.setContent('<style>@page{size:A4;margin:0}body{margin:0}</style><img width="790" src="data:image/png;base64,'+photo.buffer.toString("base64")+'">')
 const pdf=await print.pdf({preferCSSPageSize:true})
 await print.close()
 for(const file of [photo,{name:"scan.pdf",mimeType:"application/pdf",buffer:pdf}]){
  await click("Import")
  await dialog.getByLabel("Statement",{exact:true}).setInputFiles(file)
  await click("Review")
  await expect(dialog).toContainText("1 balance checks passed",{timeout:30000})
  await expect(dialog).toContainText("Taxi · Expense 100")
  await click("Confirm selected")
  await expect(dialog).toBeVisible()
  await dialog.getByLabel(/I compared the scanned rows/).check()
  if(file===photo)await click("Cancel")
  else await click("Confirm selected")
 }
 await expect(page.locator(".hero h2")).toContainText("2,400")
 expect((await book()).entries).toHaveLength(3)
})
