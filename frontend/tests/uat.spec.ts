import {expect,test} from "@playwright/test"
import {today} from "../book"

test("Overview account carries into new forms and import rows precede confirmation at 1024x576",async({page})=>{
 test.skip(process.env.PW_BROWSER_FIXTURE!=="yes")
 test.setTimeout(45000)
 page.setDefaultTimeout(6500)
 await page.setViewportSize({width:1024,height:576})
 const root="http://127.0.0.1:3000"
 const api=page.request
 const headers=async()=>({"X-CSRF-TOKEN":(await (await api.get(root+"/api/auth/csrf")).json()).csrf})
 const login={username:"uat_"+Date.now(),password:crypto.randomUUID()}
 expect((await api.post(root+"/api/auth/register",{data:login,headers:await headers()})).ok()).toBeTruthy()
 expect((await api.post(root+"/api/auth/login",{form:login,headers:await headers()})).ok()).toBeTruthy()
 for(const [name,kind] of [["Meezan Bank","Bank"],["Easypaisa","Wallet"]]){
  const data={name,kind,opening:0,day:today()}
  expect((await api.post(root+"/api/accounts",{data,headers:await headers()})).ok()).toBeTruthy()
 }
 const book=async()=> (await (await api.get(root+"/api/book")).json())
 const [wallet,bank]=(await book()).accounts
 expect(bank.name).toBe("Meezan Bank")
 await page.goto(root)
 const dialog=page.locator("dialog[open]")
 const button=(name:string)=>page.getByRole("button",{name,exact:true})
 const account=dialog.getByRole("combobox",{name:"Account",exact:true})
 const actions=["Quick expense","+ Transaction","Import"]
 for(const action of actions){
  await button(action).click()
  await expect(account).toHaveValue("")
  expect(await account.evaluate(el=>(el as HTMLSelectElement).validity.valueMissing)).toBeTruthy()
  await button("Cancel").click()
 }
 await page.getByRole("button",{name:/Meezan Bank Rs/}).click()
 for(const action of actions){
  await button(action).click()
  await expect(account).toHaveValue(bank.id)
  await account.selectOption(wallet.id)
  await button("Cancel").click()
  await button(action).click()
  await expect(account).toHaveValue(bank.id)
  if(action==="Import")break
  await dialog.getByLabel("Description",{exact:true}).fill(action==="Quick expense"?"Breakfast":"Books")
  await dialog.getByLabel("Amount (PKR)",{exact:true}).fill(action==="Quick expense"?"1":"2")
  await button("Save").click()
  await expect(dialog).toHaveCount(0)
 }
 const entries=(await book()).entries
 expect(entries.map((e:{source:string})=>e.source)).toEqual([bank.id,bank.id])
 const csv=Buffer.from("Date,Description,Amount,Balance\n"+Array.from({length:160},(_,i)=>
   [today(),i===0?"Breakfast":"Item "+i,i===0?-1:-3,999-i*3].join(",")).join("\n"))
 const preview=async()=>{
  await dialog.getByLabel("Statement",{exact:true}).setInputFiles({name:"test.csv",mimeType:"text/csv",buffer:csv})
  await button("Review").click()
  await expect(dialog.getByRole("heading")).toContainText("Meezan Bank")
  await expect(dialog).toContainText("159 balance checks passed")
  await expect(dialog.getByRole("checkbox",{name:/Breakfast/})).not.toBeChecked()
  await expect(dialog.locator(".selectionCount")).toHaveText("159 selected")
 }
 await preview()
 const first=dialog.locator(".statementLine label").first()
 const confirm=button("Confirm selected")
 await expect(first).toBeInViewport({ratio:0.99})
 await expect(confirm).toBeInViewport({ratio:0.99})
 await button("Show all rows").click()
 await expect(first).toBeInViewport({ratio:0.99})
 await expect(confirm).toBeInViewport({ratio:0.99})
 const row=await first.boundingBox(),action=await confirm.boundingBox()
 expect(row!.y+row!.height).toBeLessThan(action!.y)
 if(process.env.PW_SCREENSHOTS)await page.screenshot({path:"../.tools/uat-preview.png"})
 await dialog.getByLabel("Description 2",{exact:true}).press("Enter")
 await expect(dialog).toBeVisible()
 await button("Cancel").click()
 expect((await book()).entries).toHaveLength(2)
 await button("Import").click()
 await preview()
 await confirm.click()
 await expect(dialog).toHaveCount(0)
 const after=await book()
 expect(after.entries).toHaveLength(161)
 expect(after.entries.every((e:{source:string})=>e.source===bank.id)).toBeTruthy()
 expect(after.links).toHaveLength(159)
 expect(after.links.every((e:{account:string})=>e.account===bank.id)).toBeTruthy()
 await expect(page.locator(".hero h2")).toContainText("-480")
 await page.getByRole("button",{name:/Easypaisa Rs/}).click()
 await expect(page.locator(".row")).toHaveCount(0)
 await button("Quick expense").click()
 await expect(account).toHaveValue(wallet.id)
 await button("Cancel").click()
})
