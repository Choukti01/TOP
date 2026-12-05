<template>
  <main class="football">
    <header class="room-bar">
      <RouterLink to="/top">TOP Page</RouterLink>
      <span>GAMES ROOM / 01</span>
    </header>
    <section class="room-intro">
      <div><p class="tag">AFTER HOURS · STREET FOOTBALL</p><h1>Five-a-side.</h1></div>
      <p>A floodlit court for up to ten real players. Share a room code, take the pitch, and kick off when both sides are ready.</p>
    </section>
    <section v-if="mode !== 'playing' && !fitting && !online" class="online-entry" aria-label="Online football rooms">
      <div><p class="tag">ONLINE MULTIPLAYER</p><h2>{{ invitedCode ? 'Join room ' + invitedCode : 'Bring your team.' }}</h2><p>{{ invitedCode ? 'Your invite points to this room. Join it to play with the host.' : 'Hosting? Create a room. Already invited? Join with your host’s code.' }}</p></div>
      <div class="entry-actions">
        <button v-if="!invitedCode" class="start" type="button" :disabled="connecting || failed" @click="connectRoom({type:'create'})">Create room</button>
        <form @submit.prevent="joinRoom">
          <label for="room-code">Room code</label>
          <div><input id="room-code" v-model.trim="joinCode" :readonly="!!invitedCode" maxlength="7" placeholder="Code" autocomplete="off" autocapitalize="characters" spellcheck="false" />
            <button class="room-button" type="submit" :disabled="connecting || failed || !normalizeRoomCode(joinCode)">Join room</button></div>
        </form>
      </div>
      <p v-if="roomNote" class="room-note" role="status">{{ roomNote }}</p>
    </section>
    <section class="match" :class="{ live: mode === 'playing' || (online && phase === 'playing'), fitting, 'room-active': online }" aria-label="Five-a-side match">
      <div class="scoreboard">
        <strong>CRIMSON <b>{{ score[0] }}</b></strong>
        <span v-if="practice || (online && phase === 'waiting')" class="practice-tag">{{ online ? 'Lobby' : 'Practice' }}</span><time v-else>{{ clock }}</time>
        <strong><b>{{ score[1] }}</b> PEARL</strong>
        <label class="camera-choice"><span class="camera-caption">Camera</span>
          <select v-model="cameraView" aria-label="Match camera">
            <option value="broadcast">Broadcast</option><option value="tactical">Tactical wide</option>
          </select>
        </label>
        <button v-if="online" type="button" @click="showRoom = !showRoom" :aria-expanded="showRoom">Room</button>
        <button v-else-if="mode === 'playing'" type="button" @click="pause">Pause</button>
      </div>
      <div v-if="online && (showRoom || phase !== 'playing' || roomNote)" class="room-panel">
        <div class="room-panel-top">
          <div><span class="tag">INVITE CODE</span> <strong class="code">{{ roomCode }}</strong>
            <button class="room-button" type="button" @click="copyInvite">Copy invite link</button>
            <button class="room-button" type="button" @click="copyCode">Copy code</button>
            <span class="room-count">{{ connectedCount }}/10 connected</span></div>
          <div>
            <button v-if="phase==='waiting' && readyEnabled" class="room-button" type="button" :aria-pressed="myReady" :disabled="connecting" @click="roomCommand('ready', !myReady)">{{ myReady ? 'Not ready' : 'I’m ready' }}</button>
            <button v-if="phase==='waiting' && isHost && !countdown" class="start" type="button" :disabled="!canStart || connecting" @click="roomCommand('start')">Kick off</button>
            <button v-if="phase==='waiting' && isHost && countdown" class="room-button" type="button" :disabled="connecting" @click="roomCommand('cancel-kickoff')">Cancel kickoff</button>
            <button v-if="phase==='finished' && isHost" class="start" type="button" :disabled="connecting" @click="roomCommand('lobby')">Rematch</button>
            <button class="room-button" type="button" @click="leaveRoom">Leave</button>
          </div>
        </div>
        <p v-if="roomNote" class="room-note" role="status">{{ roomNote }}</p>
        <p v-if="phase === 'waiting'" class="room-note">{{ countdown ? 'Kickoff in ' + countdown + '…' : !hasBothTeams ? 'Share the invite and warm up. Both teams need a player.' : canStart ? 'Both teams are ready. The host can kick off.' : readyCount + '/' + connectedCount + ' ready. Mark yourself ready before kickoff.' }}</p>
        <p v-else-if="phase === 'finished'" class="room-note" role="status">Full time · {{ result }}</p>
        <details v-if="roster.length" :open="phase === 'waiting'"><summary>Team sheet</summary>
          <ul class="roster"><li v-for="person in roster" :key="person.seat">
            <b>{{ person.name }}</b> · {{ person.seat < 5 ? 'Crimson' : 'Pearl' }}{{ person.seat === mySeat ? ' · You' : '' }}{{ person.host ? ' · Host' : '' }}{{ !person.online ? ' · Reconnecting' : phase === 'waiting' && readyEnabled ? person.ready ? ' · Ready' : ' · Not ready' : '' }}
          </li></ul>
        </details>
      </div>
      <div class="stage">
        <div ref="host" class="screen"></div>
        <div v-if="mode !== 'playing' && !fitting && !online" class="cover">
          <div class="match-card">
            <p class="tag">{{ mode === 'ended' ? 'FULL TIME · SOLO' : 'SOLO COURT' }}</p>
            <h2>{{ failed ? '3D unavailable' : mode === 'ended' ? result : mode === 'paused' ? 'Match paused' : 'Under the lights' }}</h2>
            <p>{{ failed ? 'Try a browser or device with WebGL enabled.' : mode === 'ready' ? 'You control Crimson. Follow the sand ring under your player.' : mode === 'ended' ? `${score[0]} – ${score[1]} · Crimson vs Pearl` : 'Pick up right where you left off.' }}</p>
            <button v-if="!failed && !invitedCode" ref="matchAction" class="start" type="button" :disabled="connecting" @click="play">
              {{ mode === 'paused' ? 'Resume solo match' : mode === 'ended' ? 'Play solo again' : 'Play vs computer' }}
            </button>
            <div v-if="!failed && !invitedCode" class="room-actions">
              <button v-if="mode === 'ready' || mode === 'ended'" type="button" class="locker-link" :disabled="connecting" @click="enterPractice">Solo practice</button>
              <button type="button" class="locker-link" @click="openLocker">Customize captain</button>
              <button v-if="mode === 'paused'" type="button" class="locker-link" @click="leaveMatch">Return to lobby</button>
            </div>
          </div>
        </div>
        <div v-if="online && countdown" class="kickoff-overlay" aria-hidden="true"><strong>{{ countdown }}</strong><span>KICKOFF</span></div>
        <p v-if="goal && onField && !countdown" class="goal" role="status">{{ goal }}</p>
        <div v-if="officialCall && onField" class="official-call" role="status"><strong>{{ officialCall }}</strong><small>Referee · automatic restart</small></div>
        <div v-if="onField" class="match-hud">
          <b>{{ online ? (mySeat < 5 ? 'Crimson' : 'Pearl') + ' · #' + captain.number : selected === 4 ? captain.name + ' · ' + captain.number : 'Crimson · teammate' }}</b>
          <span>{{ skillLabel || possession + (tight ? ' · close control' : '') }}</span>
          <progress v-if="charging" :value="charge" max="1" aria-label="Shot power"></progress>
        </div>
      </div>
      <form v-if="fitting" class="locker" @submit.prevent="saveCaptain">
        <div><p class="tag">CRIMSON / DRESSING ROOM</p><h2>Your captain</h2><small>Saved on this browser. Build and kit choices are cosmetic.</small></div>
        <label>Turn the preview<input v-model.number="turn" type="range" min="0" max="360" step="5" /></label>
        <label>Shirt name<input v-model="draft.name" maxlength="16" required /></label>
        <label>Number<input v-model.number="draft.number" type="number" min="1" max="99" required /></label>
        <label>Hair<select v-model="draft.hair"><option value="crop">Short crop</option><option value="curls">Full curls</option><option value="shaved">Shaved</option></select></label>
        <label>Build<select v-model="draft.build"><option value="lean">Lean</option><option value="balanced">Balanced</option><option value="strong">Broad</option></select></label>
        <label>Preferred foot<select v-model="draft.foot"><option value="left">Left</option><option value="right">Right</option></select></label>
        <fieldset v-for="row in swatches" :key="row.key"><legend>{{ row.title }}</legend>
          <button v-for="(tone,i) in row.colors" :key="tone" type="button" class="swatch" :style="{ '--swatch': tone }"
            :aria-label="row.title + ' ' + (i + 1)" :aria-pressed="draft[row.key] === tone" @click="draft[row.key] = tone"></button>
        </fieldset>
        <div><button class="start" type="submit">Save player</button> <button type="button" class="locker-link" @click="cancelLocker">Cancel</button></div>
      </form>
      <p v-if="saveNote && mode !== 'playing' && !fitting" role="status">{{ saveNote }}</p>
      <div v-if="onField" class="touch" :class="{ mirrored, 'kickoff-locked': !!countdown || !!officialCall }" :inert="!!countdown || !!officialCall">
        <div class="stick" aria-hidden="true" @pointerdown="moveStick" @pointermove="moveStick"
          @pointerup="releaseStick" @pointercancel="releaseStick" @lostpointercapture="releaseStick">
          <span :style="{ transform: `translate(${stick.x * 25}px, ${stick.z * 25}px)` }"></span>
        </div>
        <div class="touch-actions">
          <button v-if="!online" type="button" @click="input.switchPlayer = true">Switch</button>
          <button v-else type="button" @click="queue('tackle')">Tackle</button>
          <button type="button" :aria-pressed="closeMode" @click="closeMode = !closeMode">Close</button>
          <button type="button" :aria-pressed="touchSprint" @click="touchSprint = !touchSprint">Sprint</button>
          <button type="button" :aria-pressed="skillsOpen" @click="skillsOpen = !skillsOpen">Skills</button>
          <button type="button" @click="queue('pass')">Pass</button>
          <button class="shoot" type="button" @pointerdown="pressShot" @pointerup="liftShot" @pointercancel="cancelShot" @lostpointercapture="cancelShot" @click="accessibleShot">Shoot</button>
          <template v-if="skillsOpen">
            <button type="button" @click="input.skill = 'roll'">Roll</button>
            <button type="button" @click="input.skill = 'drag'">Drag</button>
            <button type="button" @click="input.skill = 'feint'">Feint</button>
          </template>
          <template v-else>
            <button v-if="!online" type="button" @click="queue('tackle')">Tackle</button>
            <button v-else type="button" @click="queue('finesse')">Placed</button>
            <button type="button" @click="queue('through')">Through</button>
            <button type="button" @click="queue('chip')">Chip</button>
          </template>
        </div>
      </div>
      <p class="controls"><kbd>WASD</kbd> or <kbd>↑↓←→</kbd> Move <span><kbd>Shift</kbd> Sprint</span>
        <span><kbd>Space</kbd> Hold to shoot</span><span v-if="online"><kbd>Z</kbd> Placed shot</span><span><kbd>E</kbd> Pass</span><span><kbd>T</kbd> Through</span><span><kbd>X</kbd> Chip</span><span><kbd>V</kbd> Tackle</span><span v-if="!online"><kbd>Q</kbd> Switch</span><span><kbd>Esc</kbd> {{ online ? 'Room' : 'Pause' }}</span></p>
      <details v-if="mode !== 'playing' && !fitting && !online" class="guide"><summary>Street skills &amp; phone controls</summary>
        <label><input v-model="mirrored" type="checkbox" /> Put the movement pad on the right</label>
        <p>Use the thumbstick. Close (C) keeps the ball at your feet; Sprint (Shift on keyboard) pushes it farther ahead. Tap Skills to reveal Roll (R), Drag (F), and Feint (G).</p>
        <p>Hold Shoot (Space) for power, steer toward a corner, then release. Through (T) leads your teammate into space; Chip (X) lifts the ball. Tackle (V) works up close; Switch (Q) changes your player.</p>
        <p>Practice is untimed. The opposing outfield players hold their positions, but the keeper still tries to save.</p>
      </details>
    </section>
  </main>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { captainFrom, skinTones, bootTones, hairTones, trimTones } from "./captain";
