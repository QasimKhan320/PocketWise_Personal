import "./globals.css"
export const viewport={themeColor:"#103d35"}
export const metadata={manifest:"/manifest.webmanifest",icons:{icon:"/icon-192.png"},title:"PocketWise Personal"}
export default function Layout({children}:{children:React.ReactNode}){
 return <html lang="en"><body>{children}</body></html>
}

