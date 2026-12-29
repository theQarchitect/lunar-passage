import {Keys} from "./keys.mjs";
import {wait} from "./lib.mjs";
import {bfs, OBJECTIVES, LANDER, bestTour} from "../src/arcade/eva/evaMap.js";
const KEY={"0,-1":"ArrowUp","1,0":"ArrowRight","0,1":"ArrowDown","-1,0":"ArrowLeft"};
const S=(p)=>p.evaluate(()=>{const g=window.__LP_GAME__,sc=window.__LP_ARCADE_SCENE__,c=g.controller,s=c.state;
  return {o2:s.resources.suitOxygenG,turns:s.eva.turns,scene:g.scene,phase:s.phaseCode,sub:s.substate,x:s.eva.x,y:s.eva.y,obj:s.eva.objectives,rev:s.revision,
   mini:sc?.mini?{a:sc.mini.angle,t:sc.mini.obj.angle}:null,legal:Object.fromEntries(["surface.eva.collect_sample","surface.eva.deploy_relay","surface.eva.collect_volatiles"].map(a=>[a,c.isLegal(a,50)])),
   fb:sc?.ui?.feedback?.text, vol:s.plan.cargo==="volatiles_instrument", ev:sc?.eventText?.visible?sc.eventText.text:""};});
export async function walkTo(p,K,target,log){
  for(let guard=0;guard<40;guard++){
    const s=await S(p); if(s.phase!==6) return false;
    if(s.x===target.x&&s.y===target.y) return true;
    const path=bfs({x:s.x,y:s.y},target); if(!path.length){log("no path");return false;}
    const k=KEY[`${path[0].x-s.x},${path[0].y-s.y}`];
    await p.keyboard.down(k);
    const t0=Date.now(); let moved=false;
    while(Date.now()-t0<4000){ await wait(p,30); const n=await S(p); if(n.x!==s.x||n.y!==s.y||n.phase!==6){moved=true;break;} }
    await p.keyboard.up(k);
    {const n=await S(p); log("step",k,`${s.x},${s.y}->${n.x},${n.y}`,"o2",n.o2,"turns",n.turns,"rev",n.rev);}
    if(!moved){log("dbg",JSON.stringify(await p.evaluate(()=>{const sc=window.__LP_ARCADE_SCENE__;return {pos:sc.pos,mini:!!sc.mini,snap:sc.snap,held:[...sc.held],prompt:sc.promptOpen,cd:sc.cooldownUntil-performance.now(),auto:sc.auto,need:sc.needRelease};})));const n=await S(p); log("stuck step",JSON.stringify({from:[s.x,s.y],to:path[0],fb:n.fb,ev:n.ev})); }
  }
  return false;
}
export async function work(p,log){
  await p.keyboard.down("e");
  const t0=Date.now(); let started=false;
  while(Date.now()-t0<6000){ const s=await S(p); if(s.mini){started=true; let d=Math.atan2(Math.sin(s.mini.a-s.mini.t),Math.cos(s.mini.a-s.mini.t)); if(Math.abs(d)<0.06||(d>0&&d<0.2)) break;} else if(started) break; await wait(p,10);}
  await p.keyboard.up("e");
  await wait(p,400);
  const s=await S(p); log("work",started,"obj",s.obj,"ev",s.ev);
}
export async function playEva(p,{log=console.log,snap=null}={}){
  await p.waitForFunction(()=>window.__LP_GAME__.scene==="ArcadeEvaScene"&&window.__LP_ARCADE_SCENE__?.pos,null,{timeout:20000});
  await wait(p,800);
  const K=new Keys(p);
  let s=await S(p); log("eva start",JSON.stringify(s));
  const todo=OBJECTIVES.filter(o=>!(s.obj&o.bit)&&(o.id!=="volatiles"||s.vol));
  const tour=bestTour({x:s.x,y:s.y},todo);
  for(const o of tour.order){
    const ok=await walkTo(p,K,o,log); log("at",o.id,ok);
    if(!ok)break;
    if(snap)await snap(o.id);
    await work(p,log);
  }
  await walkTo(p,K,LANDER,log);
  s=await S(p); log("at lander",JSON.stringify(s));
  if(snap)await snap("lander");
  // open the suit & lander menu with Enter and pick ingress
  await p.keyboard.press("Enter"); await wait(p,400);
  if(snap)await snap("menu");
  await p.keyboard.press("r"); await wait(p,1500);
  s=await S(p); log("after ingress",JSON.stringify(s));
}
