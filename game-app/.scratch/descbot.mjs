import {Keys} from "./keys.mjs";
import {wait} from "./lib.mjs";
import {autopilotInput} from "../src/arcade/descent/sim.js";
export async function playDescent(p,{log=console.log,snap=null,maxMs=400000}={}){
  await p.waitForFunction(()=>window.__LP_GAME__.scene==="ArcadeDescentScene"&&window.__LP_ARCADE_SCENE__?.sim,null,{timeout:20000});
  const K=new Keys(p); const t0=Date.now(); let lastBeat=0; let scannedBeat=0;
  while(Date.now()-t0<maxMs){
    const s=await p.evaluate(()=>{
      const g=window.__LP_GAME__, sc=window.__LP_ARCADE_SCENE__;
      if(g.scene!=="ArcadeDescentScene"||!sc||!sc.sim) return {scene:g.scene,phase:g.controller.state.phaseCode};
      const m=sc.sim;
      return {scene:g.scene,phase:g.controller.state.phaseCode,beat:m.beat,x:m.x,alt:m.alt,vx:m.vx,vy:m.vy,th:m.th,padKey:m.padKey,fc:m.field.center,fh:m.field.half,hold:m.hold,fin:sc.finished,adv:sc.advancing,prompt:sc.promptOpen};
    });
    if(s.scene!=="ArcadeDescentScene"||s.phase!==5){await K.release();return;}
    if(s.beat!==lastBeat){log(((Date.now()-t0)/1000).toFixed(1),"beat",s.beat,"alt",Math.round(s.alt));lastBeat=s.beat; if(snap)await snap(s.beat);}
    if(s.hold||s.fin||s.adv){await K.release();await wait(p,60);continue;}
    if(s.beat===3&&scannedBeat!==3){scannedBeat=3;await K.tap("e",50);}
    const sim={beat:s.beat,x:s.x,alt:s.alt,vx:s.vx,vy:s.vy,th:s.th,field:{center:s.fc,half:s.fh}};
    const inp=autopilotInput(sim,s.padKey);
    const want=new Set();
    if(inp.rot>0.25)want.add("ArrowRight"); else if(inp.rot<-0.25)want.add("ArrowLeft");
    if(inp.thrust)want.add("Space");
    await K.set(want); await wait(p,35);
  }
  throw new Error("descent timeout");
}
