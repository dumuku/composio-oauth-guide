import {assets,index} from "assets:app";
import {lookUp,research} from "../lib/live";
import {createFreeResearcher} from "../lib/research/free";
import {readComposioFacts} from "../lib/research/composio";
import {storage} from "./store";
import {readStarter} from "../lib/research/starter";
const MODEL="gemini-3.5-flash-lite", timeoutMs=280000;
const supported=new Set("IN US CA AU NZ SG IL JP KR ZA BR MX AE SA QA TW PH MY ID TH VN TR AR NG KE EG PK BD LK NP CL CO PE UY OM KW GH KZ MA RS UA".split(" "));
const json=(value:any,status=200)=>Response.json(value,{status,headers:{"cache-control":"no-store"}});
function eligibility(request:any,env:any){
 const country=request.cf?.country||request.headers.get("cf-ipcountry");
 if(!env.DB||!env.GEMINI_API_KEY||!env.TAVILY_API_KEY||!env.VISITOR_SALT)return "offline";
 if(!country||country==="XX")return "unknown";
 return supported.has(country)?"available":"region";
}
async function checkPlan(key:string){
 const r=await fetch("https://api.tavily.com/usage",{headers:{Authorization:"Bearer "+key},redirect:"error",signal:AbortSignal.timeout(9000)});
 if(!r.ok)return false;
 const a=(await r.json() as any)?.account;
 return a?.current_plan==="Researcher"&&a.plan_limit===1000&&typeof a.plan_usage==="number"&&a.plan_usage<=955&&!(a.paygo_limit>0)&&!(a.paygo_usage>0);
}
async function safeFetch(url:any,init:any={}){
 const u=new URL(String(url));
 if(u.protocol!=="https:"||!["api.tavily.com","generativelanguage.googleapis.com","docs.composio.dev"].includes(u.host))throw Error("External host not allowed");
 const {cache,...options}=init;
 return fetch(u.href,{...options,redirect:"error"});
}
function run(request:Request,env:any,store:ReturnType<typeof storage>,app:string){
 const encoder=new TextEncoder();
 let closed=false;
 const stream=new ReadableStream({
  start(controller){
   function send(v:any){if(!closed)try{controller.enqueue(encoder.encode(JSON.stringify(v)+"\n"))}catch{closed=true}}
   send({type:"heartbeat"});
   const timer=setInterval(()=>send({type:"heartbeat"}),5000);
   void (async()=>{
    try{
     const visitor=request.headers.get("cf-connecting-ip")||request.headers.get("oai-authenticated-user-id")||"shared";
     const permitted=await checkPlan(env.TAVILY_API_KEY);
     if(!permitted){send({type:"result",result:{kind:"failed",reason:"quota"}});return}
     const result=await research(app,visitor,{
       store,timeoutMs,provider:"gemini",model:MODEL,visitorKey:env.VISITOR_SALT,
       readFacts:(names,signal)=>readComposioFacts(names,safeFetch,signal),
       createResearcher:()=>createFreeResearcher({model:MODEL,gemini:env.GEMINI_API_KEY,tavily:env.TAVILY_API_KEY},safeFetch)
     },send);
     send({type:"result",result});
    }catch{send({type:"result",result:{kind:"failed",reason:"service"}})}
    finally{clearInterval(timer);if(!closed)controller.close()}
   })();
  },
  cancel(){closed=true}
 });
 return new Response(stream,{headers:{"Content-Type":"application/x-ndjson; charset=utf-8","Cache-Control":"no-store, no-transform","X-Content-Type-Options":"nosniff"}});
}
async function handle(req:Request,env:any){
 const url=new URL(req.url),path=url.pathname.replace(/\/+$/,"")||"/";
 const store=storage(env.DB);
 if(path==="/api/research"){
  const status=eligibility(req,env),canResearch=status==="available";
  if(req.method==="GET"){
   const app=url.searchParams.get("app");
   if(app===null)return json({canResearch,status});
   if(app.length>240)return json({status:"invalid"});
   const result=await lookUp(app,store,canResearch);
   if(url.searchParams.has("starter"))
     return json(result.status==="miss"?await readStarter(result.query,safeFetch):null);
   return json(result.status==="miss"?{...result,timeoutMs}:result);
  }
  if(req.method!=="POST")return json({},405);
  if(!canResearch||req.headers.get("origin")!==url.origin||!req.headers.get("content-type")?.startsWith("application/json"))return json({error:"Research unavailable"},403);
  if(Number(req.headers.get("content-length"))>1200)return json({},413);
  const input=await req.json().catch(()=>null) as any;
  if(typeof input?.app!=="string"||input.app.length>240)return json({},400);
  return run(req,env,store,input.app);
 }
 if(req.method!=="GET"&&req.method!=="HEAD")return json({},405);
 if(/^\/api\/guide\/[a-z0-9-]{1,100}$/.test(path)){
  const g=await store.getGuide(path.slice(11));return g?json(g):json({},404)
 }
 if(Object.hasOwn(assets,path)){
  const [body,type]=assets[path];return new Response(body,{headers:{"content-type":type+"; charset=utf-8","cache-control":"public,max-age=3600","x-content-type-options":"nosniff"}});
 }
 if(path!=="/"&&!/^\/[a-z0-9-]{1,100}$/.test(path))return new Response("Not found",{status:404});
 return new Response(index,{headers:{"content-type":"text/html; charset=utf-8","cache-control":"no-cache","referrer-policy":"no-referrer","content-security-policy":"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; object-src 'none'; base-uri 'none'; form-action 'self'"}});
}
export default {async fetch(req:Request,env:any){try{return await handle(req,env)}catch{return json({error:"Unavailable"},503)}}};