import { RouterLink, useRoute } from "vue-router";
import { createArena, type CameraView } from "./arena";
import { DURATION, Match, STEP, emptyInput } from "./match";
import { footballSocket, followFrame, normalizeRoomCode, type Frame, type Phase, type Roster } from "./live";

const host = ref<HTMLDivElement>();
const matchAction = ref<HTMLButtonElement>();
const mode = ref<"ready" | "playing" | "paused" | "ended">("ready");
const failed = ref(false);
const cameraView=ref<CameraView>("broadcast");
watch(cameraView, view=>{
  arena?.setView(view);
  try { localStorage.setItem("top:football:camera",view); } catch { /* Session preference still works. */ }
});
const roomCode=ref(""), joinCode=ref(""), roomNote=ref(""), mySeat=ref(-1), showRoom=ref(false), connecting=ref(false);
const route=useRoute();
const invitedCode=computed(()=>normalizeRoomCode(route.query.room));
watch(invitedCode, code=>{ if(code) joinCode.value=code; }, {immediate:true});
const phase=ref<Phase>("waiting"), roster=ref<Roster[]>([]);
const countdown=ref(0), readyEnabled=ref(false);
const online=computed(()=>!!roomCode.value);
const refereeCall=ref("");
const officialCall=computed(()=>online.value && phase.value==="playing" ? refereeCall.value : "");
const onField=computed(()=>online.value ? phase.value!=="finished" && !connecting.value && mySeat.value>=0 && !failed.value : mode.value==="playing");
const connectedCount=computed(()=>roster.value.filter(p=>p.online).length);
const isHost=computed(()=>roster.value.some(p=>p.seat===mySeat.value && p.host));
const hasBothTeams=computed(()=>roster.value.some(p=>p.online && p.seat<5) && roster.value.some(p=>p.online && p.seat>=5));
const readyCount=computed(()=>roster.value.filter(p=>p.online && p.ready).length);
const myReady=computed(()=>roster.value.some(p=>p.seat===mySeat.value && p.ready));
const canStart=computed(()=>hasBothTeams.value && (!readyEnabled.value || readyCount.value===connectedCount.value));
let socket:ReturnType<typeof footballSocket>|null=null, remote:Frame|null=null, smoothed:Frame|null=null;
let retry=0, lastPacket=0, pendingReconnect=0, rosterKey="";
let switchedSlots = new Set<number>();

