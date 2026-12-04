export const WIDTH = 44, LENGTH = 64, GOAL = 12, BALL = .29, DURATION = 180;
export const SLOTS = [4, 9, 3, 8, 1, 6, 2, 7, 0, 5] as const;
export type Team = 0 | 1;
export type Action = "kick" | "pass" | "through" | "chip" | "tackle" | "roll" | "drag" | "feint";
export type Control = { x: number; z: number; sprint: boolean; close: boolean; power: number; action?: Action };
type Vec = { x: number; z: number };
export type Player = Vec & { vx: number; vz: number; facing: number; team: Team; slot: number; stride: number };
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
  private flight = 0;
  private recovery = Array.from({length:10}, () => 0);
  private secure = 0;

  add(index: number) {
    const slot = index % 5;
    const team = index < 5 ? 0 : 1;
    const sign = team === 0 ? 1 : -1;
    const [x,z] = shape[slot]!;
    this.players[index] = {x:x*sign,z:z*sign,vx:0,vz:0,facing:team === 0 ? Math.PI : 0,team,slot,stride:0};
  }

  remove(index: number) {
    this.players[index] = null;
    if (this.carrier === index) this.carrier = -1;
  }

  reset(kicker: Team = 0) {
    this.ball = {x:0,z:0,vx:0,vz:0,lift:0,vy:0};
    this.carrier = -1;
    this.strikingPlayer = -1;
    this.followThrough = this.celebration = this.flight = this.secure = 0;
    this.recovery.fill(0);
    this.players.forEach((p,i) => {
      if (!p) return;
      this.add(i);
      if (p.slot === 4 && p.team !== kicker) this.players[i]!.z *= 5;
    });
  }

  private strike(i: number, target: Vec, speed: number, vy = 0) {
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
  }

  step(controls: ReadonlyMap<number,Control>, dt: number, live: boolean) {
    if (live && this.time <= 0) return;
    if (this.celebration > 0) {
      this.celebration = Math.max(0,this.celebration-dt);
      if (!this.celebration) this.reset(this.lastScorer === 0 ? 1 : 0);
      return;
    }
    if (live) this.time = Math.max(0,this.time-dt);
    this.flight = Math.max(0,this.flight-dt);
    this.secure = Math.max(0,this.secure-dt);
    this.followThrough = Math.max(0,this.followThrough-dt);
    const ball = this.ball;
    const active = this.players.flatMap((p,i) => p ? [{p,i,input:controls.get(i) ?? idle()}] : []);
    for (const {p,i,input} of active) {
      this.recovery[i] = Math.max(0,this.recovery[i]!-dt);
      const mag = Math.max(1,Math.hypot(input.x,input.z));
      const speed = input.sprint ? 11.5 : input.close ? 5.6 : 8.4;
      const blend = 1-Math.exp(-14*dt);
      p.vx += (input.x/mag*speed-p.vx)*blend;
      p.vz += (input.z/mag*speed-p.vz)*blend;
      p.x = clamp(p.x+p.vx*dt,-WIDTH/2+.5,WIDTH/2-.5);
      p.z = clamp(p.z+p.vz*dt,-LENGTH/2+.55,LENGTH/2-.55);
      const velocity = Math.hypot(p.vx,p.vz);
      if (velocity>.3) p.facing = Math.atan2(p.vx,p.vz);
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
      for (const {p,i,input} of active) {
        if (input.action !== "tackle" || this.recovery[i]! > 0) continue;
        this.recovery[i] = .65;
        const target = this.players[this.carrier];
        const shielding = controls.get(this.carrier)?.close;
        if (!this.secure && target && target.team !== p.team && dist(p,ball) < (shielding ? 1.18 : 1.65) && dist(p,target)<2.2) {
          this.carrier = i; this.secure = .25;
          ball.vx *= .3; ball.vz *= .3;
        }
      }
      const holder = active.find(({i})=>i===this.carrier);
      if (holder) {
        const {p,i,input} = holder;
        const direction = p.team === 0 ? -1 : 1;
        const action = this.recovery[i]! <= 0 ? input.action : undefined;
        if (action === "kick" || action === "chip") {
          this.strike(i,{x:input.x*(GOAL/2-BALL-.3),z:direction*LENGTH/2},action==="chip" ? 18 : 19+input.power*16,action==="chip" ? 8.4 : 0);
        } else if (action === "pass" || action === "through") {
          const value = (q:Player) => dist(p,q)-.7*(input.x*(q.x-p.x)+input.z*(q.z-p.z))-(q.z-p.z)*direction*.24;
          const target = active.filter(q=>q.i!==i && q.p.team===p.team).sort((a,b)=>value(a.p)-value(b.p))[0]?.p;
          if (target) {
            const aim = { x:clamp(target.x+target.vx*.26,-21.3,21.3), z:clamp(target.z+(action==="through" ? 6*direction : 0),-31,31) };
            this.strike(i,aim,clamp(dist(ball,aim)*.68+7,13,24));
          }
        } else if (action === "roll" || action === "drag" || action === "feint") {
          const fx=Math.sin(p.facing),fz=Math.cos(p.facing);
          const side=input.x*fz-input.z*fx >= 0 ? 1 : -1;
          const dx=action==="drag" ? -fx : fz*side, dz=action==="drag" ? -fz : -fx*side;
          p.vx=dx*8; p.vz=dz*8;
          ball.vx=dx*7; ball.vz=dz*7;
          this.secure=.23; this.recovery[i]=.55; this.flight=.09;
        } else {
          const lead=input.close ? .65 : input.sprint ? 1.45 : 1;
          const response=input.close ? 19 : 13;
          const blend=1-Math.exp(-29*dt);
          ball.vx += (((p.x+Math.sin(p.facing)*lead-ball.x)*response)+p.vx-ball.vx)*blend;
          ball.vz += (((p.z+Math.cos(p.facing)*lead-ball.z)*response)+p.vz-ball.vz)*blend;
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
    if (Math.abs(ball.x)>WIDTH/2-BALL) {
      ball.x=Math.sign(ball.x)*(WIDTH/2-BALL); ball.vx*=-.7;
    }
    if (Math.abs(ball.z)>LENGTH/2-BALL && (Math.abs(ball.x)>=GOAL/2-BALL || ball.lift+2*BALL>=3)) {
      ball.z=Math.sign(ball.z)*(LENGTH/2-BALL); ball.vz*=-.7;
    } else if (Math.abs(ball.z)>LENGTH/2+BALL) {
      this.lastScorer=ball.z<0 ? 0 : 1;
      if (live) { this.score[this.lastScorer]++; this.celebration=1.8; }
      else this.reset();
    }
  }

  snapshot() {
    return {players:this.players,ball:this.ball,score:this.score,time:this.time,carrier:this.carrier,
      strikingPlayer:this.strikingPlayer,followThrough:this.followThrough,celebration:this.celebration,lastScorer:this.lastScorer};
  }
}
