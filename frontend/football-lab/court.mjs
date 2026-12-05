import * as T from "three";
import {GLTFLoader} from "three/addons/loaders/GLTFLoader.js";
import {Drill,FIELD,KICK_CONTACT,clamp} from "./drill.mjs";
import motionUrl from "./10_01.amc?url";
import modelUrl from "./candidate-footballer.glb?url";

const $=id=>document.getElementById(id);
const game=new Drill(), host=$("viewport"), status=$("state"), score=$("score");
const scene=new T.Scene();
scene.background=new T.Color("#16221e");scene.fog=new T.FogExp2("#16221e",.031);
const camera=new T.PerspectiveCamera(42,1,.08,130);
let renderer;
try {renderer=new T.WebGLRenderer({antialias:true,powerPreference:"high-performance"});}
catch(error){status.textContent="3D is unavailable in this browser. Try Safari or Chrome with WebGL enabled.";throw error;}
renderer.outputColorSpace=T.SRGBColorSpace;
renderer.toneMapping=T.ACESFilmicToneMapping;renderer.toneMappingExposure=1.2;
host.append(renderer.domElement);
scene.add(new T.HemisphereLight("#fff4dc","#28382d",2));
for(const [color,power,x,y,z] of [["#ffe4b6",2.5,-5,10,-2],["#a2baec",1.5,7,7,11]]){
  const light=new T.DirectionalLight(color,power);light.position.set(x,y,z);scene.add(light);
}
const mat=(color)=>new T.MeshStandardMaterial({color,roughness:.86});
function mesh(geo, material,x,y,z,owner=scene){
  const m=new T.Mesh(geo,material);m.position.set(x,y,z);owner.add(m);return m;
}
const ground=mat("#385841");
ground.onBeforeCompile=shader=>{
  shader.vertexShader=shader.vertexShader.replace("#include <common>","#include <common>\nvarying vec2 vCourt;")
    .replace("#include <begin_vertex>","#include <begin_vertex>\nvCourt = position.xy;");
  shader.fragmentShader=shader.fragmentShader.replace("#include <common>","#include <common>\nvarying vec2 vCourt;")
    .replace("#include <color_fragment>",`#include <color_fragment>
      float lane=mod(floor((vCourt.y+48.0)/2.1),2.0);
      float fiber=fract(sin(dot(floor(vCourt*95.0),vec2(12.9898,78.233)))*43758.5453);
      diffuseColor.rgb *= .86+lane*.12+fiber*.15;`);
};
mesh(new T.PlaneGeometry(48,46),ground,0,-.014,2).rotation.x=-Math.PI/2;
const white=mat("#dbd2ab"), edge=mat("#385046"), trim=mat("#721e31");
const box=(w,h,d,m,x,y,z)=>mesh(new T.BoxGeometry(w,h,d),m,x,y,z);
for(const sign of [-1,1]){
  box(.047,.018,17,white,sign*8,0,2.5);
  box(.22,1,18.4,edge,sign*8.7,.48,2.5);
  box(.26,.08,18.4,trim,sign*8.7,1.01,2.5);
  box(.045,.019,3.1,white,sign*3.48,0,9.45);
  box(.073,1.58,.073,white,sign*FIELD.mouth,.79,11);
}
for(const z of [-6,11]) box(16,.019,.047,white,0,0,z);
box(6.96,.019,.047,white,0,0,7.9);box(4.18,.075,.075,white,0,1.57,11);
const net=[];
for(let x=-2;x<=2.01;x+=.2){net.push(x,0,12.2,x,1.55,12.2,x,1.55,12.2,x,1.55,11);}
for(let y=.03;y<=1.56;y+=.15){net.push(-2.05,y,12.2,2.05,y,12.2);for(const side of [-1,1])net.push(side*2.05,y,11,side*2.05,y,12.2);}
const netGeo=new T.BufferGeometry();netGeo.setAttribute("position",new T.Float32BufferAttribute(net,3));
scene.add(new T.LineSegments(netGeo,new T.LineBasicMaterial({color:"#d2d8bd",transparent:true,opacity:.42})));
const ball=mesh(new T.IcosahedronGeometry(FIELD.radius,3),mat("#fcf1d7"),0,FIELD.radius,0);
for(const v of [[1,0,0],[-1,0,0],[0,1,0],[0,-1,0],[0,0,1],[0,0,-1],[1,1,1],[-1,-1,-1]]){
  const n=new T.Vector3(...v).normalize();
  const patch=mesh(new T.CircleGeometry(.029,5),mat("#342628"),...n.clone().multiplyScalar(.108).toArray(),ball);
  patch.quaternion.setFromUnitVectors(new T.Vector3(0,0,1),n);
}
const shadowCanvas=document.createElement("canvas");shadowCanvas.width=shadowCanvas.height=64;
const ctx=shadowCanvas.getContext("2d"),gradient=ctx.createRadialGradient(32,32,2,32,32,31);
gradient.addColorStop(0,"#000c");gradient.addColorStop(1,"#0000");ctx.fillStyle=gradient;ctx.fillRect(0,0,64,64);
const shadowTex=new T.CanvasTexture(shadowCanvas);
function shadow(w,d){
  const m=mesh(new T.PlaneGeometry(w,d),new T.MeshBasicMaterial({map:shadowTex,transparent:true,depthWrite:false}),0,.013,0);
  m.rotation.x=-Math.PI/2;return m;
}
const playerShadow=shadow(1.28,.83),ballShadow=shadow(.41,.32);
const arrow=mesh(new T.RingGeometry(.53,.55,40),new T.MeshBasicMaterial({color:"#ccae81",transparent:true,opacity:.67,side:T.DoubleSide}),0,.018,0);
arrow.rotation.x=-Math.PI/2;

