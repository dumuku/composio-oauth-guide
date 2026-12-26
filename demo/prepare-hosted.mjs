// Prepare an isolated build of the deployed version, with no .env files.
import "./prepare.mjs";
import {cpSync,readFileSync,writeFileSync,existsSync} from "node:fs";
import {resolve,join} from "node:path";
import {fileURLToPath} from "node:url";
const dir=resolve(process.argv[2]);
const overlay=fileURLToPath(new URL("./hosted/",import.meta.url));
const root=fileURLToPath(new URL("../",import.meta.url));
cpSync(overlay,dir,{recursive:true});
cpSync(join(root,"components/home/app-search.tsx"),join(dir,"components/home/app-search.tsx"));
const manifest=join(dir,".openai/hosting.json");
if(!existsSync(manifest)) throw Error("Missing worker manifest");
const pkg=JSON.parse(readFileSync(join(dir,"package.json"),"utf8"));
pkg.scripts["build:next"]=pkg.scripts.build;
pkg.scripts.build="node worker/build.mjs";
writeFileSync(join(dir,"package.json"),JSON.stringify(pkg,null,2)+"\n");
writeFileSync(join(dir,".gitignore"),"dist/\n",{flag:"a"});
