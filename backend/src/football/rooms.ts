import { randomInt } from "node:crypto";
import type { IncomingMessage, Server } from "node:http";
import type { Duplex } from "node:stream";
import { performance } from "node:perf_hooks";
import { WebSocket, WebSocketServer } from "ws";
import { DURATION, Pitch, SLOTS, idle, type Action, type Control } from "./pitch.js";

const PATH = "/api/v1/football/live";
const MAX_ROOMS = 100;
const ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
const ACTIONS = new Set<Action>(["kick","pass","through","chip","finesse","tackle","roll","drag","feint"]);
const palette = {
  skin: ["#694331","#86513a","#bc805c","#d5a184","#e3b89d"],
  boots: ["#efe7d4","#24222b","#ee7254","#65d9b7"],
  hairTone: ["#21191a","#51342c","#8a4b2c","#c69a54"],
  trim: ["#b38f6f","#f2f1ed","#d86671","#252128"],
  hair: ["crop","curls","shaved"], build: ["lean","balanced","strong"], foot: ["left","right"]
} as const;

type Account = { id: string; displayName: string; emailVerified: boolean };
type Auth = { currentUser(cookie: string | undefined): Promise<Account | null> };
type Peer = { socket: WebSocket; user: Account; cookie: string | undefined; room?: Room; lastPong: number };
type Seat = {
  user: Account; index: number; peer?: Peer; since: number; seen: number;
  control: Control; controlledAt: number; look: Record<string,string | number>; ready: boolean;
};
type Room = { code: string; owner: string; seats: Map<string,Seat>; pitch: Pitch; phase: "waiting" | "playing" | "finished"; seen: number; kickoffAt: number | null };
const label = (value: string, size: number) => [...value.replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/gu,"").trim()].slice(0,size).join("");
const numeric = (v: unknown, low: number, high: number) => typeof v === "number" && Number.isFinite(v) ? Math.max(low,Math.min(high,v)) : 0;
const record = (v: unknown): Record<string,unknown> => v && typeof v === "object" && !Array.isArray(v) ? v as Record<string,unknown> : {};

function appearance(value: unknown, user: Account) {
  const v=record(value);
  const look: Record<string,string | number> = {name:typeof v.name === "string" ? label(v.name,16) || "Captain" : "Captain",
    number:Number.isInteger(v.number) && Number(v.number)>=1 && Number(v.number)<=99 ? Number(v.number) : 10};
  for (const [key,values] of Object.entries(palette)) {
    const options: readonly string[] = values;
    const choice = v[key];
    look[key]=typeof choice === "string" && options.includes(choice) ? choice : options[key === "skin" ? 2 : key === "build" || key === "foot" ? 1 : 0]!;
  }
  if (!look.name || look.name === "Captain") look.name=label(user.displayName,16) || "Captain";
  return look;
}

