import { readFile } from "node:fs/promises";
import { BloodV3Adapter } from "../src/runtime/BloodV3Adapter.js";
import { LOADOUTS } from "../src/arcade/constants.js";
const bytes=await readFile(new URL("../public/wasm/lunar_passage_v3.wasm",import.meta.url));
for (const lo of LOADOUTS) for (const landing of [100,40]) {
  const a=await BloodV3Adapter.fromBytes(bytes,{seed:7n});
  const d=(id,p=0)=>{const r=a.dispatch(id,p,a.revision); return r.accepted;};
  for (const id of lo.actions) d(id); d("planning.commit");
  // drive with legal actions to phase 6 using first legal / quality 90
  let guard=0;
  while(a.state.phaseCode<6&&guard++<200){
    const ids=a.actionIds().filter(id=>a.isLegal?a.isLegal(id,90):true);
    const pref=["launch.checkout","transit.commit_tli","transit.navigation.correct_now","airlock.clean_and_inspect","transit.advance_watch","transit.continue_lunar_coast","approach.capture_lunar_orbit","approach.commit_landing"];
    let ok=false;
    for(const id of [...pref,...ids]){ if(!id.startsWith("descent.")&&a.state.phaseCode===5) {} ; if(a.state.phaseCode===5&&!id.startsWith("descent.")) continue; if(id.includes("abort"))continue; if(d(id,id.includes("touchdown")?landing:90)){ok=true;break;} }
    if(!ok){console.log("stuck",a.state.phaseCode,ids);break;}
  }
  const r=()=>({o2:a.state.resources.suitOxygenG,en:a.state.resources.suitEnergyWh,turns:a.state.eva.turns,x:a.state.eva.x,y:a.state.eva.y});
  d("surface.eva.begin");
  const path=[["surface.eva.move_north"],["surface.eva.move_north"],["surface.eva.move_east"],["surface.eva.move_east"]];
  const out=[lo.id,landing,a.state.descent.landingQuality,JSON.stringify(r())];
  for(const [m] of path){ const ok=d(m); out.push(m.split("_").pop()+(ok?"✓":"✗")+JSON.stringify(r())); if(!ok)break;}
  console.log(out.join(" "));
}
