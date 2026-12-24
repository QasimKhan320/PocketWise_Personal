import {test,expect,Page} from "@playwright/test"
import {readFile} from "node:fs/promises"
import {zipSync,strToU8} from "fflate"
import {report,Entry,today} from "../book"
import {AmbiguousDate,detect,inferOrder,validate} from "../statement"
import {parsePages} from "../statementPdf"

const web="http://127.0.0.1:3000", direct="http://127.0.0.1:8080"
const setup=async(page:Page,empty=false)=>{
 const data={username:"release_"+crypto.randomUUID().slice(0,8),password:crypto.randomUUID()}
 const req=page.request
 const headers=async()=>({"X-CSRF-TOKEN":(await (await req.get(direct+"/api/auth/csrf")).json()).csrf})
 expect((await req.post(direct+"/api/auth/register",{data,headers:await headers()})).ok()).toBeTruthy()
 expect((await req.post(direct+"/api/auth/login",{form:data,headers:await headers()})).ok()).toBeTruthy()
 const post=async(route:string,data:unknown)=>req.post(direct+"/api/"+route,{data,headers:await headers()})
 for(const name of ["Bank","Wallet"])expect((await post("accounts",{
  name:empty?name+(name==="Bank"?" A":" B"):name,kind:name,opening:!empty&&name==="Bank"?1000000:0,day:"2025-11-29",requestKey:crypto.randomUUID()
 })).ok()).toBeTruthy()
 const snapshot=async(root=web)=> (await (await req.get(root+"/api/book")).json())
 const [bank,wallet]=(await snapshot(direct)).accounts
 await page.setViewportSize({width:360,height:780})
 await page.goto(web)
 await expect(page.locator(".hero h2")).toContainText(empty?"0":"10,000")
 const button=(name:string)=>page.getByRole("button",{name,exact:true})
 const dialog=page.locator("dialog[open]")
 const upload=async(buffer:Buffer,name="sample.csv")=>{
  await button("Import").click()
  await dialog.getByRole("combobox",{name:"Account",exact:true}).selectOption(bank.id)
  await dialog.getByLabel("Statement",{exact:true}).setInputFiles({buffer,name,mimeType:"application/octet-stream"})
  await button("Review").click()
 }
 return {bank,wallet,snapshot,button,dialog,post,upload}
}

test("calendar inference, chain order and HBL pages with missing headings",()=>{
 expect(inferOrder(["01/04/2025","01/20/2025"])).toBe("MDY")
 expect(inferOrder(["03/04/2025","20/04/2025"])).toBe("DMY")
 expect(()=>inferOrder(["01/04/2025"])).toThrow(AmbiguousDate)
 expect(detect(["Booking Date","Value Date","Description","Amount"]).date).toBe(0)
 const common={day:"2025-01-01",description:"Fee",signed:"-1.00"}
 expect(validate({format:"sample",lines:[common,common]}).sequence).toBe("ambiguous")
 expect(validate({format:"sample",lines:[{...common,day:"2025-01-03",balance:300n},
  {...common,balance:200n},{...common,day:"2025-01-02",balance:100n}]}).sequence).toBe("forward")
 const make=(lines:string[][])=>({height:800,pieces:lines.flatMap((row,i)=>row.map((text,c)=>({
  text,x:[62,121,190,393,470,545][c]-text.length*1.6,w:text.length*3.2,h:6,y:i*14
 })))})
 const parsed=parsePages([make([["Transaction Date","Value Date","Description","Debit","Credit","Balance"],
  ["24-01-2025","25-01-2025","Purchase","20.00","","80.00"]]),
  make([["23-01-2025","24-01-2025","Deposit","","100.00","100.00"],["","","Reference"]])])
 expect(parsed.format).toContain("HBL")
 expect(parsed.sequence).toBe("reverse")
 expect(parsed.lines[1].description).toBe("Deposit Reference")
})

