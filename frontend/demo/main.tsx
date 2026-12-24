import React,{useState} from "react"
import {createRoot} from "react-dom/client"
import {Dashboard} from "../Dashboard"
import {Book,today} from "../book"
import "../style.css"
function sample():Book{
 const accounts=[{id:"bank",name:"Everyday account",kind:"Bank"},{id:"wallet",name:"Mobile wallet",kind:"Wallet"}]
 const day=today()
 return {accounts,entries:[
 {id:"1",day,kind:"Transfer",description:"Wallet top-up",source:"bank",destination:"wallet",amount:500000},
 {id:"2",day,kind:"Expense",description:"Groceries",source:"bank",destination:null,amount:150000},
 {id:"3",day,kind:"Income",description:"Monthly salary",source:null,destination:"bank",amount:10000000}
 ]}
}
function Demo(){
 const [book,set]=useState(sample)
 function generate(salary:boolean){
  const id=String(book.entries.length+1)
  set({...book,entries:[{id,day:today(),kind:salary?"Income":"Transfer",description:salary?"Demo salary":"Demo transfer",
   source:salary?null:"bank",destination:salary?"bank":"wallet",amount:salary?10000000:500000},...book.entries]})
 }
 function simulate(){
 const spending=["Coffee","Bus fare","Lunch","Books","Fuel"]
 const n=book.entries.length-3
 set({...book,entries:[{id:String(n+4),day:today(),kind:"Expense",description:spending[n%5],source:n%2?"wallet":"bank",destination:null,amount:[38000,15000,95000,160000,200000][n%5]},...book.entries]})
 }
 return <Dashboard book={book} actions={<><button onClick={()=>generate(true)}>Simulate salary</button><button onClick={()=>generate(false)}>Simulate transfer</button><button onClick={simulate}>Simulate purchase</button><button onClick={()=>set(sample())}>Reset demo</button></>} demo/>
}
createRoot(document.getElementById("root")!).render(<Demo/>)
