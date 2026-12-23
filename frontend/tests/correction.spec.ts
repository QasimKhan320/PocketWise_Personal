import {expect, test} from "@playwright/test"
import {today} from "../book"

test("expense correction survives a lost response and keeps one report row", async ({page}) => {
 test.skip(process.env.PW_BROWSER_FIXTURE !== "yes")
 const root = "http://127.0.0.1:3000"
 const api = page.request
 const headers = async () => ({"X-CSRF-TOKEN":(await (await api.get(root+"/api/auth/csrf")).json()).csrf})
 const login = {username:"correct_"+Date.now(),password:"Synthetic testing passphrase"}
 const post = async (path:string, data:Record<string,unknown>) => {
  const response = await api.post(root+"/api/"+path, {headers:await headers(), data})
  expect(response.ok(), path).toBeTruthy()
 }
 const snapshot = async () => (await api.get(root+"/api/book")).json()
 await post("auth/register", login)
 expect((await api.post(root+"/api/auth/login", {headers:await headers(),form:login})).status()).toBe(204)
 await post("accounts", {name:"Wallet",kind:"Wallet",opening:100000,day:today()})
 await post("pockets", {name:"Food"})
 const book = await snapshot()
 const pocket = book.pockets.items[0].id
 const source = book.accounts[0].id
 await post("pockets/moves", {id:crypto.randomUUID(),source:null,destination:pocket,amount:12000})
 const id = crypto.randomUUID()
 await post("entries",{entries:[{id,source,pocket,day:today(),kind:"Expense",description:"Coffee",amount:50000}]})
 await post("reconcile",{account:source,day:today(),closing:50000})

 await page.setViewportSize({width:360,height:800})
 await page.goto(root)
 const click = (name:string) => page.getByRole("button",{name,exact:true}).click({timeout:6000})
 const dialog = page.getByRole("dialog",{name:"Correct expense"})
 await click("Correct expense Coffee")
 await dialog.getByLabel("Corrected amount").fill("90")
 await dialog.getByLabel("Description").fill("Breakfast")
 await dialog.getByLabel("Category").fill("Dining")
 await expect(dialog).toContainText("Rs. 90 from Food")
 const attempts:string[] = []
 await page.route("**/api/entries/*/correct", async route => {
  attempts.push(route.request().headers()["idempotency-key"])
  const response = await route.fetch()
  if (attempts.length === 1 && response.ok()) await route.abort()
  else await route.fulfill({response})
 })
 await click("Save correction")
 await expect(dialog.getByRole("alert")).toBeVisible()
 expect((await snapshot()).corrections).toHaveLength(1)
 await click("Save correction")
 await expect(dialog).toHaveCount(0)
 expect(attempts).toHaveLength(2)
 expect(attempts[0]).toBeTruthy()
 expect(attempts[1]).toBe(attempts[0])
 await expect(page.locator(".hero h2")).toContainText("910")
 await expect(page.locator(".free strong")).toContainText("880")
 await expect(page.locator(".pocketGrid")).toContainText("30")
 await expect(page.locator(".row")).toHaveCount(2)
 const after = await snapshot()
 expect(after.corrections).toHaveLength(1)
 expect(after.corrections[0].original).toBe(id)
 expect(after.statements[0].reviewed).toBe(false)
 expect(after.entries.find((e:{kind:string}) => e.kind==="Expense")).toMatchObject({
  id:after.corrections[0].replacement,amount:9000,category:"Dining",description:"Breakfast"
 })
 await click("Correct expense Breakfast")
 await dialog.getByText("Previous versions (1)").click()
 await expect(dialog).toContainText("Coffee")
 expect(await dialog.evaluate(el=>el.scrollWidth<=el.clientWidth)).toBeTruthy()
 await click("Cancel")
 const csv = page.waitForEvent("download")
 await click("CSV")
 const text = await (await import("node:fs/promises")).readFile(await (await csv).path(),"utf8")
 expect(text).toContain("Breakfast")
 expect(text).not.toContain("Coffee")
 expect(text).not.toContain("ExpenseReversal")
})
