import {useSyncExternalStore} from "react";
export function useRouter(){return {push:(url:string)=>window.location.assign(url)}}
const subscribe=(cb:()=>void)=>{window.addEventListener("popstate",cb);return ()=>window.removeEventListener("popstate",cb)};
const query=()=>location.search;
export function useSearchParams(){return new URLSearchParams(useSyncExternalStore(subscribe,query))}
for(const event of ["pushState","replaceState"] as const){
 const orig=history[event].bind(history);
 history[event]=(...args:Parameters<typeof orig>)=>{orig(...args); window.dispatchEvent(new PopStateEvent("popstate"))};
}
