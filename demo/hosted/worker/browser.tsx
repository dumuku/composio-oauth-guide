import {useEffect,useState} from "react";
import {createRoot} from "react-dom/client";
import {SiteHeader,SiteFooter} from "../components/site-header";
import Home from "../app/page";
import {GuideWorkspace} from "../components/guide/guide-workspace";
import {getGuide} from "../lib/guides";
import type {Guide} from "../lib/schema";
function GuidePage({slug}:{slug:string}){
 const [guide,setGuide]=useState<Guide|null>(()=>getGuide(slug));
 const [failed,setFailed]=useState(false);
 useEffect(()=>{
  if(guide){document.title=guide.app.name+" integration guide | OAuth Guide for Composio";return;}
  fetch('/api/guide/'+encodeURIComponent(slug)).then(async r=>{
   if(!r.ok)throw Error();setGuide(await r.json());
  }).catch(()=>setFailed(true));
 },[guide,slug]);
 return guide?<GuideWorkspace guide={guide}/>:<p className="mx-auto max-w-6xl px-5 py-24">{failed?<>Guide unavailable. <a className="text-accent" href="/">Search again</a></>:"Opening the guide…"}</p>
}
const slug=location.pathname.split('/').filter(Boolean)[0];
createRoot(document.getElementById("root")!).render(<>
 <a href="#main" className="sr-only focus:not-sr-only">Skip to content</a>
 <SiteHeader/><main id="main" className="flex-1">{slug?<GuidePage slug={slug}/>:<Home/>}</main><SiteFooter/>
</>);
if(location.hash==="#library")requestAnimationFrame(()=>document.getElementById("library")?.scrollIntoView());