export function attachFootball(server: Server, auth: Auth, origins: ReadonlySet<string>, timing = { countdownMs: 3000, matchSeconds: DURATION }) {
  const rooms=new Map<string,Room>(), bookings=new Map<string,Room>();
  const sockets=new WebSocketServer({noServer:true,maxPayload:2048,perMessageDeflate:false});
  let pending=0;
  function send(peer: Peer, payload: object | string) {
    if (peer.socket.readyState !== WebSocket.OPEN) return;
    if (peer.socket.bufferedAmount > 96_000) return;
    peer.socket.send(typeof payload === "string" ? payload : JSON.stringify(payload),()=>{});
  }
  const error=(peer:Peer,message:string)=>send(peer,{type:"error",message});
  const clearControls=(seat:Seat)=>{ seat.control=idle(); seat.controlledAt=0; };
  function cancelKickoff(room:Room) {
    if(room.kickoffAt===null) return;
    room.kickoffAt=null;
    for(const seat of room.seats.values()) clearControls(seat);
  }
  const activeSeats=(room:Room)=>[...room.seats.values()].filter(s=>s.peer?.socket.readyState===WebSocket.OPEN);
  const hasTeams=(seats:Seat[])=>seats.some(s=>s.index<5) && seats.some(s=>s.index>=5);
  function remove(room:Room, seat:Seat) {
    cancelKickoff(room);
    room.seats.delete(seat.user.id); bookings.delete(seat.user.id);
    room.pitch.remove(seat.index);
    if (seat.peer) seat.peer.room=undefined;
    if (room.owner===seat.user.id) {
      const next=[...room.seats.values()].sort((a,b)=>Number(Boolean(b.peer))-Number(Boolean(a.peer)) || a.since-b.since)[0];
      if (next) room.owner=next.user.id;
    }
    if (!room.seats.size) rooms.delete(room.code);
  }
  function enter(peer:Peer, room:Room, look:unknown, resume=false) {
    if (peer.room && peer.room!==room) return error(peer,"Leave your current room before joining another.");
    const booking=bookings.get(peer.user.id);
    if (booking && booking!==room) return error(peer,"Your account is already in another room.");
    let seat=room.seats.get(peer.user.id);
    if (seat?.peer && seat.peer!==peer && seat.peer.socket.readyState===WebSocket.OPEN && !resume) {
      return error(peer,"This TOP account is already playing in this room. Use a different account to join as another player.");
    }
    if (!seat) {
      if (room.seats.size>=10) return error(peer,"This room is full (10 players).");
      if (room.phase!=="waiting") return error(peer,"This match already started. Join when the host opens the lobby again.");
      if (room.kickoffAt!==null) return error(peer,"Kickoff is counting down. Ask the host to cancel it, or wait for the next lobby.");
      const occupied=new Set([...room.seats.values()].map(s=>s.index));
      const index=SLOTS.find(slot=>!occupied.has(slot));
      if (index===undefined) return;
      seat={user:peer.user,index,since:Date.now(),seen:Date.now(),control:idle(),controlledAt:0,look:appearance(look,peer.user),ready:false};
      room.seats.set(peer.user.id,seat); room.pitch.add(index,seat.look.foot==="left");
    }
    const old=seat.peer;
    if(old!==peer && room.phase==="waiting") { seat.ready=false; cancelKickoff(room); }
    seat.peer=peer; seat.seen=Date.now(); clearControls(seat);
    bookings.set(peer.user.id,room); peer.room=room; room.seen=Date.now();
    if (old && old!==peer) { old.room=undefined; old.socket.close(4001,"Session moved to another tab"); }
    send(peer,{type:"joined", code:room.code, seat:seat.index});
  }
  function accept(socket:WebSocket,user:Account,cookie:string|undefined) {
    const peer:Peer={socket,user,cookie,lastPong:Date.now()};
    let windowStart=Date.now(), messages=0, commands=0;
    const lobbyTimeout=setTimeout(()=>{if (!peer.room) socket.close(1000,"Lobby idle");},120_000);
    socket.on("error",()=>socket.terminate());
    socket.on("pong",()=>{peer.lastPong=Date.now();});
    socket.on("close",()=>{
      clearTimeout(lobbyTimeout);
      const seat=peer.room?.seats.get(user.id);
      if (seat?.peer===peer && peer.room) {
        seat.peer=undefined; seat.seen=Date.now(); seat.ready=false; clearControls(seat);
        cancelKickoff(peer.room);
      }
    });
    peers.set(socket,peer);
    socket.once("close",()=>peers.delete(socket));
    send(peer,{type:"ready"});
    socket.on("message",(bytes,isBinary)=>{
      const now=Date.now();
      if (now-windowStart>=1000) { windowStart=now; messages=commands=0; }
      if (++messages>65 || isBinary) { socket.close(1008,"Invalid message rate or format"); return; }
      let data:Record<string,unknown>;
      try { data=record(JSON.parse(bytes.toString())); } catch { socket.close(1008,"Invalid message"); return; }
      if (data.type!=="input" && ++commands>8) { socket.close(1008,"Too many commands"); return; }
      const current=peer.room;
      const seat=current?.seats.get(user.id);
      switch(data.type) {
        case "create": {
          if (current) return error(peer,"You are already in a room.");
          if (bookings.has(user.id)) return error(peer,"Rejoin your existing room using its code.");
          if (rooms.size>=MAX_ROOMS) return error(peer,"The courts are busy. Try again shortly.");
          let code:string;
          do { code=Array.from({length:7},()=>ALPHABET[randomInt(ALPHABET.length)]).join(""); } while(rooms.has(code));
          const room:Room={code,owner:user.id,seats:new Map(),pitch:new Pitch(),phase:"waiting",seen:now,kickoffAt:null};
          rooms.set(code,room); enter(peer,room,data.look); break;
        }
        case "join": {
          const code=typeof data.code==="string" ? data.code.trim().toUpperCase() : "";
          if (!/^[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{7}$/.test(code)) return error(peer,"Enter the seven-character code from your host.");
          const room=rooms.get(code);
          if (!room) return error(peer,"Room not found. Make sure your host still has the room open and ask for a fresh invite link.");
          enter(peer,room,data.look,data.resume===true); break;
        }
        case "leave":
          if (current && seat?.peer===peer) remove(current,seat);
          send(peer,{type:"left"}); break;
        case "ready":
          if (!current || seat?.peer!==peer || current.phase!=="waiting" || typeof data.value!=="boolean") return error(peer,"You can only change readiness from the lobby.");
          seat.ready=data.value;
          if(!seat.ready) cancelKickoff(current);
          break;
        case "cancel-kickoff":
          if (!current || current.owner!==user.id) return error(peer,"Only the host can cancel kickoff.");
          cancelKickoff(current);
          break;
        case "start": {
          if (!current || current.owner!==user.id || current.phase!=="waiting") return error(peer,"Only the host can kick off from the lobby.");
          if(current.kickoffAt!==null) return;
          const connected=activeSeats(current);
          if (connected.length<2) return error(peer,"At least two connected players are needed.");
          if (!hasTeams(connected)) return error(peer,"Each side needs a connected player.");
          if (!connected.every(s=>s.ready)) return error(peer,"Every connected player needs to mark themselves ready.");
          for (const s of [...current.seats.values()]) if (!connected.includes(s)) remove(current,s);
          for (const s of connected) clearControls(s);
          current.pitch.reset(); current.pitch.score=[0,0]; current.pitch.time=timing.matchSeconds;
          current.kickoffAt=performance.now()+timing.countdownMs;
          break;
        }
        case "lobby":
          if (!current || current.owner!==user.id || current.phase!=="finished") return error(peer,"Only the host can reopen the room after full time.");
          for(const s of current.seats.values()) { s.ready=false; clearControls(s); }
          current.pitch.reset(); current.pitch.score=[0,0]; current.pitch.time=DURATION; current.phase="waiting"; break;
        case "input": {
          if (!current || seat?.peer!==peer || current.phase==="finished" || current.kickoffAt!==null) return;
          const action=typeof data.action==="string" && ACTIONS.has(data.action as Action) ? data.action as Action : undefined;
          seat.control={x:numeric(data.x,-1,1),z:numeric(data.z,-1,1),power:action ? numeric(data.power,0,1) : seat.control.power,
            sprint:data.sprint===true,close:data.close===true,action:action ?? seat.control.action};
          seat.controlledAt=now; break;
        }
      }
    });
  }
  const peers=new Map<WebSocket,Peer>();
  function upgrade(request: IncomingMessage, socket: Duplex, head:Buffer) {
    if (request.url!==PATH) { socket.destroy(); return; }
    const reject=(code:string)=>{if (!socket.destroyed) socket.end("HTTP/1.1 "+code+"\r\nConnection: close\r\nContent-Length: 0\r\n\r\n");};
    if (!request.headers.origin || !origins.has(request.headers.origin)) return reject("403 Forbidden");
    if (peers.size+pending>=550 || pending>=16) return reject("503 Service Unavailable");
    const cookie=request.headers.cookie;
    if (!cookie?.includes("top_session=")) return reject("401 Unauthorized");
    pending++;
    socket.on("error",()=>socket.destroy());
    const deadline=setTimeout(()=>reject("503 Service Unavailable"),5000);
    void auth.currentUser(cookie).then(user=>{
      if (!socket.writable || socket.writableEnded || socket.destroyed) return;
      if (!user?.emailVerified) return reject("401 Unauthorized");
      const connections=[...peers.values()].filter(p=>p.user.id===user.id);
      if (connections.length>=3) return reject("429 Too Many Requests");
      sockets.handleUpgrade(request,socket,head,ws=>accept(ws,user,cookie));
    }).catch(()=>reject("503 Service Unavailable")).finally(()=>{ pending--; clearTimeout(deadline); });
  }
  server.on("upgrade",upgrade);
  let last=performance.now(), broadcast=last, debt=0;
  const interval=setInterval(()=>{
    const now=performance.now(), wall=Date.now();
    debt+=Math.min(.15,(now-last)/1000); last=now;
    while(debt>=1/60) {
      debt-=1/60;
      for (const room of rooms.values()) {
        if (room.phase==="finished") continue;
        if (room.kickoffAt!==null) {
          const connected=activeSeats(room);
          if(!hasTeams(connected) || connected.length!==room.seats.size || connected.some(s=>!s.ready)) cancelKickoff(room);
          else if(now>=room.kickoffAt) { room.kickoffAt=null; room.phase="playing"; }
          // Do not consume match time or movement until the next simulation step.
          continue;
        }
        const controls=new Map<number,Control>();
        for (const seat of room.seats.values()) {
          if (seat.peer && wall-seat.controlledAt<350) controls.set(seat.index,{...seat.control});
          seat.control.action=undefined;
        }
        room.pitch.step(controls,1/60,room.phase==="playing");
        if (room.pitch.time<=0) room.phase="finished";
      }
    }
    if (now-broadcast<49) return;
    broadcast=now;
    for (const room of rooms.values()) {
      for (const seat of [...room.seats.values()]) {
        if (!seat.peer && wall-seat.seen>25_000) remove(room,seat);
      }
      if (room.seats.size===0) continue;
      const connected=[...room.seats.values()].filter(s=>s.peer);
      if (connected.length) room.seen=wall;
      if (room.phase==="playing" && (!room.pitch.players.slice(0,5).some(Boolean) || !room.pitch.players.slice(5).some(Boolean))) room.phase="finished";
      const roster=[...room.seats.values()].map(s=>({seat:s.index,name:label(s.user.displayName,30)||"Player",look:s.look,online:s.peer?.socket.readyState===WebSocket.OPEN,host:s.user.id===room.owner,ready:s.ready}));
      const countdown=room.kickoffAt===null ? 0 : Math.max(1,Math.ceil((room.kickoffAt-now)/1000));
      const base=JSON.stringify({type:"frame", code:room.code, phase:room.phase, countdown, roster, pitch:room.pitch.snapshot()});
      for (const seat of connected) send(seat.peer!,base);
    }
  }, 1000/60);
  const heartbeat=setInterval(()=>{
    for (const peer of peers.values()) {
      if (Date.now()-peer.lastPong>60_000) { peer.socket.terminate(); continue; }
      if (peer.socket.readyState===WebSocket.OPEN) peer.socket.ping();
      void auth.currentUser(peer.cookie).then(user=>{
        if (!user?.emailVerified || user.id!==peer.user.id) peer.socket.close(4003,"Sign in again");
      }).catch(()=>peer.socket.close(1011,"Session check unavailable"));
    }
  },30_000);
  interval.unref(); heartbeat.unref();
  let stopped=false;
  const close=()=>{
    if(stopped) return;
    stopped=true;
    clearInterval(interval); clearInterval(heartbeat);
    server.off("upgrade",upgrade);
    for (const client of sockets.clients) client.terminate();
    sockets.close(); rooms.clear(); bookings.clear();
  };
  server.once("close",close);
  return close;
}
