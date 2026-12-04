import { createServer } from "node:http";
import { once } from "node:events";
import { describe, expect, it } from "vitest";
import { WebSocket } from "ws";
import { attachFootball } from "./rooms.js";
import { BALL, LENGTH, Pitch, idle } from "./pitch.js";

describe("Live football",()=>{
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
    }},new Set([origin]));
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
    type Wire = {type:string; code?:string; phase?:string; message?:string; roster?: {seat:number;online:boolean;host:boolean}[];
      pitch?:{players:({x:number}|null)[]}};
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
      expect(solo.pitch?.players.filter(Boolean)).toHaveLength(1);
      const moved=next(host,m=>(m.pitch?.players[4]?.x ?? 0)>.15);
      send(host,{type:"input",x:1});
      await moved;
      const waiting=next(host,m=>m.type==="error");
      send(host,{type:"start"});
      expect((await waiting).message).toMatch(/two connected/);
      for(let i=1;i<=9;i++) {
        const peer=dial(String(i)); await once(peer,"open");
        const inRoom=next(peer,m=>m.type==="joined");
        send(peer,{type:"join",code}); await inRoom;
        if(i===1) {
          const denied=next(peer,m=>m.type==="error");
          send(peer,{type:"start"}); expect((await denied).message).toMatch(/Only the host/);
        }
      }
      const full=await next(host,m=>m.roster?.length===10);
      expect(full.pitch?.players.filter(Boolean)).toHaveLength(10);
      const extra=dial("extra"); await once(extra,"open");
      const denied=next(extra,m=>m.type==="error");
      send(extra,{type:"join",code}); expect((await denied).message).toMatch(/room is full/);
      const running=next(host,m=>m.phase==="playing");
      send(host,{type:"start"}); await running;
      const replacement=dial("1"); await once(replacement,"open");
      const rejoined=next(replacement,m=>m.type==="joined");
      send(replacement,{type:"join",code}); await rejoined;
      expect((await next(replacement,m=>m.phase==="playing")).roster?.length).toBe(10);
    } finally {
      for(const ws of clients) if(ws.readyState===WebSocket.OPEN) ws.terminate();
      shutdown();
      await new Promise<void>(resolve=>server.close(()=>resolve()));
    }
  },10000);
});
