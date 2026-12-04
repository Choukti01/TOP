export const WIDTH = 44;
export const LENGTH = 64;
export const GOAL = 12;
export const BALL = .29;
export const STEP = 1 / 120;
export const DURATION = 180;

type Vec = { x: number; z: number };
export type Player = Vec & { vx: number; vz: number; facing: number; team: 0 | 1; slot: number; stride: number };
export type Input = Vec & { sprint: boolean; kick: boolean; pass: boolean; through: boolean; chip: boolean; tackle: boolean; switchPlayer: boolean; close: boolean; skill: "roll" | "drag" | "feint" | null; power: number };
export const emptyInput = (): Input => ({ x: 0, z: 0, sprint: false, kick: false, pass: false, through: false, chip: false, tackle: false, switchPlayer: false, close: false, skill: null, power: .4 });
const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(max, n));
const formations = [[0, 28], [-11, 12], [11, 12], [-8, -1], [8, -5]] as const;
const dist = (a: Vec, b: Vec) => Math.hypot(a.x - b.x, a.z - b.z);

export class Match {
  players: Player[] = [];
  ball = { x: 0, z: 0, vx: 0, vz: 0, lift: 0, vy: 0 };
  score: [number, number] = [0, 0];
  selected = 4;
  time = DURATION;
  celebration = 0;
  lastScorer: 0 | 1 = 0;
  cooldown = 0;
  skillRecovery = 0;
  strikingPlayer = -1;
  followThrough = 0;
  touch: "Ball roll" | "Drag back" | "Body feint" | "Clean tackle" | "" = "";
  carrier = -1;
  private tackleRecovery = 0;
  private secureTouch = 0;
  private trick: { player: number; x: number; z: number; elapsed: number; yaw: number; side: number; feint: boolean } | null = null;

  readonly practice: boolean;
  constructor(practice = false) { this.practice = practice; this.kickoff(0); }

  kickoff(team: 0 | 1) {
    this.trick = null; this.touch = ""; this.skillRecovery = 0;
    this.strikingPlayer = -1; this.followThrough = 0;
    this.ball = { x: 0, z: 0, vx: 0, vz: 0, lift: 0, vy: 0 };
    this.carrier = team === 0 ? 4 : 9;
    this.tackleRecovery = 0;
    this.secureTouch = 0;
    this.players = ([0, 1] as const).flatMap(side => formations.map(([x, z], slot) => {
      const sign = side === 0 ? 1 : -1;
      return { x: slot === 4 && side === team ? 0 : x * sign,
        z: slot === 4 ? (side === team ? 1.25 : 8) * sign : z * sign,
        vx: 0, vz: 0, facing: side === 0 ? Math.PI : 0, team: side, slot, stride: 0 };
    }));
    this.selected = 4;
    this.cooldown = .25;
  }

  nearest(team: 0 | 1, skip = -1) {
    let index = team * 5 + 1;
    let best = Infinity;
    for (let i = team * 5 + 1; i < team * 5 + 5; i++) {
      const distance = dist(this.players[i]!, this.ball);
      if (i !== skip && distance < best) { index = i; best = distance; }
    }
    return index;
  }

  strike(player: Player, x: number, z: number, speed: number, lift = 0) {
    this.strikingPlayer = this.players.indexOf(player);
    this.followThrough = .24;
    const length = Math.hypot(x, z) || 1;
    this.ball.vx = x / length * speed;
    this.ball.vz = z / length * speed;
    this.ball.vy = lift;
    this.carrier = -1;
    player.facing = Math.atan2(x, z);
    this.cooldown = .28;
  }

