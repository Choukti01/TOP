import { createServer } from "node:http";
import { once } from "node:events";
import { describe, expect, it } from "vitest";
import { WebSocket } from "ws";
import { attachFootball } from "./rooms.js";
import { BALL, LENGTH, WIDTH, Pitch, idle } from "./pitch.js";

describe("Live football",()=>{
  it("only calls a kick-in once the whole ball exits; freezes then restarts for the other team",()=>{
    const pitch=new Pitch();
    pitch.add(4); pitch.add(9);
    pitch.ball.x=WIDTH/2+BALL-.03;
    pitch.step(new Map(),1/60,true);
    expect(pitch.restart).toBeNull();
    pitch.ball.vx=6;
    pitch.step(new Map(),1/60,true);
    expect(pitch.snapshot().restart).toMatchObject({kind:"kick-in",team:1});
    const time=pitch.time;
    for(let i=0;i<80;i++) pitch.step(new Map(),1/60,true);
    expect(pitch.time).toBe(time);
    for(let i=0;i<16;i++) pitch.step(new Map(),1/60,true);
    expect(pitch.restart).toBeNull();
    expect(pitch.ball.vx).toBeLessThan(0);
  });

  it("distinguishes a corner from an over-the-bar goal clearance",()=>{
    for(const [lastTeam,kind,team] of [[0,"clearance",1],[1,"corner",0]] as const) {
      const pitch=new Pitch();
      pitch.reset(lastTeam);
      Object.assign(pitch.ball,{z:-LENGTH/2-BALL+.02,lift:3.1,vz:-22});
      pitch.step(new Map(),1/60,true);
      expect(pitch.restart).toMatchObject({kind,team});
      expect(pitch.score).toEqual([0,0]);
    }
  });

  it("lets a defender facing the ball tackle, but calls a foul from behind",()=>{
    const pitch=new Pitch();
    pitch.add(4); pitch.add(9);
    Object.assign(pitch.players[4]!,{x:0,z:0,facing:0});
    Object.assign(pitch.players[9]!,{x:0,z:1.5,facing:Math.PI});
    pitch.ball.z=.72; pitch.carrier=4;
    const tackle=new Map([[9,{...idle(),action:"tackle" as const}]]);
    pitch.step(tackle,1/60,true);
    expect(pitch.carrier).toBe(9);
    expect(pitch.moves[9]?.kind).toBe("tackle");
    pitch.reset();
    Object.assign(pitch.players[4]!,{x:0,z:0,facing:0});
    Object.assign(pitch.players[9]!,{x:0,z:-1,facing:0});
    pitch.ball.z=.9; pitch.carrier=4;
    pitch.step(tackle,1/60,true);
    expect(pitch.restart).toMatchObject({kind:"free kick",team:0});
  });

  it("aims a pass toward the selected teammate and preserves the chosen foot after a restart",()=>{
    const pitch=new Pitch();
    pitch.add(4,true); pitch.add(3); pitch.add(2);
    pitch.reset();
    expect(pitch.players[4]?.leftFoot).toBe(true);
    Object.assign(pitch.players[4]!,{x:0,z:0});
    Object.assign(pitch.players[3]!,{x:9,z:0});
    Object.assign(pitch.players[2]!,{x:-4,z:0});
    pitch.carrier=4;
    pitch.step(new Map([[4,{...idle(),x:1,action:"pass"}]]),1/60,true);
    expect(pitch.ball.vx).toBeGreaterThan(10);
    expect(pitch.moves[4]?.kind).toBe("pass");
  });
  it("scores server-side and does not spawn anyone into an empty seat",()=>{
    const pitch=new Pitch();
    pitch.add(4); pitch.add(9);
    expect(pitch.players.filter(Boolean)).toHaveLength(2);
    pitch.ball.z=-LENGTH/2-BALL+.08; pitch.ball.vz=-18;
    pitch.step(new Map(),1/60,true);
    expect(pitch.score).toEqual([1,0]);
    pitch.remove(9);
    for(let i=0;i<112;i++) pitch.step(new Map(),1/60,true);
    expect(pitch.players.filter(Boolean)).toHaveLength(1);
    expect(pitch.score).toEqual([1,0]);
    pitch.step(new Map([[4,{...idle(),x:1}]]),1/60,true);
    expect(pitch.players[4]?.x).toBeGreaterThan(0);
  });

  it("authenticates joins, waits at one, caps at ten, and lets the host start",async()=>{
    const server=createServer();
    const origin="https://www.t0p.world";
    const shutdown=attachFootball(server,{async currentUser(cookie){
      const id=cookie?.split("=")[1];
      return id ? {id,displayName:"Player "+id,emailVerified:id!=="unverified"} : null;
    }},new Set([origin]),{countdownMs:650,matchSeconds:.9});
    server.listen(0,"127.0.0.1"); await once(server,"listening");
    const address=server.address();
    if(!address || typeof address==="string") throw new Error("No test server port");
    const url=`ws://127.0.0.1:${address.port}/api/v1/football/live`;
    const clients: WebSocket[]=[];
    function dial(id?:string,from=origin) {
      const ws=new WebSocket(url,{origin:from,headers:id ? {cookie:"top_session="+id} : {}});
      clients.push(ws);
      return ws;
    }
    type Wire = {type:string; code?:string; phase?:string; message?:string; countdown?:number; roster?: {seat:number;online:boolean;host:boolean;ready:boolean}[];
      pitch?:{time:number;score:[number,number];players:({x:number}|null)[]}};
    function next(ws:WebSocket, predicate:(value:Wire)=>boolean) {
      return new Promise<Wire>((resolve,reject)=>{
        const deadline=setTimeout(()=>{ws.off("message",read); reject(new Error("Missing expected room message"));},1800);
        function read(raw:Buffer) {
          const data=JSON.parse(raw.toString()) as Wire;
          if(predicate(data)) { clearTimeout(deadline); ws.off("message",read); resolve(data); }
        }
        ws.on("message",read);
      });
    }
    const send=(ws:WebSocket,data:object)=>ws.send(JSON.stringify(data));
    try {
      for(const [id, from, status] of [[undefined,origin,401],["unverified",origin,401],["outside","https://unrelated.example",403]] as const) {
        const ws=dial(id,from);
        const rejection=await once(ws,"error");
        expect(String(rejection[0])).toContain(String(status));
      }
      const host=dial("host"); await once(host,"open");
      const joined=next(host,m=>m.type==="joined");
      send(host,{type:"create"});
      const code=(await joined).code;
      expect(code).toMatch(/^[A-Z2-9]{7}$/);
      const solo=await next(host,m=>m.type==="frame" && m.roster?.length===1);
      expect(solo.code).toBe(code);
      expect(solo.pitch?.players.filter(Boolean)).toHaveLength(1);
      const moved=next(host,m=>(m.pitch?.players[4]?.x ?? 0)>.15);
      send(host,{type:"input",x:1});
      await moved;
      const waiting=next(host,m=>m.type==="error");
      send(host,{type:"start"});
      expect((await waiting).message).toMatch(/two connected/);
      const guests:WebSocket[]=[];
      for(let i=1;i<=9;i++) {
        const peer=dial(String(i)); await once(peer,"open");
        guests.push(peer);
        const inRoom=next(peer,m=>m.type==="joined");
        send(peer,{type:"join",code:i===1 ? code?.toLowerCase() : code});
        expect((await inRoom).code).toBe(code);
        if(i===1) {
          const both=await Promise.all([host,peer].map(ws=>next(ws,m=>m.code===code && m.roster?.filter(s=>s.online).length===2)));
          expect(both[0]?.roster).toEqual(both[1]?.roster);
          expect(both[0]?.pitch?.players.filter(Boolean)).toHaveLength(2);
          const seeGuestMove=Promise.all([host,peer].map(ws=>next(ws,m=>m.code===code && (m.pitch?.players[9]?.x ?? 0)>.15)));
          send(peer,{type:"input",x:1});
          await seeGuestMove;
          const duplicate=dial("host"); await once(duplicate,"open");
          const blocked=next(duplicate,m=>m.type==="error");
          send(duplicate,{type:"join",code});
          expect((await blocked).message).toMatch(/different account/);
          expect((await next(host,m=>m.code===code && m.roster?.filter(s=>s.online).length===2)).roster?.length).toBe(2);
          const denied=next(peer,m=>m.type==="error");
          send(peer,{type:"start"}); expect((await denied).message).toMatch(/Only the host/);
        }
      }
      const full=await next(host,m=>m.roster?.length===10);
      expect(full.pitch?.players.filter(Boolean)).toHaveLength(10);
      const extra=dial("extra"); await once(extra,"open");
      const denied=next(extra,m=>m.type==="error");
      send(extra,{type:"join",code}); expect((await denied).message).toMatch(/room is full/);
      const unready=next(host,m=>m.type==="error");
      send(host,{type:"start"});
      expect((await unready).message).toMatch(/mark themselves ready/);
      const setReady=async ()=>{
        const all=next(host,m=>m.roster?.filter(s=>s.ready).length===10);
        for(const ws of [host,...guests]) send(ws,{type:"ready",value:true});
        await all;
      };
      await setReady();
      const bothCount=Promise.all([host,guests[0]!].map(ws=>next(ws,m=>m.phase==="waiting" && m.countdown===1)));
      send(host,{type:"start"});
      const counts=await bothCount;
      expect(counts.map(m=>m.pitch?.time)).toEqual([.9,.9]);
      const cancelled=next(host,m=>m.countdown===0 && m.phase==="waiting" && m.roster?.filter(s=>s.ready).length===9);
      send(guests[0]!,{type:"ready",value:false});
      await cancelled;
      await setReady();
      const running=Promise.all([host,guests[0]!].map(ws=>next(ws,m=>m.phase==="playing")));
      send(host,{type:"start"}); await running;
      const replacement=dial("1"); await once(replacement,"open");
      const rejoined=next(replacement,m=>m.type==="joined");
      send(replacement,{type:"join",code,resume:true}); await rejoined;
      expect((await next(replacement,m=>m.phase==="playing")).roster?.length).toBe(10);
      const fullTime=await Promise.all([host,replacement].map(ws=>next(ws,m=>m.phase==="finished")));
      expect(fullTime.map(m=>m.pitch?.time)).toEqual([0,0]);
      const rematch=Promise.all([host,replacement].map(ws=>next(ws,m=>m.phase==="waiting" && m.countdown===0)));
      send(host,{type:"lobby"});
      for(const frame of await rematch) {
        expect(frame.code).toBe(code);
        expect(frame.roster).toHaveLength(10);
        expect(frame.roster?.some(s=>s.ready)).toBe(false);
        expect(frame.pitch?.score).toEqual([0,0]);
      }
    } finally {
      await Promise.all(clients.map(async ws=>{
        if(ws.readyState===WebSocket.CLOSED) return;
        const closed=new Promise<void>(resolve=>ws.once("close",()=>resolve()));
        ws.on("error",()=>{});
        if(ws.readyState===WebSocket.OPEN) ws.close();
        else if(ws.readyState===WebSocket.CONNECTING) ws.terminate();
        const timeout=setTimeout(()=>ws.terminate(),1000);
        try { await closed; } finally { clearTimeout(timeout); }
      }));
      shutdown();
      await new Promise<void>(resolve=>server.close(()=>resolve()));
    }
  },10000);
});
