export const WIDTH = 44, LENGTH = 64, GOAL = 12, BALL = .29, DURATION = 180;
export const SLOTS = [4, 9, 3, 8, 1, 6, 2, 7, 0, 5] as const;
export type Team = 0 | 1;
export type Action = "kick" | "pass" | "through" | "chip" | "finesse" | "tackle" | "roll" | "drag" | "feint";
export type Control = { x: number; z: number; sprint: boolean; close: boolean; power: number; action?: Action };
type Vec = { x: number; z: number };
type Restart = Vec & { kind:"kick-in"|"corner"|"clearance"|"free kick"; team:Team; remaining:number };
type Move = { player:number; kind:"shot"|"pass"|"chip"|"tackle"; remaining:number };
export type Player = Vec & { vx: number; vz: number; facing: number; team: Team; slot: number; stride: number; leftFoot:boolean };
const shape = [[0, 27], [-11, 13], [11, 13], [-8, -1], [0, 1.2]] as const;
const clamp = (n: number, a: number, b: number) => Math.max(a, Math.min(b, n));
const dist = (a: Vec, b: Vec) => Math.hypot(a.x-b.x, a.z-b.z);
export const idle = (): Control => ({ x:0, z:0, sprint:false, close:false, power:0 });

export class Pitch {
  players: (Player | null)[] = Array.from({length:10}, () => null);
  ball = {x:0,z:0,vx:0,vz:0,lift:0,vy:0};
  score: [number,number] = [0,0];
  time = DURATION;
  carrier = -1;
  strikingPlayer = -1;
  followThrough = 0;
  celebration = 0;
  lastScorer: Team = 0;
  restart: Restart | null = null;
  moves: (Move|null)[] = Array.from({length:10},()=>null);
  private flight = 0;
  private lastTouch: Team = 0;
  private recovery = Array.from({length:10}, () => 0);
  private secure = 0;

  add(index: number, leftFoot=false) {
    const slot = index % 5;
    const team = index < 5 ? 0 : 1;
    const sign = team === 0 ? 1 : -1;
    const [x,z] = shape[slot]!;
    this.players[index] = {x:x*sign,z:z*sign,vx:0,vz:0,facing:team === 0 ? Math.PI : 0,team,slot,stride:0,leftFoot};
  }

  remove(index: number) {
    this.players[index] = null;
    this.moves[index] = null;
    if (this.carrier === index) this.carrier = -1;
  }

  reset(kicker: Team = 0) {
    this.ball = {x:0,z:0,vx:0,vz:0,lift:0,vy:0};
    this.carrier = -1;
    this.strikingPlayer = -1;
    this.followThrough = this.celebration = this.flight = this.secure = 0;
    this.restart = null;
    this.moves.fill(null);
    this.lastTouch = kicker;
    this.recovery.fill(0);
    this.players.forEach((p,i) => {
      if (!p) return;
      this.add(i,p.leftFoot);
      if (p.slot === 4 && p.team !== kicker) this.players[i]!.z *= 5;
    });
  }

  private strike(i: number, target: Vec, speed: number, vy = 0, kind:Move["kind"]="shot") {
    const p = this.players[i]!;
    const dx = target.x-this.ball.x, dz = target.z-this.ball.z;
    const length = Math.hypot(dx,dz) || 1;
    this.ball.vx = dx/length*speed;
    this.ball.vz = dz/length*speed;
    this.ball.vy = vy;
    p.facing = Math.atan2(dx,dz);
    this.carrier = -1;
    this.flight = .18;
    this.followThrough = .24;
    this.strikingPlayer = i;
    this.lastTouch = p.team;
    this.moves[i] = {player:i,kind,remaining:.32};
  }

  private stop(kind:Restart["kind"], team:Team, x:number, z:number) {
    this.restart = {kind,team,x,z,remaining:1.55};
    Object.assign(this.ball,{x,z,vx:0,vz:0,lift:0,vy:0});
    this.carrier = -1;
    this.flight = this.secure = 0;
    this.moves.fill(null);
    this.followThrough=0;
  }

