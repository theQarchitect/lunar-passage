import {open,wait} from "./lib.mjs";
import fs from "node:fs";
const L="/tmp/evaprobe.log"; fs.writeFileSync(L,"");
const log=(...a)=>fs.appendFileSync(L,a.join(" ")+"\n");
for (const lo of ["1","2","3"]) {
  const {b,page}=await open({seed:7});
  await page.keyboard.press("Enter"); await wait(page,1200);
  await page.keyboard.press(lo); await wait(page,600);
  for(let i=0;i<6;i++){
    const sc=await page.evaluate(()=>window.__LP_GAME__.scene);
    if(sc==="ArcadeEvaScene")break;
    await page.evaluate(async()=>{const s=window.__LP_ARCADE_SCENE__; if(s?.testAutoplay) await s.testAutoplay();});
    await wait(page,500);
  }
  await wait(page,800);
  const out=await page.evaluate(()=>{
    const sc=window.__LP_ARCADE_SCENE__; sc.alive=false; // freeze scene input
    const c=window.__LP_GAME__.controller;
    const r=()=>{const s=c.state;return `o2=${s.resources.suitOxygenG} en=${s.resources.suitEnergyWh} t=${s.eva.turns} @${s.eva.x},${s.eva.y}`;};
    const res=[c.state.plan.profile+"/"+c.state.plan.cargo, c.state.descent.landingQuality, r()];
    for(const m of ["north","north","east","east","north","east","east","east"]){const x=c.dispatch("surface.eva.move_"+m,0);res.push(m+(x.accepted?"✓":"✗"+x.code)+" "+r());if(!x.accepted)break;}
    return res.join(" | ");
  });
  log(lo,out);
  await b.close();
}
