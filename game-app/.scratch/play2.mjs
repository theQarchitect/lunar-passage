import {open,st,shot,wait} from "./lib.mjs";
import {playFlight} from "./flightbot.mjs";
import {playDescent} from "./descbot.mjs";
import fs from "node:fs";
const L="/tmp/play2.log"; fs.writeFileSync(L,"");
const log=(...a)=>fs.appendFileSync(L,a.join(" ")+"\n");
const {b,page,errs,ext}=await open({seed:7});
try{
await page.keyboard.press("Enter"); await wait(page,1200);
await page.keyboard.press("Enter"); await wait(page,500);
await playFlight(page,{log});
log("flight done",JSON.stringify(await st(page)));
await playDescent(page,{log,snap:async b=>{await wait(page,300);await shot(page,"de-"+b)}});
log("descent done",JSON.stringify(await st(page)));
await wait(page,1500); await shot(page,"de-end");
}catch(e){log("ERR",e.stack); await shot(page,"de-err");}
log("errs",JSON.stringify(errs),JSON.stringify(ext));
await b.close();
