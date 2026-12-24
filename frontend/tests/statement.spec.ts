import {test,expect} from "@playwright/test"
import {dateOf,normalize,validate,detect} from "../statement"
import {parsePages,Page} from "../statementPdf"

test("other providers, reordered fields, date order and reverse chronology",()=>{
 const c=detect(["Ref","Money Out","Money In","Txn Date","Narration","Balance"])
 const a=normalize(["001","-","Rs. 1,200.05","01/02/2025","Deposit","1,200.05"],c,"1")
 const b=normalize(["002","20","0.00","03-Feb-2025","Fee","1,180.05"],c,"2")
 expect(a.day).toBe("2025-02-01")
 expect(dateOf("01/02/2025","MDY")).toBe("2025-01-02")
 expect(b.signed).toBe("-20.00")
 expect(validate({lines:[b,a],format:"test"}).checks).toBe(1)
 expect(()=>normalize(["","-1","3","03-Feb-2025","Ambiguous","5"],c,"3")).toThrow(/Both/)
 expect(()=>normalize(["","+12","","03-Feb-2025","Conflict","5"],c,"3")).toThrow(/sign/)
})

function page(rows:string[][]):Page{
 const centers=[72,190,320,420,515]
 const pieces=rows.flatMap((cells,y)=>cells.flatMap((cell,col)=>
  cell.split("|").map((text,i)=>({x:centers[col]-cell.length*2.1+i*8,y:90+20*y,h:9,w:text.length*4.2,text}))))
 return {pieces:pieces.reverse(),height:800}
}
const heading=["Booking Date","Description","Credit","Debit","Available Balance"]
test("Meezan multi-page running balances detect bad signs and missing rows",()=>{
 const p1=page([heading,["01 Jan 2025","Deposit","+ PKR1,400.50","","PKR1,410.50"],["","Test branch"]])
 const p2=page([heading,["01 Jan 2025","ATM fee","","- PKR10.50","PKR1,400.00"]])
 const result=parsePages([p1,p2])
 expect(result.lines[0].description).toBe("Deposit Test branch")
 expect(result.lines[1].signed).toBe("-10.50")
 expect(()=>parsePages([p1,page([heading,["02 Jan 2025","Test","","50","PKR99.00"]])])).toThrow(/reconcile/)
 expect(()=>parsePages([p1,page([heading,["","Missing","","50","100"]])])).toThrow(/Incomplete/)
 expect(()=>parsePages([{pieces:[],height:800}])).toThrow(/selectable/)
})

test("unfamiliar PDF labels use explicit mapping and reject conflicting balances",()=>{
 const headers=["When","Event","Added","Taken","Total"]
 const p=page([headers,["25/01/2025","Top up","100.00","","120.00"],["27/01/2025","Taxi","","5.00","115.00"]])
 expect(()=>parsePages([p])).toThrow(/matching columns/)
 const mapping={row:0,headers,columns:{date:0,description:1,credit:2,debit:3,balance:4}}
 expect(parsePages([p],"DMY",mapping).lines.map(l=>l.signed)).toEqual(["100.00","-5.00"])
 expect(()=>parsePages([p],"DMY",{...mapping,columns:{...mapping.columns,credit:3,debit:2}})).toThrow(/reconcile/)
})

test("real two-page text PDF through PDF.js, preview, transfer-free commit, reimport and wallet mapping",async({page:app,context})=>{
 test.skip(process.env.PW_BROWSER_FIXTURE!=="yes")
 app.setDefaultTimeout(6000)
 const root="http://127.0.0.1:3000"
 const req=app.request
 const headers=async()=>({"X-CSRF-TOKEN":(await (await req.get(root+"/api/auth/csrf")).json()).csrf})
 const login={username:"import_"+Date.now(),password:"Synthetic test profile password"}
 await req.post(root+"/api/auth/register",{headers:await headers(),data:login})
 await req.post(root+"/api/auth/login",{headers:await headers(),form:login})
 await req.post(root+"/api/accounts",{headers:await headers(),data:{name:"Test bank",kind:"Bank",day:"2025-01-01",opening:1000}})
 const print=await context.newPage()
 const row=(list:string[])=>"<div class='row'>"+list.map(s=>"<div>"+s+"</div>").join("")+"</div>"
 const banner="<h2>Test Bank &nbsp; Account Statement</h2>"
 await print.setContent(`<style>
 @page{size:A4;margin:0}body{margin:0;font:11px Arial}
 section{position:relative;height:1040px;padding:35px}
 section+section{break-before:page}
 .row{display:grid;grid-template-columns:16% 29% 19% 17% 19%;text-align:center;line-height:22px}
 footer{position:absolute;bottom:28px}
 </style><section>${banner}
 <p>Account title / Account number / IBAN</p><br>
 <div style="display:grid;grid-template-columns:170px 170px"><b>Opening Balance</b><b>Closing Balance</b><span>PKR10.00</span><span>PKR1,400.00</span></div>
 <div style="height:160px"></div>
 ${row(heading)}
 ${row(["02 Jan 2025","Raast fund transfer<br>From test contact<br>Ref 000","<span>+</span> PKR1,500.00","","PKR1,510.00"])}
 ${row(["02 Jan 2025","ATM fee","","- PKR10.00","PKR1,500.00"])}
 <footer>1 &nbsp; 25 Jan 2025, 06:00</footer></section>
 <section>${banner}${row(heading)}
 ${row(["02 Jan 2025","ATM cash withdrawal<br>Branch 001","","- PKR100.00","PKR1,400.00"])}
 <footer>2 &nbsp; 25 Jan 2025, 06:00</footer></section>`)
 const pdf=await print.pdf({preferCSSPageSize:true})
 await print.close()
 await app.goto(root)
 const button=(name:string)=>app.getByRole("button",{name,exact:true}).click()
 const dialog=app.locator("dialog[open]")
 const upload=async(buffer:Buffer,name="bank.pdf")=>{
  await button("Import")
  await dialog.getByLabel("Statement",{exact:true}).setInputFiles({buffer,name,mimeType:name.endsWith("pdf")?"application/pdf":"text/csv"})
  await button("Review")
 }
 await upload(pdf)
 await expect(dialog).toContainText("Meezan-style statement · 3 rows")
 await expect(dialog).toContainText("4 balance checks passed")
 await expect(dialog).toContainText("From test contact")
 await expect(dialog).not.toContainText("IBAN")
 expect((await (await req.get(root+"/api/book")).json()).entries).toHaveLength(1)
 const transferAction=dialog.getByLabel(/Action for Raast/)
 await expect(transferAction).toHaveValue("pending")
 await transferAction.selectOption({label:"Post as income"})
 if(process.env.PW_SCREENSHOTS)await app.screenshot({path:"../.tools/import-review.png"})
 await button("Confirm selected")
 await expect(app.locator(".hero h2")).toContainText("1,400")
 await upload(pdf)
 await expect(dialog.getByText("Confirm selected")).toBeDisabled()
 await button("Cancel")
 await upload(Buffer.from("When,Reason,InflowPK,OutflowPK\n04/01/2025,Snacks,,45.25"),"wallet.csv")
 const set=(label:string,n:string)=>dialog.getByRole("combobox",{name:label,exact:true}).selectOption(n)
 await set("Date","0");await set("Description","1");await set("Credit","2");await set("Debit","3")
 await button("Review")
 await dialog.getByLabel(/How should we read/).selectOption("DMY")
 await button("Review")
 await expect(dialog).toContainText("Snacks · Expense 45.25")
 await button("Cancel")
})