test("two effective dates, opening continuity and transit coverage",()=>{
 const base={description:"Topup",amount:500000,source:"a",destination:"b"}
 const entries:Entry[]=[{...base,source:null,destination:"a",kind:"Opening",day:"2025-11-29",amount:1000000,id:"1"},
  {...base,kind:"Transfer",day:"2025-11-30",destinationDay:"2025-12-01",id:"2"}]
 const book={entries,accounts:[]}
 for(const [date,settled,transit] of [["2025-11-29",1000000n,0n],["2025-11-30",500000n,500000n],
  ["2025-12-01",1000000n,0n]] as const){
  const result=report(book,"","",date)
  expect(result.closing).toBe(report(book,"a","",date).closing+report(book,"b","",date).closing)
  expect([result.closing,result.closingTransit,result.closingOwned,result.income,result.expenses])
   .toEqual([settled,transit,1000000n,0n,0n])
 }
 const dec=report(book,"","2025-12-01","2025-12-31")
 expect([dec.opening,dec.openingTransit,dec.openingOwned,dec.transfers]).toEqual([500000n,500000n,1000000n,500000n])
 expect(report(book,"b","","2025-11-30").rows).toHaveLength(0)
 expect(report(book,"b","","2025-12-01").rows[0].dates).toBe("2025-12-01")
 expect(report(book,"","2025-11-30","2025-12-01").transfers).toBe(0n)
})

test("pending debit, explicit credit, scope and CSV/print parity",async({page})=>{
 test.skip(process.env.PW_BROWSER_FIXTURE!=="yes")
 page.setDefaultTimeout(6000)
 const {button,dialog,upload,snapshot,bank,wallet}=await setup(page)
 const csv=Buffer.from("Date,Description,Amount\n2025-11-30,=Topup,-5000")
 await upload(csv)
 await expect(dialog.getByLabel("Action for =Topup")).toHaveValue("pending")
 await button("Confirm selected").click()
 await expect(dialog).toHaveCount(0)
 await button("Reconcile").click()
 await page.getByLabel("Statement closing balance").fill("10000")
 await expect(button("Verify statement")).toBeDisabled()
 await page.getByLabel("Resolution").selectOption("transfer:"+wallet.id)
 await page.getByLabel("Confirmed credit date").fill("2025-12-01")
 await button("Resolve observation").click()
 await expect(page.getByText("Pending transfer",{exact:true})).toHaveCount(0)
 const directBook=await snapshot(direct)
 expect(directBook.entries).toEqual((await snapshot()).entries)
 expect(directBook.entries.find((e:Entry)=>e.kind==="Transfer")).toMatchObject({day:"2025-11-30",destinationDay:"2025-12-01",source:bank.id})
 await button("Overview").click()
 const print=await page.context().newPage()
 await print.setContent("<p>Date Description Amount</p><p>2025-11-30 Bank debit -5000.00</p>")
 const pdf=await print.pdf()
 await print.close()
 await upload(pdf,"activity.pdf")
 const journal=directBook.entries.find((e:Entry)=>e.kind==="Transfer")
 await dialog.getByLabel("Action for Bank debit").selectOption("match:"+journal.id)
 await button("Confirm selected").click()
 await expect(dialog).toHaveCount(0)
 const overlap=await snapshot()
 expect(overlap.links).toHaveLength(2)
 expect(new Set(overlap.links.map((link:{event:string})=>link.event)).size).toBe(1)
 expect(overlap.entries).toEqual(directBook.entries)
 await page.getByLabel("Through").fill("2025-11-30")
 await expect(page.locator(".positions")).toContainText("5,000")
 if(process.env.PW_SCREENSHOTS)await page.screenshot({path:"../.tools/transfer-report.png",fullPage:true})
 await expect(page.locator(".row").first()).toContainText("2025-11-30 → 2025-12-01")
 await page.emulateMedia({media:"print"})
 await expect(page.locator(".positions")).toBeVisible()
 await expect(page.locator(".pocketPanel")).toBeHidden()
 await page.emulateMedia({media:"screen"})
 const download=page.waitForEvent("download")
 await button("CSV").click()
 const content=await readFile(await (await download).path(),"utf8")
 expect(content).toContain("'=Topup")
 expect(content).toContain('"closingTransit","5000.00"')
 expect(content).toContain('"closingOwned","10000.00"')
 await page.getByRole("button",{name:/Wallet Rs/}).click()
 await expect(page.locator(".row")).toHaveCount(0)
 await page.getByLabel("Through").fill("2025-12-01")
 await expect(page.locator(".row")).not.toContainText("2025-11-30")
 await expect(page.locator(".row")).toContainText("2025-12-01")
 await upload(csv)
 await expect(button("Confirm selected")).toBeDisabled()
 await button("Cancel").click()
})

