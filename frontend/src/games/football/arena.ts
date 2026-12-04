import * as T from "three";
import type { Captain } from "./captain";
import { BALL, GOAL, LENGTH, WIDTH } from "./match";
import type { Frame } from "./live";

export function createArena(host: HTMLElement) {
  const renderer = new T.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.28;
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
  scene.add(new T.HemisphereLight("#fff1db", "#554046", 2.3));
  const key = new T.DirectionalLight("#ffe4c2", 2.8);
  key.position.set(-23, 38, -18); scene.add(key);
  const fill = new T.DirectionalLight("#d4d9f4", 1.2);
  fill.position.set(30, 19, 24); scene.add(fill);
  box(scene, concrete, 120, 1, 125, 0, -.65, 0);
  const grass = [mat("#2b503a"), mat("#335a40")];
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
  const softShadow = new T.MeshBasicMaterial({ color: "#111711", opacity: .28, transparent: true, depthWrite: false });
  const discGeo = new T.CircleGeometry(1, 24);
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
  const models = Array.from({ length: 10 }, (_, i) => {
    const body = new T.Group(); scene.add(body);
    const kit = i < 5 ? crimson : pearl;
    const tone=skin[i%5]!.clone(), boots=shoe.clone(), hairMaterial=dark.clone(), piping=trim.clone();
    sculpt(body,kit,torsoGeo,0,1.47,0,1.04,.78,.66);
    sculpt(body,dark,limbGeo,0,1.13,0,.57,.15,.42);
    sculpt(body,tone,detailGeo,0,1.86,0,.105,.14,.107);
    sculpt(body,tone,headGeo,0,2.04,.017,.89,1.06,.93);
    const hair=sculpt(body,hairMaterial,headGeo,0,2.17,-.035,.93,.54,.96);
    sculpt(body,tone,detailGeo,0,2.035,.237,.049,.064,.052);
    for(const side of [-1,1]) {
      sculpt(body,tone,detailGeo,side*.21,2.035,.012,.053,.073,.042);
      sculpt(body,dark,detailGeo,side*.082,2.083,.226,.023,.013,.013);
      sculpt(body,piping,detailGeo,side*.249,1.71,.034,.101,.055,.117);
    }
    sculpt(body,piping,detailGeo,0,1.82,.095,.125,.038,.105);
    const limbs = [-1, 1].map(side => {
      const leg = new T.Group(), knee = new T.Group(), arm = new T.Group();
      leg.position.set(side * .17, 1.15, 0); body.add(leg);
      sculpt(leg,dark,limbGeo,0,-.17,0,.245,.22,.26);
      knee.position.y = -.45; leg.add(knee);
      sculpt(knee,tone,limbGeo,0,-.10,0,.15,.14,.16);
      sculpt(knee,kit,limbGeo,0,-.32,0,.165,.19,.18);
      sculpt(knee,piping,detailGeo,0,-.27,0,.086,.032,.097);
      sculpt(knee,boots,detailGeo,0,-.49,.074,.11,.074,.185);
      sculpt(knee,dark,detailGeo,0,-.534,.084,.108,.031,.18);
      arm.position.set(side * .36, 1.7, 0); body.add(arm); arm.rotation.z = side * .16;
      sculpt(arm,kit,limbGeo,0,-.08,0,.213,.15,.223);
      sculpt(arm,tone,limbGeo,0,-.31,.024,.136,.17,.16);
      sculpt(arm,tone,detailGeo,0,-.478,.044,.069,.085,.053);
      return { leg, knee, arm };
    });
    return { body, hair, tone, boots, piping, hairMaterial, leftFoot:false, limbs, shade: shadow(.75) };
  });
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
  const badges = models.map(({body},i)=>{
    const canvas=document.createElement("canvas"); canvas.width=192; canvas.height=112;
    const texture=new T.CanvasTexture(canvas); texture.colorSpace=T.SRGBColorSpace;
    const badge=new T.Mesh(badgeGeo,new T.MeshBasicMaterial({map:texture,transparent:true,depthWrite:false, color:i<5 ? "#fff5dc" : "#381821"}));
    badge.position.set(0,1.52,-.231); badge.rotation.y=Math.PI; body.add(badge);
    return {canvas,texture};
  });
  return {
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
      models.forEach((model, i) => {
        const p=match.players[i];
        model.body.visible=model.shade.visible=Boolean(p) && (!fitting || i===4);
        if(!p) return;
        model.body.position.set(p.x, 0, p.z);
        const yaw = model.body.rotation.y;
        model.body.rotation.y += Math.atan2(Math.sin(p.facing - yaw), Math.cos(p.facing - yaw)) * (1 - Math.exp(-23 * dt));
        model.shade.position.set(p.x + .15, .024, p.z + .15);
        const power = Math.min(1, Math.hypot(p.vx, p.vz) / 7);
        model.body.position.y = Math.abs(Math.sin(p.stride)) * power * .08;
        model.limbs.forEach(({ leg, knee, arm }, index) => {
          const swing = Math.sin(p.stride + index * Math.PI) * power;
          leg.rotation.x = swing * .7; knee.rotation.x = Math.max(0, -swing) * .8; arm.rotation.x = -swing * .55;
          leg.rotation.z = 0;
          if (i === match.strikingPlayer && match.followThrough > 0 && index === (model.leftFoot ? 0 : 1)) {
            const swingThrough = Math.sin(Math.PI * (1 - match.followThrough / .24));
            leg.rotation.x -= swingThrough * 1.08; arm.rotation.x += swingThrough * .48;
          } else if (i === match.selected && (match.skillRecovery ?? 0) > .56 && index === 1) {
            const sole = Math.sin(Math.PI * Math.min(1, (.87-(match.skillRecovery ?? 0)) / .31));
            leg.rotation.x -= sole * .55; knee.rotation.x += sole * .85;
            leg.rotation.z = (match.touch === "Ball roll" ? .46 : -.18) * sole;
          }
        });
      });
      const p = match.players[match.selected];
      selection.visible=Boolean(p) && !fitting;
      if(p) selection.position.set(p.x, .034, p.z);
      const { x, z } = match.ball;
      if (Math.hypot(x - priorBall.x, z - priorBall.z) < 4) {
        ball.rotateOnWorldAxis(T.Object3D.DEFAULT_UP, dt * .2);
        ball.rotation.x += (z - priorBall.z) / BALL;
        ball.rotation.z -= (x - priorBall.x) / BALL;
      }
      priorBall = { x, z };
      ball.position.set(x, BALL + match.ball.lift, z); ballShade.position.set(x + .07, .025, z + .07);
      const shadowScale = 1 + match.ball.lift * .22;
      ballShade.scale.set(.48 * shadowScale, .29 * shadowScale, 1);
      const tight = camera.aspect < 1 ? 1.23 : 1;
      const focusX=online && p ? p.x*.73+x*.27 : x;
      const focusZ=online && p ? p.z*.73+z*.27 : z;
      eye.set((23 + focusX * .48) * tight, 30 * tight, focusZ * .72 + 27 * tight);
      camera.position.lerp(eye, 1 - Math.exp(-4 * dt));
      look.lerp(eye.set(focusX * .72, .1, focusZ * .78 - 2), 1 - Math.exp(-6 * dt));
      if (fitting) {
        const model = models[4]!.body;
        model.rotation.y = Math.PI + .34 + turn;
        camera.position.set(model.position.x + 1, 1.75, model.position.z + 4.3);
        look.set(model.position.x,1.12,model.position.z);
      }
      camera.lookAt(look);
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
      badges.forEach(badge=>badge.texture.dispose()); renderer.dispose(); renderer.domElement.remove();
    },
  };
}
