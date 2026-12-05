export const FIELD = { side: 8, back: -6, goal: 11, mouth: 2.05, radius: .11 };
export const KICK_CONTACT = .29;
export const wrap = a => Math.atan2(Math.sin(a),Math.cos(a));
export const clamp = (n,min,max) => Math.max(min,Math.min(max,n));
export function distanceToSegment(px,pz,ax,az,bx,bz) {
  const dx=bx-ax,dz=bz-az;
  const t=clamp(((px-ax)*dx+(pz-az)*dz)/(dx*dx+dz*dz || 1),0,1);
  return Math.hypot(px-ax-t*dx,pz-az-t*dz);
}
export function contactPoint(player, side, forward) {
  const s=Math.sin(player.yaw),c=Math.cos(player.yaw);
  return {x:player.x+c*side+s*forward,z:player.z-s*side+c*forward};
}
export class Drill {
  player={x:0,z:-1,yaw:0,vx:0,vz:0};
  ball={x:-4,z:6,vx:0,vz:0};
  phase="ready";
  timer=0;
  receiving=0;
  goals=0;
  receptions=0;
  shot=0;
  turn=0;
  turnSide=1;
  tilt=0;
  get speed(){return Math.hypot(this.player.vx,this.player.vz)}
  call(){
    if(this.phase==="kick" || this.phase==="pass" || this.phase==="owned") return false;
    const p=this.player,b=this.ball;
    const target=contactPoint(p,.16,.55);
    const side=p.x>2 ? -1 : 1;
    b.x=clamp(p.x+side*4.7,-7,7); b.z=clamp(p.z+4,-5,10);
    const d=Math.hypot(target.x-b.x,target.z-b.z)||1;
    b.vx=(target.x-b.x)/d*8; b.vz=(target.z-b.z)/d*8;
    this.phase="pass";this.timer=0;
    return true;
  }
  shoot(){
    if(this.phase!=="owned") return false;
    this.phase="kick";this.timer=0;
    return true;
  }
  step(dt,x,z,sprint,boot){
    const p=this.player,b=this.ball;
    this.timer+=dt;this.turn=Math.max(0,this.turn-dt);this.receiving=Math.max(0,this.receiving-dt);
    if(this.phase!=="kick"){
      const mag=Math.min(1,Math.hypot(x,z));
      const previousYaw=p.yaw;
      if(mag>.1){
        const diff=wrap(Math.atan2(x,z)-p.yaw);
        if(this.speed>1.45 && Math.abs(diff)>1 && !this.turn){this.turn=.24;this.turnSide=Math.sign(diff)}
        const rate=this.turn ? 15 : 10;
        p.yaw+=clamp(diff,-rate*dt,rate*dt);
      }
      const lean=wrap(p.yaw-previousYaw)/dt;
      this.tilt+=(clamp(lean/38,-.24,.24)-this.tilt)*(1-Math.exp(-8*dt));
      const max=this.phase==="owned" ? sprint?4.6:2.8 : sprint?5.9:3.4;
      const target=mag*max*(this.turn>.1?.36:1)*(this.receiving>.1?.55:1);
      const blend=1-Math.exp(-(mag>.1?10:15)*dt);
      p.vx+=(Math.sin(p.yaw)*target-p.vx)*blend;
      p.vz+=(Math.cos(p.yaw)*target-p.vz)*blend;
      p.x=clamp(p.x+p.vx*dt,-7,7); p.z=clamp(p.z+p.vz*dt,FIELD.back,FIELD.goal-1.8);
    }else{p.vx=0;p.vz=0;this.tilt*=Math.exp(-10*dt)}
    if(this.phase==="owned"){
      const target=contactPoint(p,-.13,.49+this.speed*.045);
      b.x+=(target.x-b.x)*(1-Math.exp(-26*dt)); b.z+=(target.z-b.z)*(1-Math.exp(-26*dt));
      return;
    }
    if(this.phase==="kick"){
      const target=contactPoint(p,-.17,.54);
      if(this.timer<=KICK_CONTACT){
        b.x+=(target.x-b.x)*(1-Math.exp(-25*dt));b.z+=(target.z-b.z)*(1-Math.exp(-25*dt));
      }
      if(!this.shot && this.timer>=KICK_CONTACT && boot && Math.hypot(b.x-boot.x,b.z-boot.z)<.27 && boot.y<.31){
        const goalAngle=Math.atan2(-p.x,FIELD.goal-p.z);
        const aim=p.yaw+clamp(wrap(goalAngle-p.yaw),-.26,.26);
        b.vx=Math.sin(aim)*14;b.vz=Math.cos(aim)*14;this.shot=1;
      }
      if(this.timer>.68 && !this.shot){this.phase="owned";this.timer=0;return;}
      if(this.timer>.68){this.phase="roll";this.shot=0;}
    }
    const ax=b.x,az=b.z;
    b.x+=b.vx*dt;b.z+=b.vz*dt;
    const drag=Math.exp(-(this.phase==="pass"?.27:.78)*dt);
    b.vx*=drag;b.vz*=drag;
    if(this.phase==="pass"){
      const target=contactPoint(p,.14,.45);
      if(distanceToSegment(target.x,target.z,ax,az,b.x,b.z)<.35){
        this.phase="owned";this.timer=0;this.receiving=.32;this.receptions++;
        b.vx=b.vz=0;
      }else if(this.timer>2.8){this.phase="ready";}
    }
    if(az<FIELD.goal && b.z>=FIELD.goal){
      const across=ax+(b.x-ax)*(FIELD.goal-az)/(b.z-az);
      if(this.shot || this.phase==="roll"){
        if(Math.abs(across)<FIELD.mouth-FIELD.radius){this.goals++;this.phase="goal";this.shot=0}
        else {this.phase="miss";this.shot=0}
      }
    }
    if(Math.abs(b.x)>FIELD.side || b.z<FIELD.back-1 || b.z>FIELD.goal+1.9){
      b.x=clamp(b.x,-FIELD.side,FIELD.side);b.z=clamp(b.z,FIELD.back-1,FIELD.goal+1.9);b.vx=b.vz=0;
      if(!["miss","goal"].includes(this.phase)) {this.phase="ready";this.shot=0;}
    }
    if(this.phase==="roll" && Math.hypot(b.vx,b.vz)<.5) this.phase="miss";
  }
}
