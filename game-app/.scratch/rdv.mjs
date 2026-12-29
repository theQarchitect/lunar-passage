import * as P from "../src/arcade/return/physics.js";
for (const o of [{}, {tol:1}]) {
const s=P.rdvInit(); let i=0;
while(s.status==="run"&&i<60*120){P.rdvStep(s,P.rdvAutopilot(s),1/60,o);i++}
console.log(s.status,(i/60).toFixed(1),s.quality,s.collisions,s.fuel.toFixed(1));}
