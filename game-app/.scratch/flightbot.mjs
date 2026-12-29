import {Keys} from "./keys.mjs";
import {st,shot,wait} from "./lib.mjs";
// plays Flight stages with real keys until phase becomes descent. returns log array
export async function playFlight(p,{log=console.log,snap=null,maxMs=240000}={}){
  const K=new Keys(p); const t0=Date.now(); let lastStage=null, lastShot=0; const stageSeen=new Set();
  while(Date.now()-t0<maxMs){
    const s=await p.evaluate(()=>{
      const g=window.__LP_GAME__, sc=window.__LP_ARCADE_SCENE__, c=g.controller;
      if(g.scene!=="ArcadeFlightScene"||!sc||!sc.S) return {scene:g.scene, phase:c.state.phaseCode};
      const S=sc.S, o={scene:g.scene,phase:c.state.phaseCode,stage:sc.stage,busy:sc.busy,px:sc.pilot.x,py:sc.pilot.y,W:sc.W,t:sc.clock,strikes:sc.strikes};
      if(sc.stage==="tli"){o.pos=S.pos;o.center=S.center;o.half=S.half;o.lock=S.lock;o.hit=S.hit;}
      if(sc.stage==="leg"||sc.stage==="launch"){
        o.obs=sc.obstacles.map(r=>({x:r.x,y:r.y,r:r.radius,vx:r.vx,vy:r.vy})).filter(r=>r.x>sc.pilot.x-60&&r.x<sc.pilot.x+420);
        o.top=sc.playTop;o.bot=sc.playBottom;o.rot=sc.stage==="launch"?sc.rocket.rotation:0;o.count=S.count;
      }
      if(sc.stage==="nav"){const slow=sc.noTimer?0.55:1;const t=sc.clock*slow;o.tx=S.cx+Math.cos(t*0.8+0.5)*170+Math.cos(t*1.9)*40;o.ty=S.cy+Math.sin(t*1.1)*80+Math.sin(t*2.3)*22;o.cx=S.cur.x;o.cy=S.cur.y;o.done=S.done;o.tt=S.t;o.lead=S.lead;o.q=S.quality;}
      if(sc.stage==="seal"){const b=S.bolts[Math.min(S.idx,3)];o.bx=b.x;o.by=b.y;o.cx=S.cur.x;o.cy=S.cur.y;o.hold=S.hold;o.target=S.target;o.idx=S.idx;o.done=S.done;o.wasHold=S.wasHold;}
      if(sc.stage==="capture"){o.value=S.value;o.target=S.target;o.band=S.band;o.cdone=S.done;}
      return o;
    });
    if(s.scene!=="ArcadeFlightScene"||s.phase>4){await K.release();return;}
    if(!s.stage){await wait(p,50);continue;}
    if(s.stage!==lastStage){log(((Date.now()-t0)/1000).toFixed(1),"stage",s.stage,JSON.stringify({strikes:s.strikes}));lastStage=s.stage;stageSeen.add(s.stage);}
    if(snap&&!snap.done.has(s.stage)&&Date.now()-t0>0){snap.done.add(s.stage);await wait(p,700);await snap.fn(s.stage);} 
    const want=new Set();
    if(s.busy){await K.release();await wait(p,60);continue;}
    switch(s.stage){
      case "launch":{ if(s.count>0){break;} want.add("Space"); dodge(s,want,true); break;}
      case "leg":{ want.add("Space"); dodge(s,want,false); break;}
      case "tli":{ if(!s.hit&&s.lock<=0){ const d=s.pos-s.center; if(Math.abs(d)<0.012){await K.release();await K.tap("Space",50);await wait(p,300);} } break;}
      case "nav":{ if(!s.done){ steer(s.tx-s.cx,s.ty-s.cy,want,8);} else {await K.release();await K.tap("1",60);await wait(p,500);} break;}
      case "seal":{ if(s.done){await K.release();await K.tap("e",60);await wait(p,500);break;}
        const dx=s.bx-s.cx,dy=s.by-s.cy; const near=Math.hypot(dx,dy)<14;
        if(!near&&!s.wasHold){steer(dx,dy,want,6);} else { if(s.hold<s.target-1.5) want.add("Space"); else if(s.wasHold){await K.release();await wait(p,30);} }
        break;}
      case "capture":{ if(!s.cdone){ if(s.value<s.target-1.5) want.add("Space"); } break;}
    }
    await K.set(want); await wait(p,25);
  }
  await K.release(); throw new Error("flight timeout");
  function steer(dx,dy,want,dz){ if(dx>dz)want.add("ArrowRight"); else if(dx<-dz)want.add("ArrowLeft"); if(dy>dz)want.add("ArrowDown"); else if(dy<-dz)want.add("ArrowUp"); }
  function dodge(s,want,launch){
    const near=s.obs.filter(o=>o.x>s.px-40&&Math.abs(o.y-s.py)<o.r+46&&o.x<s.px+260);
    if(near.length){ const o=near.sort((a,b)=>a.x-b.x)[0]; const up=(o.y>=s.py); // obstacle below -> go up
      const goUp = o.y>s.py ? s.py>s.top+40 : s.py>=s.bot-50; if(goUp)want.add("ArrowUp"); else want.add("ArrowDown"); }
    else { const mid=(s.top+s.bot)/2; if(s.py>mid+60)want.add("ArrowUp"); else if(s.py<mid-60)want.add("ArrowDown"); }
  }
}
