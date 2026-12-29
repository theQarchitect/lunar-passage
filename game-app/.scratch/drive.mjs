// usage: node drive.mjs <seed> <loadoutKey> <realScenes comma list or "all"> [w h touch]
import {open,st,shot,wait} from "./lib.mjs";
import {playFlight} from "./flightbot.mjs";
import {playDescent} from "./descbot.mjs";
import {playEva} from "./evabot.mjs";
import fs from "node:fs";
const [seed="7",lo="1",realArg="",W="1280",H="720",touch="0"]=process.argv.slice(2);
const real=new Set(realArg==="all"?["ArcadeFlightScene","ArcadeDescentScene","ArcadeEvaScene","ArcadeAirlockScene","ArcadeReturnScene"]:realArg.split(","));
const L="/tmp/drive.log"; fs.writeFileSync(L,"");
const log=(...a)=>fs.appendFileSync(L,a.join(" ")+"\n");
const mods={};
for(const [k,f] of [["ArcadeAirlockScene","./airbot.mjs"],["ArcadeReturnScene","./retbot.mjs"]]) { try{mods[k]=await import(f);}catch{} }
const {b,page,errs,ext}=await open({seed:+seed,w:+W,h:+H,touch:touch==="1"});
const t0=Date.now(); const T=()=>((Date.now()-t0)/1000).toFixed(1);
const revs=[];
try{
  await page.keyboard.press("Enter"); await wait(page,1200);
  await page.keyboard.press(lo); await wait(page,600);
  const done=new Set();
  for(let guard=0;guard<40;guard++){
    await wait(page,300);
    const s=await st(page); revs.push(s.rev);
    if(s.scene==="ArcadeDebriefScene"){await wait(page,2500); await shot(page,"drv-debrief"); log(T(),"DEBRIEF",JSON.stringify(await page.evaluate(()=>({end:window.__LP_GAME__.adapter.state.ending,scores:window.__LP_GAME__.adapter.state.scores,rev:window.__LP_GAME__.revision})))); break;}
    log(T(),"scene",s.scene,"phase",s.phase,"rev",s.rev);
    const snapper=(pfx)=>async(n)=>{await wait(page,250);await shot(page,`drv-${pfx}-${n}`);};
    if(real.has(s.scene)){
      if(s.scene==="ArcadeFlightScene") await playFlight(page,{log,snap:{done:new Set(),fn:snapper("fl")}});
      else if(s.scene==="ArcadeDescentScene") await playDescent(page,{log,snap:snapper("de")});
      else if(s.scene==="ArcadeEvaScene") await playEva(page,{log,snap:snapper("eva")});
      else if(mods[s.scene]) await mods[s.scene].play(page,{log,snap:snapper(s.scene)});
      else { log("no bot for",s.scene); break; }
    } else {
      const r=await page.evaluate(async()=>{const sc=window.__LP_ARCADE_SCENE__; if(!sc?.testAutoplay) return "noauto"; try{return JSON.stringify(await sc.testAutoplay());}catch(e){return "ERR "+e.message}});
      log(T(),"autoplay",s.scene,String(r).slice(0,200));
    }
  }
}catch(e){log("ERR",e.stack); await shot(page,"drv-err");}
log("total",T(),"errs",JSON.stringify(errs),"ext",JSON.stringify(ext));
await b.close();