test("360px quick repeat by keyboard, archived history and independent demo tabs",async({page,context})=>{
 test.skip(process.env.PW_BROWSER_FIXTURE!=="yes")
 const {button,dialog,snapshot}=await setup(page)
 await page.getByRole("button",{name:/Bank Rs/}).click()
 for(let i=0;i<2;i++){
  await button("Quick expense").focus()
  await page.keyboard.press("Enter")
  await expect(dialog).toBeVisible()
  for(let step=0;step<8&&!await dialog.getByLabel("Description").evaluate(e=>e===document.activeElement);step++)await page.keyboard.press("Tab")
  await expect(dialog.getByLabel("Description")).toBeFocused()
  await page.keyboard.type("Snack "+i)
  await page.keyboard.press("Tab")
  await page.keyboard.type("20")
  await page.keyboard.press("Enter")
  await expect(dialog).toHaveCount(0)
 }
 await expect(page.locator(".hero h2")).toContainText("9,960")
 await button("Switch theme").click()
 await expect(page.locator(".night")).toBeVisible()
 await page.getByRole("button",{name:/Wallet Rs/}).click()
 page.once("dialog",d=>d.accept())
 await button("Archive empty account").click()
 await expect(page.getByRole("button",{name:/Wallet · Archived/})).toBeVisible()
 await button("+ Transaction").click()
 const account=dialog.getByRole("combobox",{name:"Account",exact:true})
 await expect(account).toHaveValue("")
 await expect(account.locator("option:enabled")).toHaveText(["Bank"])
 await page.keyboard.press("Escape")
 expect(await page.evaluate(()=>document.body.scrollWidth)).toBeLessThanOrEqual(360)
 const demo=await context.newPage(),other=await context.newPage()
 for(const tab of [demo,other])await tab.goto("http://localhost:4100")
 await demo.getByText("Simulate salary").click()
 await demo.getByText("Simulate transfer").click()
 await expect(demo.locator(".hero h2")).toContainText("198,500")
 await expect(other.locator(".hero h2")).toContainText("98,500")
 await other.getByText("Reset demo").click()
 await expect(demo.locator(".hero h2")).toContainText("198,500")
 expect(await context.cookies("http://localhost:4100")).toEqual([])
 expect(await demo.evaluate(()=>localStorage.length+sessionStorage.length)).toBe(0)
 expect((await snapshot()).entries).toHaveLength(3)
})

function workbook(){
 const xml=(s:string)=>strToU8('<?xml version="1.0" encoding="UTF-8"?>'+s)
 const main="http://schemas.openxmlformats.org/spreadsheetml/2006/main"
 const rel="http://schemas.openxmlformats.org/officeDocument/2006/relationships"
 const row=(n:number,values:string[])=>'<row r="'+n+'">'+values.map((v,i)=>
  '<c r="'+"ABCD"[i]+n+'" t="inlineStr"><is><t>'+v+'</t></is></c>').join("")+'</row>'
 return Buffer.from(zipSync({
  "xl/workbook.xml":xml('<workbook xmlns="'+main+'" xmlns:r="'+rel+'"><sheets><sheet name="Statement" sheetId="1" r:id="rId1"/></sheets></workbook>'),
  "xl/_rels/workbook.xml.rels":xml('<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="'+rel+'/worksheet" Target="worksheets/sheet1.xml"/></Relationships>'),
  "xl/worksheets/sheet1.xml":xml('<worksheet xmlns="'+main+'"><dimension ref="A1:D2"/><sheetData>'+
    row(1,["Booking Date","Value Date","Description","Amount"])+row(2,["12/19/2025","12/20/2025","Train","-75"])+'</sheetData></worksheet>')
 }))
}

test("XLSX, correctable spreadsheet errors, equal purchases, cancel and 1000-row preview",async({page})=>{
 test.skip(process.env.PW_BROWSER_FIXTURE!=="yes")
 page.setDefaultTimeout(6000)
 const {button,dialog,snapshot,upload}=await setup(page)
 await upload(workbook(),"book.xlsx")
 await expect(dialog).toContainText("2025-12-19 · Train")
 await button("Cancel").click()
 await upload(Buffer.from("Date,Description,Amount\n2025-12-19,Train,broken"))
 await dialog.getByLabel("amount",{exact:true}).fill("-75")
 await button("Review").click()
 await expect(dialog).toContainText("Train · Expense 75")
 await button("Cancel").click()
 expect((await snapshot()).entries).toHaveLength(1)
 const header="Date,Description,Amount\n"
 const data=Buffer.from(header+Array.from({length:1000},(_,i)=>"2025-12-19,Coffee "+i+",-15").join("\n"))
 await button("Import").click()
 await dialog.getByRole("combobox",{name:"Account",exact:true}).selectOption({label:"Bank"})
 await dialog.getByLabel("Statement",{exact:true}).setInputFiles({name:"thousand.csv",buffer:data,mimeType:"text/csv"})
 const start=Date.now()
 await button("Review").click()
 await expect(dialog).toContainText("1000 rows")
 const elapsed=Date.now()-start
 console.log("CSV preview ms",elapsed)
 expect(elapsed).toBeLessThan(3000)
 await button("Cancel").click()
 const same=Buffer.from(header+"2025-12-19,Bus,-50\n2025-12-19,Bus,-50")
 await upload(same)
 await dialog.getByRole("checkbox",{name:/possible duplicate/}).check()
 await button("Confirm selected").click()
 await expect(dialog).toHaveCount(0)
 expect((await snapshot()).entries).toHaveLength(3)
 await upload(same)
 await expect(button("Confirm selected")).toBeDisabled()
 await button("Cancel").click()
})

