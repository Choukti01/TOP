import * as T from "three";

// A reusable skinned surface for leg and arm silhouettes. Measurements are
// local to the hip/shoulder: depth is distance down the limb at rest.
type Ring = readonly [depth:number, width:number, thickness:number, forward:number, material:number];
function skinSurface(rings: readonly Ring[], joint: number, blend: number, sides = 12) {
  const geometry = new T.BufferGeometry();
  const positions:number[] = [], indices:number[] = [], joints:number[] = [], weights:number[] = [];
  rings.forEach(([depth,width,thickness,forward], row) => {
    const t = T.MathUtils.smoothstep(depth,joint-blend,joint+blend);
    for (let i=0;i<sides;i++) {
      const angle=i/sides*Math.PI*2;
      positions.push(Math.cos(angle)*width,-depth,forward+Math.sin(angle)*thickness);
      joints.push(0,1,0,0); weights.push(1-t,t,0,0);
    }
    if (row===0) return;
    const start=indices.length;
    for (let i=0;i<sides;i++) {
      const a=(row-1)*sides+i, b=(row-1)*sides+(i+1)%sides;
      indices.push(a,b,a+sides,b,b+sides,a+sides);
    }
    geometry.addGroup(start,indices.length-start,rings[row-1]![4]);
  });
  // Merge adjacent strips using the same material so ring density doesn't
  // translate into a draw call per strip.
  const groups = geometry.groups.slice();
  geometry.clearGroups();
  for(const group of groups) {
    const last=geometry.groups[geometry.groups.length-1];
    if(last && last.materialIndex===group.materialIndex) last.count+=group.count;
    else geometry.addGroup(group.start,group.count,group.materialIndex);
  }
  geometry.setAttribute("position",new T.Float32BufferAttribute(positions,3));
  geometry.setAttribute("skinIndex",new T.Uint16BufferAttribute(joints,4));
  geometry.setAttribute("skinWeight",new T.Float32BufferAttribute(weights,4));
  geometry.setIndex(indices); geometry.computeVertexNormals();
  return geometry;
}

export function playerSurfaces() {
  return {
    leg:skinSurface([
      [-.05,.115,.139,.018,0],[.03,.128,.145,.016,0],[.19,.119,.12,.013,0],
      [.32,.101,.101,.019,0],[.38,.098,.098,.024,1],[.44,.09,.09,.029,1],
      [.49,.082,.079,.022,1],[.58,.09,.092,.004,2],[.62,.092,.099,-.008,2],
      [.65,.088,.094,-.01,3],[.74,.083,.085,-.017,3],[.9,.059,.063,-.009,3],[.99,.056,.06,.007,3],
    ],.445,.113),
    arm:skinSurface([
      [-.045,.08,.093,0,0],[.008,.116,.115,.006,0],[.12,.101,.102,.008,0],
      [.17,.088,.089,.008,1],[.24,.08,.081,.014,1],[.3,.065,.068,.022,1],
      [.37,.072,.072,.029,1],[.44,.055,.055,.027,1],[.51,.043,.049,.028,1],
    ],.292,.085),
  };
}

export function bindLimb(parent:T.Object3D, geometry:T.BufferGeometry, materials:T.Material[], position:T.Vector3, hinge:number) {
  const mesh=new T.SkinnedMesh(geometry,materials);
  // The mesh's bind matrix must describe its parent-relative rest pose.
  // Bind before attaching to the moving player group.
  mesh.position.copy(position);
  const root=new T.Bone(), joint=new T.Bone();
  joint.position.y=-hinge; root.add(joint); mesh.add(root);
  mesh.updateMatrixWorld(true);
  const skeleton=new T.Skeleton([root,joint]);
  mesh.bind(skeleton);
  mesh.frustumCulled=false;
  parent.add(mesh);
  return { mesh, root, joint, skeleton };
}

export function footballPose(speed:number, phase:number, time:number, side:number, kick:number, skill:number) {
  const ground = T.MathUtils.smoothstep(speed,.12,3);
  const sprint = T.MathUtils.smoothstep(speed,5.6,11.5);
  const wave = Math.sin(phase + (side < 0 ? Math.PI : 0));
  const recovery = Math.max(0, Math.cos(phase + (side < 0 ? Math.PI : 0)));
  const hit=kick>0 ? Math.sin(T.MathUtils.clamp(kick,0,1)*Math.PI) : 0;
  return {
    hip:-wave*ground*(.49+sprint*.27)-hit*1.04-skill*.34,
    knee:Math.max(0,-wave*.83+recovery*.29)*ground+.08+hit*.31+skill*.6,
    shoulder:wave*ground*(.31+sprint*.29)+hit*.29+Math.sin(time*2.1)*.028,
    elbow:-.25-ground*(.43+recovery*.32)-hit*.17,
    spread:side*(.09+sprint*.05+skill*.26),
    lean:ground*(.075+sprint*.12)+hit*.054,
    lift:ground*(.025+.033*sprint)*Math.sin(phase*2),
  };
}