const [gltf,amc]=await Promise.all([
  new GLTFLoader().loadAsync(modelUrl),
  fetch(motionUrl).then(r=>{if(!r.ok) throw new Error("Kick capture unavailable");return r.text()}),
]).catch(error=>{status.textContent="Could not load the rig or kick capture. Refresh to retry.";throw error});
const model=gltf.scene,root=new T.Group(),lean=new T.Group();
root.add(lean);lean.add(model);scene.add(root);
const captures=[]; let frame;
for(const text of amc.split(/\r?\n/)){
  const line=text.trim();
  if(/^\d+$/.test(line)) {frame=Object.create(null);captures[Number(line)]=frame;}
  else if(frame && line) {const [key,...vals]=line.split(/\s+/);frame[key]=vals.map(Number);}
}
const bones=Object.fromEntries(["Hips","Spine","Chest","UpperArm_L","UpperArm_R","LowerArm_L","LowerArm_R",
  "UpperLeg_L","UpperLeg_R","LowerLeg_L","LowerLeg_R","Foot_L","Foot_R"].map(n=>[n,model.getObjectByName(n)]));
if(Object.values(bones).some(v=>!v)||!captures[595]){status.textContent="Player rig or motion is incomplete.";throw new Error("Invalid motion pack");}
const rest=Object.values(bones).map(bone=>[bone,bone.quaternion.clone()]);
const mixer=new T.AnimationMixer(model);
const idle=mixer.clipAction(gltf.animations.find(c=>c.name==="Idle")).play();
const jog=mixer.clipAction(gltf.animations.find(c=>c.name==="Run")).play();
const xAxis=new T.Vector3(1,0,0),zAxis=new T.Vector3(0,0,1);
const q=()=>new T.Quaternion(),v=()=>new T.Vector3();
const hip=v(),knee=v(),ankle=v(),delta=v(),bend=v(),kneeTarget=v(),end=v(),parentQ=q(),worldQ=q(),rot=q();
const leftBoot=v(),rightBoot=v(),forward=v(),aim=v(),turnPlant=v();
let close=false,lockSide=null, previousTurn=0,weight=0;
function driveJoint(bone,from,to){
  if(from.lengthSq()<1e-7||to.lengthSq()<1e-7)return;
  rot.setFromUnitVectors(from.normalize(),to.normalize());
  bone.getWorldQuaternion(worldQ).premultiply(rot);
  bone.parent.getWorldQuaternion(parentQ).invert();
  bone.quaternion.copy(parentQ.multiply(worldQ));
  bone.updateWorldMatrix(false,true);
}
function solveFoot(side,target,mix){
  const h=bones["UpperLeg_"+side], k=bones["LowerLeg_"+side], a=bones["Foot_"+side];
  h.getWorldPosition(hip);k.getWorldPosition(knee);a.getWorldPosition(ankle);
  end.copy(ankle).lerp(target,mix);
  const upper=hip.distanceTo(knee),lower=knee.distanceTo(ankle);
  delta.copy(end).sub(hip);
  const d=clamp(delta.length(),.11,upper+lower-.004);
  delta.normalize();end.copy(hip).addScaledVector(delta,d);
  const along=(upper*upper-lower*lower+d*d)/(2*d);
  bend.copy(forward).addScaledVector(delta,-forward.dot(delta)).normalize();
  kneeTarget.copy(hip).addScaledVector(delta,along).addScaledVector(bend,Math.sqrt(Math.max(0,upper*upper-along*along)));
  driveJoint(h,knee.sub(hip),kneeTarget.clone().sub(hip));
  k.getWorldPosition(knee);a.getWorldPosition(ankle);
  driveJoint(k,ankle.sub(knee),end.sub(knee));
}
const rad=T.MathUtils.degToRad;
const rotate=(name,axis,angle)=>bones[name].quaternion.multiply(rot.setFromAxisAngle(axis,angle));
const boot=(side,out)=>bones["Foot_"+side].getWorldPosition(out).addScaledVector(forward,.105);
function pose(dt){
  const p=game.player;
  root.position.set(p.x,0,p.z);root.rotation.y=p.yaw;lean.rotation.z=-game.tilt;
  forward.set(Math.sin(p.yaw),0,Math.cos(p.yaw));
  const moving=game.phase==="kick" ? 0 : clamp(game.speed/2.4,0,1);
  weight+=(moving-weight)*(1-Math.exp(-14*dt));
  for(const [bone,quaternion] of rest)bone.quaternion.copy(quaternion);
  idle.setEffectiveWeight(1-weight);jog.setEffectiveWeight(weight);
  jog.setEffectiveTimeScale(clamp(game.speed/3.6,.28,1.65));mixer.update(dt);
  root.updateWorldMatrix(true,true);
  if(game.turn>0 && !previousTurn){
    const a=boot("L",leftBoot),b=boot("R",rightBoot);
    lockSide=a.y<b.y?"L":"R";turnPlant.copy(lockSide==="L"?a:b).addScaledVector(forward,-.105);turnPlant.y=.095;
  }
  if(game.turn>0 && lockSide && game.phase!=="kick")solveFoot(lockSide,turnPlant,Math.min(1,game.turn*12));
  previousTurn=game.turn;
  if(game.receiving>0){
    const blend=Math.sin(Math.PI*clamp(game.receiving/.32,0,1));
    aim.set(game.ball.x-forward.x*.12,.123,game.ball.z-forward.z*.12);
    solveFoot("L",aim,blend*.76);
  }
  if(game.phase==="kick"){
    const t=game.timer, s=clamp(t/.68,0,1),f=captures[Math.round(535+s*60)], neutral=captures[535];
    const amount=Math.sin(Math.PI*s)*.9;
    rotate("UpperLeg_L",xAxis,rad((f.lfemur[0]-neutral.lfemur[0])*amount));
    rotate("LowerLeg_L",xAxis,rad((f.ltibia[0]-neutral.ltibia[0])*amount));
    rotate("Spine",xAxis,rad((f.lowerback[0]-neutral.lowerback[0])*amount));
    rotate("Chest",zAxis,rad((f.thorax[2]-neutral.thorax[2])*amount));
    root.updateWorldMatrix(true,true);
    const reach=clamp(1-Math.abs(t-(KICK_CONTACT+.035))/.14,0,1);
    if(reach>0){
      aim.set(game.ball.x-forward.x*.105,.118,game.ball.z-forward.z*.105);
      solveFoot("L",aim,Math.min(1,reach*1.8));
    }
  }
  return boot("L",leftBoot);
}
const held=new Set();let padId=null,dx=0,dz=0,touchSprint=false;
const pad=$("pad");
function movePad(event){
  if(padId!==event.pointerId)return;
  const r=pad.getBoundingClientRect(),x=(event.clientX-r.left-r.width/2)/(r.width*.34),z=(r.top+r.height/2-event.clientY)/(r.width*.34);
  const l=Math.max(1,Math.hypot(x,z));dx=-x/l;dz=z/l;
  pad.firstElementChild.style.transform=`translate(${-dx*27}px,${-dz*27}px)`;
}
pad.onpointerdown=e=>{if(padId!==null)return;padId=e.pointerId;pad.setPointerCapture(e.pointerId);movePad(e)};
pad.onpointermove=movePad;
function clearPad(){padId=null;dx=dz=0;pad.firstElementChild.style.transform=""}
for(const name of ["pointerup","pointercancel","lostpointercapture"])pad.addEventListener(name,e=>{if(e.pointerId===padId)clearPad()});
window.addEventListener("blur",()=>{held.clear();clearPad();touchSprint=false;$("sprint").setAttribute("aria-pressed","false")});
const controls=new Set(["KeyW","KeyA","KeyS","KeyD","ArrowUp","ArrowLeft","ArrowDown","ArrowRight","ShiftLeft","ShiftRight","KeyE","Space"]);
window.addEventListener("keydown",e=>{
  if(!controls.has(e.code)||(e.code==="Space" && e.target instanceof HTMLElement && e.target.closest("button,summary,a"))) return;
  e.preventDefault();held.add(e.code);if(e.repeat)return;
  if(e.code==="KeyE")game.call();if(e.code==="Space")game.shoot();
});
window.addEventListener("keyup",e=>held.delete(e.code));
$("pass").onclick=()=>game.call();$("shoot").onclick=()=>game.shoot();
$("sprint").onclick=()=>{touchSprint=!touchSprint;$("sprint").setAttribute("aria-pressed",String(touchSprint))};
$("camera").onclick=()=>{close=!close;$("camera").setAttribute("aria-pressed",String(close));$("camera").textContent=close?"Wide camera":"Close camera"};
const observer=new ResizeObserver(()=>{
  const w=host.clientWidth,h=host.clientHeight;
  if(!w||!h)return;
  renderer.setPixelRatio(Math.min(devicePixelRatio,1.55,Math.sqrt(1_250_000/(w*h))));
  renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix();
});observer.observe(host);
const eye=v(),target=v(),guide=v(),axis=v();
camera.position.set(3,5,-7);
const labels={ready:"Call for a pass",pass:"Pass incoming",owned:"At your feet · aim and shoot",kick:"Strike",roll:"Shot away",miss:"Miss · call for another pass",goal:"Goal · call for another pass"};
let last=performance.now(),debt=0,ballX=game.ball.x,ballZ=game.ball.z;
const down=(...codes)=>codes.some(c=>held.has(c));
renderer.setAnimationLoop(now=>{
  const dt=Math.min(.045,(now-last)/1000);last=now;debt+=Math.max(0,dt);
  while(debt>=1/60){
    const step=1/60;
    game.step(step,dx+Number(down("KeyA","ArrowLeft"))-Number(down("KeyD","ArrowRight")),
      dz+Number(down("KeyW","ArrowUp"))-Number(down("KeyS","ArrowDown")),touchSprint||down("ShiftLeft","ShiftRight"),pose(step));
    debt-=step;
  }
  const p=game.player,b=game.ball,n=Math.hypot(b.x-ballX,b.z-ballZ);
  if(n>.0001&&n<1)ball.rotateOnWorldAxis(axis.set(b.z-ballZ,0,ballX-b.x).normalize(),n/FIELD.radius);
  ballX=b.x;ballZ=b.z;ball.position.set(b.x,FIELD.radius,b.z);ballShadow.position.set(b.x,.015,b.z);
  playerShadow.position.set(p.x,.014,p.z);arrow.position.set(p.x,.017,p.z);
  const portrait=camera.aspect<1,weight=1-Math.exp(-5*Math.max(dt,0));
  eye.set(p.x+(close?1.1:portrait?1.55:2.75),close?2.45:portrait?5.1:6.1,p.z-(close?3.3:portrait?6.4:6.9));
  camera.position.lerp(eye,weight);
  guide.set(p.x,close?.95:.62,p.z+(close?.75:2.25));target.lerp(guide,weight);camera.lookAt(target);
  if(status.textContent!==labels[game.phase])status.textContent=labels[game.phase];
  const line=`${game.receptions} receptions · ${game.goals} goals`;if(score.textContent!==line)score.textContent=line;
  renderer.render(scene,camera);
});
