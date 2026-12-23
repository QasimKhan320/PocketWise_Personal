import {useState,useEffect} from "react"
import {Download} from "lucide-react"

type Prompt=Event & {prompt:()=>Promise<void>}
export function Install(){
 const [event,set]=useState<Prompt>()
 useEffect(()=>{
  function capture(e:Event){e.preventDefault();set(e as Prompt)}
  window.addEventListener("beforeinstallprompt",capture)
  return ()=>window.removeEventListener("beforeinstallprompt",capture)
 },[])
 if(!event)return null
 return <button aria-label="Install PocketWise" onClick={async()=>{await event.prompt();set(undefined)}}><Download/> Install</button>
}
