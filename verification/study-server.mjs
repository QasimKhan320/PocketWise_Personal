// Local usability sessions only. Serve the built single-page UI and keep
// the normal preview's hardcoded API rewrite entirely out of the test run.
import {createServer,request} from "node:http"
import {createReadStream,readdirSync} from "node:fs"
import {extname,join} from "node:path"

const host="127.0.0.2"
const origin="http://"+host+":3310"
const types={".html":"text/html; charset=utf-8",".css":"text/css",".js":"text/javascript",
 ".mjs":"text/javascript",".json":"application/json",".webmanifest":"application/manifest+json",
 ".png":"image/png",".woff2":"font/woff2",".wasm":"application/wasm",".svg":"image/svg+xml"}
const files=new Map([["/",".next/server/app/index.html"]])
function include(root,prefix){
 for(const entry of readdirSync(root,{withFileTypes:true})){
  const path=join(root,entry.name),url=prefix+"/"+entry.name
  if(entry.isDirectory())include(path,url)
  else if(entry.isFile())files.set(url,path)
 }
}
include("public","")
include(".next/static","/_next/static")
createServer((req,res)=>{
 const reject=status=>{res.writeHead(status);res.end()}
 if(req.headers.host!==host+":3310"||(req.headers.origin&&req.headers.origin!==origin))return reject(403)
 const path=req.url.split("?")[0]
 if(path.startsWith("/api/")){
  const headers={host:host+":8310"}
  for(const name of ["content-type","cookie","x-csrf-token","accept"]){
   if(req.headers[name])headers[name]=req.headers[name]
  }
  const api=request({hostname:host,port:8310,path:req.url,method:req.method,headers},reply=>{
   res.writeHead(reply.statusCode,{...reply.headers,"cache-control":"no-store"})
   reply.pipe(res)
  })
  api.on("error",()=>res.headersSent?res.destroy():reject(502))
  req.pipe(api)
  return
 }
 if(req.method!=="GET"||!files.has(path))return reject(404)
 const file=files.get(path)
 res.setHeader("Content-Type",types[extname(file)]||"application/octet-stream")
 res.setHeader("Cache-Control","no-store")
 createReadStream(file).on("error",()=>res.destroy()).pipe(res)
}).listen(3310,host)
