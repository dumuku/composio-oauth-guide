const assert=require("node:assert/strict"), fs=require("fs"),path=require("path");
const {DatabaseSync}=require("node:sqlite");
const req=require("node:module").createRequire(path.resolve("package.json"));req('tsx/cjs')
const {storage}=req("./worker/store.ts"),{createGemini}=req("./lib/research/gemini.ts"),{z}=req('zod')
const db=new DatabaseSync(':memory:');
db.exec(fs.readFileSync("drizzle/"+fs.readdirSync('drizzle').find(x=>x.endsWith('.sql')),'utf8'))
const store=storage({prepare(q){const s=db.prepare(q);let args=[];return{bind(...a){args=a;return this},run(){return{meta:s.run(...args)}},all(){return{results:s.all(...args)}},first(){return s.get(...args)}}}})
const limits={perVisitor:5,atOnce:3,staleAfterSeconds:310};
(async()=>{
 for(let n=0;n<12;n++){
 const {status,runId}=await store.startRun("test"+n,"user"+Math.floor(n/5),limits);
 assert.equal(status,"started")
 if(n===0)assert.equal((await store.startRun("test0","other",limits)).status,"running");
 await store.finishRun(runId,{problems:[],result:{kind:"failed",reason:"service"}})
 if(n===4)assert.equal((await store.startRun("excess","user0",limits)).status,'too-many')
 }
 assert.equal((await store.startRun("global","other",limits)).status,'too-many')
 const g={app:{id:"example",name:"Sample",aliases:[],domains:["example.org"]}};
 assert(await store.saveGuide(g));assert(!(await store.saveGuide(g)));assert.deepEqual(await store.getGuide('example'),g)
 let count=0;
 const gem=createGemini("dummy",async()=> (++count%2)?new Response("busy",{status:503}):Response.json({candidates:[{finishReason:"STOP",content:{parts:[{text:"{}"}]}}]}),0)
 for(const stage of ["identify","investigate","consolidate","consolidate"]){
 let r=await gem.ask({prompt:'test',format:z.object({}),limits:{maxOutputTokens:100}},new AbortController().signal,stage);assert.equal(r.text,"{}")
 }
 assert.equal(count,8)
 const w=(await import(require('url').pathToFileURL(path.resolve('dist/server/index.js')))).default
 for(const [country,enabled] of [['US',true],['IN',true],['GB',false],['DE',false],['CH',false],['XX',false]]){
 const res=await w.fetch(new Request('https://test.invalid/api/research',{headers:{'cf-ipcountry':country}}),{GEMINI_API_KEY:'dummy',TAVILY_API_KEY:'dummy',VISITOR_SALT:'dummy',DB:{}});assert.equal((await res.json()).canResearch,enabled)
 }
 console.log('PASS: duplicate, per visitor and global limits, persistence, 4 retries plus 4 completions, region guard')
})().catch(e=>{console.log(e.name,e.message.slice(0,178));process.exitCode=1})