test("changing account IDs cannot attach another owner's statement evidence or leak records",async({page,browser})=>{
 test.skip(process.env.PW_BROWSER_FIXTURE!=="yes")
 const {bank,snapshot,post}=await setup(page)
 const second=await browser.newPage()
 try{
  const other=await setup(second)
  const secret=crypto.randomUUID()
  const entry={id:crypto.randomUUID(),kind:"Expense",description:secret,amount:100,day:today(),source:other.bank.id}
  expect((await other.post("entries",{entries:[entry]})).ok()).toBeTruthy()
  const match={row:crypto.randomUUID(),journal:entry.id,day:today(),amount:100,debit:true}
  for(const account of [bank.id,other.bank.id]){
   expect((await post("imports",{account,entries:[],matches:[match]})).status()).toBe(409)
  }
  expect(JSON.stringify(await snapshot())).not.toContain(secret)
  expect((await other.snapshot()).links).toHaveLength(0)
 }finally{await second.close()}
})
test("reference walkthrough in Personal, three scopes and re-import",async({page})=>{
 test.skip(process.env.PW_BROWSER_FIXTURE!=="yes")
 page.setDefaultTimeout(6500)
 const {bank:a,wallet:b,post,button,snapshot,upload,dialog}=await setup(page,true)
 const day=today()
 const entry=(kind:string,description:string,amount:number,source:string|null,destination:string|null,pocket?:string)=>
  ({id:crypto.randomUUID(),kind,description,amount,source,destination,day,pocket,category:pocket?"Food":"Uncategorized"})
 const pay=entry("Income","Salary",10000000,null,a.id)
 await post("entries",{entries:[pay]})
 let food=""
 for(const [name,amount] of [["Food",1500000],["Rent",3000000],["Savings",2000000]]){
  await post("pockets",{name})
  const pocket=(await snapshot()).pockets.items.find((p:{name:string})=>p.name===name)
  if(name==="Food")food=pocket.id
  expect((await post("pockets/moves",{id:crypto.randomUUID(),destination:pocket.id,amount})).ok()).toBeTruthy()
 }
 const lunch=entry("Expense","Groceries",150000,a.id,null,food)
 const transfer=entry("Transfer","Wallet top-up",500000,a.id,b.id)
 const command={entries:[lunch,transfer]}
 expect((await post("entries",command)).ok()).toBeTruthy()
 expect((await post("entries",command)).ok()).toBeTruthy()
 await page.reload()
 await expect(page.locator(".hero h2")).toContainText("98,500")
 await expect(page.locator(".pocketGrid")).toContainText("13,500")
 await expect(page.locator(".free strong")).toContainText("35,000")
 const csv=Buffer.from("Date,Description,Amount\n"+day+",Salary,100000\n"+day+",Groceries,-1500\n"+day+",Wallet top-up,-5000")
 await upload(csv)
 for(const e of [pay,lunch,transfer])await dialog.getByLabel("Action for "+e.description).selectOption("match:"+e.id)
 await button("Confirm selected").click()
 await expect(dialog).toHaveCount(0)
 const after=await snapshot()
 expect(after.entries).toHaveLength(3)
 expect(after.links).toHaveLength(3)
 expect(report(after,"","",day).expenses).toBe(150000n)
 expect(report(after,a.id,"",day).closing).toBe(9350000n)
 expect(report(after,b.id,"",day).closing).toBe(500000n)
 expect(report(after,b.id,"",day).income).toBe(0n)
 await page.setViewportSize({width:1280,height:960})
 await page.mouse.move(1,1)
 await page.evaluate(()=>{if(document.activeElement instanceof HTMLElement)document.activeElement.blur()})
 if(process.env.PW_SCREENSHOTS)await page.screenshot({path:"../.tools/portfolio.png",fullPage:true})
})
