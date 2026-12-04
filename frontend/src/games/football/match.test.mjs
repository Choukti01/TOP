import assert from "node:assert/strict";
import { test } from "node:test";
import { BALL, DURATION, GOAL, LENGTH, Match, WIDTH, STEP, emptyInput } from "./match.ts";
import { captainFrom } from "./captain.ts";

test("the dressing room validates browser data and restores a saved player", () => {
  const custom = captainFrom({name:"  SAM  ", number:7, skin:"#694331", boots:"#65d9b7", hair:"curls", hairTone:"#8a4b2c", trim:"#d86671", build:"strong", foot:"left"});
  assert.equal(custom.name, "SAM");
  assert.equal(custom.build, "strong");
  assert.equal(custom.foot, "left");
  assert.deepEqual(captainFrom(JSON.parse(JSON.stringify(custom))), custom);
  assert.deepEqual(captainFrom({ number: 1000, boots: "bad", name: "" }), captainFrom(null));
});

test("close touches stay nearer the foot; shot charge changes ball speed", () => {
  function carry(close) {
    const m = new Match(); m.cooldown = 0;
    for (let i=0;i<40;i++) m.step({...emptyInput(), x:1, close});
    const p = m.players[m.selected];
    return Math.hypot(p.x-m.ball.x,p.z-m.ball.z);
  }
  assert.ok(carry(true) < carry(false));
  function shoot(power) { const m = new Match(); m.cooldown=0; m.step({...emptyInput(),kick:true,power}); return -m.ball.vz; }
  assert.ok(shoot(1) > shoot(0) + 12);
});

test("roll and drag produce different exits and cannot be chained without recovery", () => {
  for (const skill of ["roll","drag"]) {
    const m = new Match(); m.cooldown=0;
    m.step({...emptyInput(),skill});
    for (let i=0;i<39;i++) m.step(emptyInput());
    assert.ok(skill === "roll" ? Math.abs(m.ball.x)>1 : m.ball.z>1.5);
    const label=m.touch;
    m.step({...emptyInput(),skill:skill === "roll" ? "drag" : "roll"});
    assert.equal(m.touch,label);
    m.kickoff(1);
    m.step({...emptyInput(),skill});
    assert.equal(m.touch,"");
  }
});

test("five per side, responsive movement, switching and sprint", () => {
  const run = sprint => {
    const match = new Match();
    assert.equal(match.players.filter(p => p.team === 0).length, 5);
    assert.equal(match.players.filter(p => p.team === 1).length, 5);
    for (let i = 0; i < 65; i++) match.step({ ...emptyInput(), x: 1, sprint });
    const distance = match.players[match.selected].x;
    match.step({ ...emptyInput(), switchPlayer: true });
    assert.notEqual(match.selected, 4);
    return distance;
  };
  assert.ok(run(true) > run(false));
});

test("shooting and passing kick the ball; passing selects its receiver", () => {
  for (const action of ["kick", "pass"]) {
    const match = new Match();
    match.cooldown = 0;
    match.step({ ...emptyInput(), [action]: true });
    assert.ok(Math.hypot(match.ball.vx, match.ball.vz) > 10);
    if (action === "pass") assert.notEqual(match.selected, 4);
    else assert.ok(match.ball.vz < 0);
  }
});

test("both goals score once and reset to the conceding side", () => {
  for (const direction of [-1, 1]) {
    const match = new Match();
    match.ball.z = direction * (LENGTH / 2 + BALL - .05);
    match.ball.vz = direction * 25;
    match.step(emptyInput());
    assert.deepEqual(match.score, direction < 0 ? [1, 0] : [0, 1]);
    for (let i = 0; i < 245; i++) match.step(emptyInput());
    assert.equal(match.ball.z, 0);
    assert.deepEqual(match.score, direction < 0 ? [1, 0] : [0, 1]);
  }
});

test("court boards rebound the ball and full time stops simulation", () => {
  const match = new Match();
  match.ball.x = WIDTH / 2 - BALL - .01;
  match.ball.vx = 24;
  match.step(emptyInput());
  assert.ok(match.ball.vx < 0);
  match.ball.x = GOAL / 2 + 4;
  match.ball.z = LENGTH / 2 - BALL - .01;
  match.ball.vz = 24;
  match.step(emptyInput());
  assert.ok(match.ball.vz < 0);
  assert.deepEqual(match.score, [0, 0]);
  match.time = STEP / 2;
  match.step(emptyInput());
  assert.equal(match.time, 0);
  const snapshot = JSON.stringify(match);
  match.step({ ...emptyInput(), x: 1 });
  assert.equal(JSON.stringify(match), snapshot);
  assert.equal(new Match().time, DURATION);
});

test("practice has no timer, keeps opposing outfield players stationary, and resets to Crimson", () => {
  const m = new Match(true);
  const before = m.players.slice(6).map(({x, z}) => [x, z]);
  for (let i=0;i<120;i++) m.step(emptyInput());
  assert.equal(m.time, DURATION);
  assert.deepEqual(m.players.slice(6).map(({x, z}) => [x, z]), before);
  m.lastScorer = 0; m.celebration = STEP / 2;
  m.step(emptyInput());
  assert.equal(m.carrier, 4);
});

test("chips lift; high balls do not count as goals above the bar", () => {
  const m = new Match();
  m.cooldown = 0;
  m.step({...emptyInput(), chip: true});
  assert.ok(m.ball.lift > 0);
  for (let i=0;i<70;i++) m.step(emptyInput());
  assert.ok(m.ball.lift > 2);
  m.ball.z = -LENGTH / 2 + BALL + .02;
  m.ball.x = 0; m.ball.vx = 0; m.ball.vz = -18; m.ball.lift = 3;
  m.step(emptyInput());
  assert.ok(m.ball.vz > 0);
  assert.deepEqual(m.score, [0, 0]);
});

test("through balls lead upfield and transfer control to their target", () => {
  const pass = new Match(), through = new Match();
  pass.cooldown = through.cooldown = 0;
  pass.step({...emptyInput(), pass: true});
  through.step({...emptyInput(), through: true});
  assert.equal(pass.selected, through.selected);
  assert.notEqual(through.selected, 4);
  assert.ok(through.ball.vz < pass.ball.vz);
});

test("a tackle transfers possession only within reach", () => {
  for (const near of [true, false]) {
    const m = new Match();
    m.cooldown = 0; m.carrier = 9;
    m.players[9].x = .6; m.players[9].z = -.4;
    m.players[4].z = near ? 1 : 4;
    m.step({...emptyInput(), tackle: true});
    assert.equal(m.carrier, near ? 4 : 9);
  }
});
