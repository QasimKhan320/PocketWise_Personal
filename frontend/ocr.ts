import type {Worker,Word} from "tesseract.js"
import type {Page,Piece} from "./statementPdf"

export type ScanLine={text:string,confidence:number}
export type Progress=(message:string)=>void
export type ScanPage=Page & {lines:ScanLine[]}

export function pageScale(width:number,height:number){
 if(!(width>0&&height>0))throw Error("Empty document.")
 return Math.min(3,2400/width,4000/height,Math.sqrt(6500000/(width*height)))
}

export async function photo(file:File){
 if(!/\.(png|jpe?g)$/i.test(file.name)||file.size>12000000)throw Error("Choose a PNG or JPEG up to 12 MB.")
 const bitmap=await createImageBitmap(file).catch(()=>{throw Error("Cannot open this photo. Try a PNG or JPEG.")})
 try{
  if(bitmap.width*bitmap.height>40000000)throw Error("Use a smaller photo, up to 40 megapixels.")
  const scale=Math.min(pageScale(bitmap.width,bitmap.height),Math.max(1,1650/bitmap.width))
  const canvas=document.createElement("canvas")
  canvas.width=Math.round(bitmap.width*scale)
  canvas.height=Math.round(bitmap.height*scale)
  const ctx=canvas.getContext("2d",{willReadFrequently:true})!
  ctx.fillStyle="white"
  ctx.fillRect(0,0,canvas.width,canvas.height)
  ctx.drawImage(bitmap,0,0,canvas.width,canvas.height)
  return canvas
 }finally{bitmap.close()}
}

// Darken colored amounts and reverse solid dark heading bands with white lettering.
function contrast(canvas:HTMLCanvasElement,threshold:boolean){
 const ctx=canvas.getContext("2d")!
 const {width,height}=canvas
 const frame=ctx.getImageData(0,0,width,height)
 const d=frame.data
 for(let y=0;y<height;y++){
  const start=y*width*4,end=start+width*4
  let dark=0
  for(let i=start;i<end;i+=4){
   d[i]=Math.min(d[i],d[i+1],d[i+2])
   if(d[i]<115)dark++
  }
  for(let i=start;i<end;i+=4){
   const v=dark>width*.62?255-d[i]:d[i]
   d[i]=d[i+1]=d[i+2]=threshold?(v<155?0:255):(v-135)*1.25+135
  }
 }
 ctx.putImageData(frame,0,0)
}

// Sparse recognition returns separate blocks per column. Restore visual lines.
function arrange(words:Word[],height:number):ScanPage{
 const pieces:Piece[]=[],lines:ScanLine[]=[]
 const rows:{y:number,h:number,words:Word[]}[]=[]
 const mid=(w:Word)=>(w.bbox.y0+w.bbox.y1)/2
 for(const word of words.filter(w=>w.text.trim()).sort((a,b)=>mid(a)-mid(b))){
  const y=mid(word),h=word.bbox.y1-word.bbox.y0
  const last=rows.at(-1)
  if(last&&y-last.y<=Math.max(h,last.h)*.58)last.words.push(word)
  else rows.push({y,h,words:[word]})
 }
 for(const row of rows){
  row.words.sort((a,b)=>a.bbox.x0-b.bbox.x0)
  lines.push({text:row.words.map(w=>w.text.trim()).join(" "),confidence:Math.min(...row.words.map(w=>w.confidence))})
  for(const {bbox:b,text} of row.words)pieces.push({x:b.x0,y:row.y,w:b.x1-b.x0,h:b.y1-b.y0,text:text.trim()})
 }
 return {height,lines,pieces}
}

export function localReader(signal?:AbortSignal){
 let worker:Worker|undefined
 let closed=false
 async function recognize(canvas:HTMLCanvasElement,mode:"table"|"receipt"|"verify",onError:()=>void){
  const {createWorker,OEM,PSM}=await import("tesseract.js")
  if(closed)throw Error()
  const root=location.origin+"/ocr"
  worker??=await createWorker("eng",OEM.LSTM_ONLY,{langPath:root,corePath:root,
   workerPath:root+"/worker.min.js",workerBlobURL:false,cacheMethod:"none",errorHandler:onError})
  if(closed){await worker.terminate();throw Error()}
  contrast(canvas,mode==="verify")
  await worker.setParameters({tessedit_pageseg_mode:mode==="receipt"?PSM.SINGLE_BLOCK:PSM.SPARSE_TEXT})
  const {data}=await worker.recognize(canvas,{}, {blocks:true,text:true})
  const words=(data.blocks??[]).flatMap(b=>b.paragraphs.flatMap(p=>p.lines.flatMap(l=>l.words)))
  return arrange(words,canvas.height)
 }
 return {
  async scan(canvas:HTMLCanvasElement,mode:"table"|"receipt"|"verify"){
   let stop:()=>void=()=>{}
   const interruption=new Promise<never>((_,reject)=>{stop=()=>reject(Error())})
   const timer=setTimeout(stop,90000)
   signal?.addEventListener("abort",stop)
   try{
    signal?.throwIfAborted()
    return await Promise.race([recognize(canvas,mode,stop),interruption])
   }catch{
    if(signal?.aborted)throw Error("Scan canceled. Nothing was saved.")
    throw Error("Local OCR failed. Reload PocketWise and try a smaller image or a spreadsheet export.")
   }finally{
    clearTimeout(timer)
    signal?.removeEventListener("abort",stop)
   }
  },
  async close(){closed=true;await worker?.terminate()}
 }
}
