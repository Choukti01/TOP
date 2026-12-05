import * as T from "three";
import type { Captain } from "./captain";
import { BALL, GOAL, LENGTH, WIDTH } from "./match";
import type { Frame } from "./live";
import { bindLimb, footballPose, playerSurfaces } from "./playerRig";

export type CameraView = "broadcast" | "tactical";

function contactTexture() {
  const size=48, pixels=new Uint8Array(size*size*4);
  for(let y=0;y<size;y++) for(let x=0;x<size;x++) {
    const radius=Math.hypot((x+.5)/size*2-1,(y+.5)/size*2-1);
    const i=(y*size+x)*4;
    pixels.set([255,255,255,Math.round(255*Math.pow(Math.max(0,1-radius*radius),2.5))],i);
  }
  const map=new T.DataTexture(pixels,size,size);
  map.magFilter=map.minFilter=T.LinearFilter;
  map.needsUpdate=true;
  return map;
}

function turfTexture() {
  const width=128, pixels=new Uint8Array(width*width*4);
  let seed=6811;
  for(let y=0;y<width;y++) for(let x=0;x<width;x++) {
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    const fleck=seed>>>26;
    const grain=Math.round(202+fleck*.52+Math.cos(x*.71+y*.085)*11);
    pixels.set([grain,grain,grain,255],(y*width+x)*4);
  }
  const map=new T.DataTexture(pixels,width,width);
  map.wrapS=map.wrapT=T.RepeatWrapping;
  map.repeat.set(13,1.5);
  map.magFilter=T.LinearFilter; map.minFilter=T.LinearMipmapLinearFilter;
  map.generateMipmaps=true; map.anisotropy=4; map.needsUpdate=true;
  return map;
}

