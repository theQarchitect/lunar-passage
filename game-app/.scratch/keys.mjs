export class Keys{
  constructor(p){this.p=p;this.down=new Set();}
  async set(want){ // want: Set of keys
    for(const k of [...this.down]) if(!want.has(k)){await this.p.keyboard.up(k);this.down.delete(k);}
    for(const k of want) if(!this.down.has(k)){await this.p.keyboard.down(k);this.down.add(k);}
  }
  async release(){await this.set(new Set());}
  async tap(k,ms=60){await this.p.keyboard.down(k);await this.p.waitForTimeout(ms);await this.p.keyboard.up(k);}
}
