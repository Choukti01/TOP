import type { Captain } from "./captain";
import type { Match, Player } from "./match";

export type Phase = "waiting" | "playing" | "finished";
export type Restart = {kind:"kick-in"|"corner"|"clearance"|"free kick";team:0|1;x:number;z:number;remaining:number};
export type Frame = Pick<Match,"ball"|"score"|"time"|"carrier"|"strikingPlayer"|"followThrough"|"celebration"|"lastScorer"> & {
  players: (Player | null)[];
  restart?:Restart|null;
  moves?:({player:number;kind:"shot"|"pass"|"chip"|"tackle";remaining:number}|null)[];
};
export type Roster = {seat:number; name:string; look:Captain; online:boolean; host:boolean; ready?:boolean};
type Message =
  | {type:"ready"}
  | {type:"joined"; code:string; seat:number}
  | {type:"frame"; code?:string; phase:Phase; countdown?:number; roster:Roster[]; pitch:Frame}
  | {type:"left"}
  | {type:"error"; message:string};

export function normalizeRoomCode(value:unknown) {
  const code=typeof value==="string" ? value.trim().toUpperCase() : "";
  return /^[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{7}$/.test(code) ? code : "";
}

export function footballSocket(receive: (message:Message)=>void, closed:(code:number)=>void) {
  const base=import.meta.env.VITE_API_URL?.trim() || (import.meta.env.DEV ? "http://localhost:3000" : location.origin);
  const url=new URL("/api/v1/football/live",base);
  url.protocol=url.protocol==="https:" ? "wss:" : "ws:";
  const socket=new WebSocket(url);
  const timer=window.setTimeout(()=>{ if(socket.readyState===WebSocket.CONNECTING) socket.close(); },12_000);
  socket.onopen=()=>window.clearTimeout(timer);
  socket.onmessage=event=>{
    try { receive(JSON.parse(String(event.data)) as Message); }
    catch { socket.close(1002,"Invalid room data"); }
  };
  socket.onclose=event=>{ window.clearTimeout(timer); closed(event.code); };
  return {
    send(data:object) {
      if(socket.readyState!==WebSocket.OPEN || socket.bufferedAmount>16_000) return false;
      socket.send(JSON.stringify(data)); return true;
    },
    close() { socket.onmessage=null; socket.onclose=null; window.clearTimeout(timer); socket.close(); }
  };
}

export function followFrame(current:Frame | null, next:Frame, dt:number):Frame {
  if(!current) return structuredClone(next);
  const eased=1-Math.exp(-19*dt);
  const lerp=(a:number,b:number)=>a+(b-a)*eased;
  return {
    ...next,
    ball:Math.hypot(current.ball.x-next.ball.x,current.ball.z-next.ball.z)>7 ? next.ball : {
      ...next.ball, x:lerp(current.ball.x,next.ball.x), z:lerp(current.ball.z,next.ball.z), lift:lerp(current.ball.lift,next.ball.lift)
    },
    players:next.players.map((p,i)=>{
      const old=current.players[i];
      if(!p || !old || Math.hypot(old.x-p.x,old.z-p.z)>7) return p;
      const delta=p.stride-old.stride;
      return { ...p,x:lerp(old.x,p.x),z:lerp(old.z,p.z),stride:old.stride+Math.atan2(Math.sin(delta),Math.cos(delta))*eased };
    })
  };
}
