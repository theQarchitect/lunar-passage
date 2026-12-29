import { chromium } from "@playwright/test";
import fs from "node:fs";
const log=(...a)=>fs.appendFileSync("/tmp/auto.log",a.join(" ")+"\n");
fs.writeFileSync("/tmp/auto.log","");
const b = await chromium.launch();
const p = await (await b.newContext({viewport:{width:1280,height:720}})).newPage();
const errs=[], ext=[];
p.on("pageerror",e=>errs.push("PE "+e.message)); p.on("console",m=>{if(m.type()==="error"||m.type()==="warning")errs.push(m.type()+" "+m.text())});
p.on("request",r=>{const u=r.url(); if(/^https?:/.test(u)&&!u.startsWith("http://127.0.0.1:4311"))ext.push(u)});
const seed=process.argv[2]??"7", lo=process.argv[3]??"1";
await p.goto(`http://127.0.0.1:4311/?seed=${seed}&test=1`);
await p.waitForFunction(()=>window.__LP_GAME__?.ready,null,{timeout:30000});
await p.waitForTimeout(800);
await p.keyboard.press("Enter");
await p.waitForFunction(()=>window.__LP_GAME__.scene==="ArcadeLoadoutScene");
await p.keyboard.press(lo);
const t0=Date.now();
const T=()=>((Date.now()-t0)/1000).toFixed(1);
let stuck=0, lastRev=-1;
for(let i=0;i<400;i++){
  await p.waitForTimeout(400);
  const s=await p.evaluate(()=>({scene:window.__LP_GAME__.scene,phase:window.__LP_GAME__.phase,rev:window.__LP_GAME__.revision,sub:window.__LP_GAME__.adapter.state.substate,rs:window.__LP_GAME__.adapter.state.returnStep}));
  if(s.scene==="ArcadeDebriefScene"){log(T(),"DEBRIEF",JSON.stringify(s),JSON.stringify(await p.evaluate(()=>({end:window.__LP_GAME__.adapter.state.ending,scores:window.__LP_GAME__.adapter.state.scores}))));break;}
  if(s.rev===lastRev)stuck++;else{stuck=0;lastRev=s.rev;log(T(),JSON.stringify(s));}
  if(stuck>150){log("STUCK",JSON.stringify(s));break;}
  p.evaluate(async()=>{ if(window.__APBUSY)return; const sc=window.__LP_ARCADE_SCENE__; if(!sc?.testAutoplay)return; window.__APBUSY=true; try{const r=await sc.testAutoplay(); window.__APLOG=(window.__APLOG||[]);window.__APLOG.push(sc.scene.key+":"+JSON.stringify(r));}catch(e){window.__APLOG=(window.__APLOG||[]);window.__APLOG.push("ERR "+e.message)} window.__APBUSY=false;});
}
log("aplog",JSON.stringify(await p.evaluate(()=>window.__APLOG)));
log("errs",JSON.stringify(errs),"ext",JSON.stringify(ext));
await b.close();
