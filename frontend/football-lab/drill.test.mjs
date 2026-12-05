import { test } from "node:test";
import assert from "node:assert/strict";
import { Drill, contactPoint } from "./drill.mjs";
const dt=1/120;
const tick=(g,n,fn=()=>{})=>{for(let i=0;i<n;i++)fn(g,i)};
const receive=g=>{assert.ok(g.call());tick(g,180,g=>g.step(dt,0,0,false));assert.equal(g.phase,"owned");assert.equal(g.receptions,1)};
test("a called pass reaches and stops at a stationary player",()=>receive(new Drill()));
test("a player who runs away from the pass does not receive it",()=>{
  const g=new Drill();g.call();
  tick(g,50,g=>g.step(dt,-1,0,true)); // move to the opposite side from the passer
  tick(g,380,g=>g.step(dt,0,0,false));
  assert.equal(g.receptions,0);
});
test("sprinting is faster and reversing at speed triggers a planted turn window",()=>{
  const g=new Drill(),jog=new Drill();
  tick(g,60,g=>g.step(dt,0,1,true));
  tick(jog,60,g=>g.step(dt,0,1,false));
  assert.ok(g.speed>jog.speed+1);
  g.step(dt,0,-1,true);
  assert.ok(g.turn>.2);
  tick(g,75,g=>g.step(dt,0,-1,true));
  assert.ok(g.player.vz<-4);
});
test("a shooting input does not launch a ball if the boot misses",()=>{
  const g=new Drill();receive(g);assert.ok(g.shoot());
  tick(g,120,g=>g.step(dt,0,0,false,{x:100,y:0,z:100}));
  assert.equal(g.phase,"owned");assert.equal(g.goals,0);
});
test("a valid low contact launches the ball once and can score",()=>{
  const g=new Drill();receive(g);assert.ok(g.shoot());
  tick(g,300,g=>g.step(dt,0,0,false,{...contactPoint(g.player,-.17,.54),y:.12}));
  assert.equal(g.goals,1);assert.equal(g.phase,"goal");
});