function roomCommand(type:string, value?:boolean) {
  roomNote.value=socket?.send({type,value}) ? "" : "The room connection is unavailable.";
}
function joinRoom() {
  const code=normalizeRoomCode(joinCode.value);
  if (!code) { roomNote.value="Enter the seven-character code from your host."; return; }
  connectRoom({type:"join",code});
}

type RoomIntent = {type:"create"} | {type:"join";code:string;resume?:true};
function resumeRoom(code:string) { connectRoom({type:"join",code,resume:true}); }
function connectRoom(intent:RoomIntent) {
  const reconnect=intent.type==="join" && intent.resume===true;
  if(failed.value || (!reconnect && (connecting.value || online.value))) return;
  socket?.close(); clearInput(); connecting.value=true;
  roomNote.value=reconnect ? "Reconnecting to the pitch…" : intent.type==="join" ? "Joining room "+intent.code+"…" : "Creating your room…";
  try {
    socket=footballSocket(message=>{
      if(message.type==="ready") socket?.send({...intent,look:captain.value});
      if(message.type==="joined") {
        if(intent.type==="join" && message.code!==intent.code) {
          leaveRoom(); roomNote.value="The server returned a different room. Try the host’s invite link again."; return;
        }
        roomCode.value=message.code; mySeat.value=message.seat; connecting.value=false;
        roomNote.value=""; showRoom.value=false; retry=0; pendingReconnect=0; rosterKey=""; lastPacket=performance.now();
        try { sessionStorage.setItem("top:football:room",message.code); } catch { /* Optional recovery. */ }
      }
      if(message.type==="error") {
        if(connecting.value) {
          if(reconnect) leaveRoom();
          else { socket?.close(); socket=null; connecting.value=false; }
        }
        roomNote.value=message.message;
      }
      if(message.type==="frame" && online.value && (!message.code || message.code===roomCode.value)) {
        if(phase.value!==message.phase) { phase.value=message.phase; clearInput(); smoothed=null; showRoom.value=false; roomNote.value=""; }
        readyEnabled.value=typeof message.countdown==="number";
        const nextCountdown=message.countdown ?? 0;
        if(!countdown.value && nextCountdown) clearInput();
        countdown.value=nextCountdown;
        remote=message.pitch; lastPacket=performance.now();
        const call=message.pitch.restart;
        if(call && !refereeCall.value) clearInput();
        refereeCall.value=call ? `${({ "kick-in":"Kick-in",corner:"Corner",clearance:"Goal clearance","free kick":"Free kick" })[call.kind]} · ${call.team===0 ? "Crimson" : "Pearl"}` : "";
        const key=JSON.stringify(message.roster);
        if(key!==rosterKey) {
          rosterKey=key; roster.value=message.roster;
          for(const p of message.roster) { arena?.customize(captainFrom(p.look),p.seat); switchedSlots.add(p.seat); }
        }
        score.value[0]=message.pitch.score[0]; score.value[1]=message.pitch.score[1];
        seconds.value=Math.ceil(message.pitch.time);
        const carrier=message.pitch.carrier;
        possession.value=carrier===mySeat.value ? "At your feet" : carrier<0 ? "Loose ball" : carrier<5 ? "Crimson possession" : "Pearl possession";
        goal.value=message.pitch.celebration>0 ? (message.pitch.lastScorer===0 ? "CRIMSON SCORES" : "PEARL SCORES") : "";
      }
    },code=>{
      socket=null; clearInput();
      const remembered=roomCode.value;
      if(remembered && code!==4001 && code!==4003 && retry<4) {
        connecting.value=true; roomNote.value="Connection lost. Rejoining…";
        pendingReconnect=window.setTimeout(()=>resumeRoom(remembered),750*++retry);
      } else {
        leaveRoom();
        roomNote.value=code===4001 ? "Your room moved to another tab." : code===4003 ? "Your TOP session ended. Sign in again to play." : "Cannot reach the online court. Check your connection or try again.";
      }
    });
  } catch { leaveRoom(); roomNote.value="Cannot open the online court."; }
}
function leaveRoom() {
  window.clearTimeout(pendingReconnect); pendingReconnect=retry=0;
  const connection=socket;
  connection?.send({type:"leave"});
  connection?.close();
  socket=null; roomCode.value=""; mySeat.value=-1; connecting.value=false; roster.value=[];
  remote=smoothed=null; phase.value="waiting"; countdown.value=0; readyEnabled.value=false; refereeCall.value="";
  clearInput(); resetMatch(false); mode.value="ready"; roomNote.value="";
  for(const slot of switchedSlots) arena?.customize(slot===4 ? captain.value : captainFrom(null),slot);
  switchedSlots=new Set();
  try { sessionStorage.removeItem("top:football:room"); } catch { /* Optional recovery. */ }
}
async function copyCode() {
  try {
    await navigator.clipboard.writeText(roomCode.value);
    roomNote.value="Code copied."; window.setTimeout(()=>{ if(roomNote.value==="Code copied.") roomNote.value=""; },1600);
  } catch { roomNote.value="Select the displayed code to copy it."; }
}
async function copyInvite() {
  const url=new URL(window.location.pathname,window.location.origin);
  url.searchParams.set("room",roomCode.value);
  try {
    await navigator.clipboard.writeText(url.href);
    roomNote.value="Invite link copied. Send it to your friend.";
  } catch { roomNote.value="Couldn’t copy the link. Share the room code shown above instead."; }
}
const score = ref<[number, number]>([0, 0]);
const seconds = ref(DURATION), practice = ref(false), possession = ref("Loose ball");
const clock = computed(() => `${Math.floor(seconds.value / 60)}:${String(seconds.value % 60).padStart(2, "0")}`);
const result = computed(() => score.value[0] === score.value[1] ? "A draw." : score.value[0] > score.value[1] ? "Crimson wins." : "Pearl wins.");
const goal = ref("");
const captain = ref(captainFrom(null)), draft = ref(captainFrom(null));
const fitting = ref(false), saveNote = ref(""), turn = ref(0);
const swatches = [{ key: "skin", title: "Skin tone", colors: skinTones }, { key: "boots", title: "Boots", colors: bootTones }, { key: "hairTone", title: "Hair color", colors: hairTones }, { key: "trim", title: "Kit trim", colors: trimTones }] as const;
const captainKey = "top:football:captain:v1";
const mirrored = ref(false);
watch(mirrored, v => { try { localStorage.setItem("top:football:right-stick", String(v)); } catch { /* Session preference still applies. */ } });
function openLocker() { draft.value = { ...captain.value }; turn.value = 0; saveNote.value = ""; fitting.value = true; }
watch(draft, v => { if (fitting.value) arena?.customize(captainFrom(v)); }, { deep: true });
function cancelLocker() { fitting.value = false; arena?.customize(captain.value); }
function saveCaptain() {
  captain.value = captainFrom(draft.value); cancelLocker();
  try { localStorage.setItem(captainKey, JSON.stringify(captain.value)); saveNote.value = "Captain saved."; }
  catch { saveNote.value = "Captain ready for this session. Browser storage is unavailable."; }
}
const selected = ref(4), skillLabel = ref(""), closeMode = ref(false), tight = ref(false);
const charge = ref(0), charging = ref(false), touchSprint = ref(false), skillsOpen = ref(false);
type Command = "pass" | "kick" | "through" | "chip" | "tackle" | "finesse";
let queued: { action: Command; expires: number } | null = null;
function queue(action: Command) { if(!officialCall.value) queued = { action, expires: performance.now() + 240 }; }
let shotStart = 0, shotPointer: number | null = null;
function startShot() { if (!charging.value) { shotStart = performance.now(); charge.value = 0; charging.value = true; } }
function finishShot() {
  if (!charging.value) return;
  input.power = Math.min(1, (performance.now() - shotStart) / 750);
  queue("kick"); charging.value = false;
}
function pressShot(e: PointerEvent) {
  if (shotPointer !== null) return;
  (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); shotPointer = e.pointerId; startShot();
}
function liftShot(e: PointerEvent) { if (e.pointerId === shotPointer) { finishShot(); shotPointer = null; } }
function cancelShot(e: PointerEvent) { if (e.pointerId === shotPointer) { charging.value = false; shotPointer = null; } }
function accessibleShot(e: MouseEvent) { if (e.detail === 0 && !charging.value && !keys.has("Space")) { input.power = .45; queue("kick"); } }
const stick = ref({ x: 0, z: 0 });
let stickId: number | null = null;

