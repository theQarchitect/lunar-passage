import { chromium } from "@playwright/test";
import fs from "node:fs";
export const BASE="http://127.0.0.1:4311/";
export async function open({seed=7,w=1280,h=720,touch=false,test=true,video=null,extra=""}={}){
  const b = await chromium.launch();
  const ctx = await b.newContext({viewport:{width:w,height:h},hasTouch:touch,isMobile:touch,...(video?{recordVideo:{dir:video,size:{width:w,height:h}}}:{})});
  const page = await ctx.newPage();
  const errs=[],ext=[];
  page.on("pageerror",e=>errs.push("PE "+e.message));
  page.on("console",m=>{const t=m.text(); if(m.type()==="error"||(m.type()==="warning"&&!/GL Driver|ReadPixels/.test(t)))errs.push(m.type()+" "+t)});
  page.on("request",r=>{const u=r.url(); if(/^https?:/.test(u)&&!u.startsWith("http://127.0.0.1:4311"))ext.push(u)});
  await page.goto(`${BASE}?seed=${seed}${test?"&test=1":""}${touch?"&touch=1":""}${extra}`);
  await page.waitForFunction(()=>window.__LP_GAME__?.ready,null,{timeout:30000});
  await page.waitForTimeout(800);
  return {b,ctx,page,errs,ext};
}
export const st=(p)=>p.evaluate(()=>{const g=window.__LP_GAME__;const s=g.adapter.state;return {scene:g.scene,phase:g.phase,rev:g.revision,sub:s.substate,rs:s.returnStep,ev:s.pendingEvent,stage:window.__LP_ARCADE_SCENE__?.stage,si:window.__LP_ARCADE_SCENE__?.getStageInfo?.()}});
export const shot=(p,n)=>p.screenshot({path:`/tmp/shots/${n}.png`});
fs.mkdirSync("/tmp/shots",{recursive:true});
export const wait=(p,ms)=>p.waitForTimeout(ms);
export const hold=async(p,k,ms)=>{await p.keyboard.down(k);await p.waitForTimeout(ms);await p.keyboard.up(k)};