  step(input: Input, dt = STEP) {
    if (this.time <= 0) return;
    if (this.celebration > 0) {
      this.celebration = Math.max(0, this.celebration - dt);
      if (!this.celebration) this.kickoff(this.practice || this.lastScorer === 1 ? 0 : 1);
      return;
    }
    if (!this.practice) this.time = Math.max(0, this.time - dt);
    this.tackleRecovery = Math.max(0, this.tackleRecovery - dt);
    this.secureTouch = Math.max(0, this.secureTouch - dt);
    this.followThrough = Math.max(0, this.followThrough - dt);
    this.cooldown = Math.max(0, this.cooldown - dt);
    this.skillRecovery = Math.max(0, this.skillRecovery - dt);
    if (!this.skillRecovery) this.touch = "";
    if (input.switchPlayer) {
      const next = this.nearest(0);
      this.selected = next === this.selected ? this.nearest(0, next) : next;
    }
    const opponent = this.nearest(1);
    const helper = this.nearest(0, this.selected);
    const ball = this.ball;
    const human = this.players[this.selected]!;
    const canPlay = () => ball.lift < .34 && (this.carrier < 0 || this.carrier === this.selected) && dist(human, ball) < 1.95;
    if (input.skill && canPlay() && !this.cooldown && !this.skillRecovery && dist(human, ball) < 1.55 && Math.hypot(ball.vx-human.vx, ball.vz-human.vz) < 13) {
      const fx = Math.sin(human.facing), fz = Math.cos(human.facing);
      const side = Math.abs(input.x*fz - input.z*fx) > .15 ? Math.sign(input.x*fz - input.z*fx) : 1;
      const roll = input.skill === "roll";
      const feint = input.skill === "feint";
      this.trick = { player: this.selected, elapsed: 0, yaw: human.facing, side, feint,
        x: roll || feint ? fz * side : -fx, z: roll || feint ? -fx * side : -fz };
      this.touch = roll ? "Ball roll" : feint ? "Body feint" : "Drag back";
      this.skillRecovery = .87;
    }
    this.players.forEach((p, i) => {
      const end = p.team === 0 ? 1 : -1;
      const base = formations[p.slot]!;
      let x = 0, z = 0, speed = p.team === 1 ? 7.1 : 7.6;
      if (i === this.selected) {
        x = input.x; z = input.z; speed = input.sprint ? 12.2 : 8.6;
        if (input.close) speed = 5.5;
        if (this.trick?.player === i) {
          x = this.trick.x; z = this.trick.z; speed = 7.5;
        }
      } else if (!(this.practice && p.team === 1 && p.slot !== 0)) {
        let tx = base[0] * end + ball.x * .23;
        let tz = base[1] * end + ball.z * .42;
        if (p.slot === 0) {
          const incoming = ball.vz * end > 4;
          const intercept = incoming ? ball.x + ball.vx * Math.min(.36, Math.abs((p.z - ball.z) / ball.vz)) : ball.x * .58;
          tx = clamp(intercept, -GOAL / 2, GOAL / 2);
          tz = (LENGTH / 2 - (ball.z * end > 21 ? 4 : 2)) * end;
        } else if (i === this.carrier) {
          tx = p.x * .88; tz = p.z - end * 7;
        } else if (i === opponent || (i === helper && dist(human, ball) > 8)) {
          tx = ball.x; tz = ball.z + end * .32;
          if (dist(p, ball) < 1.7) { tx = ball.x * .93; tz = ball.z - end * 3; }
        }
        const d = Math.hypot(tx - p.x, tz - p.z);
        const scale = 1 / Math.max(1.3, d);
        x = (tx - p.x) * scale; z = (tz - p.z) * scale;
      }
      const norm = Math.max(1, Math.hypot(x, z));
      const ease = 1 - Math.exp(-13 * dt);
      p.vx += (x / norm * speed - p.vx) * ease;
      p.vz += (z / norm * speed - p.vz) * ease;
      p.x = clamp(p.x + p.vx * dt, -WIDTH / 2 + .6, WIDTH / 2 - .6);
      p.z = clamp(p.z + p.vz * dt, -LENGTH / 2 + .6, LENGTH / 2 - .6);
      const velocity = Math.hypot(p.vx, p.vz);
      if (velocity > .2) p.facing = Math.atan2(p.vx, p.vz);
      p.stride += velocity * dt * 1.65;
    });
    for (let i = 0; i < this.players.length; i++) {
      const a = this.players[i]!;
      for (let j = i + 1; j < this.players.length; j++) {
        const b = this.players[j]!;
        const dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz);
        if (d >= 1.08) continue;
        const gap = (1.08 - d) * .5, nx = d > .0001 ? dx / d : 1, nz = d > .0001 ? dz / d : 0;
        a.x -= nx * gap; a.z -= nz * gap; b.x += nx * gap; b.z += nz * gap;
      }
    }
    if (this.trick) {
      const t = this.trick, p = this.players[t.player]!;
      t.elapsed += dt;
      const phase = Math.min(1, t.elapsed / .31);
      p.facing = t.yaw + (this.touch === "Drag back" ? Math.PI : Math.PI * .5) * t.side * phase;
      const lead = t.feint ? (phase < .42 ? -.45 : 1.45) : .88;
      this.carrier = t.player;
      ball.vx = (p.x + t.x * lead - ball.x) * 15 + p.vx;
      ball.vz = (p.z + t.z * lead - ball.z) * 15 + p.vz;
      if (phase === 1 || this.selected !== t.player || this.players.some(q => q.team !== p.team && dist(q, ball) < .85)) this.trick = null;
    } else if (!this.cooldown) {
      if (input.tackle && !this.tackleRecovery) {
        this.tackleRecovery = .8;
        const owner = this.players[this.carrier];
        if (owner?.team === 1 && owner.slot !== 0 && ball.lift < .3 && dist(human, ball) < 1.7 && dist(human, owner) < 2.25) {
          this.carrier = this.selected;
          this.secureTouch = .17;
          ball.vx *= .25; ball.vz *= .25;
          this.touch = "Clean tackle"; this.skillRecovery = .48;
        }
      }
      const reach = canPlay();
      if (reach && (input.kick || input.chip)) {
        const aim = clamp(input.x,-1,1) * (GOAL/2 - BALL - .25) - ball.x;
        this.strike(human, aim, -LENGTH / 2 - ball.z, input.chip ? 18 : 19 + 16 * clamp(input.power,0,1), input.chip ? 8.6 : 0);
      } else if (reach && (input.pass || input.through)) {
        const candidates = this.players.slice(1, 5).filter(p => p !== human);
        const value = (p: Player) => dist(human, p) + (p.z > human.z ? 9 : 0) - (input.x * (p.x - human.x) + input.z * (p.z - human.z)) * .7;
        const target = candidates.sort((a, b) => value(a) - value(b))[0]!;
        const lead = input.through ? clamp(5 + Math.max(0, -target.vz) * .45, 5, 8) : 0;
        const tx = clamp(target.x + target.vx * (input.through ? .42 : .18), -WIDTH/2 + 1, WIDTH/2 - 1);
        const tz = clamp(target.z - lead, -LENGTH/2 + 1.2, LENGTH/2 - 1.2);
        this.strike(human, tx - ball.x, tz - ball.z, clamp(Math.hypot(tx-ball.x,tz-ball.z) * .8, 13, input.through ? 27 : 22));
        this.selected = this.players.indexOf(target);
      } else {
        const owner = this.players[this.carrier];
        const challenger = this.players.filter(p => (!this.practice || p.team === 0 || p.slot === 0)
          && dist(p, ball) < (p === human && input.close ? 1.65 : 1.35)).sort((a, b) => dist(a, ball) - dist(b, ball))[0];
        const hold = owner && dist(owner, ball) < (owner === human && input.sprint ? 2.4 : owner === human && input.close ? 1.84 : 1.92);
        const steal = !this.secureTouch && hold && challenger && challenger.team !== owner.team && dist(challenger, ball) < (owner === human && input.close ? .63 : .92);
        const contact = ball.lift > .34 ? undefined : hold && !steal ? owner : challenger;
        this.carrier = contact ? this.players.indexOf(contact) : -1;
        if (contact) {
          if (contact.slot === 0) this.strike(contact, -ball.x * .7, contact.team === 0 ? -18 : 18, 17);
          else if (contact.team === 1 && ball.z > 11) this.strike(contact, -ball.x, LENGTH / 2 + 1 - ball.z, 20);
          else {
            const dx = Math.sin(contact.facing), dz = Math.cos(contact.facing);
            const tight = contact === human && input.close;
            const lead = tight ? .72 : contact === human && input.sprint ? 1.62 : 1.05;
            const response = tight ? 18 : 10;
            ball.vx += ((contact.x + dx * lead - ball.x) * response + contact.vx - ball.vx) * .24;
            ball.vz += ((contact.z + dz * lead - ball.z) * response + contact.vz - ball.vz) * .24;
          }
        }
      }
    }
    ball.x += ball.vx * dt; ball.z += ball.vz * dt;
    if (ball.lift > 0 || ball.vy > 0) {
      ball.vy -= 10.8 * dt;
      ball.lift = Math.max(0, ball.lift + ball.vy * dt);
      if (!ball.lift) ball.vy = ball.vy < -3 ? -ball.vy * .23 : 0;
    }
    const drag = Math.exp(-(ball.lift > 0 ? .16 : .78) * dt);
    ball.vx *= drag; ball.vz *= drag;
    if (Math.abs(ball.x) > WIDTH / 2 - BALL) {
      ball.x = Math.sign(ball.x) * (WIDTH / 2 - BALL);
      ball.vx *= -.72;
    }
    if (Math.abs(ball.z) > LENGTH / 2 - BALL && (Math.abs(ball.x) >= GOAL / 2 - BALL || ball.lift + BALL * 2 >= 3)) {
      ball.z = Math.sign(ball.z) * (LENGTH / 2 - BALL);
      ball.vz *= -.72;
    } else if (Math.abs(ball.z) > LENGTH / 2 + BALL) {
      this.lastScorer = ball.z < 0 ? 0 : 1;
      this.score[this.lastScorer]++;
      this.celebration = 2;
    }
  }
}