let input = emptyInput();
let match = new Match();
let arena: ReturnType<typeof createArena> | undefined;
let frame = 0, previous = 0, accumulated = 0;
const keys = new Set<string>();
const moves = new Set(["KeyA", "KeyD", "KeyW", "KeyS", "ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "ShiftLeft", "ShiftRight", "Space", "KeyE", "KeyQ"]);
for (const key of ["KeyC", "KeyR", "KeyF", "KeyG", "KeyT", "KeyX", "KeyV", "KeyZ"]) moves.add(key);

function clearInput() {
  keys.clear(); input = emptyInput(); queued = null;
  charging.value = closeMode.value = tight.value = touchSprint.value = false; shotPointer = null;
  stick.value = { x: 0, z: 0 }; stickId = null;
}
function pause() {
  if (mode.value !== "playing") return;
  mode.value = "paused"; clearInput();
  void nextTick(() => matchAction.value?.focus({ preventScroll: true }));
}
function resetMatch(isPractice: boolean) {
  practice.value = isPractice; match = new Match(isPractice); score.value = [0, 0]; seconds.value = DURATION; goal.value = ""; skillsOpen.value = false;
}
function leaveMatch() { clearInput(); resetMatch(false); mode.value = "ready"; void nextTick(() => matchAction.value?.focus({ preventScroll: true })); }
function enterPractice() { resetMatch(true); startPlay(); }
function play() { if (mode.value === "ended") resetMatch(false); startPlay(); }
function startPlay() {
  if (!arena || failed.value || mode.value === "playing") return;
  clearInput(); accumulated = 0; mode.value = "playing";
}
function keyDown(event: KeyboardEvent) {
  if(online.value && event.code==="Escape") { showRoom.value=!showRoom.value; clearInput(); return; }
  if (event.code === "Escape" && mode.value === "playing") { pause(); return; }
  if (!onField.value || countdown.value || !moves.has(event.code) || event.altKey || event.ctrlKey || event.metaKey) return;
  if (event.code === "Space" && event.target instanceof HTMLButtonElement) return;
  event.preventDefault();
  keys.add(event.code);
  if (event.repeat) return;
  if (event.code === "Space") startShot();
  if (event.code === "KeyC") closeMode.value = !closeMode.value;
  if (event.code === "KeyR") input.skill = "roll";
  if (event.code === "KeyF") input.skill = "drag";
  if (event.code === "KeyG") input.skill = "feint";
  if (event.code === "KeyE") queue("pass");
  if (event.code === "KeyT") queue("through");
  if (event.code === "KeyX") queue("chip");
  if (online.value && event.code === "KeyZ") queue("finesse");
  if (event.code === "KeyV") queue("tackle");
  if (event.code === "KeyQ") input.switchPlayer = true;
}
function keyUp(event: KeyboardEvent) { if (event.code === "Space" && keys.has("Space")) finishShot(); keys.delete(event.code); }
function moveStick(event: PointerEvent) {
  const pad = event.currentTarget as HTMLElement;
  if (event.type === "pointerdown" && stickId === null) { pad.setPointerCapture(event.pointerId); stickId = event.pointerId; }
  if (stickId !== event.pointerId) return;
  const rect = pad.getBoundingClientRect();
  const radius = Math.max(1, rect.width * .37);
  const x = (event.clientX - rect.left - rect.width / 2) / radius;
  const z = (event.clientY - rect.top - rect.height / 2) / radius;
  const magnitude = Math.hypot(x, z);
  const output = Math.min(1, Math.max(0, (magnitude - .13) / .87));
  stick.value = magnitude ? { x: x / magnitude * output, z: z / magnitude * output } : { x: 0, z: 0 };
}
function releaseStick(event: PointerEvent) {
  if (event.pointerId === stickId) { stickId = null; stick.value = { x: 0, z: 0 }; }
}

function unfocus() { if (online.value) clearInput(); else pause(); }
const visibility = () => { if (document.hidden) unfocus(); };
let lastSend=0;
function tick(now: number) {
  const dt = Math.min(.05, previous ? (now - previous) / 1000 : 1 / 60); previous = now;
  if (onField.value && !countdown.value && !officialCall.value) {
    const down = (...codes: string[]) => codes.some(code => keys.has(code));
    const horizontal = Number(down("KeyD", "ArrowRight")) - Number(down("KeyA", "ArrowLeft")) + stick.value.x;
    const vertical = Number(down("KeyS", "ArrowDown")) - Number(down("KeyW", "ArrowUp")) + stick.value.z;
    const movement=arena?.movement(horizontal,vertical);
    input.x=movement?.x ?? horizontal;
    input.z=movement?.z ?? vertical;
    input.sprint = touchSprint.value || down("ShiftLeft", "ShiftRight");
    tight.value = input.close = closeMode.value && !input.sprint;
    if (charging.value) charge.value = Math.min(1, (now - shotStart) / 750);
    if (online.value) {
      if (now-lastSend>=32) {
        lastSend=now;
        if (queued && now>queued.expires) queued=null;
        const action=queued?.action ?? input.skill;
        if(socket?.send({type:"input",x:input.x,z:input.z,sprint:input.sprint,close:input.close,power:input.power,action})) {
          if(queued) queued=null;
          input.skill=null; input.switchPlayer=false;
        }
      }
    } else {
    accumulated += dt;
    while (accumulated >= STEP) {
      if (queued && (now > queued.expires || match.celebration > 0)) queued = null;
      if (queued && !match.cooldown) {
        if(queued.action!=="finesse") input[queued.action] = true;
        queued = null;
      }
      match.step(input);
      input.skill = null;
      input.kick = input.pass = input.through = input.chip = input.tackle = input.switchPlayer = false;
      accumulated -= STEP;
    }
    if (match.score[0] !== score.value[0] || match.score[1] !== score.value[1]) score.value = [...match.score];
    seconds.value = Math.ceil(match.time);
    selected.value = match.selected; skillLabel.value = match.touch;
    possession.value = match.carrier < 0 ? "Loose ball" : match.carrier === match.selected ? "At your feet" : match.carrier < 5 ? "Crimson possession" : "Pearl possession";
    goal.value = match.celebration > 0 ? (match.lastScorer === 0 ? "CRIMSON SCORES" : "PEARL SCORES") : "";
    if (match.time <= 0) {
      mode.value = "ended"; clearInput();
      void nextTick(() => matchAction.value?.focus({ preventScroll: true }));
    }
    }
  }
  if(online.value) {
    if(remote) {
      smoothed=followFrame(smoothed,remote,dt);
      arena?.draw({...smoothed,selected:mySeat.value},dt,false,0,true);
      if(!connecting.value && lastPacket && now-lastPacket>6000 && socket) {
        const code=roomCode.value;
        socket.close(); socket=null; resumeRoom(code);
      }
    }
  } else arena?.draw(match, dt, fitting.value, turn.value * Math.PI / 180);
  frame = requestAnimationFrame(tick);
}
function contextLost(event: Event) {
  event.preventDefault();
  if(online.value || connecting.value) leaveRoom();
  failed.value = true;
  fitting.value = false;
  mode.value = "paused";
  clearInput();
  cancelAnimationFrame(frame);
}
onMounted(() => {
  if (!host.value) return;
  try { arena = createArena(host.value); }
  catch { failed.value = true; return; }
  try { if(localStorage.getItem("top:football:camera")==="tactical") cameraView.value="tactical"; } catch { /* Use Broadcast. */ }
  try { captain.value = captainFrom(JSON.parse(localStorage.getItem(captainKey) || "null")); mirrored.value = localStorage.getItem("top:football:right-stick") === "true"; } catch { /* Defaults remain playable. */ }
  arena.customize(captain.value);
  host.value.addEventListener("webglcontextlost", contextLost, true);
  window.addEventListener("keydown", keyDown);
  window.addEventListener("keyup", keyUp);
  window.addEventListener("blur", unfocus);
  document.addEventListener("visibilitychange", visibility);
  try {
    const code=normalizeRoomCode(sessionStorage.getItem("top:football:room"));
    if(code && (!invitedCode.value || invitedCode.value===code)) resumeRoom(code);
  } catch { /* Optional recovery. */ }
  frame = requestAnimationFrame(tick);
});
onBeforeUnmount(() => {
  window.clearTimeout(pendingReconnect); socket?.close();
  cancelAnimationFrame(frame); arena?.dispose();
  host.value?.removeEventListener("webglcontextlost", contextLost, true);
  window.removeEventListener("keydown", keyDown);
  window.removeEventListener("keyup", keyUp);
  window.removeEventListener("blur", unfocus);
  document.removeEventListener("visibilitychange", visibility);
});
</script>

<style scoped>
.football { min-height: 100dvh; padding: 20px clamp(14px, 5vw, 76px) 34px; background: radial-gradient(ellipse at 86% 0%, #420d18, transparent 46%), #161616; }
.room-bar, .room-intro, .match { max-width: 1340px; margin-inline: auto; }
.room-bar, .scoreboard { border: 1px solid var(--top-line); background: rgba(242,241,237,.06); backdrop-filter: blur(12px); display: flex; align-items: center; justify-content: space-between; border-radius: 14px; padding: 10px 16px; }
.room-bar a, .scoreboard button { color: var(--top-ink); font-size: .85rem; }
.room-bar span, .tag { color: #d7b596; font: 500 .69rem var(--top-mono); letter-spacing: .14em; }
.room-intro { display: flex; align-items: end; justify-content: space-between; gap: 20px; padding-block: 20px; }
.room-intro h1 { margin: 4px 0 0; line-height: .94; font-size: clamp(3.1rem, 8vw, 6.1rem); }
.room-intro > p { color: var(--top-muted); max-width: 360px; line-height: 1.6; margin: 0; font-size: .9rem; }
.match { overflow: hidden; border: 1px solid var(--top-line); border-radius: 18px; background: #211c1c; }
.scoreboard { justify-content: center; gap: clamp(9px, 3vw, 36px); border: 0; border-radius: 0; flex-wrap: wrap; }
.scoreboard strong { font: 500 .73rem var(--top-mono); display: flex; align-items: center; gap: 9px; }
.scoreboard b { font-size: 1.3rem; }
.scoreboard time { font: 500 .9rem var(--top-mono); font-variant-numeric: tabular-nums; color: #e9c6a6; }
.scoreboard button, .touch button { cursor: pointer; border-radius: 9px; border: 1px solid var(--top-line); background: #302728; padding: 9px 12px; color: var(--top-ink); }
.stage { position: relative; height: clamp(330px, 62svh, 700px); background: #19171a; }
.screen { position: absolute; inset: 0; }
.screen :deep(canvas) { width: 100%; height: 100%; display: block; }
.cover { position: absolute; inset: 0; display: grid; place-items: center; background: rgba(22,22,22,.45); padding: 14px; }
.match-card { text-align: center; background: rgba(25,22,22,.91); border: 1px solid var(--top-line); backdrop-filter: blur(10px); border-radius: 18px; padding: clamp(20px, 4vw, 40px); }
.match-card h2 { font-size: clamp(2.1rem, 6vw, 4rem); margin: 5px 0; }
.match-card p:not(.tag) { color: var(--top-muted); max-width: 38ch; }
.start { cursor: pointer; border: 0; border-radius: 999px; padding: 13px 26px; background: #f2f1ed; color: #161616; font-weight: 800; }
.goal { position: absolute; inset: 15% 0 auto; margin: 0; text-align: center; pointer-events: none; font: 700 clamp(1.8rem, 6vw, 4rem) var(--top-display); text-shadow: 0 3px 18px #000; }
.controls { display: flex; flex-wrap: wrap; gap: 8px 14px; padding: 12px 15px; margin: 0; font-size: .76rem; color: var(--top-muted); }
.camera-choice { display: inline-flex; gap: 7px; align-items: center; color: var(--top-muted); font-size: .875rem; }
#app .camera-choice select { appearance:none; min-height:44px; border:1px solid var(--top-line); border-radius:9px; padding:8px 24px 8px 9px; font-size:16px; cursor:pointer; }
.camera-choice { position:relative; }
.camera-choice::after { content:""; width:6px; height:6px; border-width:0 1.5px 1.5px 0; border-style:solid; transform:rotate(45deg); position:absolute; right:10px; top:calc(50% - 4px); pointer-events:none; }
@media (max-width:600px) {
  .camera-caption { display:none; }
  .scoreboard { column-gap:9px; }
}
kbd { color: var(--top-ink); }
.touch { display: none; }
@media (max-width: 640px) {
  .room-intro { display: block; }
  .room-intro > p { margin-top: 10px; }
  .stage { height: clamp(280px, 52svh, 520px); }
}
@media (any-pointer: coarse) {
  .controls { display: none; }
  .touch { display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 10px; }
  .stick { touch-action: none; flex: none; display: grid; place-items: center; border-radius: 50%; width: 84px; height: 84px; background: #302728; border: 1px solid var(--top-line); }
  .stick span { width: 35px; height: 35px; border-radius: 50%; background: #b38f6f; pointer-events: none; }
  .touch-actions { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 6px; }
  .touch button { min-height: 44px; touch-action: manipulation; font-size: .8rem; }
}
.locker, .guide { padding: 16px; }
.locker { display: grid; grid-template-columns: repeat(auto-fit,minmax(150px,1fr)); align-items: end; gap: 16px; }
.locker h2 { margin: 4px 0; }
.locker label { display: grid; gap: 7px; }
.locker input, .locker select { width: 100%; box-sizing: border-box; padding: 10px; border: 1px solid var(--top-line); border-radius: 8px; }
.locker fieldset { border: 0; padding: 0; margin: 0; }
.locker .swatch { width: 44px; height: 44px; background: radial-gradient(circle,var(--swatch) 47%,transparent 50%); border: 1px solid transparent; border-radius: 50%; }
.locker .swatch[aria-pressed=true] { border-color: #f2f1ed; }
.locker-link { background: transparent; color: var(--top-ink); border: 0; text-decoration: underline; padding: 12px; cursor: pointer; }
.match-hud { position: absolute; left: 10px; bottom: 10px; display: grid; gap: 4px; background: #171313dd; padding: 8px 12px; border-radius: 9px; font-size: .78rem; pointer-events: none; }
.match-hud span { color: #dcc5af; }
.official-call { position:absolute; top:12px; left:50%; transform:translateX(-50%); display:grid; gap:3px; text-align:center; padding:9px 15px; border:1px solid #f3cd8270; border-radius:10px; background:#211719f5; color:#fff0ce; z-index:2; white-space:nowrap; pointer-events:none; }
.official-call small { color:#e2c8a7; font-size:.7rem; }
.match-hud progress { accent-color: #d2ad82; height: 7px; width: 100px; }
.guide summary { cursor: pointer; }
.room-actions { display: flex; justify-content: center; flex-wrap: wrap; }
.practice-tag { color: #e9c6a6; font: 500 .85rem var(--top-mono); }
.locker :is(input, select) { font-size: 16px; }
.fitting .stage { height: clamp(215px, 38svh, 420px); }
.match-hud { max-width: calc(100% - 20px); overflow-wrap: anywhere; }
.online-entry { max-width: 1340px; margin: 0 auto 18px; padding: clamp(16px,3vw,28px); border: 1px solid var(--top-line); border-radius: 16px; background: linear-gradient(120deg,#3e2226,#211d1d); display: flex; align-items: center; justify-content: space-between; gap: 14px 24px; flex-wrap: wrap; }
.online-entry h2 { font-size: clamp(2.2rem,5vw,3.5rem); margin: 4px 0; line-height: 1; }
.online-entry p:not(.tag) { margin: 6px 0; color: var(--top-muted); }
.entry-actions { display:flex; align-items:end; gap:12px; flex-wrap:wrap; }
.entry-actions label { display:block; color:var(--top-muted); font-size:.875rem; margin:0 0 6px; }
.entry-actions input { width: 9ch; min-height: 44px; box-sizing: border-box; margin-right:6px; border:1px solid var(--top-line); border-radius:9px; color:var(--top-ink); background:#211d1d; font: 500 1rem var(--top-mono); text-transform:uppercase; padding:7px; }
.room-button { min-height:44px; border:1px solid var(--top-line); border-radius:9px; padding:8px 12px; cursor:pointer; background:#302728; color:var(--top-ink); font-weight:700; }
.room-button:disabled,.start:disabled { opacity:.52; cursor:not-allowed; }
.room-panel { padding:10px 14px; background:#211b1d; border-top:1px solid var(--top-line); }
.room-panel-top,.room-panel-top>div { display:flex; align-items:center; flex-wrap:wrap; gap:8px; }
.room-panel-top { justify-content:space-between; }
.room-panel summary { color:var(--top-muted); cursor:pointer; font-size:.9rem; }
.room-panel .room-button[aria-pressed=true] { border-color:#d8ae86; color:#f4d2af; }
.kickoff-overlay { position:absolute; inset:0; display:grid; place-content:center; justify-items:center; gap:4px; color:#f2f1ed; background:#1b12164d; pointer-events:none; }
.kickoff-overlay strong { font:700 clamp(5rem,18vw,9rem)/.9 var(--top-display); text-shadow:0 3px 22px #000; }
.kickoff-overlay span { font:500 .9rem var(--top-mono); letter-spacing:.18em; }
.touch.kickoff-locked { opacity:.45; }
.room-panel .code { color:#f4d2af; letter-spacing:.17em; font-family:var(--top-mono); user-select:all; }
.room-count,.room-note,.roster { color:var(--top-muted); font-size:.875rem; }
.room-note { margin:8px 0; }
.roster { display:flex; flex-wrap:wrap; gap:6px 18px; max-height:100px; overflow:auto; padding:0; list-style:none; }
.room-active .room-panel { max-height:36svh; overflow:auto; flex-shrink:0; }
@media (max-height:520px) and (any-pointer:coarse) {
  .live .touch { position:absolute; bottom:max(10px,env(safe-area-inset-bottom)); left:0; right:0; pointer-events:none; }
  .live .touch > * { pointer-events:auto; }
  .live .stage .match-hud { bottom:auto; top:8px; }
  .live .touch button { background:#241d1bea; }
}
@media (any-pointer: coarse) {
  .football:has(.live) { position: fixed; inset: 0; z-index: 100; padding: 0; min-height: 0; }
  .football:has(.live) :is(.room-intro,.room-bar) { display: none; }
  .match.live { box-sizing: border-box; height: 100%; display: flex; flex-direction: column; border-radius: 0; padding: env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left); }
  .live .stage { flex: 1; min-height: 0; height: auto; }
  .touch { user-select: none; -webkit-user-select: none; }
  .touch.mirrored { flex-direction: row-reverse; }
  .touch-actions { grid-template-columns: repeat(3,minmax(0,1fr)); }
.touch button { touch-action: none; padding-inline: 4px; min-width: 0; font-weight: 700; }
  .touch-actions { flex: 0 1 245px; }
  .touch .shoot { background: #eed5bc; color: #29161a; }
  .stick { width: clamp(75px, 25vw, 118px); height: clamp(75px, 25vw, 118px); }
  .touch button[aria-pressed=true] { outline: 2px solid #e6c6a2; }
  .fitting .stage { height: clamp(210px, 35svh, 360px); }
  .match.room-active:not(.live) .stage { height: clamp(175px,35svh,430px); }
}
</style>