  private resumePlay(call:Restart) {
    const taker = this.players.map((p,i)=>({p,i}))
      .filter(({p})=>p?.team===call.team)
      .sort((a,b)=>dist(a.p!,call)-dist(b.p!,call))[0];
    const direction = call.team===0 ? -1 : 1;
    const ix = call.kind==="kick-in" || call.kind==="corner" ? -Math.sign(call.x) : 0;
    const iz = call.kind==="corner" ? -Math.sign(call.z)*.65 : direction*.75;
    if(taker?.p) {
      const p=taker.p;
      p.x=clamp(call.x-ix*.65,-21.5,21.5);
      p.z=clamp(call.z-iz*.65,-31.45,31.45);
      p.vx=p.vz=0;
      this.strike(taker.i,{x:call.x+ix,z:call.z+iz},call.kind==="clearance" ? 13 : 6,0,"pass");
      this.flight=.34;
    } else {
      this.ball.vx=ix*6; this.ball.vz=iz*6;
      this.flight=.23;
    }
    this.lastTouch=call.team;
    this.restart=null;
  }

  step(controls: ReadonlyMap<number,Control>, dt: number, live: boolean) {
    if (live && this.time <= 0) return;
    if (this.celebration > 0) {
      this.celebration = Math.max(0,this.celebration-dt);
      if (!this.celebration) this.reset(this.lastScorer === 0 ? 1 : 0);
      return;
    }
    if (this.restart) {
      this.restart.remaining-=dt;
      if (this.restart.remaining<=0) this.resumePlay(this.restart);
      return;
    }
    if (live) this.time = Math.max(0,this.time-dt);
    this.flight = Math.max(0,this.flight-dt);
    this.secure = Math.max(0,this.secure-dt);
    this.followThrough = Math.max(0,this.followThrough-dt);
    const ball = this.ball;
    const before = {x:ball.x,z:ball.z,lift:ball.lift};
    const active = this.players.flatMap((p,i) => p ? [{p,i,input:controls.get(i) ?? idle()}] : []);
    for (const {p,i,input} of active) {
      this.recovery[i] = Math.max(0,this.recovery[i]!-dt);
      const move=this.moves[i];
      if(move && (move.remaining-=dt)<=0) this.moves[i]=null;
      const mag = Math.max(1,Math.hypot(input.x,input.z));
      const speed = input.sprint ? 11.5 : input.close ? 5.6 : 8.4;
      const blend = 1-Math.exp(-(input.sprint ? 8 : 13)*dt);
      const limit=move?.kind==="tackle" && move.remaining>.12 ? .34 : 1;
      p.vx += (input.x/mag*speed*limit-p.vx)*blend;
      p.vz += (input.z/mag*speed*limit-p.vz)*blend;
      p.x = clamp(p.x+p.vx*dt,-WIDTH/2+.5,WIDTH/2-.5);
      p.z = clamp(p.z+p.vz*dt,-LENGTH/2+.55,LENGTH/2-.55);
      const velocity = Math.hypot(p.vx,p.vz);
      if (velocity>.3 && (!move || move.kind==="tackle" || move.remaining<.14)) {
        const desired = Math.atan2(p.vx,p.vz)-p.facing;
        p.facing += clamp(Math.atan2(Math.sin(desired),Math.cos(desired)),-dt*16,dt*16);
      }
      p.stride = (p.stride + velocity*dt*1.74) % (Math.PI*2);
    }
    for (let j=0;j<active.length;j++) for (let k=j+1;k<active.length;k++) {
      const a=active[j]!.p,b=active[k]!.p;
      const dx=b.x-a.x,dz=b.z-a.z,d=Math.hypot(dx,dz);
      if (d>=.87) continue;
      const push=(.87-d)/2, nx=d>.001 ? dx/d : 1, nz=d>.001 ? dz/d : 0;
      a.x=clamp(a.x-nx*push,-21.5,21.5); b.x=clamp(b.x+nx*push,-21.5,21.5);
      a.z=clamp(a.z-nz*push,-31.45,31.45); b.z=clamp(b.z+nz*push,-31.45,31.45);
    }
    if (ball.lift < .34 && !this.flight) {
      const owner = this.players[this.carrier];
      if (!owner || dist(owner,ball)>2.05) {
        this.carrier = active.filter(({p})=>dist(p,ball)<1.35).sort((a,b)=>dist(a.p,ball)-dist(b.p,ball))[0]?.i ?? -1;
      }
    }
    for (const {p,i,input} of active) {
      if (input.action !== "tackle" || this.recovery[i]! > 0 || this.carrier===i) continue;
      this.recovery[i] = .78;
      this.moves[i] = {player:i,kind:"tackle",remaining:.38};
      const aim=Math.hypot(input.x,input.z)>.28 ? Math.atan2(input.x,input.z) : p.facing;
      p.facing=aim;
      const fx=Math.sin(aim),fz=Math.cos(aim);
      const target=this.players[this.carrier], shielding=controls.get(this.carrier)?.close;
      const reach=dist(p,ball);
      const goalward=(x:number,z:number) => (x-p.x)*fx+(z-p.z)*fz;
      const ballFirst=ball.lift<.34 && !this.flight && reach<(shielding ? 1.2 : 1.75) && goalward(ball.x,ball.z)>reach*.35;
      if (!this.secure && target && target.team!==p.team && ballFirst && dist(p,target)<2.25) {
        this.carrier=i; this.secure=.24;
        ball.vx*=.2; ball.vz*=.2;
      } else if(live && target && target.team!==p.team && !ballFirst && dist(p,target)<1.17 &&
        goalward(target.x,target.z)>.55 && (p.x-target.x)*Math.sin(target.facing)+(p.z-target.z)*Math.cos(target.facing)<-.42) {
        this.stop("free kick",target.team,clamp(target.x,-21,21),clamp(target.z,-30,30));
        return;
      }
    }
    if (ball.lift<.34 && !this.flight) {
      const holder = active.find(({i})=>i===this.carrier);
      if (holder) {
        const {p,i,input} = holder;
        this.lastTouch=p.team;
        const direction = p.team === 0 ? -1 : 1;
        const action = this.recovery[i]! <= 0 ? input.action : undefined;
        if (action === "kick" || action === "chip" || action === "finesse") {
          const aim=clamp(input.x,-1,1);
          this.strike(i,{x:aim*(GOAL/2-BALL-.25)+(action==="kick" ? aim*input.power*.8 : 0),z:direction*LENGTH/2},
            action==="chip" ? 18 : action==="finesse" ? 22 : 19+input.power*16,
            action==="chip" ? 8.4 : action==="finesse" ? 1.6 : 0,action==="chip" ? "chip" : "shot");
        } else if (action === "pass" || action === "through") {
          const intentional=Math.hypot(input.x,input.z)>.3;
          const ax=intentional ? input.x/Math.hypot(input.x,input.z) : Math.sin(p.facing);
          const az=intentional ? input.z/Math.hypot(input.x,input.z) : Math.cos(p.facing);
          const value = (q:Player) => {
            const d=dist(p,q)||1;
            return d*.3-(ax*(q.x-p.x)+az*(q.z-p.z))/d*(intentional ? 15 : 7);
          };
          const target = active.filter(q=>q.i!==i && q.p.team===p.team).sort((a,b)=>value(a.p)-value(b.p))[0]?.p;
          if (target) {
            const lead=action==="through" ? .53 : .18;
            const aim = {x:clamp(target.x+target.vx*lead,-21.3,21.3),
              z:clamp(target.z+target.vz*lead+(action==="through" ? 3.5*direction : 0),-31,31)};
            this.strike(i,aim,clamp(dist(ball,aim)*.68+7,13,24),0,"pass");
          } else if(intentional) this.strike(i,{x:ball.x+ax,z:ball.z+az},action==="through" ? 18 : 12,0,"pass");
        } else if (action === "roll" || action === "drag" || action === "feint") {
          const fx=Math.sin(p.facing),fz=Math.cos(p.facing);
          const side=input.x*fz-input.z*fx >= 0 ? 1 : -1;
          const dx=action==="drag" ? -fx : fz*side, dz=action==="drag" ? -fz : -fx*side;
          p.vx=dx*8; p.vz=dz*8;
          ball.vx=dx*7; ball.vz=dz*7;
          this.secure=.23; this.recovery[i]=.55; this.flight=.09;
        } else {
          const speed=Math.hypot(p.vx,p.vz);
          const tap=Math.max(0,Math.cos(p.stride))*Math.min(1,speed/4);
          const lead=input.close ? .64+tap*.13 : input.sprint ? 1.17+tap*.51 : .78+tap*.26;
          const offset=(p.leftFoot ? -1 : 1)*(input.close ? .19 : .14);
          const fx=Math.sin(p.facing),fz=Math.cos(p.facing);
          const response=input.close ? 19 : 13;
          const blend=1-Math.exp(-29*dt);
          ball.vx += (((p.x+fx*lead+fz*offset-ball.x)*response)+p.vx-ball.vx)*blend;
          ball.vz += (((p.z+fz*lead-fx*offset-ball.z)*response)+p.vz-ball.vz)*blend;
        }
      }
    }
    ball.x += ball.vx*dt; ball.z += ball.vz*dt;
    if (ball.lift>0 || ball.vy>0) {
      ball.vy -= 10.8*dt; ball.lift = Math.max(0,ball.lift+ball.vy*dt);
      if (!ball.lift) ball.vy = ball.vy < -3 ? -ball.vy*.23 : 0;
    }
    const friction = Math.exp(-(ball.lift>0 ? .17 : .84)*dt);
    ball.vx*=friction; ball.vz*=friction;
    if(live) {
      const xLine=Math.sign(ball.x)*(WIDTH/2+BALL), zLine=Math.sign(ball.z)*(LENGTH/2+BALL);
      const tx=Math.abs(ball.x)>WIDTH/2+BALL ? clamp((xLine-before.x)/(ball.x-before.x||1),0,1) : Infinity;
      const tz=Math.abs(ball.z)>LENGTH/2+BALL ? clamp((zLine-before.z)/(ball.z-before.z||1),0,1) : Infinity;
      if (tx<tz) {
        this.stop("kick-in",this.lastTouch===0 ? 1 : 0,Math.sign(ball.x)*(WIDTH/2-.85),clamp(before.z+(ball.z-before.z)*tx,-31,31));
      } else if (tz!==Infinity) {
        const goalX=before.x+(ball.x-before.x)*tz;
        const height=before.lift+(ball.lift-before.lift)*tz;
        const attacker=ball.z<0 ? 0 : 1, defender=attacker===0 ? 1 : 0;
        if(Math.abs(goalX)<GOAL/2-BALL && height+2*BALL<3) {
          this.lastScorer=attacker; this.score[attacker]++; this.celebration=1.8;
        } else if(this.lastTouch===defender) {
          this.stop("corner",attacker,(Math.sign(goalX)||1)*(WIDTH/2-.85),Math.sign(ball.z)*(LENGTH/2-.9));
        } else this.stop("clearance",defender,0,Math.sign(ball.z)*(LENGTH/2-4.5));
      }
      return;
    }
    if (Math.abs(ball.x)>WIDTH/2-BALL) {
      ball.x=Math.sign(ball.x)*(WIDTH/2-BALL); ball.vx*=-.7;
    }
    if (Math.abs(ball.z)>LENGTH/2-BALL && (Math.abs(ball.x)>=GOAL/2-BALL || ball.lift+2*BALL>=3)) {
      ball.z=Math.sign(ball.z)*(LENGTH/2-BALL); ball.vz*=-.7;
    } else if (Math.abs(ball.z)>LENGTH/2+BALL) {
      this.lastScorer=ball.z<0 ? 0 : 1;
      this.reset();
    }
  }

  snapshot() {
    return {players:this.players,ball:this.ball,score:this.score,time:this.time,carrier:this.carrier,
      strikingPlayer:this.strikingPlayer,followThrough:this.followThrough,celebration:this.celebration,lastScorer:this.lastScorer,
      restart:this.restart,moves:this.moves};
  }
}
