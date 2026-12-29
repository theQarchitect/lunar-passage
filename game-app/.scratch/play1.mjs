import {open,st,shot,wait} from "./lib.mjs";
import {playFlight} from "./flightbot.mjs";
import fs from "node:fs";
const L="/tmp/play1.log"; fs.writeFileSync(L,"");
const log=(...a)=>fs.appendFileSync(L,a.join(" ")+"\n");
const {b,page,errs,ext}=await open({seed:7});
try{
await page.keyboard.press("Enter"); await wait(page,1200);
await page.keyboard.press("Enter"); await wait(page,500);
log("after loadout",JSON.stringify(await st(page)));
const snap={done:new Set(),fn:async(n)=>shot(page,"fl-"+n)};
await playFlight(page,{log,snap});
log("flight done",JSON.stringify(await st(page)));
}catch(e){log("ERR",e.stack); await shot(page,"fl-err");}
log("errs",JSON.stringify(errs),JSON.stringify(ext));
await b.close();