export function createArena(host: HTMLElement) {
  const renderer = new T.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.03;
  host.append(renderer.domElement);
  renderer.domElement.setAttribute("aria-hidden", "true");
  const scene = new T.Scene();
  scene.background = new T.Color("#19171a");
  scene.fog = new T.FogExp2("#19171a", .009);
  const camera = new T.PerspectiveCamera(42, 1, .1, 210);
  const look = new T.Vector3();
  const eye = new T.Vector3();
  const mat = (color: string, roughness = .84) => new T.MeshStandardMaterial({ color, roughness });
  const paint = new T.MeshBasicMaterial({ color: "#ddd8c4" });
  const concrete = mat("#34302f");
  const trim = mat("#b38f6f");
  const crimson = mat("#710014");
  const pearl = mat("#f2f1ed");
  const dark = mat("#1b1920");
  const shoe = mat("#eee2cf", .45);
  const boxGeo = new T.BoxGeometry(1, 1, 1);
  function box(parent: T.Object3D, material: T.Material, w: number, h: number, d: number, x: number, y: number, z: number) {
    const mesh = new T.Mesh(boxGeo, material);
    mesh.scale.set(w, h, d); mesh.position.set(x, y, z); parent.add(mesh);
    return mesh;
  }
  scene.add(new T.HemisphereLight("#fff1db", "#615057", 1.65));
  const key = new T.DirectionalLight("#fff0da", 2.65);
  key.position.set(-23, 38, -18); scene.add(key);
  const fill = new T.DirectionalLight("#d4d9f4", 1.2);
  fill.position.set(30, 19, 24); scene.add(fill);
  box(scene, concrete, 120, 1, 125, 0, -.65, 0);
  const turf=turfTexture();
  const grass = [mat("#2b503a"), mat("#335a40")];
  for(const stripe of grass) stripe.map=turf;
  for (let i = 0; i < 16; i++) {
    box(scene, grass[i % 2]!, WIDTH, .1, LENGTH / 16, 0, -.05, -LENGTH / 2 + (i + .5) * LENGTH / 16);
  }
  function line(w: number, d: number, x: number, z: number) { box(scene, paint, w, .012, d, x, .008, z); }
  line(WIDTH, .13, 0, 0);
  const circle = new T.Mesh(new T.RingGeometry(5.9, 6, 64), paint);
  circle.rotation.x = -Math.PI / 2; circle.position.y = .017; scene.add(circle);
  line(.28, .28, 0, 0);
  const wall = mat("#5a232d");
  const lit = new T.MeshBasicMaterial({ color: "#f9dab4" });
  for (const side of [-1, 1]) {
    line(.12, LENGTH, side * (WIDTH / 2 - .16), 0);
    line(WIDTH, .12, 0, side * (LENGTH / 2 - .16));
    box(scene, wall, .45, 1.2, LENGTH + 8, side * (WIDTH / 2 + .85), .55, 0);
    box(scene, trim, .5, .08, LENGTH + 8, side * (WIDTH / 2 + .85), 1.17, 0);
    box(scene, wall, WIDTH + 2, 1.2, .4, 0, .55, side * (LENGTH / 2 + 4));
    line(18, .12, 0, side * (LENGTH / 2 - 7));
    for (const edge of [-1, 1]) {
      line(.12, 7, edge * 9, side * (LENGTH / 2 - 3.5));
      box(scene, pearl, .16, 3, .16, edge * GOAL / 2, 1.5, side * LENGTH / 2);
      for (const z of [-20, 20]) {
        box(scene, dark, .32, 10, .32, side * 29, 5, z);
        box(scene, lit, 3.2, .6, .26, side * 29, 9.85, z);
      }
    }
    box(scene, pearl, GOAL + .16, .16, .16, 0, 3, side * LENGTH / 2);
    const net: number[] = [];
    const back = side * (LENGTH / 2 + 2.3);
    const front = side * LENGTH / 2;
    for (let x = -GOAL / 2; x <= GOAL / 2; x += .5) net.push(x, 0, back, x, 3, front);
    for (let y = 0; y <= 3; y += .375) {
      const z = T.MathUtils.lerp(back, front, y / 3);
      net.push(-GOAL / 2, y, z, GOAL / 2, y, z);
      for (const x of [-GOAL / 2, GOAL / 2]) net.push(x, y, z, x, y, front);
    }
    const geometry = new T.BufferGeometry();
    geometry.setAttribute("position", new T.Float32BufferAttribute(net, 3));
    scene.add(new T.LineSegments(geometry, new T.LineBasicMaterial({ color: "#e4cebb", transparent: true, opacity: .4 })));
    for (let row = 0; row < 5; row++) {
      box(scene, concrete, 2, .55 + row * .48, 59, side * (25 + row * 1.8), .2 + row * .24, 0);
      for (let section = 0; section < 6; section++) {
        box(scene, section % 2 ? wall : dark, 1.3, .34, 7.8, side * (25 + row * 1.8), .66 + row * .48, -25 + section * 10);
      }
    }
  }
  const shadowTexture=contactTexture();
  const softShadow = new T.MeshBasicMaterial({ color: "#101811", map:shadowTexture, opacity: .56, transparent: true, depthWrite: false, toneMapped:false });
  const discGeo = new T.PlaneGeometry(2,2);
  function shadow(size: number) {
    const mesh = new T.Mesh(discGeo, softShadow);
    mesh.rotation.x = -Math.PI / 2; mesh.scale.set(size, size * .61, 1); scene.add(mesh);
    return mesh;
  }
  const skin = ["#bc805c", "#86513a", "#d5a184", "#a3694d", "#694331"].map(color => mat(color));
  const headGeo = new T.SphereGeometry(.25, 20, 14);
  const torsoGeo = new T.CapsuleGeometry(.34,.29,6,16);
  const detailGeo = new T.SphereGeometry(1,10,7);
  const limbGeo = new T.CapsuleGeometry(.5,1,5,10);
  function sculpt(parent:T.Object3D,material:T.Material,geometry:T.BufferGeometry,x:number,y:number,z:number,w:number,h:number,d:number) {
    const mesh=new T.Mesh(geometry,material); mesh.position.set(x,y,z); mesh.scale.set(w,h,d); parent.add(mesh); return mesh;
  }
  const surfaces=playerSurfaces();
  const moveRight=new T.Vector3(1,0,0), moveDown=new T.Vector3(0,0,1);
  const cameraForward=new T.Vector3(), rollAxis=new T.Vector3(), roll=new T.Quaternion();
  let view:CameraView="broadcast", elapsed=0, wasFitting=false;
  const refereeKit=mat("#e4b741",.76);
  const models = Array.from({ length: 11 }, (_, i) => {
    const body = new T.Group(); scene.add(body);
    const chest=new T.Group(); chest.position.y=1.15; body.add(chest);
    const trunk=new T.Group(); trunk.position.y=-1.15; chest.add(trunk);
    const kit = i===10 ? refereeKit : i < 5 ? crimson : pearl;
    const tone=skin[i%5]!.clone(), boots=shoe.clone(), hairMaterial=dark.clone(), piping=trim.clone();
    sculpt(trunk,kit,torsoGeo,0,1.47,0,1.04,.78,.66);
    sculpt(body,dark,limbGeo,0,1.13,0,.57,.15,.42);
    sculpt(trunk,tone,detailGeo,0,1.86,0,.105,.14,.107);
    sculpt(trunk,tone,headGeo,0,2.06,.003,.81,.89,.87);
    sculpt(trunk,tone,detailGeo,0,1.958,.056,.138,.111,.152);
    const hair=sculpt(trunk,hairMaterial,headGeo,0,2.17,-.035,.93,.54,.96);
    sculpt(trunk,tone,detailGeo,0,2.035,.221,.043,.061,.052);
    for(const side of [-1,1]) {
      sculpt(trunk,tone,detailGeo,side*.198,2.035,.012,.046,.065,.041);
      sculpt(trunk,dark,detailGeo,side*.078,2.083,.213,.022,.011,.012);
      sculpt(trunk,hairMaterial,detailGeo,side*.078,2.115,.21,.032,.008,.01).rotation.z=side*.12;
      sculpt(trunk,tone,detailGeo,side*.123,2.006,.128,.061,.054,.053);
      sculpt(trunk,piping,detailGeo,side*.247,1.71,.034,.099,.034,.117);
    }
    sculpt(trunk,piping,detailGeo,0,1.82,.095,.125,.038,.105);
    const limbs = [-1, 1].map(side => {
      const leg=bindLimb(body,surfaces.leg,[dark,tone,piping,kit],new T.Vector3(side*.156,1.09,0),.445);
      const arm=bindLimb(trunk,surfaces.arm,[kit,tone],new T.Vector3(side*.336,1.72,0),.292);
      sculpt(leg.joint,boots,detailGeo,0,-.565,.078,.102,.065,.174);
      sculpt(leg.joint,dark,detailGeo,0,-.605,.084,.103,.023,.17);
      for(const offset of [.035,.067,.099]) sculpt(leg.joint,piping,detailGeo,0,-.511,offset,.060,.007,.008);
      sculpt(arm.joint,tone,detailGeo,0,-.247,.03,.055,.067,.042);
      return { leg, arm, side };
    });
    return { body, chest, trunk, hair, tone, boots, piping, hairMaterial, leftFoot:false, limbs, shade:shadow(.74) };
  });
  const spot=new T.Mesh(new T.RingGeometry(.46,.59,28),new T.MeshBasicMaterial({color:"#f1c963",transparent:true,opacity:.90}));
  spot.rotation.x=-Math.PI/2;
  scene.add(spot);
  let official={x:18,z:5,facing:0,stride:0};
  const selection = new T.Mesh(new T.RingGeometry(.73, .84, 32), new T.MeshBasicMaterial({ color: "#f3c48e" }));
  selection.rotation.x = -Math.PI / 2; scene.add(selection);
  const ball = new T.Mesh(new T.IcosahedronGeometry(BALL, 2), mat("#faf5ea", .45)); scene.add(ball);
  const patchGeometry = new T.CircleGeometry(BALL*.25, 5);
  for (const direction of [[1,0,0],[-1,0,0],[0,1,0],[0,-1,0],[0,0,1],[0,0,-1],[1,1,1],[-1,-1,-1]]) {
    const normal = new T.Vector3().fromArray(direction).normalize();
    const patch = new T.Mesh(patchGeometry, dark);
    patch.position.copy(normal).multiplyScalar(BALL + .001);
    patch.quaternion.setFromUnitVectors(new T.Vector3(0, 0, 1), normal); ball.add(patch);
  }
  const ballShade = shadow(.48);
  function resize() {
    const w = Math.max(1, host.clientWidth), h = Math.max(1, host.clientHeight);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5, Math.sqrt(1250000 / (w * h))));
    renderer.setSize(w, h, false);
  }
  const observer = new ResizeObserver(resize); observer.observe(host); resize();
  camera.position.set(27, 31, 31);
  let priorBall = { x: 0, z: 0 };
  const badgeGeo = new T.PlaneGeometry(.47,.29);
  const badges = models.slice(0,10).map(({trunk},i)=>{
    const canvas=document.createElement("canvas"); canvas.width=192; canvas.height=112;
    const texture=new T.CanvasTexture(canvas); texture.colorSpace=T.SRGBColorSpace;
    const badge=new T.Mesh(badgeGeo,new T.MeshBasicMaterial({map:texture,transparent:true,depthWrite:false, color:i<5 ? "#fff5dc" : "#381821"}));
    badge.position.set(0,1.52,-.242); badge.rotation.y=Math.PI; trunk.add(badge);
    return {canvas,texture};
  });
  return {
    setView(next:CameraView) { view=next; },
    movement(horizontal:number,vertical:number) {
      return {x:moveRight.x*horizontal+moveDown.x*vertical,z:moveRight.z*horizontal+moveDown.z*vertical};
    },
    customize(c: Captain, slot = 4) {
      const model=models[slot],badge=badges[slot];
      if(!model || !badge) return;
      model.tone.color.set(c.skin); model.boots.color.set(c.boots);
      model.hairMaterial.color.set(c.hairTone); model.piping.color.set(c.trim);
      model.body.scale.set(c.build === "lean" ? .89 : c.build === "strong" ? 1.14 : 1, 1, 1);
      model.leftFoot = c.foot === "left";
      const hair = model.hair;
      hair.visible = c.hair !== "shaved";
      hair.scale.setScalar(c.hair === "curls" ? 1.16 : .98);
      hair.scale.y = c.hair === "curls" ? .98 : .55;
      const ctx = badge.canvas.getContext("2d");
      if (ctx) {
        ctx.clearRect(0,0,192,112); ctx.fillStyle = "#ffffff"; ctx.textAlign = "center";
        ctx.font = "bold 27px sans-serif"; ctx.fillText(c.name,96,27,184);
        ctx.font = "bold 76px sans-serif"; ctx.fillText(String(c.number),96,102);
        badge.texture.needsUpdate = true;
      }
    },
    draw(match: Frame & { selected:number; skillRecovery?:number; touch?:string }, dt: number, fitting = false, turn = 0, online = false) {
      elapsed+=dt;
      const call=match.restart;
      let officialSpeed=0;
      if(online && !fitting) {
        const desiredX=T.MathUtils.clamp(match.ball.x+(match.ball.x>0?-7:7),-19,19);
        const desiredZ=T.MathUtils.clamp(match.ball.z+4,-28,28);
        const vx=desiredX-official.x,vz=desiredZ-official.z,d=Math.hypot(vx,vz);
        officialSpeed=d>.25 ? Math.min(d*1.4,6.5) : 0;
        if(officialSpeed) {
          official.x+=vx/d*officialSpeed*dt; official.z+=vz/d*officialSpeed*dt;
          official.stride+=officialSpeed*dt*1.74;
        }
        official.facing=Math.atan2(match.ball.x-official.x,match.ball.z-official.z);
      }
      spot.visible=Boolean(call) && !fitting;
      if(call) spot.position.set(call.x,.047,call.z);
      models.forEach((model, i) => {
        const p=i===10 ? online && !fitting ? {...official,vx:officialSpeed,vz:0} : null : match.players[i];
        model.body.visible=model.shade.visible=Boolean(p) && (!fitting || i===4);
        if(!p) return;
        model.body.position.set(p.x, 0, p.z);
        const yaw = model.body.rotation.y;
        model.body.rotation.y += Math.atan2(Math.sin(p.facing - yaw), Math.cos(p.facing - yaw)) * (1 - Math.exp(-23 * dt));
        model.shade.position.set(p.x + .15, .024, p.z + .15);
        const speed=fitting ? 0 : Math.hypot(p.vx,p.vz);
        const move=match.moves?.[i];
        const kicking=move && move.kind!=="tackle";
        const kick=kicking ? Math.max(.01,1-move.remaining/.32) : !fitting && i===match.strikingPlayer && match.followThrough>0 ? 1-match.followThrough/.24 : 0;
        const tackle=move?.kind==="tackle" ? Math.sin(Math.PI*T.MathUtils.clamp(1-move.remaining/.38,0,1)) : 0;
        const owner=!fitting && match.carrier===i;
        const skill=!fitting && i===match.selected && (match.skillRecovery??0)>.56 ? Math.sin(Math.PI*T.MathUtils.clamp((.87-(match.skillRecovery??0))/.31,0,1)) : 0;
        model.limbs.forEach(({ leg, arm, side }, index) => {
          const dominant=index===(model.leftFoot ? 0 : 1);
          const kickScale=move?.kind==="pass" ? .63 : 1;
          const pose=footballPose(speed,p.stride,elapsed,side,dominant?kick:0,dominant?skill:0);
          const strike=kick>0 ? Math.sin(Math.PI*kick)*kickScale : 0;
          const touch=owner && dominant && !kick ? Math.max(0,Math.cos(p.stride))*Math.min(.35,.07+speed*.028) : 0;
          const plant=dominant ? 0 : Math.min(.87,strike+tackle*.62);
          leg.root.rotation.set(pose.hip*(1-plant)+(dominant ? -touch-tackle*.79 : -.08*plant),0,
            side*.022+(dominant ? side*(skill*.17+tackle*.08+(move?.kind==="pass" ? strike*.16 : 0)) : 0));
          leg.joint.rotation.x=pose.knee*(1-plant)+(dominant ? tackle*.26+touch*.35 : .13*plant);
          arm.root.rotation.set(pose.shoulder,0,pose.spread);
          arm.joint.rotation.x=pose.elbow;
          if(i===10 && call && side===1) { arm.root.rotation.x=-1.23; arm.root.rotation.z=1.38; arm.joint.rotation.x=.14; }
          model.body.position.y=pose.lift-tackle*.13;
        });
        const torso=footballPose(speed,p.stride,elapsed,1,kick,0);
        model.chest.rotation.x=torso.lean+tackle*.30;
        model.chest.rotation.y=Math.sin(p.stride)*Math.min(speed/8,1)*(owner?.115:.16);
        model.chest.rotation.z=Math.sin(p.stride)*Math.min(speed/10,1)*.045;
      });
      const p = match.players[match.selected];
      selection.visible=Boolean(p) && !fitting;
      if(p) selection.position.set(p.x, .034, p.z);
      const { x, z } = match.ball;
      const dx=x-priorBall.x,dz=z-priorBall.z,distance=Math.hypot(dx,dz);
      if(distance>.0001 && distance<4) ball.quaternion.premultiply(roll.setFromAxisAngle(rollAxis.set(dz,0,-dx).normalize(),distance/BALL));
      priorBall = { x, z };
      ball.position.set(x, BALL + match.ball.lift, z); ballShade.position.set(x + .07, .025, z + .07);
      const shadowScale = 1 + match.ball.lift * .22;
      ballShade.scale.set(.48 * shadowScale, .29 * shadowScale, 1);
      const portrait=camera.aspect<1;
      const wide=view==="tactical";
      const pitchWeight=wide ? .14 : .84;
      const focusX=T.MathUtils.clamp((online && p ? p.x*.65+x*.35 : x)*pitchWeight,-19,19);
      const focusZ=T.MathUtils.clamp((online && p ? p.z*.65+z*.35 : z)*pitchWeight,-25,25);
      const wideHeight=Math.max(58,46/Math.max(.43,camera.aspect));
      eye.set(focusX+(wide?1:portrait?17:20),wide?wideHeight:portrait?24:25,focusZ+(wide?10:portrait?21:22));
      const snap=wasFitting && !fitting;
      wasFitting=fitting;
      camera.position.lerp(eye,snap ? 1 : 1 - Math.exp(-5 * dt));
      look.lerp(eye.set(focusX,.18,focusZ),snap ? 1 : 1 - Math.exp(-7 * dt));
      const fov=fitting ? 36 : wide ? 49 : portrait ? 52 : 43;
      if(Math.abs(camera.fov-fov)>.02) {
        camera.fov=T.MathUtils.lerp(camera.fov,fov,1-Math.exp(-9*dt)); camera.updateProjectionMatrix();
      }
      if (fitting) {
        const model = models[4]!.body;
        model.rotation.y = Math.PI + .34 + turn;
        camera.position.set(model.position.x + 1, 1.75, model.position.z + 4.3);
        look.set(model.position.x,1.12,model.position.z);
      }
      camera.lookAt(look);
      if(!fitting) {
        camera.getWorldDirection(cameraForward);
        moveDown.set(-cameraForward.x,0,-cameraForward.z).normalize();
        moveRight.set(moveDown.z,0,-moveDown.x);
      }
      renderer.render(scene, camera);
    },
    dispose() {
      observer.disconnect();
      const geometries = new Set<T.BufferGeometry>(), materials = new Set<T.Material>([...grass, ...skin, concrete, trim, crimson, pearl, dark, shoe, paint, wall, lit, softShadow]);
      scene.traverse(obj => {
        if (obj instanceof T.Mesh || obj instanceof T.LineSegments) {
          geometries.add(obj.geometry);
          if (Array.isArray(obj.material)) obj.material.forEach(m => materials.add(m));
          else materials.add(obj.material);
        }
      });
      geometries.forEach(g => g.dispose()); materials.forEach(m => m.dispose());
      for(const model of models) for(const {leg,arm} of model.limbs) { leg.skeleton.dispose(); arm.skeleton.dispose(); }
      turf.dispose(); shadowTexture.dispose(); badges.forEach(badge=>badge.texture.dispose()); renderer.dispose(); renderer.domElement.remove();
    },
  };
}
