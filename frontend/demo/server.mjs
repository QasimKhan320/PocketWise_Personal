import {build} from "esbuild"
import {createServer} from "node:http"
import {basename} from "node:path"
const bundle=await build({entryPoints:["demo/main.tsx"],bundle:true,minify:true,write:false,outdir:"dist",jsx:"automatic",define:{"process.env.NODE_ENV":'"production"'}})
const files=new Map(bundle.outputFiles.map(f=>["/"+basename(f.path),f.contents]))
files.set("/",'<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>PocketWise • Simulator</title><link rel="stylesheet" href="/main.css"><div id="root"></div><script src="/main.js"></script></html>')
createServer((req,res)=>{
 res.setHeader("Content-Security-Policy","default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'none'; form-action 'none'; base-uri 'none'; frame-ancestors 'none'")
 res.setHeader("Cache-Control","no-store")
 if(req.headers.host!=="localhost:4100"||req.method!=="GET"||!files.has(req.url)){res.writeHead(404);res.end();return}
 res.setHeader("Content-Type",req.url==="/"?"text/html; charset=utf-8":req.url.endsWith("css")?"text/css":"text/javascript")
 res.end(files.get(req.url))
}).listen(4100,"127.0.0.1",()=>console.log("Fictional demo at http://localhost:4100"))
