import {open,st,shot,wait} from "./lib.mjs";
import fs from "node:fs";
const log=(...a)=>fs.appendFileSync("/tmp/idle.log",a.join(" ")+"\n"); fs.writeFileSync("/tmp/idle.log","");
const {b,page,errs}=await open();
await shot(page,"01-title");
await page.keyboard.press("Enter"); await wait(page,1500); await shot(page,"02-loadout");
await page.keyboard.press("1"); 
for(let i=0;i<14;i++){await wait(page,2000); log(JSON.stringify(await st(page))); await shot(page,"03-idle-"+i);}
log(JSON.stringify(errs));
await b.close();
