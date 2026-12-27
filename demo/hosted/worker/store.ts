import type { Store } from "../lib/store/store";
const GLOBAL_LIMIT=12;
export function storage(db:any):Store{
 const stmt=(q:string,...args:unknown[])=>args.length?db.prepare(q).bind(...args):db.prepare(q);
 return {
  async listApps(){const {results}=await stmt("SELECT app FROM guides LIMIT 500").all();return results.map((r:any)=>JSON.parse(r.app))},
  async getGuide(id){const row=await stmt("SELECT data FROM guides WHERE id=?",id).first();return row?JSON.parse(row.data):null},
  async saveGuide(guide){
   const {id,name,aliases,domains}=guide.app;
   if(!/^[a-z0-9][a-z0-9-]{0,99}$/.test(id)||["api","assets","research","_next"].includes(id))return false;
   const result=await stmt("INSERT OR IGNORE INTO guides (id,app,data) VALUES (?,?,?)",id,JSON.stringify({id,name,aliases,domains}),JSON.stringify(guide)).run();
   return result.meta.changes===1;
  },
  async startRun(query,visitor,limits){
   const id=crypto.randomUUID(), now=Date.now(), day=now-86400000,active=now-limits.staleAfterSeconds*1000;
   const q=query.trim().toLowerCase();
   // The predicates and the insert are one SQLite statement, including under concurrent requests.
   const result=await stmt(`INSERT INTO runs (id,query,visitor,started)
    SELECT ?,?,?,? WHERE
    (SELECT COUNT(*) FROM runs WHERE started>?) < ?
    AND (SELECT COUNT(*) FROM runs WHERE visitor=? AND started>?) < ?
    AND (SELECT COUNT(*) FROM runs WHERE finished IS NULL AND started>?) < ?
    AND NOT EXISTS(SELECT 1 FROM runs WHERE finished IS NULL AND started>? AND query=?)`,
    id,q,visitor,now,day,GLOBAL_LIMIT,visitor,day,limits.perVisitor,active,limits.atOnce,active,q).run();
   if(result.meta.changes===1)return {status:"started",runId:id};
   const exists=await stmt("SELECT id FROM runs WHERE finished IS NULL AND started>? AND query=? LIMIT 1",active,q).first();
   return {status:exists?"running":"too-many"};
  },
  async finishRun(id,r){
   const receipt={outcome:r.result?.kind,reason:r.result?.kind==="failed"?r.result.reason:undefined,requests:r.requests,searches:r.searches,pageReads:r.pageReads,elapsed:r.elapsedMs,credits:r.diagnostics?.searchCredits,stage:r.diagnostics?.lastStage,timings:r.diagnostics?.timings,tokens:[r.diagnostics?.inputTokens,r.diagnostics?.outputTokens,r.diagnostics?.thoughtTokens],pagesFailed:r.diagnostics?.pagesFailed,openPoints:r.diagnostics?.openPoints,flags:r.problems.length,
    // Codes and names of rules only. No app, no answer and no page text.
    causes:r.problems.slice(0,8).map(p=>p.replace(/https?:\/\/\S+/g,"[url]").slice(0,90))};
   await stmt("UPDATE runs SET finished=?,receipt=? WHERE id=?",Date.now(),JSON.stringify(receipt),id).run();
   await stmt("DELETE FROM runs WHERE started<?",Date.now()-48*3600000).run();
  },
  getBudget(){throw Error("No paid provider")},async getRemainingUsd(){return 0},async startEvaluation(){throw Error("No hosted benchmark")}
 }
}
