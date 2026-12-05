import assert from "node:assert/strict";
import { test } from "node:test";
import { Group, MeshStandardMaterial, Vector3 } from "three";
import { bindLimb, footballPose, playerSurfaces } from "./playerRig.ts";

test("limb meshes have normalized weights, valid bones, and bounded material groups",()=>{
  for(const [part,geometry] of Object.entries(playerSurfaces())) {
    const weights=geometry.getAttribute("skinWeight"), bones=geometry.getAttribute("skinIndex");
    for(let i=0;i<weights.count;i++) {
      assert.ok(Math.abs(weights.getX(i)+weights.getY(i)-1)<1e-6);
      assert.equal(bones.getX(i),0);
      assert.equal(bones.getY(i),1);
    }
    assert.equal(geometry.groups.reduce((sum,group)=>sum+group.count,0),geometry.index.count);
    assert.ok(geometry.groups.length<=(part==="leg"?4:2));
    geometry.dispose();
  }
});

test("the knee deforms the lower leg while pitch placement does not distort the rig",()=>{
  const root=new Group(), {leg,arm}=playerSurfaces(), material=new MeshStandardMaterial();
  const limb=bindLimb(root,leg,[material,material,material,material],new Vector3(.15,1.09,0),.445);
  const shin=leg.getAttribute("position").count-1;
  const read=()=>{
    root.updateMatrixWorld(true);
    limb.skeleton.update();
    return limb.mesh.getVertexPosition(shin,new Vector3());
  };
  const rest=read();
  root.position.set(13,0,-8);
  root.rotation.y=1.4;
  assert.ok(read().distanceTo(rest)<1e-5);
  limb.joint.rotation.x=1;
  assert.ok(read().distanceTo(rest)>.25);
  limb.skeleton.dispose(); leg.dispose(); arm.dispose(); material.dispose();
});

test("football poses distinguish idle, jogging, sprinting, and kicking",()=>{
  const idle=footballPose(0,Math.PI/2,0,1,0,0);
  const jog=footballPose(5,Math.PI/2,0,1,0,0);
  const sprint=footballPose(11,Math.PI/2,0,1,0,0);
  const shot=footballPose(5,Math.PI/2,0,1,.5,0);
  assert.ok(Math.abs(idle.hip)<Math.abs(jog.hip));
  assert.ok(sprint.lean>jog.lean);
  assert.ok(shot.hip<jog.hip-.9);
  assert.ok(footballPose(9,Math.PI/2,0,-1,0,0).hip>0);
});
