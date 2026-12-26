// Build a key-free Next.js export in a separate directory. Never copy environment files.
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve, join } from "node:path";
import { fileURLToPath } from "node:url";
const root = fileURLToPath(new URL("../", import.meta.url));
if (!process.argv[2]) throw new Error("Supply an empty output directory");
const dir = resolve(process.argv[2]);
if (existsSync(dir) && readdirSync(dir).some(n=>![".openai","node_modules"].includes(n))) throw new Error("Choose an empty export directory");
mkdirSync(dir,{recursive:true});
for (const n of ["package.json","package-lock.json","tsconfig.json","public","app","components","lib","guides","dev"]) {
  cpSync(join(root,n),join(dir,n),{recursive:true,filter:p=>p!==join(root,"app","api")});
}
const write=(n,s)=>writeFileSync(join(dir,n),s);
const edit=(n,fn)=>write(n,fn(readFileSync(join(dir,n),"utf8")));
write(".gitignore","node_modules/\n.next/\nout/\n.env*\nnext-env.d.ts\n*.tsbuildinfo\n");
cpSync(join(root,"demo/asana.json"),join(dir,"guides/asana.json"));
edit("lib/guides.ts",s=>'import example from "@/guides/asana.json";\n'+s.replace("gmail, shopify]","gmail, shopify, example]"));
write("next.config.ts",`export default {
  output: "export", trailingSlash: true, images: { unoptimized: true },
  turbopack: { rules: { "*.css": { loaders: ["@tailwindcss/turbopack"], as: "*.css" } } }
};`);
edit("app/[app]/page.tsx",s=>s.replace('import { findGuide } from "@/lib/stored-guides";','import { getGuide as findGuide } from "@/lib/guides";\nexport const dynamicParams = false;')
  .replace("params, searchParams","params").replace(/  \/\/ GuideWorkspace[\s\S]*?await searchParams;/,""));
edit("app/layout.tsx",s=>s.replace(/import \{ Geist.*\n/,"").replace(/const geistSans[\s\S]+?export const metadata/,"export const metadata")
 .replace(/className=\{\x60\$\{geistSans.*\x60\}/,'className="h-full antialiased"'));
edit("app/globals.css",s=>s.replace("var(--font-geist-sans)",'system-ui, sans-serif').replace("var(--font-geist-mono)",'ui-monospace, monospace'));
write("components/home/demo-search.tsx",`import Link from "next/link";
export function HomeIntro(){
 return <p className="mt-3 mb-7 max-w-2xl text-lg text-white/75">Choose from four setup guides or explore <Link href="/asana" className="underline text-white">Asana</Link>, a saved example of agent research edited after review. New research is available locally.</p>;
}
export function LiveResearch({query}:{query:{value:string}}){
 return <div><p className="font-medium text-ink">No saved guide for “{query.value}”</p><p className="mt-2 text-body">This demo uses saved guides. You can run research for another app by following docs/live-research.md in the source project.</p>
 <div className="flex flex-wrap gap-4 mt-3 text-accent font-medium"><Link href="/asana">Explore the Asana example</Link></div></div>;
}`);
edit("components/home/app-search.tsx",s=>s.replace("./live-research","./demo-search").replace(/<LiveResearch\s+guard=[\s\S]*?\/>/,"<LiveResearch query={answer.query} />"));
edit("app/page.tsx",s=>s.replace("home/live-research","home/demo-search").replace('curatedGuides.length','curatedGuides.length - 1').replace('curatedGuides.map','curatedGuides.slice(0,-1).map')
 .replace('</ul>',`</ul>
        <aside className="mt-6 rounded-xl border border-line bg-white p-5 flex flex-wrap items-center justify-between gap-4">
          <div className="max-w-2xl"><h2 className="text-lg font-semibold text-ink">How the agent researched Asana</h2>
          <p className="mt-1 text-body">The agent opened 12 pages and drafted a guide in 3m 08s. Review caught a test that required an extra permission. This saved example includes the correction.</p></div>
          <a className="font-medium text-accent hover:underline" href="/asana/">Open Asana guide</a>
        </aside>`));
