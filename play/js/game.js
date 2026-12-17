'use strict';
/* =====================================================================
   CAMPUS CLASH: UNIVERSITY SHOWDOWN
   Core: constants, utils, settings, input, audio, music
   ===================================================================== */
const W = 1280, H = 720, GROUND = 640, WALL_L = 70, WALL_R = 1210, GRAV = 0.9;
const $ = s => document.querySelector(s);
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const lerp = (a, b, t) => a + (b - a) * t;
const rnd = (a, b) => a + Math.random() * (b - a);
const rint = (a, b) => Math.floor(rnd(a, b + 1));
const pick = a => a[Math.floor(Math.random() * a.length)];
const overlap = (a, b) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
const mkCanvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
const store = {
  get(k, d) { try { const v = localStorage.getItem('cc_' + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem('cc_' + k, JSON.stringify(v)); } catch (e) { } }
};

/* ---------------- Settings ---------------- */
const DEFAULT_KEYS = {
  p1: { left: 'KeyA', right: 'KeyD', up: 'KeyW', block: 'KeyS', light: 'KeyF', heavy: 'KeyG', sp1: 'KeyH', sp2: 'KeyT', sp3: 'KeyQ', ult: 'KeyR' },
  p2: { left: 'ArrowLeft', right: 'ArrowRight', up: 'ArrowUp', block: 'ArrowDown', light: 'KeyJ', heavy: 'KeyK', sp1: 'KeyL', sp2: 'KeyI', sp3: 'KeyU', ult: 'KeyO' }
};
const ACTIONS = ['left', 'right', 'up', 'block', 'light', 'heavy', 'sp1', 'sp2', 'sp3', 'ult'];
const ACTION_LABEL = { left: 'Move Left', right: 'Move Right', up: 'Jump', block: 'Block', light: 'Light Attack', heavy: 'Heavy Attack', sp1: 'Special 1', sp2: 'Special 2', sp3: 'Special 3', ult: 'Ultimate' };
const DEF_SET = { music: 0.5, sfx: 0.8, mute: false, voice: true, diff: 'normal', shake: true, rumble: true, crt: false, turbo: false, turboUnlocked: false, names: {}, keys: null };
const S = Object.assign({}, DEF_SET, store.get('settings', {}));
let KEYS_MIGRATED = false;
if (!S.keys || !S.keys.p1 || !S.keys.p2 || !S.keys.p1.sp1 || !S.keys.p2.sp3) { KEYS_MIGRATED = !!(S.keys && S.keys.p1); S.keys = JSON.parse(JSON.stringify(DEFAULT_KEYS)); }
if (!S.names) S.names = {};
const saveS = () => store.set('settings', S);
function keyName(code) {
  if (!code) return '-';
  const m = { ArrowLeft: 'LEFT', ArrowRight: 'RIGHT', ArrowUp: 'UP', ArrowDown: 'DOWN', Space: 'SPACE', ShiftLeft: 'L-SHIFT', ShiftRight: 'R-SHIFT', ControlLeft: 'L-CTRL', ControlRight: 'R-CTRL', Enter: 'ENTER', Semicolon: ';', Comma: ',', Period: '.', Slash: '/', Quote: "'", BracketLeft: '[', BracketRight: ']', Backslash: '\\', Minus: '-', Equal: '=' };
  if (m[code]) return m[code];
  return code.replace(/^Key/, '').replace(/^Digit/, '').replace(/^Numpad/, 'NUM');
}

/* ---------------- Input ---------------- */
let TICK = 0;
class Ctrl {
  constructor() { this.clear(); }
  clear() { this.held = {}; this.pt = {}; this.lastTap = { left: -99, right: -99 }; this.dashDir = 0; this.dashT = -99; this.blockT = -99; }
  press(a) {
    if (a === 'left' || a === 'right') {
      if (TICK - this.lastTap[a] <= 12 && TICK - this.lastTap[a] > 0) { this.dashDir = a === 'left' ? -1 : 1; this.dashT = TICK; this.lastTap[a] = -99; }
      else this.lastTap[a] = TICK;
    }
    if (a === 'block') this.blockT = TICK;
    this.pt[a] = TICK;
  }
  take(a, w = 7) { const t = this.pt[a]; if (t != null && TICK - t <= w) { this.pt[a] = null; return true; } return false; }
  takeDash() { if (this.dashDir && TICK - this.dashT <= 4) { const d = this.dashDir; this.dashDir = 0; return d; } return 0; }
  isHeld(a) { return !!this.held[a]; }
}
const CT = [new Ctrl(), new Ctrl()];
let cpuSlot = -1;
function mapKey(code) {
  const out = [];
  for (const p of [0, 1]) { const km = S.keys[p ? 'p2' : 'p1']; for (const a of ACTIONS) if (km[a] === code) out.push([p, a]); }
  return out;
}

/* ---------------- Audio ---------------- */
const AU = {
  ctx: null,
  init() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    try {
      const C = window.AudioContext || window.webkitAudioContext; if (!C) return;
      const c = this.ctx = new C();
      this.master = c.createGain(); this.comp = c.createDynamicsCompressor();
      this.master.connect(this.comp); this.comp.connect(c.destination);
      this.mus = c.createGain(); this.sfx = c.createGain();
      this.mus.connect(this.master); this.sfx.connect(this.master);
      const nb = this.nb = c.createBuffer(1, c.sampleRate, c.sampleRate); const d = nb.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      this.apply();
      if (MUS.want) MUS.play(MUS.want, true);
    } catch (e) { console.warn('audio unavailable', e); }
  },
  hush(v) { if (!this.ctx || !this.mus) return; this.dipV = this.dipV == null ? 1 : this.dipV; this.dipV += (v - this.dipV) * 0.1; if (Math.abs(v - this.dipV) < 0.003) this.dipV = v; this.mus.gain.value = S.music * 0.45 * this.dipV; },
  apply() { if (!this.ctx) return; this.master.gain.value = S.mute ? 0 : 1; this.mus.gain.value = S.music * 0.45; this.sfx.gain.value = S.sfx * 0.7; },
  tone(f, d, type = 'square', v = 0.2, slide = 0, at = 0, dest = null) {
    const c = this.ctx; if (!c) return;
    const t = at || c.currentTime;
    const o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.setValueAtTime(f, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(20, f + slide), t + d);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(v, t + 0.006); g.gain.exponentialRampToValueAtTime(0.0001, t + d);
    o.connect(g); g.connect(dest || this.sfx); o.start(t); o.stop(t + d + 0.03);
  },
  noise(d, v = 0.3, ft = 'lowpass', f0 = 1000, f1 = 0, at = 0, dest = null, q = 1) {
    const c = this.ctx; if (!c) return;
    const t = at || c.currentTime;
    const s = c.createBufferSource(); s.buffer = this.nb;
    const f = c.createBiquadFilter(); f.type = ft; f.frequency.setValueAtTime(f0, t); f.Q.value = q;
    if (f1) f.frequency.exponentialRampToValueAtTime(f1, t + d);
    const g = c.createGain(); g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(0.0001, t + d);
    s.connect(f); f.connect(g); g.connect(dest || this.sfx);
    s.start(t, Math.random() * 0.5); s.stop(t + d + 0.03);
  },
  say() { /* voice announcer removed: visual text + non-verbal SFX only */ }
};
const SFX = {
  hover() { AU.tone(880, 0.04, 'square', 0.05); },
  click() { AU.tone(660, 0.05, 'square', 0.1); AU.tone(990, 0.08, 'square', 0.08, 0, AU.ctx && AU.ctx.currentTime + 0.05); },
  select() { const t = AU.ctx && AU.ctx.currentTime; if (!t) return;[523, 659, 784, 1046].forEach((f, i) => AU.tone(f, 0.12, 'square', 0.1, 0, t + i * 0.05)); },
  back() { AU.tone(500, 0.08, 'square', 0.08, -250); },
  ready() { const t = AU.ctx && AU.ctx.currentTime; if (!t) return; AU.tone(392, 0.1, 'square', 0.12, 0, t); AU.tone(587, 0.1, 'square', 0.12, 0, t + 0.07); AU.tone(784, 0.25, 'square', 0.12, 0, t + 0.14); AU.noise(0.3, 0.15, 'highpass', 3000); },
  deny() { AU.tone(140, 0.12, 'square', 0.08, -40); },
  jump() { AU.tone(260, 0.12, 'square', 0.07, 320); },
  jump2() { AU.tone(400, 0.14, 'square', 0.07, 600); },
  land() { AU.noise(0.06, 0.12, 'lowpass', 500); },
  whoosh() { AU.noise(0.14, 0.18, 'bandpass', 900, 3500, 0, null, 2); },
  punch() { AU.noise(0.07, 0.4, 'lowpass', 2200, 400); AU.tone(160, 0.08, 'sine', 0.5, -90); },
  heavy() { AU.noise(0.18, 0.6, 'lowpass', 1200, 120); AU.tone(110, 0.22, 'sine', 0.8, -70); AU.tone(70, 0.3, 'triangle', 0.4, -30); },
  block() { AU.tone(1300, 0.05, 'square', 0.1, -300); AU.noise(0.05, 0.2, 'highpass', 3000); },
  parry() { AU.tone(1568, 0.3, 'triangle', 0.22); AU.tone(2349, 0.35, 'sine', 0.15); AU.noise(0.1, 0.2, 'highpass', 5000); },
  brk() { AU.tone(400, 0.4, 'sawtooth', 0.2, -340); AU.noise(0.3, 0.4, 'lowpass', 2000, 200); },
  zap() { for (let i = 0; i < 5; i++) AU.tone(rnd(600, 2200), 0.04, 'square', 0.06, rnd(-400, 400), AU.ctx && AU.ctx.currentTime + i * 0.025); },
  special() { AU.tone(300, 0.22, 'sawtooth', 0.12, 900); AU.noise(0.2, 0.12, 'bandpass', 1500, 4000); },
  fire() { AU.noise(0.35, 0.35, 'lowpass', 1600, 250); AU.tone(90, 0.3, 'sawtooth', 0.1, -40); },
  boom() { AU.noise(0.7, 0.7, 'lowpass', 1800, 60); AU.tone(70, 0.6, 'sine', 0.9, -45); },
  teleport() { AU.tone(1200, 0.18, 'sine', 0.12, -900); AU.tone(300, 0.18, 'square', 0.06, 1200); },
  portal() { AU.tone(200, 0.5, 'sawtooth', 0.12, 500); AU.tone(203, 0.5, 'sawtooth', 0.12, 520); },
  thud() { AU.noise(0.2, 0.5, 'lowpass', 600, 80); AU.tone(60, 0.2, 'sine', 0.6, -20); },
  slurp() { for (let i = 0; i < 4; i++) AU.noise(0.08, 0.15, 'bandpass', 700 + i * 200, 0, AU.ctx && AU.ctx.currentTime + i * 0.09, null, 4); },
  guard() { AU.tone(220, 0.4, 'square', 0.12, 220); AU.tone(330, 0.4, 'square', 0.08, 330); },
  pickup() { const t = AU.ctx && AU.ctx.currentTime; if (!t) return; AU.tone(988, 0.08, 'square', 0.1, 0, t); AU.tone(1319, 0.2, 'square', 0.1, 0, t + 0.07); },
  ultStart() { AU.tone(150, 0.9, 'sawtooth', 0.18, 1400); AU.tone(151, 0.9, 'square', 0.1, 1100); AU.noise(0.9, 0.25, 'bandpass', 400, 6000, 0, null, 3); },
  beam() { AU.noise(1.0, 0.4, 'bandpass', 700, 300, 0, null, 1); AU.tone(80, 1.0, 'sawtooth', 0.25, 20); },
  quake() { AU.noise(1.4, 0.8, 'lowpass', 300, 40); AU.tone(40, 1.2, 'sine', 0.9, -10); },
  heartbeat() { AU.tone(55, 0.12, 'sine', 0.5); AU.tone(50, 0.14, 'sine', 0.4, 0, AU.ctx && AU.ctx.currentTime + 0.18); },
  round() { const t = AU.ctx && AU.ctx.currentTime; if (!t) return; AU.tone(523, 0.5, 'square', 0.12, 0, t); AU.tone(659, 0.5, 'square', 0.1, 0, t); AU.tone(784, 0.5, 'square', 0.08, 0, t); },
  fight() { AU.noise(0.4, 0.4, 'highpass', 2000, 0); AU.tone(196, 0.5, 'sawtooth', 0.2, 0); AU.tone(392, 0.5, 'square', 0.15, 0); },
  ko() { AU.tone(880, 1.0, 'square', 0.2, -780); SFX.boom(); },
  victory() { const t = AU.ctx && AU.ctx.currentTime; if (!t) return;[523, 523, 523, 659, 784, 659, 784, 1046].forEach((f, i) => AU.tone(f, i === 7 ? 0.6 : 0.13, 'square', 0.12, 0, t + i * 0.12)); },
  defeat() { const t = AU.ctx && AU.ctx.currentTime; if (!t) return;[392, 370, 349, 330].forEach((f, i) => AU.tone(f, 0.35, 'triangle', 0.15, 0, t + i * 0.3)); },
  tick() { AU.tone(1500, 0.03, 'square', 0.05); },
  coin() { AU.tone(1800, 0.05, 'square', 0.08); },
  step() { AU.noise(0.035, 0.05, 'lowpass', 700); },
  grab() { AU.noise(0.1, 0.3, 'lowpass', 900); AU.tone(300, 0.12, 'square', 0.1, -150); },
  /* Mentors update: digital / electric sounds only (no voices) */
  digi() { const t = AU.ctx && AU.ctx.currentTime; if (!t) return;[880, 1175, 1568].forEach((f, i) => AU.tone(f, 0.05, 'square', 0.06, 0, t + i * 0.035)); },
  chargeUp() { AU.tone(180, 0.55, 'sawtooth', 0.09, 1500); AU.noise(0.5, 0.1, 'bandpass', 1500, 5000, 0, null, 3); },
  lockOn() { const t = AU.ctx && AU.ctx.currentTime; if (!t) return; AU.tone(1046, 0.06, 'square', 0.08, 0, t); AU.tone(1046, 0.06, 'square', 0.08, 0, t + 0.09); AU.tone(1568, 0.16, 'square', 0.08, 0, t + 0.18); },
  shieldUp() { AU.tone(660, 0.3, 'triangle', 0.14, 440); AU.tone(990, 0.3, 'sine', 0.1, 330); AU.noise(0.12, 0.1, 'highpass', 4000); },
  force() { AU.noise(0.22, 0.4, 'lowpass', 1400, 200); AU.tone(130, 0.22, 'sine', 0.5, 120); },
  chime() { const t = AU.ctx && AU.ctx.currentTime; if (!t) return; [1319, 1760, 2349].forEach((f, i) => AU.tone(f, 0.16, 'sine', 0.07, 0, t + i * 0.05)); },
  flame() { AU.noise(0.38, 0.4, 'bandpass', 800, 2600, 0, null, 2); AU.tone(150, 0.3, 'sawtooth', 0.12, 220); },
  verdict() { const t = AU.ctx && AU.ctx.currentTime; if (!t) return; AU.tone(60, 0.55, 'sine', 0.3, 38, t); AU.tone(1568, 0.3, 'sine', 0.06, 784, t); AU.noise(0.4, 0.3, 'bandpass', 1800, 5200, 0, null, 2); },
  psy() { AU.tone(330, 0.22, 'sine', 0.09, 660); AU.noise(0.2, 0.18, 'bandpass', 2400, 4200, 0, null, 2); },
  release() { AU.noise(0.7, 0.5, 'bandpass', 3000, 300, 0, null, 1); AU.tone(90, 0.7, 'sawtooth', 0.22, 360); AU.tone(55, 0.5, 'sine', 0.6, -20); },
};

/* ---------------- Music: procedural chiptune sequencer ---------------- */
const NOTE = m => 440 * Math.pow(2, (m - 69) / 12);
const SCALES = { minor: [0, 2, 3, 5, 7, 8, 10], dorian: [0, 2, 3, 5, 7, 9, 10], major: [0, 2, 4, 5, 7, 9, 11], phryg: [0, 1, 3, 5, 7, 8, 10], harm: [0, 2, 3, 5, 7, 8, 11], mixo: [0, 2, 4, 5, 7, 9, 10] };
const SONGS = {
  menu: { bpm: 100, root: 57, sc: 'dorian', prog: [0, 3, 5, 4], bass: 'x..x..x.x..x..x.', kick: 'x.......x.......', snare: '....x.......x...', hat: '..x...x...x...x.', arp: 'x.x.x.x.x.x.x.x.', seed: 7, wave: 'square', dens: 0.45 },
  select: { bpm: 126, root: 60, sc: 'mixo', prog: [0, 4, 5, 3], bass: 'x.x.x.x.x.x.x.x.', kick: 'x...x...x...x...', snare: '....x.......x..x', hat: 'xxxxxxxxxxxxxxxx', arp: 'x.xxx.xxx.xxx.xx', seed: 21, wave: 'square', dens: 0.55 },
  b0: { bpm: 140, root: 55, sc: 'minor', prog: [0, 5, 2, 6], bass: 'x.xx..x.x.xx..x.', kick: 'x...x...x...x...', snare: '....x.......x...', hat: '.x.x.x.x.x.x.x.x', arp: 'x.x.x.x.x.x.x.x.', seed: 3, wave: 'square', dens: 0.6 },
  b1: { bpm: 146, root: 52, sc: 'phryg', prog: [0, 1, 0, 6], bass: 'xxx.xxx.xxx.x.x.', kick: 'x...x...x...x...', snare: '....x.......x...', hat: 'x.xxx.xxx.xxx.xx', arp: 'xxxxxxxxxxxxxxxx', seed: 11, wave: 'sawtooth', dens: 0.5 },
  b2: { bpm: 128, root: 50, sc: 'harm', prog: [0, 3, 4, 4], bass: 'x..x..x...x..x..', kick: 'x..x..x...x.....', snare: '....x.......x...', hat: '..x...x...x...x.', arp: 'x.x.x.x.x.x.x.x.', seed: 5, wave: 'triangle', dens: 0.55 },
  b3: { bpm: 136, root: 58, sc: 'dorian', prog: [0, 6, 5, 4], bass: 'x.x...x.x.x...x.', kick: 'x...x...x...x...', snare: '....x.......x...', hat: '.xx..xx..xx..xx.', arp: 'x..x..x.x..x..x.', seed: 17, wave: 'square', dens: 0.6 },
  final: { bpm: 160, root: 52, sc: 'harm', prog: [0, 5, 3, 4], bass: 'xxxxxxxxxxxxxxxx', kick: 'x.x.x.x.x.x.x.x.', snare: '....x.......x.xx', hat: 'xxxxxxxxxxxxxxxx', arp: 'xxxxxxxxxxxxxxxx', seed: 31, wave: 'sawtooth', dens: 0.7 },
  results: { bpm: 112, root: 60, sc: 'major', prog: [0, 3, 4, 0], bass: 'x...x.x.x...x.x.', kick: 'x.......x.......', snare: '....x.......x...', hat: 'x.x.x.x.x.x.x.x.', arp: 'x.x.x.x.x.x.x.x.', seed: 9, wave: 'square', dens: 0.5 }
};
function seeded(s) { return () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; }; }
for (const k in SONGS) {
  const s = SONGS[k], r = seeded(s.seed * 977 + 13), mel = new Array(64).fill(null);
  let d = 4;
  for (let i = 0; i < 64; i++) {
    const strong = i % 4 === 0;
    if (r() < (strong ? s.dens + 0.25 : s.dens - 0.2)) {
      d = clamp(d + Math.round((r() - 0.5) * 4), 0, 9);
      let len = 1; while (len < 4 && r() < 0.45) len++;
      mel[i] = { d, len };
    }
  }
  s.mel = mel;
}
const MUS = {
  cur: null, want: null, timer: null,
  play(name, force) {
    this.want = name;
    if (typeof SCORE !== 'undefined' && SCORE.name) SCORE.stop(0.5);   // game music takes over from the story score
    if (this.cur === name && !force) return;
    this.stop(); this.cur = name; this.want = name;
    if (!AU.ctx || !SONGS[name]) return;
    this.song = SONGS[name]; this.step = 0; this.next = AU.ctx.currentTime + 0.06;
    this.timer = setInterval(() => this.tick(), 25);
  },
  stop() { clearInterval(this.timer); this.timer = null; this.cur = null; },
  tick() {
    const c = AU.ctx; if (!c) return; const s = this.song; const spb = 60 / s.bpm / 4;
    while (this.next < c.currentTime + 0.12) { this.playStep(this.step, this.next, spb); this.step++; this.next += spb; }
  },
  playStep(step, t, spb) {
    const s = this.song, pos = step % 16, bar = Math.floor(step / 16), deg = s.prog[bar % s.prog.length], sc = SCALES[s.sc];
    const dm = (d, oct = 0) => s.root + sc[((d % 7) + 7) % 7] + 12 * (Math.floor(d / 7) + oct);
    const M = AU.mus;
    if (s.kick[pos] === 'x') AU.tone(150, 0.16, 'sine', 0.55, -110, t, M);
    if (s.snare[pos] === 'x') { AU.noise(0.12, 0.22, 'highpass', 1400, 0, t, M); AU.tone(220, 0.06, 'triangle', 0.15, -80, t, M); }
    if (s.hat[pos] === 'x') AU.noise(0.03, 0.06, 'highpass', 7000, 0, t, M);
    if (s.bass[pos] === 'x') AU.tone(NOTE(dm(deg, -1)), spb * 1.7, 'triangle', 0.32, 0, t, M);
    if (s.arp[pos] === 'x') { const ch = [0, 2, 4, 7][(pos >> 1) % 4]; AU.tone(NOTE(dm(deg + ch, 1)), spb * 0.8, 'square', 0.035, 0, t, M); }
    const m = s.mel[step % 64];
    if (m && bar % 8 < 6) AU.tone(NOTE(dm(m.d + deg % 2, 1)), m.len * spb * 0.95, s.wave, s.wave === 'sawtooth' ? 0.045 : 0.07, 0, t, M);
  }
};

/* ---------------- Gamepad: PS5 DualSense — D-pad OR left analog stick ----------------
   Each controller joins as the next free player on its first button press (P1, then P2).
   CREATE (share) button = switch this controller to the other player's side.
   FIGHT : D-pad <-/-> move (double-tap = dash / run) · Up jump · Down block (hold)
           SQUARE light · TRIANGLE heavy · CROSS special 1 · CIRCLE special 2 · R1 special 3
           R2 or L2 ultimate · L1 block · OPTIONS or touchpad = pause
   MENUS : D-pad navigate (hold to repeat) · CROSS confirm · CIRCLE back · OPTIONS = pause / close */
const PAD = {
  // W3C "standard" mapping (Chrome / Edge / Safari, USB or Bluetooth)
  STD: { 0: 'cross', 1: 'circle', 2: 'square', 3: 'triangle', 4: 'l1', 5: 'r1', 6: 'l2', 7: 'r2', 8: 'create', 9: 'options', 12: 'du', 13: 'dd', 14: 'dl', 15: 'dr', 16: 'ps', 17: 'pad' },
  // raw HID DualSense layout (e.g. Firefox on Windows): face buttons shuffled, d-pad comes as a hat-switch axis
  RAW: { 0: 'square', 1: 'cross', 2: 'circle', 3: 'triangle', 4: 'l1', 5: 'r1', 6: 'l2', 7: 'r2', 8: 'create', 9: 'options', 12: 'ps', 13: 'pad' },
  FIGHT: { square: 'light', triangle: 'heavy', cross: 'sp1', circle: 'sp2', r1: 'sp3', r2: 'ult', l2: 'ult', l1: 'block', du: 'up', dd: 'block', dl: 'left', dr: 'right' },
  MENU: { cross: 'light', circle: 'heavy', du: 'up', dd: 'block', dl: 'left', dr: 'right' },
  GLYPH: { cross: '✕', circle: '○', square: '□', triangle: '△', l1: 'L1', r1: 'R1', l2: 'L2', r2: 'R2', du: 'UP', dd: 'DOWN', dl: 'LEFT', dr: 'RIGHT', options: 'OPTIONS', create: 'CREATE', pad: 'TOUCHPAD' },
  slots: {},      // gamepad.index -> player slot (0/1), or -1 = ignored duplicate (Steam / DS4Windows virtual pad)
  prevBtn: {},    // gamepad.index -> Set of buttons held last frame
  prevAct: {},    // gamepad.index -> Set of actions held last frame (in the current context)
  ctx: {},        // gamepad.index -> 'fight' | 'menu'
  rep: {},        // gamepad.index -> menu auto-repeat counters
  dbg: null,
  /* F9 = controller diagnostics: shows every gamepad the browser reports and which buttons it sees pressed */
  debug() {
    if (this.dbg) { this.dbg.remove(); this.dbg = null; return; }
    const d = this.dbg = document.createElement('div');
    d.style.cssText = 'position:absolute;left:10px;top:10px;z-index:99;background:rgba(0,0,0,.85);color:#7dff9b;font:16px monospace;padding:10px 14px;border:2px solid #7dff9b;white-space:pre;pointer-events:none;max-width:1000px';
    $('#stage').appendChild(d);
  },
  debugText() {
    const L = ['CONTROLLER DIAGNOSTICS (F9 to close)', 'window focus: ' + document.hasFocus()];
    let pads = []; try { pads = navigator.getGamepads ? [...navigator.getGamepads()].filter(Boolean) : []; } catch (e) { L.push('getGamepads error: ' + e.message); }
    if (!pads.length) L.push('', 'NO CONTROLLER REPORTED BY THE BROWSER.', '- press any button on the controller (game window must be in front)', '- close Steam / DS4Windows / other controller apps', '- unplug and replug the controller');
    for (const g of pads) {
      const down = g.buttons.map((b, k) => (b.pressed || b.value > 0.5) ? k : null).filter(k => k !== null);
      const sl = this.slots[g.index];
      L.push('', '#' + g.index + ' ' + g.id, '   mapping: ' + (g.mapping || 'raw') + ' | buttons: ' + g.buttons.length + ' | axes: ' + g.axes.length,
        '   pressed: [' + down.join(',') + ']  player slot: ' + (sl == null ? 'not joined yet' : sl < 0 ? 'ignored duplicate' : 'P' + (sl + 1)));
    }
    return L.join(String.fromCharCode(10));
  },
  init() {
    addEventListener('keydown', e => { if (e.code === 'F9') this.debug(); });
    addEventListener('gamepadconnected', e => { if (UI.ready) UI.toast('CONTROLLER CONNECTED', 'PRESS ANY BUTTON TO JOIN'); });
    addEventListener('gamepaddisconnected', e => {
      const i = e.gamepad.index, sl = this.slots[i];
      if (sl >= 0) { CT[sl].clear(); if (UI.ready) UI.toast('PLAYER ' + (sl + 1), 'CONTROLLER DISCONNECTED'); if (G.screen === 'fight' && G.B && !G.B.paused) G.pause(); }
      delete this.slots[i]; delete this.prevBtn[i]; delete this.prevAct[i]; delete this.ctx[i]; delete this.rep[i];
    });
  },
  // headsets, mice, keyboards etc. also show up as "gamepads" in the browser: keep only real game controllers
  isPad(g) { return g.mapping === 'standard' || this.isSony(g) || g.buttons.length >= 10; },
  list() { let l = []; try { l = navigator.getGamepads ? [...navigator.getGamepads()].filter(g => g && g.connected !== false && this.isPad(g)) : []; } catch (e) { } if (TOUCH.on) l.push(TOUCH.gp); return l; },
  count() { return Object.values(this.slots).filter(v => v >= 0).length; },
  slotOf(gp) { return this.slots[gp.index]; },
  isSony(gp) { return /054c|dualsense|dualshock|wireless controller|playstation/i.test(gp.id); },
  read(gp) {
    const raw = gp.mapping !== 'standard' && this.isSony(gp), map = raw ? this.RAW : this.STD, cur = new Set();
    for (const b in map) { const B = gp.buttons[b]; if (B && (B.pressed || B.value > 0.5)) cur.add(map[b]); }
    if (raw && gp.axes.length > 9) {   // hat switch: -1 up … 1 up-left (step 2/7), ~1.29 = released
      const v = gp.axes[9];
      if (v >= -1.05 && v <= 1.05) {
        const d = Math.round((v + 1) * 3.5) % 8;
        if (d === 7 || d <= 1) cur.add('du'); if (d >= 1 && d <= 3) cur.add('dr'); if (d >= 3 && d <= 5) cur.add('dd'); if (d >= 5 && d <= 7) cur.add('dl');
      }
    }
    // left analog stick acts exactly like the D-pad (digital, with dead-zone + hysteresis so it never flickers)
    const st = this.stickSt[gp.index] || (this.stickSt[gp.index] = { l: false, r: false, u: false, d: false });
    const ax = gp.axes[0] || 0, ay = gp.axes[1] || 0, ON = 0.5, OFF = 0.3;
    st.l = ax < (st.l ? -OFF : -ON); st.r = ax > (st.r ? OFF : ON);
    st.u = ay < (st.u ? -OFF : -0.6); st.d = ay > (st.d ? OFF : ON);
    if (st.l && !st.r) cur.add('dl'); if (st.r && !st.l) cur.add('dr');
    if (st.u && !st.d) cur.add('du'); if (st.d && !st.u) cur.add('dd');
    return cur;   // D-pad buttons + left analog stick both drive movement
  },
  stickSt: {},
  menuCtx() { return G.screen !== 'fight' || !G.B || G.B.paused || UI.stack.length > 0; },
  freeSlot() { const used = new Set(Object.values(this.slots)); return used.has(0) ? (used.has(1) ? -1 : 1) : 0; },
  join(pads) {   // pads: unassigned controllers that pressed something this frame
    if (!pads.length) return;
    pads.sort((a, b) => (this.isSony(b.gp) ? 1 : 0) - (this.isSony(a.gp) ? 1 : 0));
    const taken = [];
    for (const p of pads) {
      // one physical controller exposed twice (Steam Input / DS4Windows) presses the same buttons on the same frame -> ignore the copy
      if (taken.some(t => t.size === p.cur.size && [...t].every(x => p.cur.has(x)))) { this.slots[p.gp.index] = -1; continue; }
      const sl = this.freeSlot(); if (sl < 0) return;
      this.slots[p.gp.index] = sl; taken.push(p.cur);
      CT[sl].clear(); UI.toast('PLAYER ' + (sl + 1), 'PS5 CONTROLLER READY'); this.rumble(sl, 0.4, 0.4, 120);
      SEL.footer && G.screen === 'select' && SEL.footer();
      if (G.screen === 'load' && UI.ready) G.toMenu();
    }
  },
  swap(gp) {   // CREATE button: move this controller to the other side
    const me = this.slots[gp.index], other = 1 - me;
    const o = Object.keys(this.slots).find(k => this.slots[k] === other);
    if (o != null) this.slots[o] = me;
    this.slots[gp.index] = other; CT.forEach(c => c.clear());
    UI.toast('CONTROLLER SWAPPED', o != null ? 'P1 <-> P2' : 'NOW PLAYER ' + (other + 1)); SFX.select();
    if (G.screen === 'select') SEL.footer();
  },
  chip: null, chipT: 0,
  status() {   // small always-visible hint (menus only): is a controller detected?
    if (!this.chip) {
      const c = this.chip = document.createElement('div');
      c.style.cssText = "position:absolute;left:14px;bottom:12px;z-index:50;font-family:'Press Start 2P',monospace;font-size:11px;color:#fff;text-shadow:2px 2px 0 #000;pointer-events:none;opacity:.9";
      $('#stage').appendChild(c);
    }
    if (TOUCH.on && !this.list().some(g => g !== TOUCH.gp)) { this.chip.style.display = 'none'; return; }   // phone with no real controller
    const n = this.count(), has = this.list().length;
    const show = G.screen !== 'fight' && G.screen !== 'vs' && !(G.B && G.B.paused === false && G.screen === 'fight');
    this.chip.style.display = show ? 'block' : 'none';
    this.chip.innerHTML = n ? '<span style="color:#3dff7a">PS5 CONTROLLER: ' + n + ' CONNECTED</span>' : has ? '<span style="color:#ffcf3a">CONTROLLER FOUND - PRESS ANY BUTTON</span>' : '<span style="color:#aaa">NO CONTROLLER - CONNECT AND PRESS ANY BUTTON (F9 = INFO)</span>';
  },
  poll() {
    if (this.dbg) this.dbg.textContent = this.debugText();
    if (++this.chipT % 20 === 1) this.status();
    const pads = this.list(), joiners = [];
    for (const gp of pads) {
      const i = gp.index, cur = this.read(gp), prevB = this.prevBtn[i] || new Set();
      const pressed = [...cur].filter(b => !prevB.has(b));
      this.prevBtn[i] = cur;
      if (this.slots[i] == null) { if (pressed.length) joiners.push({ gp, cur }); continue; }
    }
    this.join(joiners);
    for (const gp of pads) {
      const i = gp.index, p = this.slots[i];
      if (p == null || p < 0) continue;
      const cur = this.prevBtn[i];
      const menu = this.menuCtx(), cx = menu ? 'menu' : 'fight', map = menu ? this.MENU : this.FIGHT;
      const acts = new Set(); for (const b of cur) if (map[b]) acts.add(map[b]);
      const fresh = this.ctx[i] !== cx;   // context changed (e.g. menu -> fight): held buttons must not fire
      this.ctx[i] = cx;
      const prevA = fresh ? acts : (this.prevAct[i] || new Set());
      const prevB = this._pb && this._pb[i] || new Set();
      const btnDown = b => cur.has(b) && !prevB.has(b);
      if (cur.size && !prevB.size) AU.init();
      if (btnDown('create') && !fresh && !(G.screen === 'fight' && !menu)) { this.swap(gp); this.prevAct[i] = acts; continue; }
      const blockedCpu = !menu && p === cpuSlot;
      // releases
      for (const a of prevA) if (!acts.has(a) && !blockedCpu) CT[p].held[a] = false;
      // presses
      for (const a of acts) {
        if (!blockedCpu && !menu) CT[p].held[a] = true;
        if (!prevA.has(a) && !fresh) {
          if (!menu && !blockedCpu) CT[p].press(a);
          this.fire(p, a, menu);
        }
      }
      // menu auto-repeat on the d-pad
      if (menu) {
        const r = this.rep[i] || (this.rep[i] = { a: null, t: 0 });
        const dir = ['up', 'block', 'left', 'right'].find(a => acts.has(a));
        if (dir && dir === r.a) { r.t++; if (r.t > 20 && (r.t - 20) % 6 === 0) this.fire(p, dir, true); } else { r.a = dir || null; r.t = 0; }
      }
      if ((btnDown('options') || btnDown('pad')) && !fresh) this.esc();
      else if (menu && btnDown('circle') && UI.stack.length && !fresh) this.esc();
      this.prevAct[i] = acts;
    }
    this._pb = {}; for (const gp of pads) this._pb[gp.index] = this.prevBtn[gp.index];
  },
  fire(p, a, menu) {
    if (menu && a === 'heavy' && UI.stack.length) return;   // CIRCLE in an overlay is handled as ESC (see poll)
    UI.key({ code: 'Pad' + a, repeat: false, pad: true }, [[p, a]]);
  },
  esc() { UI.key({ code: 'Escape', repeat: false, pad: true }, []); },
  rumble(slot, strong, weak, ms) {
    if (!S.rumble || slot == null) return;
    for (const gp of this.list()) {
      if (this.slots[gp.index] !== slot) continue;
      const va = gp.vibrationActuator;
      try { if (va && va.playEffect) { const r = va.playEffect('dual-rumble', { startDelay: 0, duration: ms, strongMagnitude: Math.min(1, strong), weakMagnitude: Math.min(1, weak) }); if (r && r.catch) r.catch(() => { }); } } catch (e) { }
    }
  },
  footer() {   // short controller hint for menus
    if (TOUCH.on && !this.list().some(g => g !== TOUCH.gp)) return '';
    const n = this.count();
    return n ? `<b>PS5:</b> D-PAD move · <b>${this.GLYPH.cross}</b> confirm · <b>${this.GLYPH.circle}</b> back · <b>CREATE</b> swap side` : '';
  }
};

/* ===== on-screen controls for phones and tablets =====
   A virtual PS5 pad: the touch buttons fill a fake "standard" gamepad that PAD reads like a real one,
   so joining, menus, the fight mapping and double-tap dashes all work unchanged. */
const TOUCH = {
  on: false, el: null, held: new Map(), dir: new Set(),
  gp: { index: 97, id: 'Touch controls', mapping: 'standard', connected: true, axes: [0, 0, 0, 0],
        buttons: Array.from({ length: 18 }, () => ({ pressed: false, value: 0 })),
        vibrationActuator: { playEffect: (t, o) => { try { navigator.vibrate && navigator.vibrate(Math.min(400, o.duration || 60)); } catch (e) { } return Promise.resolve(); } } },
  IDX: { cross: 0, circle: 1, square: 2, triangle: 3, l1: 4, r1: 5, l2: 6, r2: 7, create: 8, options: 9, du: 12, dd: 13, dl: 14, dr: 15 },
  init() {
    this.on = /[?&]touch=1/.test(location.search) || !!window.Capacitor || (('ontouchstart' in window || navigator.maxTouchPoints > 0) && matchMedia('(pointer: coarse)').matches);
    if (!this.on) return;
    document.documentElement.classList.add('touch');
    const el = this.el = document.createElement('div'); el.id = 'touchpad';
    el.innerHTML = `
      <div class="tp-stick" data-stick><div class="tp-knob"></div></div>
      <button class="tp-b tp-pause" data-b="options" aria-label="Pause">II PAUSE</button>
      <div class="tp-face">
        <button class="tp-b tp-tri" data-b="triangle" aria-label="Heavy">△</button>
        <button class="tp-b tp-sq" data-b="square" aria-label="Light">□</button>
        <button class="tp-b tp-ci" data-b="circle" aria-label="Special 2">○</button>
        <button class="tp-b tp-cr" data-b="cross" aria-label="Special 1">✕</button>
      </div>
      <button class="tp-b tp-l1" data-b="l1" aria-label="Block">BLOCK</button>
      <button class="tp-b tp-r1" data-b="r1" aria-label="Special 3">R1</button>
      <button class="tp-b tp-r2" data-b="r2" aria-label="Ultimate">ULT</button>`;
    document.body.appendChild(el);
    const nav = this.nav = document.createElement('div'); nav.id = 'tnav';
    nav.innerHTML = '<button data-nav="back">◀ BACK</button><button data-nav="home">⌂ MENU</button>';
    document.body.appendChild(nav);
    nav.addEventListener('pointerdown', e => { e.preventDefault(); AU.init(); }, { passive: false });
    nav.addEventListener('click', e => { const b = e.target.closest('[data-nav]'); if (!b) return; try { navigator.vibrate && navigator.vibrate(12); } catch (x) { } if (b.dataset.nav === 'home') this.home(); else PAD.esc(); });
    const rot = document.createElement('div'); rot.id = 'rotate'; rot.innerHTML = '<div class="ic">📱↻</div><div>لفّ التلفون بالعرض</div><div class="en">ROTATE YOUR PHONE</div>'; document.body.appendChild(rot);
    const stick = el.querySelector('[data-stick]'), knob = el.querySelector('.tp-knob');
    const setB = (name, on) => { const b = this.gp.buttons[this.IDX[name]]; b.pressed = on; b.value = on ? 1 : 0; };
    const stickMove = (e) => {
      const r = stick.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2;
      let dx = e.clientX - cx, dy = e.clientY - cy; const R = r.width / 2, d = Math.hypot(dx, dy);
      if (d > R) { dx *= R / d; dy *= R / d; }
      knob.style.transform = `translate(${dx}px,${dy}px)`;
      const dead = R * 0.28, on = d > dead, a = Math.atan2(dy, dx) * 180 / Math.PI;   // 8-way with 45° sectors
      setB('dr', on && a > -67.5 && a < 67.5); setB('dl', on && (a > 112.5 || a < -112.5));
      setB('dd', on && a > 22.5 && a < 157.5); setB('du', on && a < -22.5 && a > -157.5);
    };
    const stickEnd = () => { knob.style.transform = ''; ['du', 'dd', 'dl', 'dr'].forEach(n => setB(n, false)); };
    let stickId = null;
    el.addEventListener('pointerdown', e => {
      e.preventDefault(); AU.init();
      if (e.target.closest('[data-stick]')) { stickId = e.pointerId; stick.setPointerCapture(e.pointerId); stickMove(e); return; }
      const b = e.target.closest('[data-b]'); if (!b) return;
      if (b.dataset.b === 'options') { PAD.esc(); try { navigator.vibrate && navigator.vibrate(12); } catch (x) { } return; }   // pause right away, even on a very quick tap
      this.held.set(e.pointerId, b.dataset.b); setB(b.dataset.b, true); b.classList.add('on');
      try { navigator.vibrate && navigator.vibrate(12); } catch (x) { }
    });
    stick.addEventListener('pointermove', e => { if (e.pointerId === stickId) stickMove(e); });
    const up = e => {
      if (e.pointerId === stickId) { stickId = null; stickEnd(); return; }
      const n = this.held.get(e.pointerId); if (!n) return; this.held.delete(e.pointerId);
      if (![...this.held.values()].includes(n)) { setB(n, false); el.querySelector(`[data-b="${n}"]`).classList.remove('on'); }
    };
    addEventListener('pointerup', up); addEventListener('pointercancel', up);
    el.addEventListener('contextmenu', e => e.preventDefault());
    // the virtual pad belongs to player 1 from the start
    PAD.slots[this.gp.index] = 0;
    setInterval(() => this.vis(), 200);
  },
  /* the buttons only show while you fight; menus and story scenes are played by tapping the screen */
  vis() {
    const fight = typeof G !== 'undefined' && G.screen === 'fight' && G.B && !G.B.paused && !(UI.stack && UI.stack.length);
    this.el.classList.toggle('show', !!fight);
    this.el.classList.toggle('fightui', !!fight);
    if (typeof G === 'undefined') return;
    const sc = G.screen, over = !!(UI.stack && UI.stack.length), paused = sc === 'fight' && G.B && G.B.paused;
    let back = false, home = false, skip = false;
    if (over) { back = !paused; home = false; }
    else if (sc === 'menu') back = !$('#playList').classList.contains('hidden');
    else if (sc === 'select' || sc === 'stage') { back = true; home = true; }
    else if (sc === 'vs' || sc === 'results') home = true;
    else if (sc === 'story') { back = true; home = true; skip = ['talk', 'card', 'cliff'].includes(STORY.ph); }
    const [bb, hb] = this.nav.children;
    bb.style.display = back ? '' : 'none'; hb.style.display = home ? '' : 'none';
    bb.textContent = skip ? 'SKIP ▶▶' : '◀ BACK';
    this.nav.classList.toggle('show', back || home);
  },
  /* straight back to the main menu from anywhere outside a running fight */
  home() {
    if (G.screen === 'story') { try { STORY.stopVoice(); STORY.stopVideo(); SCORE.stop(0.6); STORY.duck(1); } catch (e) { } }
    UI.closeAll(); SFX.back(); G.toMenu();
  }
};

/* =====================================================================
   CHARACTER REGISTRY — 31 fighters. Pure data; behaviour lives in KITS (3c_kits.js).
   Stable ids are used for assets, saves, kits and interactions.
   hp: max health · pow: outgoing damage · defm: incoming damage multiplier
   walk: px/frame · jump: launch velocity · reach: hitbox width multiplier
   fs/fr: startup/recovery frame offsets for normals · recov: hit-stun multiplier taken
   ===================================================================== */
const ROSTER = [
  {
    id: 'mohamed_ahmed', name: 'MOHAMED AHMED', short: 'MOHAMED', title: 'THE CAMPUS CELEBRITY', arch: 'VERSATILE ARCHITECT',
    bio: 'Architecture student, fashion icon and the most greeted man on campus. Also into circuits, code and football.',
    col: '#4fd6ff', col2: '#ffcf3a', rate: { atk: 3, spd: 4, def: 3, spc: 4, rng: 3 },
    hp: 100, pow: 1.0, defm: 1.0, walk: 4.6, jump: -17, chain: 3, fs: 0, fr: 0, reach: 1.25, dash: { spd: 13, t: 12 },
    s1: { name: "ARCHITECT'S VISION", desc: 'Raises a holographic building that blocks attacks and walls the opponent off. Costs 20 energy.' },
    s2: { name: 'CIRCUIT STRIKE', desc: 'A crackling engineering-energy bolt. Costs 10 energy.' },
    s3: { name: 'CAMPUS CONNECTION', desc: 'Fans cheer him on: +20% speed and double energy gain for 6s.' },
    ult: { name: 'THE MASTER ARCHITECT', desc: 'Blueprints lock around the opponent, a holographic tower drops, electricity finishes it.', type: 'portal', style: 'blueprint', total: 30, banner: 'THE MASTER ARCHITECT' },
    strengths: ['Versatile kit', 'Good mobility', 'Walls control space'], weaknesses: ['Best skills cost energy', 'No single standout'],
    intro: 'Hold on, let me say hi to everyone first.', win: 'EVERYBODY KNOWS ME HERE!',
    emote: { txt: '*adjusts jacket, waves to fans*', f: 12 }, winStyle: 'wave',
    ai: { far: 's2', mid: 's2', close: 's1', ultR: 1200 }
  },
  {
    id: 'makki', name: 'MAKKI', short: 'MAKKI', title: "THE MAJORITY'S CHOICE", arch: 'ADAPTIVE MIMIC',
    bio: 'Sudanese architecture student who started university at 16. His answer to everything: whatever the majority says.',
    col: '#7dff9a', col2: '#ffffff', rate: { atk: 2, spd: 4, def: 3, spc: 5, rng: 3 },
    hp: 98, pow: 0.86, defm: 1.0, walk: 4.5, jump: -17.5, chain: 3, fs: -1, fr: 0, reach: 1.0, dash: { spd: 13, t: 12 },
    s1: { name: 'MAJORITY RULE', desc: 'Reads the opponent and adapts: more speed, defense or power for 6s.' },
    s2: { name: 'COPYCAT', desc: "Copies the opponent's last special (or their first) at 60% strength." },
    s3: { name: 'GROUP DECISION', desc: 'A shield of glowing votes fully absorbs the next 2 hits (5s).' },
    ult: { name: 'THE MAJORITY HAS SPOKEN', desc: 'A giant voting screen fills with votes that crash down together.', type: 'strikes', art: 'votes', n: 5, every: 13, dmg: 4, fin: 11, total: 31, banner: 'THE MAJORITY HAS SPOKEN' },
    strengths: ['Adapts to any matchup', 'Copies enemy tools', 'Flexible defense'], weaknesses: ['Lowest base damage', 'Copies are weaker'],
    intro: "I'm with the majority!", win: "THE MAJORITY SAYS I WIN!",
    emote: { txt: '*shrugs* ...I agree with everyone.', f: 12 }, winStyle: 'cheer',
    ai: { far: 's2', mid: 's2', close: 's3', ultR: 900 }
  },
  {
    id: 'barbry', name: 'BARBRY', short: 'BARBRY', title: 'THE SILENT ENGINEER', arch: 'MECHATRONICS PRECISION',
    bio: 'Mechatronics student. Says nothing, skips lectures, shows up for exams and passes. Lethal with a football. Still haunted by Engineering Drawing.',
    col: '#4aa8ff', col2: '#9fe8ff', rate: { atk: 3, spd: 3, def: 3, spc: 5, rng: 4 },
    hp: 98, pow: 0.98, defm: 1.0, walk: 4.0, jump: -17, chain: 3, fs: 0, fr: 0, reach: 1.0, dash: { spd: 12, t: 12 },
    s1: { name: 'SILENT MECHANISM', desc: 'Deploys a hidden drone that fires 3 bolts after a delay. If all miss: a very wrong engineering drawing, and he is exposed.' },
    s2: { name: 'ROBOTIC CONTROL', desc: 'A mechanical arm bursts out of the floor ahead: strikes twice and blocks projectiles.' },
    s3: { name: 'FOOTBALL PRECISION', desc: 'A mechanically boosted precision kick.' },
    ult: { name: 'EXAM DAY PROTOCOL', desc: 'Robotic arms strike in sequence, then a machine-powered finishing kick.', type: 'strikes', art: 'arms', n: 4, every: 14, dmg: 4.5, fin: 12, total: 30, banner: 'EXAM DAY PROTOCOL' },
    strengths: ['Traps & setups', 'Strong zoning', 'Precise'], weaknesses: ['Setups take time', 'Failed gadgets leave him exposed'],
    intro: '...', win: '...(nods)',
    emote: { txt: '*silently checks a gadget*', f: 12, prop: 'gadget' }, winStyle: 'calm',
    ai: { far: 's1', mid: 's3', close: 's2', ultR: 900 }
  },
  {
    id: 'hamza', name: 'HAMZA', short: 'HAMZA', title: 'THE GENTLE GIANT', arch: 'LONG-RANGE MELEE GIANT',
    bio: "198 cm of kindness. Protective, loyal, and always inviting everyone for tea at Uncle Ibrahim's stall.",
    col: '#ffcf6a', col2: '#c58a4a', rate: { atk: 4, spd: 1, def: 5, spc: 3, rng: 5 },
    hp: 115, pow: 1.08, defm: 0.84, walk: 3.3, jump: -15.5, chain: 2, fs: 2, fr: 2, reach: 1.35, dash: { spd: 10, t: 12 }, guardMax: 130, recov: 0.9,
    s1: { name: 'GIANT REACH', desc: 'An extremely long-range strike with those long arms.' },
    s2: { name: 'TEA ENERGY', desc: 'Sips magic tea: 30% less damage taken for 6s and +20 energy.' },
    s3: { name: 'STEAM SHIELD', desc: 'A wall of hot steam blocks projectiles and pushes enemies back.' },
    ult: { name: 'THE LEGENDARY TEA BREAK', desc: 'A giant teacup appears; a golden tea shockwave sweeps the arena. Jump or block it.', type: 'shock', art: 'tea', dmg: 26, total: 26, banner: 'TEA BREAK!' },
    strengths: ['Longest reach', 'Very durable', 'Huge knockback'], weaknesses: ['Slowest walker', 'Slow startup'],
    intro: "Let's get tea!", win: 'NOW LET\'S GET TEA!',
    emote: { txt: '*raises his tea cup*', f: 0, prop: 'tea' }, winStyle: 'tea',
    ai: { far: 's3', mid: 's1', close: 's1', ultR: 1200 }
  },
  {
    id: 'ramy', name: 'RAMY', short: 'RAMY', title: 'THE SECRET NERD', arch: 'DECEPTIVE GENIUS',
    bio: "Cheeky, charming joker who swears he never studied. Somehow always gets an A+.",
    col: '#ff4fd8', col2: '#ffcf3a', rate: { atk: 4, spd: 3, def: 2, spc: 4, rng: 3 },
    hp: 96, pow: 1.06, defm: 1.06, walk: 4.2, jump: -17, chain: 3, fs: 0, fr: 0, reach: 1.0, dash: { spd: 12, t: 12 },
    s1: { name: "I DIDN'T STUDY", desc: 'Acts weak and unprepared. Hit him during it and he answers with a burst counter.' },
    s2: { name: 'SECRET KNOWLEDGE', desc: 'Three glowing equations fly at the opponent.' },
    s3: { name: 'CHARM DISTRACTION', desc: 'Holographic hearts that leave the opponent dazed.' },
    ult: { name: 'THE SECRET TOPPER', desc: 'Pretends to surrender... then a giant A+ and a storm of equations hit.', type: 'strikes', art: 'aplus', intro: 'surrender', n: 6, every: 9, dmg: 3, fin: 13, total: 31, banner: 'A+' },
    strengths: ['Burst damage', 'Counters', 'Tricky'], weaknesses: ['Average defense', 'Failed tricks are punishable'],
    intro: "Bro, I didn't study at all.", win: "BRO, I DIDN'T STUDY ANYTHING!",
    emote: { txt: '"Exam? What exam?"', f: 11 }, winStyle: 'cheer',
    ai: { far: 's2', mid: 's3', close: 's1', ultR: 700 }
  },
  {
    id: 'yazan', name: 'YAZAN', short: 'YAZAN', title: 'THE PERFECT LEADER', arch: 'TACTICAL DEFENDER',
    bio: 'Class representative. Brilliant, respectful, always first to send the summary. Does not get any of Ramy\'s jokes.',
    col: '#ffd84a', col2: '#4f9dff', rate: { atk: 3, spd: 2, def: 4, spc: 4, rng: 4 },
    hp: 105, pow: 0.96, defm: 0.9, walk: 3.9, jump: -16.5, chain: 3, fs: 1, fr: 0, reach: 1.0, dash: { spd: 11, t: 12 },
    s1: { name: 'PERFECT SUMMARY', desc: 'A barrier of holographic study notes: blocks attacks and projectiles.' },
    s2: { name: 'CLASS REPRESENTATIVE', desc: 'Command energy that interrupts: stuns an opponent caught mid-attack.' },
    s3: { name: 'A+ PRECISION', desc: 'A very fast, very accurate academic-energy shot.' },
    ult: { name: 'THE PERFECT SCORE', desc: 'Every subject becomes a glowing symbol; they fuse into a giant golden A+.', type: 'strikes', art: 'symbols', n: 5, every: 12, dmg: 4, fin: 11, total: 31, banner: 'PERFECT SCORE' },
    strengths: ['Barriers', 'Precision shots', 'Interrupts'], weaknesses: ['Weak up close', 'Low burst mobility'],
    intro: 'Did everyone read the summary I sent?', win: 'I ALREADY SENT THE SUMMARY!',
    emote: { txt: '*reviews his notes*', f: 0, prop: 'notes' }, winStyle: 'calm',
    ai: { far: 's3', mid: 's2', close: 's1', ultR: 900 }
  },
  {
    id: 'agdda7', name: 'AGDDA7', short: 'AGDDA7', title: 'THE LOUD PHILOSOPHER', arch: 'SONIC PHILOSOPHER',
    bio: 'Abdullah from Gaza. Reader, writer, debater, romantic, and owner of the loudest voice on campus.',
    col: '#ffb53a', col2: '#fff1c4', rate: { atk: 4, spd: 2, def: 3, spc: 4, rng: 5 },
    hp: 100, pow: 1.0, defm: 1.0, walk: 3.9, jump: -16.5, chain: 3, fs: 1, fr: 1, reach: 1.0, dash: { spd: 11, t: 12 },
    s1: { name: 'PHILOSOPHICAL STRIKE', desc: 'Glowing philosophical symbols fired as projectiles.' },
    s2: { name: 'THE LOUD VOICE', desc: 'Charges, then a huge sonic wave with big knockback. Can be interrupted while charging.' },
    s3: { name: 'STORY OF COURAGE', desc: 'An aura of written stories: 35% less damage taken for 5s.' },
    ult: { name: 'AGDDA7!!!', desc: 'A deep breath... then a golden soundwave blasts across the arena.', type: 'beam', style: 'sonic', charge: 30, hits: 6, every: 9, dmg: 5, total: 30, banner: 'AGDDA7!!!' },
    strengths: ['Wide sonic attacks', 'Knockback', 'Ranged pressure'], weaknesses: ['Long charge times', 'Weak when interrupted'],
    intro: 'Let us debate this... LOUDLY.', win: 'AGDDA7!!!',
    emote: { txt: '*gestures passionately*', f: 12 }, winStyle: 'cheer',
    ai: { far: 's1', mid: 's2', close: 's3', ultR: 1200 }
  },
  {
    id: 'azazy', name: 'AZAZY', short: 'AZAZY', title: 'THE CODE MASTER', arch: 'DIGITAL CONTROL',
    bio: 'Civil engineer turned self-taught programmer, founder and instructor. Friendly in class, terrifying in battle.',
    col: '#3dff8a', col2: '#9ff8ff', rate: { atk: 3, spd: 3, def: 4, spc: 5, rng: 4 },
    hp: 102, pow: 0.96, defm: 0.95, walk: 3.9, jump: -16.5, chain: 3, fs: 0, fr: 0, reach: 1.0, dash: { spd: 11, t: 12 },
    s1: { name: 'CODE BLAST', desc: 'Fires glowing lines of code.' },
    s2: { name: 'DEBUG SHIELD', desc: 'A holographic code wall that blocks attacks.' },
    s3: { name: 'ALGORITHM TRAP', desc: 'A hidden trap: lags the opponent (half speed) for 3s when stepped on.' },
    ult: { name: 'SYSTEM OVERRIDE', desc: 'Code surrounds the opponent; data beams converge into an override explosion.', type: 'portal', style: 'code', total: 30, banner: 'SYSTEM OVERRIDE' },
    strengths: ['Ranged control', 'Traps', 'Defense'], weaknesses: ['Needs setup', 'Average speed'],
    intro: 'Today we learn about runtime errors. Yours.', win: "IT'S NOT A BUG. IT'S A FEATURE!",
    emote: { txt: '*types on a holo-keyboard*', f: 12, prop: 'holo' }, winStyle: 'calm',
    ai: { far: 's1', mid: 's3', close: 's2', ultR: 1200 }
  },
  {
    id: 'hassan', name: 'HASSAN', short: 'HASSAN', title: 'THE LEGENDARY STORYTELLER', arch: 'ILLUSIONIST',
    bio: 'Undeclared engineering student famous for unbelievable stories. His stories became illusions. Easily distracted by his crush.',
    col: '#b65cff', col2: '#ff8fd8', rate: { atk: 2, spd: 4, def: 2, spc: 5, rng: 3 },
    hp: 92, pow: 0.9, defm: 1.12, walk: 4.6, jump: -17.5, chain: 3, fs: -1, fr: 0, reach: 1.0, dash: { spd: 14, t: 12 },
    s1: { name: 'FAKE STORY', desc: 'Leaves an illusion of himself behind and slips away. The decoy absorbs a hit and confuses the attacker.' },
    s2: { name: 'PLOT TWIST', desc: 'Vanishes and strikes from behind.' },
    s3: { name: 'LOVE DISTRACTION', desc: 'Floating pink hearts that drift toward the opponent and daze them.' },
    ult: { name: 'THE IMPOSSIBLE STORY', desc: 'Illusion after illusion attacks from every side, then a purple story-bomb.', type: 'flurry', style: 'illusion', hits: 6, every: 8, dmg: 3.4, fin: { dmg: 10 }, total: 30, banner: 'THE IMPOSSIBLE STORY' },
    strengths: ['Misdirection', 'Evasive', 'Surprise attacks'], weaknesses: ['Low defense', 'Weak direct hits'],
    intro: 'Did I ever tell you about the time I fought a lion?', win: 'BRO, I SWEAR IT HAPPENED!',
    emote: { txt: '"...and THEN the lion said—"', f: 12 }, winStyle: 'cheer',
    ai: { far: 's3', mid: 's2', close: 's1', ultR: 700 }
  },
  {
    id: 'som3a', name: 'SOM3A', short: 'SOM3A', title: 'THE MISSING STUDENT', arch: 'STEALTH & TELEPORT',
    bio: 'Ismail. Renewable energy student, permanent sunglasses, permanently absent. Quiet at first, a prankster once you know him.',
    col: '#5fffd8', col2: '#ffd84a', rate: { atk: 3, spd: 5, def: 1, spc: 4, rng: 2 },
    hp: 88, pow: 0.98, defm: 1.15, walk: 5.1, jump: -18, chain: 3, fs: -1, fr: -1, reach: 1.0, dash: { spd: 16, t: 12 }, airJumps: 1,
    s1: { name: 'ABSENT MODE', desc: 'Turns invisible for 3s. His first hit out of hiding deals +30%.' },
    s2: { name: 'WHERE IS SOM3A?', desc: 'Teleports next to the opponent and strikes.' },
    s3: { name: 'SOLAR FLASH', desc: 'A blinding burst of solar energy around him.' },
    ult: { name: 'THE MISSING STUDENT', desc: '"Ismail?" ...ABSENT! He vanishes and strikes from all directions with wind and sun.', type: 'flurry', style: 'wind', hits: 7, every: 7, dmg: 3, fin: { dmg: 10 }, total: 31, banner: 'ABSENT!' },
    strengths: ['Extreme mobility', 'Invisibility', 'Ambushes'], weaknesses: ['Lowest durability', 'Long invisibility cooldown'],
    intro: '...', win: 'I WAS NEVER HERE.',
    emote: { txt: '*adjusts sunglasses*', f: 0 }, winStyle: 'fade',
    ai: { far: 's2', mid: 's2', close: 's3', ultR: 700 }
  },
  {
    id: 'beshoy', name: 'BESHOY', short: 'BESHOY', title: 'THE SILENT TOPPER', arch: 'PREDICTIVE DEFENSE',
    bio: 'Top of the class. Front row, early, blue mask on, writing down every word the professor says.',
    col: '#4ff0ff', col2: '#4f7dff', rate: { atk: 2, spd: 2, def: 5, spc: 4, rng: 4 },
    hp: 104, pow: 0.95, defm: 0.9, walk: 3.6, jump: -16, chain: 3, fs: 1, fr: 0, reach: 1.0, dash: { spd: 10, t: 12 },
    s1: { name: 'PERFECT NOTES', desc: 'Two glowing notebook pages fly out.' },
    s2: { name: 'FRONT ROW FOCUS', desc: 'For 4s he predicts attacks: hits that reach him while he is not attacking are auto perfect-blocked.' },
    s3: { name: 'SILENT CONCENTRATION', desc: 'A shield of organized lecture notes.' },
    ult: { name: 'THE PERFECT LECTURE', desc: 'Hundreds of pages surround the opponent for a perfectly calculated cyan barrage.', type: 'portal', style: 'pages', total: 30, banner: 'THE PERFECT LECTURE' },
    strengths: ['Auto-counters', 'Defensive walls', 'Precise'], weaknesses: ['Slow mobility', 'Little aggression'],
    intro: '(silently opens notebook)', win: '(keeps writing notes)',
    emote: { txt: '*quietly writes notes*', f: 0, prop: 'notes' }, winStyle: 'write',
    ai: { far: 's1', mid: 's1', close: 's2', ultR: 1200 }
  },
  {
    id: 'lattouf', name: 'LATTOUF', short: 'LATTOUF', title: 'THE GENTLE NEGOTIATOR', arch: 'DEFENSIVE COUNTERATTACKER',
    bio: 'Mechatronics student from Aleppo. Kind, polite, considerate, and would never want to upset anyone. Even while winning.',
    col: '#ffd36a', col2: '#6af0ff', rate: { atk: 2, spd: 2, def: 5, spc: 3, rng: 2 },
    hp: 108, pow: 0.92, defm: 0.84, walk: 3.7, jump: -16, chain: 3, fs: 0, fr: 0, reach: 1.0, dash: { spd: 11, t: 12 }, guardMax: 140,
    s1: { name: 'POLITE PARRY', desc: 'A mechanical shield stance: parries strikes (stunning the attacker) and redirects projectiles.' },
    s2: { name: 'KINDNESS FIELD', desc: 'A golden aura: 40% less damage taken for 5s.' },
    s3: { name: 'GENTLE COUNTER', desc: 'A robotic arm shoves the opponent away. Much stronger right after blocking.' },
    ult: { name: 'NO HARD FEELINGS', desc: 'A huge golden shield absorbs everything (each absorbed hit adds power), then releases a shockwave.', type: 'shock', art: 'shield', absorb: true, dmg: 24, total: 24, banner: 'NO HARD FEELINGS' },
    strengths: ['Best defense', 'Parries', 'Damage reduction'], weaknesses: ['Low pressure', 'Limited offense'],
    intro: "I really don't want to fight... but okay.", win: 'NO HARD FEELINGS, BRO!',
    emote: { txt: '*politely raises a hand*', f: 12 }, winStyle: 'calm',
    ai: { far: 's2', mid: 's3', close: 's1', ultR: 1000 }
  },
  {
    id: 'joo_amr', name: 'JOO AMR', short: 'JOO', title: 'THE UNEXPECTED ACE', arch: 'BURST COUNTERATTACKER',
    bio: 'Yousef Amr. Looks lazy, acts rebellious, is actually respectful and somehow gets good grades. Devoted to his girlfriend.',
    col: '#c070ff', col2: '#ff6ad5', rate: { atk: 4, spd: 3, def: 3, spc: 3, rng: 2 },
    hp: 96, pow: 1.1, defm: 1.0, walk: 4.2, jump: -17, chain: 3, fs: 0, fr: 1, reach: 1.0, dash: { spd: 12, t: 12 },
    s1: { name: 'LAZY COUNTER', desc: 'Lies back like he is napping. Attack him and he wakes up with a 3-hit burst.' },
    s2: { name: 'HIDDEN TALENT', desc: 'A quick sidestep. If it dodges an attack he gains +25% damage and speed for 4s.' },
    s3: { name: 'HEART DECOY', desc: 'A pink holographic heart that absorbs an attack and dazes whoever hits it.' },
    ult: { name: 'THE UNEXPECTED ACE', desc: 'Falls asleep... then a blinding perfectly-calculated combo and a violet finisher.', type: 'rush', intro: 'sleep', speed: 24, rushT: 28, hits: 8, every: 4, dmg: 2.4, fin: { dmg: 12, fx: 'violet' }, total: 31, banner: 'THE UNEXPECTED ACE' },
    strengths: ['Burst damage', 'Counters', 'Deception'], weaknesses: ['Slow setups', 'Big recovery on missed counters'],
    intro: '*yawns* Wake me up when it starts.', win: 'TOO EASY.',
    emote: { txt: '*stretches lazily*', f: 12 }, winStyle: 'calm',
    ai: { far: 's3', mid: 's2', close: 's1', ultR: 450 }
  },
  {
    id: 'alaa', name: 'ALAA', short: 'ALAA', title: 'THE SMILING COLLECTOR', arch: 'TOOL SUMMONER',
    bio: 'Architecture student who is always smiling. Loved by professors. Drawing tools mysteriously appear around him (pure fiction, of course).',
    col: '#ffd24a', col2: '#7dff9a', rate: { atk: 3, spd: 3, def: 2, spc: 4, rng: 4 },
    hp: 98, pow: 0.96, defm: 1.05, walk: 4.2, jump: -17, chain: 3, fs: 0, fr: 0, reach: 1.0, dash: { spd: 12, t: 12 },
    s1: { name: 'MISSING RULER', desc: 'A magic ruler flies out and boomerangs back, hitting both ways.' },
    s2: { name: 'TOOL MAGNET', desc: 'Drafting tools orbit him for 4s: they destroy projectiles and nick nearby enemies.' },
    s3: { name: 'SMILE WAVE', desc: 'A golden wave along the floor that leaves the opponent smiling (dazed).' },
    ult: { name: "WHERE'S MY TRIANGLE?!", desc: 'Rulers, triangles, compasses and sheets rain down into a geometric explosion.', type: 'strikes', art: 'tools', n: 6, every: 10, dmg: 3.4, fin: 11, total: 31, banner: "WHERE'S MY TRIANGLE?!" },
    strengths: ['Creative ranged tools', 'Projectile defense', 'Traps'], weaknesses: ['Weak defense while tools recharge'],
    intro: '*smiles* Has anyone seen a ruler? No? Me neither.', win: '*smiles innocently*',
    emote: { txt: '*smiles, shows a drafting triangle*', f: 0, prop: 'triangle' }, winStyle: 'ruler',
    ai: { far: 's1', mid: 's3', close: 's2', ultR: 900 }
  },
  {
    id: 'shibob', flipF: [0,1,2,3,4,5,6,7,8,9,10,11,12,13,14,15], name: 'SHIBOB', short: 'SHIBOB', title: 'THE MATH GOALKEEPER', arch: 'PREDICTION & DEFENSE',
    bio: 'Solves the problem sheets before the lecture. Goalkeeper on the weekends. Has a crush on a Syrian classmate.',
    col: '#9b6bff', col2: '#5fffd8', rate: { atk: 2, spd: 4, def: 4, spc: 4, rng: 3 },
    hp: 100, pow: 0.92, defm: 0.95, walk: 4.2, jump: -18.5, chain: 3, fs: 0, fr: 0, reach: 1.0, dash: { spd: 12, t: 12 },
    s1: { name: 'EQUATION WALL', desc: 'A barrier of glowing equations.' },
    s2: { name: 'DERIVATIVE DIVE', desc: 'A goalkeeper dive: fully invincible while diving. Hold back to dive away.' },
    s3: { name: 'PERFECT SOLUTION', desc: 'Predicts the next attack; if hit, answers with a geometric energy blast.' },
    ult: { name: 'INFINITE INTEGRAL', desc: 'A math grid, a completed equation, a huge energy sphere — thrown like a goal kick.', type: 'mega', look: 'sphere', hits: 5, dmg: 4.4, fin: { dmg: 10 }, total: 32, banner: '∫ ∞' },
    strengths: ['Predictive counters', 'Evasion', 'Aerial reactions'], weaknesses: ['Moderate damage', 'Limited combos'],
    intro: 'I already calculated your next move.', win: 'I SOLVED IT BEFORE THE LECTURE!',
    emote: { txt: '*practices a goalkeeper stance*', f: 12, prop: 'ball' }, winStyle: 'cheer',
    ai: { far: 's1', mid: 's3', close: 's2', ultR: 1000 }
  },
  {
    id: 'marwan_hany', name: 'MARWAN HANY', short: 'MARWAN', title: 'THE CAMPUS WANDERER', arch: 'PARKOUR SPEEDSTER',
    bio: 'Cheerful wanderer from Sharqia who knows every corner and shortcut of campus — except the inside of the lecture hall.',
    col: '#ff7a2a', col2: '#ffd24a', rate: { atk: 2, spd: 5, def: 2, spc: 3, rng: 2 },
    hp: 92, pow: 0.88, defm: 1.08, walk: 5.2, jump: -18, chain: 4, fs: -1, fr: -1, reach: 1.0, dash: { spd: 16, t: 12 }, airJumps: 1,
    s1: { name: 'HALLWAY HOP', desc: 'A parkour vault over the opponent with a kick on the way down.' },
    s2: { name: 'CAMPUS SHORTCUT', desc: 'A corridor portal that drops him on the other side of the opponent.' },
    s3: { name: 'NEVER IN CLASS', desc: 'Evasion stance: the next attack that would hit him misses and he appears behind the attacker.' },
    ult: { name: 'EVERYWHERE AT ONCE', desc: 'Library! Cafeteria! Parking lot! He hits from everywhere at once.', type: 'flurry', style: 'locations', hits: 7, every: 7, dmg: 3, fin: { dmg: 10 }, total: 31, banner: 'EVERYWHERE AT ONCE' },
    strengths: ['Fastest mover', 'Double jump', 'Repositioning'], weaknesses: ['Takes extra damage standing still', 'Weak single hits'],
    intro: 'Was I supposed to be in a lecture right now?', win: 'SEE YOU AROUND CAMPUS!',
    emote: { txt: '*jogs in place*', f: 4 }, winStyle: 'cheer',
    ai: { far: 's2', mid: 's1', close: 's3', ultR: 700 }
  },
  {
    id: 'bassem', name: 'BASSEM', short: 'BASSEM', title: 'THE CHAOTIC CHESSMAN', arch: 'CHESS SUMMONER',
    bio: 'Funny, kind, reacts loudly to every group-chat announcement. Loves chess. Is still learning chess.',
    col: '#3dd17a', col2: '#ffcf3a', rate: { atk: 4, spd: 2, def: 4, spc: 4, rng: 3 },
    hp: 108, pow: 1.02, defm: 0.92, walk: 3.4, jump: -16, chain: 2, fs: 1, fr: 1, reach: 1.05, dash: { spd: 10, t: 12 },
    s1: { name: 'GROUP CHAT BLAST', desc: 'A wave of holographic message notifications.' },
    s2: { name: 'PAWN PARADE', desc: 'Two glowing pawns march across the floor at the opponent.' },
    s3: { name: 'BLUNDER GAMBIT', desc: 'A risky move: BRILLIANT (huge hit), GOOD, or... BLUNDER (he trips).' },
    ult: { name: 'CHECKMATE?!', desc: 'A giant chessboard; huge chess pieces strike from every angle.', type: 'strikes', art: 'chess', n: 5, every: 12, dmg: 4, fin: 12, total: 32, banner: 'CHECKMATE?!' },
    strengths: ['Battlefield control', 'Summons', 'Unpredictable'], weaknesses: ['Slow', 'Inconsistent setups'],
    intro: 'Did you guys see the announcement?!', win: 'CHECKMATE! ...WAIT, REALLY?',
    emote: { txt: '*moves a chess piece... hmm*', f: 12, prop: 'chess' }, winStyle: 'cheer',
    ai: { far: 's1', mid: 's2', close: 's3', ultR: 900 }
  },
  {
    id: 'eyad_kareem', name: 'EYAD KAREEM', short: 'EYAD', title: 'THE TWO-WORLD STUDENT', arch: 'DUAL-MODE TACTICIAN',
    bio: 'Quiet and reserved. You will only ever find him in two places: the lecture hall and the football pitch.',
    col: '#5aff6a', col2: '#4ff0ff', rate: { atk: 3, spd: 4, def: 3, spc: 3, rng: 3 },
    hp: 100, pow: 1.0, defm: 1.0, walk: 4.2, jump: -17, chain: 3, fs: 0, fr: 0, reach: 1.0, dash: { spd: 12, t: 12 },
    s1: { name: 'CLASSROOM MODE', desc: 'Switches to defense: takes 15% less damage, faster guard recovery. Pushes the opponent back with a geometric pulse.' },
    s2: { name: 'FIELD MODE', desc: 'Switches to attack: +25% speed, faster attacks, +10% damage (takes 10% more). Bursts forward.' },
    s3: { name: 'SIDELINE STRIKE', desc: 'Field mode: a fast green ball. Class mode: a big slow geometry shot.' },
    ult: { name: 'FROM CLASS TO GOAL', desc: 'Classroom geometry plus stadium lights: a precise rush and a thunderous goal.', type: 'rush', speed: 22, rushT: 30, hits: 5, every: 6, dmg: 3, fin: { dmg: 15, fx: 'goal' }, total: 30, banner: 'GOAL!!' },
    strengths: ['Two playstyles', 'Mobility', 'Adaptable'], weaknesses: ['Mode switch cooldowns', 'Each mode has a weakness'],
    intro: '...', win: '(quietly walks away)',
    emote: { txt: '*switches stance*', f: 12 }, winStyle: 'walk',
    ai: { far: 's3', mid: 's2', close: 's1', ultR: 450 }
  },
  {
    id: 'maher', name: 'MAHER', short: 'MAHER', title: 'THE IRON MIDFIELDER', arch: 'ATHLETIC POWERHOUSE',
    bio: 'Footballer from Sharqia, gym regular, good student. Calm, disciplined and very, very strong.',
    col: '#ff4a3a', col2: '#ffcf3a', rate: { atk: 5, spd: 3, def: 4, spc: 2, rng: 1 },
    hp: 110, pow: 1.2, defm: 0.92, walk: 3.8, jump: -16.5, chain: 3, fs: 1, fr: 1, reach: 0.95, dash: { spd: 13, t: 12 },
    s1: { name: 'GYM CHARGE', desc: 'A focused strength stance: +30% damage for 6s.' },
    s2: { name: 'PERFECT TACKLE', desc: 'An armored football charge that absorbs one hit.' },
    s3: { name: 'IRON STAMINA', desc: 'For 5s: barely any knockback and light hits do not flinch him.' },
    ult: { name: 'FULL TIME BEAST', desc: 'Maximum athletic power: footwork, gym-powered blows and a red-gold impact.', type: 'rush', speed: 20, rushT: 30, hits: 6, every: 6, dmg: 3, fin: { dmg: 14, fx: 'impact' }, total: 32, banner: 'FULL TIME BEAST' },
    strengths: ['Close-range damage', 'Stamina', 'Knockback'], weaknesses: ['No ranged attacks', 'Struggles vs zoners'],
    intro: 'Warm-up done.', win: 'FULL TIME.',
    emote: { txt: '*quick warm-up stretches*', f: 4 }, winStyle: 'cheer',
    ai: { far: null, mid: 's2', close: 's1', ultR: 450 }
  },
  {
    id: 'taha', name: 'TAHA', short: 'TAHA', title: 'THE CAPPED COMMUTER', arch: 'RENEWABLE MOBILITY',
    bio: 'Abdelrahman Tarek. Quiet, kind renewable-energy student. Never without his cap. Drives to campus every day.',
    col: '#ffcf3a', col2: '#ff3b3b', rate: { atk: 3, spd: 4, def: 3, spc: 3, rng: 3 },
    hp: 100, pow: 0.96, defm: 1.0, walk: 4.5, jump: -17, chain: 3, fs: 0, fr: 0, reach: 1.0, dash: { spd: 14, t: 12 }, meterGain: 1.15,
    s1: { name: 'COMMUTER DASH', desc: 'Speeds forward with wheel and wind trails.' },
    s2: { name: 'SOLAR RECHARGE', desc: 'Channels sunlight for 2s: up to +30 energy. Interrupted if hit.' },
    s3: { name: 'CAP SHADOW', desc: 'Ducks under his cap: a quick invincible backstep.' },
    ult: { name: 'LAST MINUTE ARRIVAL', desc: 'A holographic sedan silhouette tears across the arena, Taha right behind it.', type: 'mega', look: 'car', hits: 5, dmg: 4.4, fin: { dmg: 10 }, total: 32, banner: 'LAST MINUTE!' },
    strengths: ['Mobility', 'Energy regeneration', 'Evasion'], weaknesses: ['Average stats', 'Low burst'],
    intro: 'Sorry, traffic.', win: '*adjusts cap and walks off*',
    emote: { txt: '*adjusts his cap*', f: 0 }, winStyle: 'walk',
    ai: { far: 's2', mid: 's1', close: 's3', ultR: 1100 }
  },
  {
    id: 'maloka', name: 'MALOKA', short: 'MALOKA', title: 'THE QUIET PRANKSTER', arch: 'GADGET TRAPS',
    bio: 'Polite and quiet mechatronics student... until you become his friend. Then every handshake is a prank.',
    col: '#4ad0ff', col2: '#ff6ad5', rate: { atk: 2, spd: 3, def: 3, spc: 5, rng: 4 },
    hp: 98, pow: 0.9, defm: 1.0, walk: 4.1, jump: -17, chain: 3, fs: 0, fr: 0, reach: 1.0, dash: { spd: 12, t: 12 },
    s1: { name: 'POCKET GADGET', desc: 'Tosses a device that explodes after a moment, or as soon as the opponent gets close.' },
    s2: { name: 'PRANK SWITCH', desc: 'Leaves an innocent-looking box. Walk near it and it springs.' },
    s3: { name: 'GEAR TRAP', desc: 'A spinning robotic gear rolls out and grinds anything in its path.' },
    ult: { name: 'PRANK PROTOCOL', desc: 'A friendly handshake... dozens of gadgets appear and finish with an electric burst.', type: 'strikes', art: 'gadgets', n: 6, every: 10, dmg: 3.4, fin: 11, total: 31, banner: 'PRANK PROTOCOL' },
    strengths: ['Traps', 'Area control', 'Deception'], weaknesses: ['Low direct damage', 'Long cooldowns'],
    intro: '*offers a handshake*', win: 'IT WAS JUST A PRANK!',
    emote: { txt: '*secretly presses a button*', f: 12, prop: 'gadget' }, winStyle: 'cheer',
    ai: { far: 's1', mid: 's3', close: 's2', ultR: 900 }
  },
  {
    id: 'kind_overclocker', name: 'THE KIND OVERCLOCKER', short: 'OVERCLOCKER', title: 'THE KIND DOCTOR', arch: 'TECHNICAL ZONER',
    bio: 'Programming and electrical engineering professor. Runs five tasks at once and never raises his voice.',
    col: '#38d8ff', col2: '#f2c14e', rate: { atk: 3, spd: 3, def: 3, spc: 5, rng: 5 }, rateFull: { Health: 8, 'Physical damage': 7, Speed: 7, Defense: 7, Special: 10, 'Energy efficiency': 9, Range: 9, 'Crowd control': 9 },
    hp: 100, pow: 1.0, defm: 0.95, walk: 4.3, jump: -16.5, chain: 3, fs: 0, fr: 1, reach: 1.15, dash: { spd: 11.5, t: 12 },
    s1: { name: 'MULTI-TASK SURGE', desc: 'Three holographic code panels, each on its own path. Costs 25 energy.' },
    s2: { name: 'CIRCUIT COMMAND', desc: 'Fast electric bolt: interrupts an attack. Costs 20 energy.' },
    s3: { name: 'DEBUG LOCK', desc: 'Digital grid roots the target 0.8s, then they are immune. Costs 25.' },
    ult: { name: 'SEMESTER OVERLOAD', desc: 'Every task opens at once, then one huge discharge. Blockable.', type: 'release', stages: [30, 70, 100, 116, 140], look: 'overload', total: 32, banner: 'SEMESTER OVERLOAD', w: 100, h: 78, vs: 1.8, speed: 12 },
    strengths: ['Zoning', 'Energy efficient', 'Control'], weaknesses: ['Weak up close', 'Slow specials'],
    intro: 'Please be seated. Today we have a practical exam.', win: 'EXCELLENT WORK. PLEASE SUBMIT YOUR RESIGNATION... I MEAN, PROJECT.',
    emote: { txt: '*opens five windows at once*', f: 0 }, winStyle: 'calm', newArt: true,
    ai: { far: 's2', mid: 's1', close: 's3', ultR: 1100 }
  },
  {
    id: 'obaid', name: 'OBAID — THE KNIGHT OF LOGIC', short: 'OBAID', title: 'THE KNIGHT OF LOGIC', arch: 'STRATEGIC COUNTERATTACKER',
    bio: 'Yemeni teaching assistant. Solves every fight like a proof: wait, read the move, answer it.',
    col: '#cfd8e6', col2: '#38d8ff', rate: { atk: 4, spd: 4, def: 5, spc: 4, rng: 4 }, rateFull: { Health: 8, 'Physical damage': 8, Speed: 8, Defense: 10, Special: 9, 'Energy efficiency': 9, Range: 8, Counter: 10 },
    hp: 102, pow: 1.0, defm: 0.88, walk: 4.5, jump: -17, chain: 3, fs: 0, fr: 0, reach: 1.1, dash: { spd: 12.5, t: 12 },
    s1: { name: "KNIGHT'S INSIGHT", desc: 'Frontal shield 0.75s; perfect timing counters. Costs 20 energy.' },
    s2: { name: 'CODE FORMATION', desc: 'Three code projectiles in formation. Costs 20 energy.' },
    s3: { name: 'DYNAMICS FLOW', desc: 'Short-range force field shoves them away. Costs 25 energy.' },
    ult: { name: 'BLACK KNIGHT PROTOCOL', desc: 'His crest forms and a knight-shaped wave is released. Blockable.', type: 'release', stages: [24, 60, 84, 100, 126], look: 'knightwave', total: 32, banner: 'BLACK KNIGHT PROTOCOL', w: 96, h: 84, vs: 1.8, speed: 11 },
    strengths: ['Top defense', 'Counter shield', 'Pushes away'], weaknesses: ['Front-only shield', 'Needs timing'],
    intro: 'Every move has an answer. Let me find yours.', win: 'LOGIC ALWAYS WINS.',
    emote: { txt: '*adjusts his hoodie, nods once*', f: 0 }, winStyle: 'calm', newArt: true, emblem: 'obaid',
    ai: { far: 's2', mid: 's2', close: 's3', ultR: 1000 }
  },
  {
    id: 'haneen', name: 'HANEEN WAEL', short: 'HANEEN', title: 'THE QUEEN OF PERSUASION', arch: 'TACTICAL ARCHITECT',
    bio: 'Architecture engineering student. Persuasive, expressive and adored by her professors: she wins the argument first.',
    col: '#b79cff', col2: '#f2c14e', rate: { atk: 3, spd: 3, def: 3, spc: 5, rng: 4 },
    hp: 98, pow: 0.95, defm: 0.95, walk: 4.2, jump: -16.5, chain: 3, fs: 0, fr: 1, reach: 1.1, dash: { spd: 11, t: 12 },
    s1: { name: 'PERSUASIVE BLUEPRINT', desc: 'A forward-moving violet blueprint formation. Costs 20 energy.' },
    s2: { name: 'CRYSTAL TEARS', desc: 'Three blue crystals launched in sequence. Costs 25 energy.' },
    s3: { name: "PROFESSOR'S APPROVAL", desc: 'Golden seal: +15% attack, -20% damage taken, 4s. Costs 25.' },
    ult: { name: 'THE FINAL JURY', desc: 'The arena dims, a luminous masterpiece rises and a shockwave is released. Blockable.', type: 'release', stages: [26, 72, 98, 114, 140], fmap: { prep: 0, charge: 1, overload: 2, release: [2, 3], recover: 3 }, look: 'jury', total: 41, banner: 'THE FINAL JURY', w: 110, h: 84, vs: 1.6, speed: 11, dim: 0.5 },
    strengths: ['Ranged control', 'Crystal volleys', 'Tactical buff'], weaknesses: ['Fragile', 'Slow to start'],
    intro: 'Let me explain why I am right.', win: 'THE JURY HAS DECIDED.',
    emote: { txt: '*adjusts her scarf*', f: 0 }, winStyle: 'calm', newArt: true,
    ai: { far: 's2', mid: 's1', close: 's3', ultR: 1000 }
  },
  {
    id: 'maryam', name: 'MARYAM FAKHER', short: 'MARYAM', title: 'THE UNBREAKABLE PHOENIX', arch: 'FIRE BRAWLER',
    bio: 'Strong, kind and sharp renewable energy student. Resilience, sunlight and fire answer for her.',
    col: '#ff8a2a', col2: '#ffd04a', rate: { atk: 5, spd: 3, def: 4, spc: 4, rng: 2 },
    hp: 108, pow: 1.08, defm: 0.9, walk: 4.6, jump: -16.5, chain: 3, fs: 0, fr: 0, reach: 1.15, dash: { spd: 12, t: 12 },
    s1: { name: 'PHOENIX RECOVERY', desc: 'Leg brace, then a flaming kick sends a fire wave; heals 3%. Costs 25.' },
    s2: { name: 'SOLAR SURGE', desc: 'A golden solar sphere between her hands, thrown forward. Costs 20.' },
    s3: { name: 'RENEWABLE OVERDRIVE', desc: 'Solar and wind aura: +20% speed, +15% power, 4s. Costs 25.' },
    ult: { name: 'RISE OF THE PHOENIX', desc: 'The arena dims, solar flames gather, and a pixel-fire phoenix follows her finishing kick. Blockable.', type: 'release', stages: [24, 64, 90, 104, 132], fmap: { prep: 0, charge: 1, overload: 1, release: [2, 2], recover: 3 }, look: 'phoenix', total: 40, banner: 'RISE OF THE PHOENIX', w: 120, h: 84, vs: 1.7, speed: 12, dim: 0.5 },
    strengths: ['Heavy kicks', 'Resilient', 'Fire pressure'], weaknesses: ['Short range', 'Needs to close in'],
    intro: 'Burn bright, or do not burn at all.', win: 'THE PHOENIX ALWAYS RISES.',
    emote: { txt: '*warms her hands in a flame*', f: 0 }, winStyle: 'calm', newArt: true,
    ai: { far: 's2', mid: 's2', close: 's1', ultR: 900 }
  },
  {
    id: 'bayan', name: 'BAYAN', short: 'BAYAN', title: 'THE QUIET BLUEPRINT', arch: 'AGILE TECHNICIAN',
    bio: 'Petite, clever Syrian student. Nervous before the talk, fearless once she starts explaining.',
    col: '#b79cff', col2: '#c9d4e6', rate: { atk: 3, spd: 5, def: 2, spc: 4, rng: 3 },
    hp: 92, pow: 0.95, defm: 1.0, walk: 5.0, jump: -16.5, chain: 3, fs: 0, fr: 1, reach: 1.0, dash: { spd: 13, t: 12 },
    s1: { name: 'PRESENTATION PANIC', desc: 'Violet pulse that shoves close opponents away. Costs 20.' },
    s2: { name: 'BLUEPRINT PRECISION', desc: 'A precise grid fires a narrow geometric arrow. Costs 20.' },
    s3: { name: 'CONFIDENCE MODE', desc: '+15% speed, +10% attack for 4s. Costs 25.' },
    ult: { name: 'THE PERFECT PRESENTATION', desc: 'The slides unfold into a luminous pavilion, then a violet-blue shockwave. Blockable.', type: 'release', stages: [26, 70, 96, 112, 138], fmap: { prep: 0, charge: 1, overload: 1, release: [2, 2], recover: 3 }, look: 'pavilion', stage: 'pavilion', glow: 'rgba(159,216,255,0.5)', orbit: 'blueprint', total: 40, banner: 'THE PERFECT PRESENTATION', w: 100, h: 80, vs: 1.6, speed: 11, dim: 0.5 },
    strengths: ['Fast', 'Precise arrow', 'Small target'], weaknesses: ['Fragile', 'Short reach'],
    intro: 'Let me begin with the first slide.', win: 'THE PRESENTATION WENT PERFECTLY.',
    emote: { txt: '*adjusts her notes*', f: 0 }, winStyle: 'calm', newArt: true,
    ai: { far: "s2", mid: "s2", close: "s1", ultR: 950 }
  },
  {
    id: 'rand', name: 'RAND', short: 'RAND', title: 'THE UNREGISTERED ARCHITECT', arch: 'EVASIVE ARCHITECT',
    bio: 'Kind, newly arrived architecture student with no campus ID yet. Her doors open anyway.',
    col: '#8ff0e8', col2: '#e6fffb', rate: { atk: 2, spd: 4, def: 3, spc: 5, rng: 4 },
    hp: 96, pow: 0.95, defm: 0.98, walk: 4.8, jump: -16.5, chain: 3, fs: 0, fr: 1, reach: 1.15, dash: { spd: 12, t: 13 },
    s1: { name: 'ACCESS DENIED', desc: 'Holographic barrier absorbs one hit for 0.7s. Costs 20.' },
    s2: { name: 'CAMPUS SHORTCUT', desc: 'A doorway of light for a short hop. No damage. Costs 25.' },
    s3: { name: 'OPEN DESIGN', desc: 'Folded planes become a force wave. Costs 20.' },
    ult: { name: 'ACCESS GRANTED: MASTER KEY', desc: 'A giant campus key unlocks portals and releases a teal wave. Blockable.', type: 'release', stages: [26, 70, 96, 112, 138], fmap: { prep: 0, charge: 1, overload: 1, release: [2, 2], recover: 3 }, look: 'masterkey', stage: 'masterkey', glow: 'rgba(143,240,232,0.5)', orbit: 'door', total: 40, banner: 'ACCESS GRANTED: MASTER KEY', w: 104, h: 86, vs: 1.6, speed: 11, dim: 0.5 },
    strengths: ['Evasive', 'Barrier', 'Repositioning'], weaknesses: ['Low damage', 'Fragile'],
    intro: 'Excuse me, where is my ID card?', win: 'ACCESS GRANTED.',
    emote: { txt: '*searches her bag for the ID*', f: 0 }, winStyle: 'calm', newArt: true,
    ai: { far: "s3", mid: "s2", close: "s1", ultR: 1000 }
  },
  {
    id: 'mawadda', name: 'MAWADDA', short: 'MAWADDA', title: 'THE INK SAGE', arch: 'TACTICAL ARTIST',
    bio: 'Cultured Sudanese architecture student, older than her class, gifted at drawing and endlessly reading.',
    col: '#a45cc0', col2: '#f2c14e', rate: { atk: 3, spd: 2, def: 3, spc: 5, rng: 4 },
    hp: 100, pow: 1.0, defm: 0.95, walk: 4.2, jump: -16.5, chain: 3, fs: 0, fr: 1, reach: 1.1, dash: { spd: 11, t: 12 },
    s1: { name: 'LIVING SKETCH', desc: 'An ink line hardens into a solid projectile. Costs 20.' },
    s2: { name: 'LIBRARY OF WISDOM', desc: 'Floating pages block one hit for 2.5s. Costs 25.' },
    s3: { name: 'INK IMPRESSION', desc: 'A sigil that slows (-20%, 1.2s). Costs 25.' },
    ult: { name: 'THE LIVING LIBRARY', desc: 'A floating library assembles into an ink-and-gold wave. Blockable.', type: 'release', stages: [26, 70, 96, 112, 138], fmap: { prep: 0, charge: 1, overload: 1, release: [2, 2], recover: 3 }, look: 'library', stage: 'library', glow: 'rgba(242,193,78,0.5)', orbit: 'inkbolt', total: 40, banner: 'THE LIVING LIBRARY', w: 110, h: 86, vs: 1.6, speed: 11, dim: 0.5 },
    strengths: ['Mid-range control', 'Page shield', 'Slowing sigil'], weaknesses: ['Slow walker', 'Low burst'],
    intro: 'Let me sketch this out first.', win: 'THE LIBRARY IS NOW CLOSED.',
    emote: { txt: '*turns a page*', f: 0 }, winStyle: 'calm', newArt: true,
    ai: { far: "s1", mid: "s3", close: "s2", ultR: 1000 }
  },
  {
    id: 'dima', name: 'DIMA', short: 'DIMA', title: 'THE IRON DISCIPLINE', arch: 'DEFENSIVE COUNTER',
    bio: 'Palestinian architecture student, tall and serious. Never misses a lecture, never misses a deadline.',
    col: '#e8456b', col2: '#aab4c2', rate: { atk: 4, spd: 2, def: 5, spc: 3, rng: 3 },
    hp: 112, pow: 1.05, defm: 0.88, walk: 4.0, jump: -16.5, chain: 3, fs: 0, fr: 1, reach: 1.1, dash: { spd: 11, t: 12 },
    s1: { name: 'ZERO ABSENCE', desc: 'Timed focus guard for one hit, 0.7s; early hits answer back. Costs 20.' },
    s2: { name: 'STRUCTURAL PRESSURE', desc: 'A dense force formation pushes forward. Costs 25.' },
    s3: { name: 'SILENT FURY', desc: '+18% physical damage for 4s. Costs 25.' },
    ult: { name: 'FINAL DEADLINE', desc: 'A huge steel structure aligns, then a crimson-and-steel shockwave. Blockable.', type: 'release', stages: [26, 70, 96, 112, 138], fmap: { prep: 0, charge: 1, overload: 1, release: [2, 2], recover: 3 }, look: 'deadline', stage: 'deadline', glow: 'rgba(232,69,107,0.45)', orbit: 'press', total: 40, banner: 'FINAL DEADLINE', w: 112, h: 90, vs: 1.6, speed: 11, dim: 0.5 },
    strengths: ['Tough', 'Counters', 'Hits hard'], weaknesses: ['Slow', 'Short range'],
    intro: 'I was here before the lecture started.', win: 'DEADLINE MET.',
    emote: { txt: '*checks the attendance sheet*', f: 0 }, winStyle: 'calm', newArt: true,
    ai: { far: "s2", mid: "s2", close: "s1", ultR: 900 }
  },
  {
    id: 'dima_cousin', name: 'ROAA', ar: 'رؤى', short: 'ROAA', title: 'THE SILENT CIRCUIT', arch: 'TECH CONTROLLER',
    bio: 'A brilliant, reserved Mechatronics student who turns robotics, automation and precise calculation into combat. Every move is calculated.',
    col: '#2fd8ff', col2: '#8a5cff', rate: { atk: 3, spd: 4, def: 3, spc: 5, rng: 3 },
    hp: 98, pow: 1.0, defm: 0.98, walk: 4.6, jump: -16.5, chain: 3, fs: 0, fr: 1, reach: 1.1, dash: { spd: 12, t: 12 },
    s1: { name: 'SENSOR LOCK', desc: 'Scan beam marks you 3s: her next hit does +15% once. Costs 20.' },
    s2: { name: 'SERVO STRIKE', desc: 'A holographic actuator drives a forward strike. Costs 25.' },
    s3: { name: 'AUTOMATION FIELD', desc: 'One-trigger sensor field with a small pulse. Costs 25.' },
    ult: { name: 'SILENT SYSTEM OVERRIDE', desc: 'A mechatronics network activates and releases a cyan-violet wave. Blockable.', type: 'release', stages: [26, 70, 96, 112, 138], fmap: { prep: 0, charge: 1, overload: 1, release: [2, 2], recover: 3 }, look: 'override', stage: 'override', glow: 'rgba(47,216,255,0.45)', orbit: 'geo', total: 40, banner: 'SILENT SYSTEM OVERRIDE', w: 110, h: 86, vs: 1.6, speed: 11, dim: 0.5 },
    strengths: ['Marks targets', 'Servo strike', 'Traps'], weaknesses: ['Needs setup', 'Low burst'],
    intro: 'System online.', win: 'OVERRIDE COMPLETE.',
    emote: { txt: '*reads a sensor display*', f: 0 }, winStyle: 'calm', newArt: true,
    ai: { far: "s1", mid: "s2", close: "s2", ultR: 950 }
  },
  {
    id: 'maha', name: 'MAHA', ar: 'مها', short: 'MAHA', title: 'THE SILENT VERDICT', arch: 'PSYCHIC PRECISION',
    bio: 'A brilliant, reserved student whose silence hides extraordinary intelligence. When Maha finally speaks, psychic and sonic energy follows.',
    col: '#8f7bff', col2: '#38d8ff', rate: { atk: 3, spd: 5, def: 3, spc: 5, rng: 3 },
    hp: 96, pow: 1.0, defm: 1.0, walk: 5.2, jump: -16.5, chain: 3, fs: 0, fr: 1, reach: 0.95, dash: { spd: 13, t: 12 },
    s1: { name: 'SILENT PRESSURE', desc: 'Psychic pressure wave: pushes back and slows 25% for 1.5s. Costs 20.' },
    s2: { name: 'SHARP REPLY', desc: 'A fast, narrow sonic projectile that interrupts. Costs 25.' },
    s3: { name: 'TOP STUDENT FOCUS', desc: '+20% speed, +15% attack, 15% faster recovery, 4s. Costs 25.' },
    ult: { name: 'FINAL VERDICT', desc: 'Silence, concentration, then a psychic-sonic shockwave. Blockable.', type: 'release', stages: [26, 70, 96, 112, 138], fmap: { prep: 0, charge: 1, overload: 1, release: [2, 2], recover: 3 }, look: 'verdict', total: 43, banner: 'FINAL VERDICT', w: 108, h: 84, vs: 1.7, speed: 12, dim: 0.55, hush: true },
    strengths: ['Fast and precise', 'Mid-range control', 'Tactical counters'], weaknesses: ['Short reach', 'Weak to heavy hits', 'Needs timing'],
    intro: '...', win: 'THE VERDICT IS FINAL.',
    emote: { txt: '*quietly adjusts her glasses*', f: 0 }, winStyle: 'calm', newArt: true,
    ai: { far: 's2', mid: 's1', close: 's3', ultR: 1000 }
  },
  /* ---- v9: Mechatronics batch + Yassin (4x4 sheets: 12 sp1 · 13 sp2 · 14 sp3 · 15 ultimate, see ultF) ---- */
  {
    id: 'layan', name: 'LAYAN ADEL', short: 'LAYAN', title: 'THE YEMENI LENS', arch: 'FLASH DUELIST',
    bio: 'Yemeni mechatronics student and top of her class. Kind, sweet, never without her camera... or her jambiya.',
    col: '#d8344a', col2: '#3a5cc8', rate: { atk: 4, spd: 4, def: 2, spc: 4, rng: 3 },
    hp: 96, pow: 1.0, defm: 1.0, walk: 4.7, jump: -17, chain: 3, fs: 0, fr: 0, reach: 1.0, dash: { spd: 14, t: 12 }, ultF: 15,
    s1: { name: 'JAMBIYA SLASH', desc: 'A quick silver arc with her Yemeni dagger.' },
    s2: { name: 'SAY CHEESE!', desc: 'A blinding camera flash right in front of her: stuns for a moment.' },
    s3: { name: 'INSTANT PHOTOS', desc: 'Throws three instant photos like playing cards.' },
    ult: { name: 'PHOTO SHOOT', desc: 'Flash, click, flash: she appears from every angle for the perfect shot.', type: 'flurry', style: 'photo', hits: 6, every: 8, dmg: 3, fin: { dmg: 12 }, total: 30, banner: 'PHOTO SHOOT!' },
    strengths: ['Stun setups', 'Fast close slash', 'Spread projectiles'], weaknesses: ['Below-average health', 'Flash is very short range'],
    intro: 'Smile, this one is for the album.', win: '*checks the photo* Perfect.',
    emote: { txt: '*raises her camera*', f: 2 }, winStyle: 'calm',
    ai: { far: 's3', mid: 's3', close: 's1', ultR: 900 }
  },
  {
    id: 'sidra', name: 'SIDRA SAMEH', short: 'SIDRA', title: 'THE CALM BEFORE THE STORM', arch: 'STORM COUNTER',
    bio: 'Syrian mechatronics student, first in her batch, and still upset about that half mark. Calm on the outside... until the storm.',
    col: '#ff7fae', col2: '#7fd8ff', rate: { atk: 3, spd: 3, def: 4, spc: 5, rng: 3 },
    hp: 98, pow: 0.98, defm: 0.97, walk: 4.3, jump: -16.5, chain: 3, fs: 0, fr: 0, reach: 1.0, dash: { spd: 12, t: 12 }, ultF: 15,
    s1: { name: 'STATIC SPARK', desc: 'A fast bolt of static from her fist: the opponent is shocked for a moment.' },
    s2: { name: 'CALM...', desc: 'Eyes closed, perfectly still. Hit her during it and the storm answers.' },
    s3: { name: '...THE STORM', desc: 'Her eyes snap open: wind and lightning burst around her.' },
    ult: { name: 'CALM BEFORE THE STORM', desc: 'She absorbs every hit in total calm, then releases a storm shockwave. Each absorbed hit adds power.', type: 'shock', art: 'storm', absorb: true, dmg: 24, total: 24, banner: 'CALM BEFORE THE STORM' },
    strengths: ['Counter play', 'Stuns', 'Strong ultimate vs pressure'], weaknesses: ['Slow walk', 'Needs reads'],
    intro: 'Only half a mark... it is fine. I am calm.', win: 'Top of the batch. Again.',
    emote: { txt: '*takes a calm breath*', f: 13 }, winStyle: 'calm',
    ai: { far: 's1', mid: 's1', close: 's3', ultR: 1100 }
  },
  {
    id: 'rawan', name: 'RAWAN', short: 'RAWAN', title: 'THE UNTOUCHABLE', arch: 'BOMB BRAWLER',
    bio: 'The strongest and funniest girl in the batch. Nobody takes her rights, and if she catches you, she roasts you.',
    col: '#ffd21a', col2: '#1a1a1a', rate: { atk: 5, spd: 3, def: 4, spc: 3, rng: 3 },
    hp: 108, pow: 1.1, defm: 0.95, walk: 4.1, jump: -16.5, chain: 3, fs: 0, fr: 1, reach: 1.05, dash: { spd: 13, t: 12 }, ultF: 15,
    s1: { name: 'SMILEY BOMB', desc: 'Lobs a yellow bomb that explodes where it lands.' },
    s2: { name: 'BOMB BOWLING', desc: 'Rolls three bombs along the floor.' },
    s3: { name: 'BIG BANG', desc: 'Stands in her own explosion: armored blast all around her.' },
    ult: { name: 'BOMB PARTY', desc: 'Arms up, laughing: a rain of yellow bombs and one giant explosion.', type: 'strikes', art: 'ybombs', n: 6, every: 10, dmg: 3.4, fin: 11, total: 31, banner: 'BOMB PARTY!' },
    strengths: ['Damage', 'Area control', 'Tough'], weaknesses: ['Slow', 'Bombs are easy to read'],
    intro: 'Who wants to be roasted first?', win: 'HAHAHA! Next!',
    emote: { txt: '*laughs and points at you*', f: 2 }, winStyle: 'calm',
    ai: { far: 's1', mid: 's2', close: 's3', ultR: 800 }
  },
  {
    id: 'sama', name: 'SAMA', short: 'SAMA', title: 'THE GENTLE ENGINEER', arch: 'ROBOTICS TINKERER',
    bio: 'Kind Egyptian mechatronics student. Always has a screwdriver, and her little robot always has her back.',
    col: '#6ab8ff', col2: '#1c3a78', rate: { atk: 3, spd: 4, def: 3, spc: 4, rng: 4 },
    hp: 100, pow: 1.0, defm: 1.0, walk: 4.5, jump: -17, chain: 3, fs: 0, fr: 0, reach: 1.0, dash: { spd: 13, t: 12 }, ultF: 15,
    s1: { name: 'GEAR TOSS', desc: 'A spinning metal gear that comes back like a boomerang.' },
    s2: { name: 'SPARK DRIVER', desc: 'A short electric jolt from her screwdriver that interrupts attacks.' },
    s3: { name: 'HELPER BOT', desc: 'Her little robot follows her and fires three shots.' },
    ult: { name: 'ROBOT ARM', desc: 'Giant robotic arms slam down one after another.', type: 'strikes', art: 'arms', n: 5, every: 10, dmg: 3.6, fin: 12, total: 30, banner: 'ROBOT ARM!' },
    strengths: ['Zoning', 'Helper robot', 'Balanced'], weaknesses: ['Average damage', 'Robot has a cooldown'],
    intro: 'Hi! Let me just tighten one screw first.', win: '*waves shyly* Good game!',
    emote: { txt: '*waves shyly*', f: 2 }, winStyle: 'calm',
    ai: { far: 's3', mid: 's1', close: 's2', ultR: 450 }
  },
  {
    id: 'sara', name: 'SARA', short: 'SARA', title: 'THE POWER BANK', arch: 'CALM CHARGER',
    bio: 'Very, very calm Sudanese mechatronics student. Loves English. Everyone borrows her power bank and it never comes back.',
    col: '#b48cff', col2: '#5dff9a', rate: { atk: 3, spd: 3, def: 4, spc: 5, rng: 4 },
    hp: 100, pow: 0.95, defm: 0.95, walk: 4.2, jump: -16.5, chain: 3, fs: 0, fr: 0, reach: 1.0, dash: { spd: 12, t: 12 }, meterGain: 1.1, ultF: 15,
    s1: { name: 'USB LASSO', desc: 'Whips a glowing charging cable forward: slows the opponent.' },
    s2: { name: 'FULL CHARGE', desc: 'Plugs into her power bank for 2s: up to +30 energy. Interrupted if hit.' },
    s3: { name: 'ENGLISH ONLY', desc: 'Fires the letters A, B and C at three heights.' },
    ult: { name: '100% CHARGED', desc: 'Eyes closed, totally calm... then a green lightning beam at full battery.', type: 'beam', style: 'volt', charge: 30, hits: 7, every: 6, dmg: 4.4, total: 31, banner: '100% CHARGED' },
    strengths: ['Energy gain', 'Zoning', 'Hard to rattle'], weaknesses: ['Low damage up close', 'Charge can be interrupted'],
    intro: 'Please give me my power bank back.', win: '*calmly closes her book*',
    emote: { txt: '*reads a few lines of English*', f: 2 }, winStyle: 'calm',
    ai: { far: 's3', mid: 's1', close: 's1', ultR: 1100 }
  },
  {
    id: 'yassin', name: 'YASSIN', short: 'YASSIN', title: 'THE MASTER BUILDER', arch: 'HELPFUL ARCHITECT',
    bio: 'Architecture student completely in love with building design. The most helpful person on campus: ask and it is done.',
    col: '#e0603a', col2: '#4a8cff', rate: { atk: 4, spd: 3, def: 4, spc: 3, rng: 3 },
    hp: 104, pow: 1.02, defm: 0.95, walk: 4.4, jump: -17, chain: 3, fs: 0, fr: 0, reach: 1.1, dash: { spd: 13, t: 12 }, ultF: 15,
    s1: { name: 'T-SQUARE SWING', desc: 'A wide swing with his big T-square ruler.' },
    s2: { name: 'BRICK WALL', desc: 'Raises a brick arch that blocks attacks and knocks up anyone standing there.' },
    s3: { name: 'HELPING HAND', desc: 'Always ready to help: heals 8%, +15 energy and takes 20% less damage for 4s.' },
    ult: { name: 'MASTER BUILDER', desc: 'Blueprint lines become a real building: bricks and steel beams crash down.', type: 'strikes', art: 'bricks', n: 5, every: 10, dmg: 3.6, fin: 12, total: 30, banner: 'MASTER BUILDER' },
    strengths: ['Sustain', 'Walls', 'Wide reach'], weaknesses: ['No fast projectile', 'Average speed'],
    intro: 'Need help with anything? After this, I mean.', win: 'Another masterpiece.',
    emote: { txt: '*unrolls a blueprint lovingly*', f: 2 }, winStyle: 'calm',
    ai: { far: 's2', mid: 's2', close: 's1', ultR: 450 }
  },
  /* ---- v10: Sondos, Lina, Maryam Ahmad, Maryam Radwan, Hadeel, Asmaa (4x4 sheets: 12 sp1 · 13 sp2 · 14 sp3 · 15 ultimate) ---- */
  {
    id: 'sondos', name: 'SONDOS', short: 'SONDOS', title: 'THE QUIET SECRET KEEPER', arch: 'SECRET HUNTER',
    bio: 'Endlessly curious and always calm. She knows every secret on campus, and she never says a word about them... unless she has to.',
    col: '#b48cff', col2: '#2fc8b8', rate: { atk: 3, spd: 3, def: 3, spc: 5, rng: 4 },
    hp: 98, pow: 0.96, defm: 1.0, walk: 4.3, jump: -16.5, chain: 3, fs: 0, fr: 0, reach: 1.0, dash: { spd: 12, t: 12 }, ultF: 15,
    s1: { name: 'EYE SPY', desc: 'The magnifying glass reveals a glowing eye that stuns the target for a moment.' },
    s2: { name: 'I KNOW YOUR SECRET...', desc: 'A whispered secret right in front of her: the opponent freezes in shock.' },
    s3: { name: 'SECRET NOTES', desc: 'Flicks a fan of three secret notes forward.' },
    ult: { name: 'BOOK OF SECRETS', desc: 'A giant book opens, hundreds of eyes and pages surround the opponent for a purple-gold barrage.', type: 'portal', style: 'pages', total: 30, banner: 'BOOK OF SECRETS' },
    strengths: ['Stun setups', 'Spread projectiles', 'Strong ultimate'], weaknesses: ['Average health', 'Slow stun projectile'],
    intro: '...I already know how this ends.', win: 'Shh. That stays between us.',
    emote: { txt: '*finger to lips: shh*', f: 3 }, winStyle: 'calm',
    ai: { far: 's1', mid: 's3', close: 's2', ultR: 900 }
  },
  {
    id: 'lina', name: 'LINA', short: 'LINA', title: 'THE WALKING ENCYCLOPEDIA', arch: 'TRIVIA MAGE',
    bio: 'She has read everything, and remembers all of it. Ask her anything: the answer comes with three footnotes.',
    col: '#e0b030', col2: '#2a4a8a', rate: { atk: 3, spd: 3, def: 3, spc: 5, rng: 4 },
    hp: 98, pow: 0.98, defm: 1.0, walk: 4.2, jump: -16.5, chain: 3, fs: 0, fr: 0, reach: 1.0, dash: { spd: 12, t: 12 }, ultF: 15,
    s1: { name: 'BOOK STACK', desc: 'Throws two heavy books forward.' },
    s2: { name: 'QUIZ TIME!', desc: 'A glowing question mark flies out: a wrong answer stuns the target.' },
    s3: { name: 'PAGE CYCLONE', desc: 'A cyclone of pages bursts out of her book and knocks everything nearby.' },
    ult: { name: 'THE GREAT ENCYCLOPEDIA', desc: 'A giant glowing encyclopedia: formulas, planets and facts crash down together.', type: 'strikes', art: 'symbols', n: 5, every: 12, dmg: 4, fin: 11, total: 31, banner: 'THE GREAT ENCYCLOPEDIA' },
    strengths: ['Mid-range control', 'Stun setups', 'Strong area attack'], weaknesses: ['Average speed', 'Short reach in melee'],
    intro: 'Fun fact: you are about to lose.', win: 'Actually, I knew that would happen.',
    emote: { txt: '*pushes her glasses up*', f: 1 }, winStyle: 'calm',
    ai: { far: 's1', mid: 's2', close: 's3', ultR: 900 }
  },
  {
    id: 'maryam_ahmad', name: 'MARYAM AHMAD', short: 'MARYAM A.', title: 'THE PASTA ENGINEER', arch: 'PASTA BRAWLER',
    bio: 'Architecture student, full-time drama queen and part-time chef. She cries easily and fights even harder, and her pasta is unbeatable.',
    col: '#e8a030', col2: '#c0392b', rate: { atk: 4, spd: 3, def: 3, spc: 4, rng: 3 },
    hp: 102, pow: 1.02, defm: 0.97, walk: 4.2, jump: -16.5, chain: 3, fs: 0, fr: 0, reach: 1.05, dash: { spd: 12, t: 12 }, ultF: 15,
    s1: { name: 'SPAGHETTI LASSO', desc: 'A long glowing rope of spaghetti whips out with great reach.' },
    s2: { name: 'PASTA POT SLAM', desc: 'Slams a huge steaming pot down: sauce splashes and knocks the target up.' },
    s3: { name: 'PENNE & MEATBALLS', desc: 'Throws giant penne and meatballs in a spread.' },
    ult: { name: 'SPAGHETTI TSUNAMI', desc: 'She bursts into tears and a gigantic wave of pasta, meatballs and sauce hits everything.', type: 'strikes', art: 'meatball', n: 6, every: 10, dmg: 3.4, fin: 12, total: 32, banner: 'SPAGHETTI TSUNAMI!' },
    strengths: ['Long reach special', 'Heavy pot slam', 'Strong ultimate'], weaknesses: ['Cries when hit (no armor)', 'Average speed'],
    intro: 'The pasta is almost ready... and so am I.', win: '*sniffles* ...Dinner is served.',
    emote: { txt: '*stirs the pot, wiping a tear*', f: 0 }, winStyle: 'calm',
    ai: { far: 's3', mid: 's1', close: 's2', ultR: 800 }
  },
  {
    id: 'maryam_radwan', name: 'MARYAM RADWAN', short: 'MARYAM R.', title: 'THE NEVER-STILL', arch: 'SPEED RUSHDOWN',
    bio: 'She literally cannot stay in one place. By the time you blink, she is already somewhere else.',
    col: '#3a8cff', col2: '#ff8a2a', rate: { atk: 4, spd: 5, def: 2, spc: 3, rng: 2 },
    hp: 94, pow: 0.96, defm: 1.06, walk: 5.0, jump: -17.5, chain: 3, fs: -1, fr: 0, reach: 1.0, dash: { spd: 15, t: 12 }, ultF: 15,
    s1: { name: 'SPEED DASH', desc: 'A sudden dash with afterimages straight through the target.' },
    s2: { name: 'FLYING KICK', desc: 'A diagonal jump-kick that knocks the opponent back.' },
    s3: { name: 'WHIRLWIND', desc: 'Spins so fast that a whirlwind hits everything around her.' },
    ult: { name: 'BLUR TORNADO', desc: 'A blur of afterimages strikes from every direction, then a final whirlwind.', type: 'flurry', style: 'illusion', hits: 7, every: 7, dmg: 3, fin: { dmg: 10 }, total: 31, banner: 'BLUR TORNADO!' },
    strengths: ['Very fast', 'Great dash and pressure', 'Strong close range'], weaknesses: ['Low health', 'No ranged attack'],
    intro: 'Sorry, can we start already? I cannot stand still.', win: 'Okay, that was fun. What is next?',
    emote: { txt: '*bounces on her toes*', f: 1 }, winStyle: 'calm',
    ai: { far: 's1', mid: 's2', close: 's3', ultR: 800 }
  },
  {
    id: 'hadeel', name: 'HADEEL', short: 'HADEEL', title: 'THE CAMPUS WALKER', arch: 'ZONER',
    bio: 'She walks all over campus every single day, and she turns every walk into a game. Step counter always on.',
    col: '#5fe0b0', col2: '#ffd23a', rate: { atk: 3, spd: 4, def: 3, spc: 4, rng: 4 },
    hp: 100, pow: 0.96, defm: 1.0, walk: 4.7, jump: -16.5, chain: 3, fs: 0, fr: 0, reach: 1.05, dash: { spd: 13, t: 12 }, ultF: 15,
    s1: { name: 'BALL THROW', desc: 'A hard, fast ball thrown straight ahead.' },
    s2: { name: 'FOOTPRINT STOMP', desc: 'A stomp sends a shockwave of giant footprints along the ground.' },
    s3: { name: 'HIGH ARC KICK', desc: 'Kicks the ball in a high arc that lands on top of the opponent.' },
    ult: { name: 'CAMPUS MARATHON', desc: 'A rain of giant footsteps and toys appears everywhere at once.', type: 'flurry', style: 'locations', hits: 7, every: 7, dmg: 3, fin: { dmg: 10 }, total: 31, banner: 'CAMPUS MARATHON!' },
    strengths: ['Zoning', 'Ground shockwave', 'Good mobility'], weaknesses: ['Average health', 'Weak up close'],
    intro: 'Ten thousand steps today! Want to play?', win: 'Good game! ...Walk with me?',
    emote: { txt: '*tosses and catches the ball*', f: 0 }, winStyle: 'calm',
    ai: { far: 's1', mid: 's3', close: 's2', ultR: 900 }
  },
  {
    id: 'asmaa', name: 'ASMAA', short: 'ASMAA', title: 'THE STAR CHILD', arch: 'MAGICAL GUARD',
    bio: 'Calm and quiet, but a kid at heart. A plush star in her arms, a backpack full of cartoon stickers and a very big imagination.',
    col: '#ff9fd0', col2: '#9ad0ff', rate: { atk: 3, spd: 3, def: 4, spc: 4, rng: 4 },
    hp: 100, pow: 0.94, defm: 0.96, walk: 4.2, jump: -16.5, chain: 3, fs: 0, fr: 1, reach: 1.0, dash: { spd: 12, t: 12 }, ultF: 15,
    s1: { name: 'STAR WAND BEAM', desc: 'A pink star beam shoots from her wand.' },
    s2: { name: 'GIANT PLUSHIE', desc: 'Her plush grows into a giant guard that absorbs one hit and bursts into a shockwave.' },
    s3: { name: 'ROCKET & PLANET', desc: 'Throws a toy rocket and a planet ball forward.' },
    ult: { name: 'STARBURST OPENING', desc: 'A cartoon-opening burst: stars, planets and rockets crash down in rainbow light.', type: 'strikes', art: 'stars', n: 6, every: 10, dmg: 3.4, fin: 12, total: 32, banner: 'STARBURST OPENING!' },
    strengths: ['Guard armor', 'Ranged beam', 'Strong ultimate'], weaknesses: ['Lower damage', 'Slow startup'],
    intro: 'Can we play? Just one round, I promise.', win: 'Yay! Again, again!',
    emote: { txt: '*hugs her plush star*', f: 0 }, winStyle: 'calm',
    ai: { far: 's1', mid: 's3', close: 's2', ultR: 900 }
  }
];
/* pre-fight interactions: key "a|b" (either order handled), lines spoken by a then b */
const INTERACT = {
  'makki|mohamed_ahmed': ['READY, GRANDPA?', "I'M ONLY TWO YEARS OLDER!"],
  'ramy|yazan': ["BRO, I DIDN'T STUDY!", 'THEN HOW DID YOU GET AN A+?'],
  'azazy|som3a': ['ISMAIL, WHERE WERE YOU?', 'I WAS NEVER HERE.'],
  'ramy|agdda7': ['Heard you are getting married, Abdullah?', 'AGDDA7!!!'],
  'shibob|maher': ['I never let one in.', 'Then this is my first.'],
  'alaa|mohamed_ahmed': ['*smiles innocently*', 'Wait... is that MY ruler?!'],
  'maloka|barbry': ['*beep?*', '*boop.*'],
  'lina|sondos': ['I read about your secret collection in a book.', '...Shh. That book does not exist.'],
  'maryam_ahmad|asmaa': ['Do you want some pasta?', 'Only if I can have the star-shaped one!'],
  'maryam_radwan|hadeel': ['Race you to the cafeteria!', 'I already walked there twice today.'],
  'beshoy|yazan': ['(opens notebook)', 'I already sent the summary, Beshoy.'],
  'marwan_hany|som3a': ['Has anyone seen Som3a?', 'I WAS NEVER HERE.'],
  'taha|marwan_hany': ['Need a ride to the lecture?', 'Lecture? Never heard of it.'],
  'hassan|ramy': ['Did I tell you about the lion?', 'Bro. That never happened.'],
  'joo_amr|hassan': ['*yawn* Is this another story?', 'This one is TRUE, I swear!'],
  'bassem|azazy': ['I calculated a brilliant move!', 'Your algorithm has a bug.'],
  'eyad_kareem|barbry': ['...', '...'],
  'lattouf|maher': ['I really do not want to hurt you.', 'Then it will be easy.'],
  'kind_overclocker|obaid': ['Teaching assistant, you are late for office hours.', 'Professor, I am exactly on time. The fight starts now.'],
  'obaid|yazan': ['Class rep. Show me your A+.', 'I already sent the summary.'],
  'kind_overclocker|azazy': ['Your code has a bug.', 'It is a feature, Doctor!'],
  'haneen|maryam': ['Let me put it persuasively: please lose.', 'Persuade the fire, then.'],
  'haneen|obaid': ['Your logic is flawed, Knight.', 'Then draw me a better blueprint.'],
  'agdda7|bassem': ['AGDDA7!!!', 'Who sent that in the group chat?!'],
  'layan|sidra': ['*sends 14 stickers*', 'Layan. We are in a fight.'],
  'sara|rawan': ['Can I have my power bank back?', 'What power bank? HAHAHA'],
  'sidra|sara': ['I lost half a mark...', 'You still came first, Sidra.'],
  'rawan|sidra': ['Crying over half a mark again?', 'I am CALM.'],
  'sama|layan': ['Can I fix your camera?', 'Only if I can take your picture.'],
  'yassin|mohamed_ahmed': ['Need help with that project?', 'Only if the design is mine.'],
  'yassin|sara': ['Need anything? A hand?', 'Just my power bank.'],
  'rawan|yassin': ['Build a wall, I will blow it up.', 'Then I will build it again.']
};
function interactionFor(a, b) {
  if (INTERACT[a + '|' + b]) return { first: 0, lines: INTERACT[a + '|' + b] };
  if (INTERACT[b + '|' + a]) return { first: 1, lines: INTERACT[b + '|' + a] };
  if (a === 'hamza' && b !== 'hamza') return { first: 0, lines: ['TEA FIRST?', 'After I win.'] };
  if (b === 'hamza' && a !== 'hamza') return { first: 1, lines: ['TEA FIRST?', 'After I win.'] };
  return null;
}

/* =====================================================================
   DATA: fighters, arenas, achievements, assets
   Every fighter is data: stats + move builders. One engine runs all 8.
   ===================================================================== */
const CHARS = ROSTER;
const CHAR_BY = {}; CHARS.forEach((c, i) => { CHAR_BY[c.id] = c; c.idx = i; });
const nameOf = d => (S.names[d.id] || d.name).toUpperCase().slice(0, S.names[d.id] ? 16 : 40);
/* roster-card label: long official names (THE KIND OVERCLOCKER, OBAID — THE KNIGHT OF LOGIC) fall back to the short name so they fit a card */
const cardName = d => { const n = nameOf(d); return n.length <= 14 ? n : (d.short || n.slice(0, 14)); };

/* Arena registry: filled from ASSETS.arenaMeta (+ user-imported arenas) at load time. Entry: {id,name,desc,song,light,fx,layers,...} */
const ARENAS = [];
const ARENA_FALLBACK = { id: 'x', name: 'ARENA', desc: '', song: 'b0', light: null, fx: ['dust'], layers: [] };

const ACH = [
  { id: 'first_win', name: 'FRESHMAN FURY', desc: 'Win your first match.' },
  { id: 'perfect', name: 'PERFECT ATTENDANCE', desc: 'Win a round without taking damage.' },
  { id: 'combo8', name: 'SYLLABUS SPEEDRUN', desc: 'Land an 8-hit combo.' },
  { id: 'ult_ko', name: 'FINAL EXAM', desc: 'Finish a round with an ultimate.' },
  { id: 'parry5', name: 'OFFICE HOURS', desc: 'Land 5 perfect blocks in one match.' },
  { id: 'comeback', name: 'ALL-NIGHTER', desc: 'Win a round with less than 10% health.' },
  { id: 'mirror', name: 'IDENTITY CRISIS', desc: 'Play a mirror match.' },
  { id: 'timeout', name: 'LATE SUBMISSION', desc: 'Win a round on time.' },
  { id: 'cpu_hard', name: "DEAN'S LIST", desc: 'Beat the CPU on Hard.' },
  { id: 'all8', name: 'FULL ENROLLMENT', desc: 'Win a match with every fighter on the roster.' },
  { id: 'konami', name: 'SECRET SYLLABUS', desc: 'Find the secret code on the title screen.' }
];
const ACHS = {
  got: store.get('ach', {}), wins: store.get('winsBy', {}),
  unlock(id) {
    if (this.got[id]) return; this.got[id] = Date.now(); store.set('ach', this.got);
    const a = ACH.find(x => x.id === id); if (a) UI.toast('ACHIEVEMENT UNLOCKED', a.name);
  },
  winWith(cid) { this.wins[cid] = 1; store.set('winsBy', this.wins); if (CHARS.every(c => this.wins[c.id])) this.unlock('all8'); }
};

/* ---------------- Assets ---------------- */
const A = { atlas: {}, alt: {}, white: {}, glow: {}, glowAlt: {}, full: {}, portrait: {}, logo: {}, fullAlt: {}, portraitAlt: {}, arenas: [] };
const ASSET_ISSUES = [];
function loadImg(src, label) {
  return new Promise(res => {
    const i = new Image();
    i.onload = () => res(i);
    i.onerror = () => { ASSET_ISSUES.push(label); const c = mkCanvas(64, 64); res(c); };
    i.src = src;
  });
}
function silhouette(im, col) {
  const c = mkCanvas(im.width, im.height), x = c.getContext('2d');
  x.drawImage(im, 0, 0); x.globalCompositeOperation = 'source-in'; x.fillStyle = col; x.fillRect(0, 0, c.width, c.height); return c;
}
/* Mirror-match palette: rotate clothing/effect hues, keep skin tones. */
function paletteSwap(im) {
  const c = mkCanvas(im.width, im.height), x = c.getContext('2d');
  x.drawImage(im, 0, 0);
  let d; try { d = x.getImageData(0, 0, c.width, c.height); } catch (e) { return c; }
  const p = d.data;
  const hue2 = (p_, q, t) => { if (t < 0) t += 1; if (t > 1) t -= 1; if (t < 1 / 6) return p_ + (q - p_) * 6 * t; if (t < 1 / 2) return q; if (t < 2 / 3) return p_ + (q - p_) * (2 / 3 - t) * 6; return p_; };
  for (let i = 0; i < p.length; i += 4) {
    if (p[i + 3] < 8) continue;
    const r = p[i] / 255, g = p[i + 1] / 255, b = p[i + 2] / 255;
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b), dd = mx - mn; let h = 0, s = 0; const l = (mx + mn) / 2;
    if (dd > 1e-4) { s = l > 0.5 ? dd / (2 - mx - mn) : dd / (mx + mn); h = mx === r ? ((g - b) / dd + (g < b ? 6 : 0)) : mx === g ? (b - r) / dd + 2 : (r - g) / dd + 4; h *= 60; }
    const skin = h >= 4 && h <= 33 && s > 0.2 && l > 0.16 && l < 0.88;
    if (skin) continue;
    let nh, ns = s, nl = l;
    if (s < 0.14) { nh = 165; ns = 0.12 + 0.4 * (1 - Math.abs(2 * l - 1)); }
    else nh = (h + 150) % 360;
    const H_ = nh / 360, q = nl < 0.5 ? nl * (1 + ns) : nl + ns - nl * ns, pp = 2 * nl - q;
    p[i] = hue2(pp, q, H_ + 1 / 3) * 255; p[i + 1] = hue2(pp, q, H_) * 255; p[i + 2] = hue2(pp, q, H_ - 1 / 3) * 255;
  }
  x.putImageData(d, 0, 0); return c;
}
/* custom art saved by the in-game importer (IndexedDB, per browser) */
const ARTDB = {
  db: null,
  open() { return new Promise(res => { try { const r = indexedDB.open('campusclash', 1); r.onupgradeneeded = () => r.result.createObjectStore('art'); r.onsuccess = () => { this.db = r.result; res(this.db); }; r.onerror = () => res(null); } catch (e) { res(null); } }); },
  async all() { const db = this.db || await this.open(); if (!db) return {}; return new Promise(res => { const out = {}; try { const tx = db.transaction('art'), st = tx.objectStore('art'), rq = st.openCursor(); rq.onsuccess = () => { const c = rq.result; if (c) { out[c.key] = c.value; c.continue(); } else res(out); }; rq.onerror = () => res(out); } catch (e) { res(out); } }); },
  async put(id, v) { const db = this.db || await this.open(); if (!db) throw new Error('storage unavailable'); return new Promise((res, rej) => { const tx = db.transaction('art', 'readwrite'); tx.objectStore('art').put(v, id); tx.oncomplete = res; tx.onerror = () => rej(tx.error); }); },
  async del(id) { const db = this.db || await this.open(); if (!db) return; return new Promise(res => { const tx = db.transaction('art', 'readwrite'); tx.objectStore('art').delete(id); tx.oncomplete = res; tx.onerror = res; }); }
};
const CUSTOM_ART = {};
async function loadCharArt(c, a) {
  c.frames = a.frames; c.hm = a.hm || 1; c.clips = (a.clips && a.frames.length >= (a.nFrames || 0)) ? a.clips : null;
  const [at, fu, po] = await Promise.all([loadImg(a.atlas, c.name + ' sprite sheet'), loadImg(a.full, c.name + ' full body'), loadImg(a.portrait, c.name + ' portrait')]);
  A.atlas[c.id] = at; A.full[c.id] = fu; A.portrait[c.id] = po;
  if (a.logo) { try { A.logo[c.id] = await loadImg(a.logo, c.name + ' emblem'); } catch (e) { } }
  for (const k in SILC) if (k.startsWith(c.id)) delete SILC[k];
  A.white[c.id] = silhouette(at, '#ffffff'); A.glow[c.id] = silhouette(at, c.col); A.alt[c.id] = paletteSwap(at); A.glowAlt[c.id] = silhouette(at, '#5fffe0');
  A.portraitAlt[c.id] = paletteSwap(po); A.fullAlt[c.id] = paletteSwap(fu);
}
async function loadArenas(tick, custom) {
  if (!custom) { try { custom = await ARTDB.all(); } catch (e) { custom = {}; } }
  const ar = (window.ASSETS && ASSETS.arenas) || [], meta = (window.ASSETS && ASSETS.arenaMeta) || [];
  ARENAS.length = 0; A.arenas.length = 0;
  let list = meta.map((m, i) => ({ ...ARENA_FALLBACK, ...m, src: ar[i] }));
  try { const ex = custom.__arenas; if (Array.isArray(ex)) for (const e of ex) list.push({ ...ARENA_FALLBACK, ...e, custom: true, src: e.src }); } catch (e) { }
  for (const m of list) {
    const im = m.src ? await loadImg(m.src, m.name) : null;
    if (!im) { const c = mkCanvas(W, H), x = c.getContext('2d'); const g = x.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#203'); g.addColorStop(1, '#402'); x.fillStyle = g; x.fillRect(0, 0, W, H); A.arenas.push(c); } else A.arenas.push(im);
    const L = [];
    for (const l of (m.layers || [])) { const li = await loadImg(l.src, m.name + ' layer'); L.push({ ...l, img: li }); }
    ARENAS.push({ ...m, layers: L, src: undefined });
    tick();
  }
}
async function loadAssets(progress) {
  let custom = {}; try { custom = await Promise.race([ARTDB.all(), new Promise(r => setTimeout(() => r({}), 1500))]); } catch (e) { }
  try { registerCustomFighters(custom); } catch (e) { console.error(e); }
  let done = 0; const metaN = ((window.ASSETS && ASSETS.arenaMeta) || []).length, total = CHARS.length + Math.max(1, metaN);
  for (const c of CHARS) {
    const a = custom[c.id] || (window.ASSETS && ASSETS[c.id]);
    if (custom[c.id]) CUSTOM_ART[c.id] = true;
    if (!a) { ASSET_ISSUES.push(c.name); c.missing = true; c.frames = Array(16).fill([0, 0, 64, 64, 32, 64]); const ph = mkCanvas(64, 64); A.atlas[c.id] = A.full[c.id] = A.portrait[c.id] = A.alt[c.id] = A.white[c.id] = A.glow[c.id] = A.glowAlt[c.id] = A.portraitAlt[c.id] = A.fullAlt[c.id] = ph; progress(++done / total); continue; }
    await loadCharArt(c, a); progress(++done / total);
  }
  await loadArenas(() => progress(++done / total), custom);
  try { await STORY.load(); } catch (e) { console.error('story assets', e); }
}
/* In-browser version of the asset pipeline: slices a 4x4 sheet, anchors feet, normalises facing & height */
function imgData(im) { const c = mkCanvas(im.width, im.height), x = c.getContext('2d'); x.drawImage(im, 0, 0); return { c, d: x.getImageData(0, 0, c.width, c.height).data, w: c.width, h: c.height }; }
function sliceSheetJS(im, hm = 1) {
  const { c: src, d, w, h } = imgData(im), al = (x, y) => d[(y * w + x) * 4 + 3];
  const colP = new Array(w).fill(0), rowP = new Array(h).fill(0);
  for (let y = 0; y < h; y += 2) for (let x = 0; x < w; x += 2) if (al(x, y) > 40) { colP[x]++; rowP[y]++; }
  const cuts = (P, L) => { const r = [0]; for (let k = 1; k < 4; k++) { const c0 = Math.round(L * k / 4), lo = Math.max(1, c0 - 70), hi = Math.min(L - 1, c0 + 70); let best = c0, bv = 1e9; for (let i = lo + (lo & 1); i < hi; i += 2) if (P[i] < bv || (P[i] === bv && Math.abs(i - c0) < Math.abs(best - c0))) { bv = P[i]; best = i; } r.push(best); } r.push(L); return r; };
  const cx = cuts(colP, w), cy = cuts(rowP, h), cells = [];
  for (let r = 0; r < 4; r++) for (let q = 0; q < 4; q++) {
    let x0 = 1e9, y0 = 1e9, x1 = -1, y1 = -1, sx = 0, n = 0;
    for (let y = cy[r]; y < cy[r + 1]; y++) for (let x = cx[q]; x < cx[q + 1]; x++) if (al(x, y) > 40) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; sx += x; n++; }
    if (n === 0) { x0 = cx[q]; x1 = cx[q] + 10; y0 = cy[r]; y1 = cy[r] + 10; }
    let fx = 0, fn = 0; const fy0 = Math.floor(y1 - (y1 - y0) * 0.12);
    for (let y = fy0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (al(x, y) > 40) { fx += x; fn++; }
    cells.push({ x0, y0, x1: x1 + 1, y1: y1 + 1, feet: fn ? fx / fn : (x0 + x1) / 2, cx: n ? sx / n : (x0 + x1) / 2 });
  }
  const facing = (cells[10].cx - cells[10].feet) + (cells[14].cx - cells[14].feet) >= 0 ? 1 : -1;
  const hs = cells.slice(0, 4).map(c => c.y1 - c.y0).sort((a, b) => a - b), idleH = (hs[1] + hs[2]) / 2 || 200;
  const scale = SPR_H * hm / idleH;
  const AW = 1024; let px = 0, py = 0, rowh = 0; const frames = [], dims = cells.map(c => [Math.max(1, Math.round((c.x1 - c.x0) * scale)), Math.max(1, Math.round((c.y1 - c.y0) * scale))]);
  dims.forEach(([cw, ch]) => { if (px + cw > AW) { px = 0; py += rowh + 2; rowh = 0; } frames.push([px, py, cw, ch]); px += cw + 2; rowh = Math.max(rowh, ch); });
  const atlas = mkCanvas(AW, py + rowh), ax = atlas.getContext('2d'); ax.imageSmoothingQuality = 'high';
  cells.forEach((c, i) => {
    const [fx, fy, cw, ch] = frames[i]; ax.save();
    if (facing < 0) { ax.translate(fx + cw, fy); ax.scale(-1, 1); ax.drawImage(src, c.x0, c.y0, c.x1 - c.x0, c.y1 - c.y0, 0, 0, cw, ch); }
    else ax.drawImage(src, c.x0, c.y0, c.x1 - c.x0, c.y1 - c.y0, fx, fy, cw, ch);
    ax.restore();
    const anchor = facing < 0 ? (c.x1 - c.feet) : (c.feet - c.x0);
    frames[i].push(Math.round(anchor * scale * 10) / 10, ch);
  });
  return { atlas: atlas.toDataURL('image/webp', 0.88), frames };
}
function cropScaled(im, maxW, maxH) {
  const { d, w, h } = imgData(im); let x0 = w, y0 = h, x1 = 0, y1 = 0;
  for (let y = 0; y < h; y += 2) for (let x = 0; x < w; x += 2) if (d[(y * w + x) * 4 + 3] > 30) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  if (x1 <= x0) { x0 = 0; y0 = 0; x1 = w; y1 = h; }
  const cw = x1 - x0 + 2, ch = y1 - y0 + 2, s = Math.min(1, maxW / cw, maxH / ch), c = mkCanvas(Math.round(cw * s), Math.round(ch * s));
  c.getContext('2d').drawImage(im, x0, y0, cw, ch, 0, 0, c.width, c.height); return c;
}
function staticFrames(fullCanvas, hm = 1) {
  // fallback when only a full-body image exists: 16 identical frames; the engine animates them procedurally
  const s = SPR_H * hm / fullCanvas.height, w = Math.round(fullCanvas.width * s), h = Math.round(fullCanvas.height * s), at = mkCanvas(w, h);
  at.getContext('2d').drawImage(fullCanvas, 0, 0, w, h);
  return { atlas: at.toDataURL('image/webp', 0.88), frames: Array.from({ length: 16 }, () => [0, 0, w, h, w / 2, h]) };
}
/* Tiny pixel-art sprites for pickups & props */
const PIX = {
  coffee: { pal: { w: '#f4efe6', b: '#6b3b1f', r: '#c0392b', s: '#ddd' }, rows: ['..s..s..', '...s..s.', 'wwwwwwww.', 'wbbbbbbww', 'wrrrrrrw.w', 'wrrrrrrw.w', 'wrrrrrrww', 'wwwwwwww.', '.wwwwww..'] },
  book: { pal: { r: '#2d6cdf', d: '#173d8a', p: '#f5f0dc', y: '#ffcf3a' }, rows: ['rrrrrrrrr', 'ryyyyyyrp', 'rrrrrrrrp', 'rryyyyrrp', 'rrrrrrrrp', 'rrrrrrrrp', 'ddddddddp', '.pppppppp'] },
  pizza: { pal: { c: '#e0a24a', y: '#ffd84a', r: '#d1342c', b: '#8a5a2b' }, rows: ['bbbbbbbbb', '.cyyryyc.', '.cyyyyyc.', '..cyryc..', '..cyyyc..', '...cyc...', '...cyc...', '....c....'] }
};
function pixSprite(k, sc = 4) {
  const d = PIX[k], w = Math.max(...d.rows.map(r => r.length)), c = mkCanvas(w * sc, d.rows.length * sc), x = c.getContext('2d');
  d.rows.forEach((r, y) => [...r].forEach((ch, xx) => { if (d.pal[ch]) { x.fillStyle = d.pal[ch]; x.fillRect(xx * sc, y * sc, sc, sc); } }));
  return c;
}

/* =====================================================================
   MOVES: generic normals + each fighter's specials (data + small hooks)
   Frame indices in sprite sheets: 0-3 idle, 4-7 walk, 8-11 punch, 12-15 energy blast
   ===================================================================== */
function strike(o) {
  return Object.assign({
    type: 'strike', kind: 'light', startup: 5, active: 3, recovery: 9, dmg: 4, hs: 15, bs: 9, kb: 3, lift: 0, gd: 6, meter: 5,
    box: [12, -150, 72, 44], anim: { s: [8, 9], a: 10, r: 11 }, sfx: 'punch', lunge: 0, cancel: 1
  }, o);
}
function buildMoves(d) {
  const fs = d.fs || 0, fr = d.fr || 0, M = {}, R = d.reach || 1;
  M.light = strike({ kind: 'light', startup: 5 + fs, recovery: 9 + fr, dmg: 4.2, lunge: 2.2, box: [12, -150, 72 * R, 44] });
  M.lightFin = strike({ kind: 'lightfin', startup: 6 + fs, active: 4, recovery: 14 + fr, dmg: 5.6, hs: 20, kb: 9, gd: 10, lunge: 4, box: [12, -155, 80 * R, 50], cancel: 1, hitstop: 6, shake: 3 });
  M.heavy = strike({
    kind: 'heavy', startup: 12 + fs * 2, active: 4, recovery: 20 + fr * 2, dmg: 9.5, hs: 24, bs: 14, kb: 10, gd: 24, meter: 9,
    box: [8, -165, 96 * R, 64], anim: { s: [8, 9], a: 10, r: 11 }, sfx: 'heavy', lunge: 5, heavy: true, hitstop: 9, shake: 7,
    knock: !!d.heavyKnock, cancel: 1
  });
  M.airLight = strike({ kind: 'air', startup: 4, active: 9, recovery: 6, dmg: 4.5, hs: 16, box: [4, -140, 74 * R, 70], air: true, cancel: 0 });
  M.airHeavy = strike({ kind: 'airheavy', startup: 7, active: 9, recovery: 10, dmg: 8, hs: 20, kb: 7, box: [4, -120, 86 * R, 80], air: true, heavy: true, sfx: 'heavy', hitstop: 7, shake: 4, anim: { s: [9], a: 10, r: 11 }, cancel: 0 });
  const K = KITS[d.id](d);
  ['s1', 's2', 's3'].forEach(k => { M[k] = Object.assign({ meter: 6 }, K[k], { kind: 'special', cancel: 0, slot: k }); M[k].name = d[k].name; });
  if (K.extra) Object.assign(M, K.extra);
  addCommonMoves(d, M);
  return M;
}
const blastAnim = { s: [12, 13], a: 14, r: 15 };
function spawnAt(f, dx, dy) { return { x: f.x + f.face * dx, y: f.y + dy * 1.16 }; }


/* =====================================================================
   COMMON MOVES: grab / throw (block + heavy up close).
   (The old weapon-drop / pickup system has been removed from the game.)
   ===================================================================== */
function addCommonMoves(d, M) {
  M.grab = {
    type: 'custom', kind: 'grab', startup: 4, active: 4, recovery: 22, anim: { s: [9], a: 10, r: 11 },
    frame: (t, f) => f.mData.held ? (f.mData.k < 14 ? 12 : 14) : t < 4 ? 9 : t < 8 ? 10 : 11,
    update(f, B, t) {
      const o = f.opp, D = f.mData;
      if (!D.held) {
        if (t >= 4 && t < 8 && o.grounded && Math.abs(o.x - f.x) < 125 && o.inv <= 0 && !o.dead && !o.hidden && !['down', 'getup', 'ko', 'victim', 'ult', 'roll'].includes(o.state)) {
          D.held = true; D.k = 0; D.dir = f.dirHeld() === -f.face ? -f.face : f.face;
          o.setState('victim'); o.move = null; SFX.grab(); B.fx.callout(f, D.dir === f.face ? 'GRAB!' : 'REVERSE TOSS!', '#fff'); B.hitstop = 5; B.fx.ring(o.x, o.y - 110, '#fff', 70);
        }
        return;
      }
      if (o.state !== 'victim') { f.endMove(); return; }
      f.mt = 3; const k = ++D.k; f.vx = 0;
      const front = D.dir === f.face, end = front ? 16 : 24;
      if (k <= 14) { o.x = clamp(f.x + f.face * 62, WALL_L, WALL_R); o.y = GROUND - k * 5; }
      else if (!front && k <= end) { const a = (k - 14) / (end - 14) * Math.PI; o.x = clamp(f.x + f.face * 62 * Math.cos(a), WALL_L, WALL_R); o.y = GROUND - 70 - 70 * Math.sin(a); }
      if (k === end) {
        B.hit(f, o, { dmg: 9, unblockable: true, knock: true, kb: 12, lift: -8, hs: 30, heavy: true, hitstop: 8, shake: 10, cx: o.x, cy: o.y - 60, sfx: 'heavy', meter: 10, col: '#fff', bounce: true });
        f.stats.throws++;
      }
      if (k >= end + 12) { f.endMove(); }
    }
  };
}


/* =====================================================================
   ABILITY TEMPLATES + 21 CHARACTER KITS
   Each kit returns { s1, s2, s3, extra? } move objects. Engine hooks used:
   cost (energy), counter/cw/onCounter, onDodge, dynamic(f), copyable, entities via B.ent().
   ===================================================================== */
const ANIM_CAST = { s: [12, 13], a: 14, r: 15 };
const ANIM_POSE = { s: [12, 13], a: 13, r: 0 };
function PROJ(o) {
  o.startup = o.startup || 12;
  return Object.assign({
    type: 'custom', copyable: true, cd: o.cd || 90, cost: o.cost || 0, startup: o.startup || 12, active: 1, recovery: o.recovery || 16, anim: o.anim || ANIM_CAST, air: !!o.air,
    update(f, B, t) {
      if (o.chargeFx && t < o.startup && t % 2 === 0) { const a = rnd(0, 6.28); const m = spawnAt(f, 60, o.dy || -125); B.fx.add({ x: m.x + Math.cos(a) * 50, y: m.y + Math.sin(a) * 50, vx: -Math.cos(a) * 4, vy: -Math.sin(a) * 4, life: 12, s: 5, col: o.col || f.col, add: 1 }); }
      if (t !== o.startup) return;
      const n = o.n || 1;
      for (let i = 0; i < n; i++) {
        const a = (i - (n - 1) / 2) * (o.spread || 0) + (o.angle || 0), sp = o.speed || 10, p = spawnAt(f, o.dx || 60, o.dy || -125);
        B.proj(Object.assign({ owner: f, type: 'fx', look: o.look || 'orb', glyph: o.glyph ? (Array.isArray(o.glyph) ? o.glyph[i % o.glyph.length] : o.glyph) : null, x: p.x, y: p.y + (o.stackY || 0) * (i - (n - 1) / 2), vx: f.face * sp * Math.cos(a), vy: sp * Math.sin(a), w: o.w || 44, h: o.h || 36, dmg: o.dmg, hs: o.hs || 18, kb: o.kb != null ? o.kb : 6, gd: o.gd || 14, life: o.life || 140, col: o.col || f.col }, o.p || {}));
      }
      (SFX[o.sfx] || SFX.special)();
    }
  }, o.extra || {});
}
/* SEQ: a special that releases several projectiles one after another, each with its own height / speed / damage / collision.
   shots[i].t is the tick (after startup) of that shot's release - the animation event; the move stays "active" until the last one. */
function SEQ(o) {
  const last = Math.max.apply(null, o.shots.map(q => q.t || 0));
  return {
    type: 'custom', copyable: true, cd: o.cd, cost: o.cost || 0, startup: o.startup, active: last + 2, recovery: o.recovery, anim: ANIM_CAST,
    update(f, B, t) {
      if (t === 0 && o.sfx0) (SFX[o.sfx0] || SFX.special)();
      if (o.chargeFx && t < o.startup && t % 3 === 0) { const m = spawnAt(f, 55, -135), a = rnd(0, 6.28); B.fx.add({ x: m.x + Math.cos(a) * 46, y: m.y + Math.sin(a) * 46, vx: -Math.cos(a) * 3.5, vy: -Math.sin(a) * 3.5, life: 12, s: 4, col: o.col }); }
      o.shots.forEach((q, i) => {
        if (t !== o.startup + (q.t || 0)) return;
        const p = spawnAt(f, q.dx != null ? q.dx : 60, q.dy);
        B.proj(Object.assign({ owner: f, type: 'fx', look: q.look || o.look, glyph: q.glyph, x: p.x, y: p.y, vx: f.face * q.speed, vy: q.vy || 0, w: q.w || o.w, h: q.h || o.h, dmg: q.dmg, hs: o.hs || 14, kb: o.kb != null ? o.kb : 3, gd: o.gd || 8, life: o.life || 90, col: o.col, idx: i }, o.p || {}, q.p || {}));
        B.fx.ring(p.x, p.y, o.col, 46); (SFX[o.sfx] || SFX.special)();
      });
    }
  };
}
function BUFF(o) {
  o.startup = o.startup || 14;
  return {
    type: 'custom', cd: o.cd || 480, cost: o.cost || 0, startup: o.startup || 14, active: 1, recovery: o.recovery || 10, anim: o.anim || ANIM_POSE,
    update(f, B, t) {
      if (o.during) o.during(f, B, t);
      if (t !== o.startup) return;
      for (const k in o.buffs) f.setBuff(k, o.buffs[k][0], o.buffs[k][1]);
      if (o.meter) f.gainMeter(o.meter, true);
      B.fx.callout(f, o.call || 'POWER UP', o.col || f.col); B.fx.ring(f.x, f.y - 110, o.col || f.col, 130); B.fx.flare(f.x, f.y - 110, o.col || f.col, 120);
      (SFX[o.sfx] || SFX.guard)(); if (o.after) o.after(f, B);
    }
  };
}
function WALL(o) {
  o.startup = o.startup || 10;
  return {
    type: 'custom', cd: o.cd || 300, cost: o.cost || 0, startup: o.startup || 10, active: 1, recovery: o.recovery || 12, anim: ANIM_CAST,
    update(f, B, t) {
      if (t !== o.startup) return;
      B.ents.forEach(e => { if (e.type === 'wall' && e.owner === f) e.life = Math.min(e.life, 10); });
      const x = clamp(f.x + f.face * (o.dx || 115), WALL_L + 20, WALL_R - 20);
      B.ent({ type: 'wall', owner: f, x, w: o.w || 44, h: o.h || 215, hp: o.hp || 3, maxHp: o.hp || 3, life: o.life || 240, look: o.look || 'holo', col: o.col || f.col, push: o.push || 0, tick: o.tick || 0 });
      B.fx.ring(x, GROUND - 100, o.col || f.col, 120); SFX.guard();
      if (o.spawnHit) B.aoe(f, x, GROUND, 50, 220, Object.assign({ col: o.col || f.col }, o.spawnHit));
    }
  };
}
function DASH(o) {
  return strike(Object.assign({
    copyable: true, cd: 100, startup: 8, active: 18, recovery: 18, dmg: 9, hs: 22, kb: 10, knock: true, gd: 20, box: [-5, -175, 80, 170], sfx: 'heavy', heavy: true, hitstop: 8, shake: 6,
    frame: (t, f) => t < f.move.startup ? 5 : t < f.move.startup + f.move.active ? 6 : 11,
    update(f, B, t) {
      const m = f.move;
      if (o.armor && t === 2) f.armorHits = 1;
      if (o.inv && t < m.startup + o.inv) f.inv = Math.max(f.inv, 2);
      if (t >= m.startup && t < m.startup + m.active && !f.mHit) { f.vx = f.face * (o.speed || 14); if (t % 2 === 0) { f.addAfter(); B.fx.streak(f.x - f.face * 40, f.y - rnd(30, 180), f.face); } if (o.trail) o.trail(f, B, t); }
      if (t >= m.startup + m.active) { f.vx *= 0.75; f.armorHits = 0; }
    },
    onHit(f) { f.vx = f.face * 2; f.armorHits = 0; },
    pose: (t, f) => t >= f.move.startup && t < f.move.startup + f.move.active ? { rot: 0.16 } : null
  }, o));
}
function COUNTER(o) {
  const from = o.from || 3, win = o.window || 34;
  return {
    type: 'custom', counter: true, cw: [from, from + win], cd: o.cd || 140, cost: o.cost || 0, startup: from, active: win, recovery: o.recovery || 24,
    anim: { s: [o.pf != null ? o.pf : 0], a: o.pf != null ? o.pf : 0, r: 11 }, frame: o.frame, pose: o.pose, label: o.label, onCounter: o.on,
    update(f, B, t) { if (t === 0) SFX.special(); if (o.during) o.during(f, B, t); }
  };
}
/* standard counter responses */
const CTR = {
  strikeBack(hitKey, txt, col) {
    return (def, att, o, B) => {
      SFX.parry(); B.fx.callout(def, txt, col || def.col); B.hitstop = 10; B.fx.ring(def.x, def.y - 110, col || def.col, 120);
      if (o.proj) { const p = o.proj; p.owner = def; p.vx = -p.vx * 1.15; p.dmg *= 1.2; p.target = null; p.boomerang = false; p.unblockable = false; def.endMove(); return 'counter'; }
      att.move = null; att.setState('stun'); att.stunT = 30; att.mConnected = true; def.doMove(def.M[hitKey]); return 'counter';
    };
  },
  dodgeBehind(txt) {
    return (def, att, o, B) => {
      SFX.teleport(); B.fx.callout(def, txt, def.col); B.fx.glitter(def.x, def.y - 100, 14);
      const src = o.proj ? o.proj.x : att.x; const side = Math.sign(def.x - src) || 1;
      def.x = clamp(src - side * 90, WALL_L, WALL_R); def.face = src > def.x ? 1 : -1; def.inv = 24; def.endMove(); def.alpha = 1;
      B.fx.glitter(def.x, def.y - 100, 14); return 'counter';
    };
  }
};
function TELE(o) {
  return strike(Object.assign({
    cd: 150, startup: 16, active: 5, recovery: 18, dmg: 8.5, hs: 22, kb: 8, gd: 18, box: [8, -165, 88, 64], hitstop: 7, shake: 4,
    frame: t => t < 10 ? 12 : t < 16 ? 9 : t < 21 ? 10 : 11,
    update(f, B, t) {
      if (t === 0) SFX.teleport();
      if (t < 10) { f.alpha = 1 - t / 10; (o.fx || ((f, B) => B.fx.glitter(f.x, f.y - 90, 2)))(f, B); }
      if (t >= 3 && t < 12) f.inv = Math.max(f.inv, 2);
      if (t === 10) {
        const op = f.opp, side = Math.sign(f.x - op.x) || 1; let nx;
        if (o.mode === 'near') nx = op.x + (Math.random() < 0.5 ? 1 : -1) * 80; else nx = op.x - side * 80;
        if (nx < WALL_L || nx > WALL_R) nx = op.x + side * 80;
        B.fx.glitter(f.x, f.y - 90, 18); f.x = clamp(nx, WALL_L, WALL_R); f.y = Math.min(f.y, GROUND); f.face = op.x > f.x ? 1 : -1; f.alpha = 1; B.fx.glitter(f.x, f.y - 90, 18); SFX.teleport();
      }
    }
  }, o));
}
function DODGE(o) {
  return {
    type: 'custom', cd: o.cd || 110, cost: 0, startup: 1, active: o.dur || 16, recovery: o.recovery || 10, anim: { s: [o.pf || 6], a: o.pf || 6, r: 0 }, pose: o.pose, onDodge: o.onDodge,
    update(f, B, t) {
      if (t === 0) { const held = f.dirHeld(); f.mData.dir = o.dirFn ? o.dirFn(f, held) : (held || -f.face); SFX.whoosh(); B.fx.dust(f.x, GROUND, 6); }
      if (t < (o.dur || 16)) { f.inv = Math.max(f.inv, 2); f.vx = f.mData.dir * (o.speed || 12) * (1 - t / (o.dur || 16) * 0.4); if (t % 2 === 0) f.addAfter(); if (o.fx) o.fx(f, B, t); }
      else f.vx *= 0.7;
    }
  };
}
const SPLASH = (col, n = 8) => (B, p) => { B.fx.spark(p.x, Math.min(p.y, GROUND - 6), col, n, 4); };

/* ---------------- 23 kits ---------------- */
const KITS = {
  /* MAHA - psychic precision fighter. Damage budget (percent of 100-HP baseline): pressure wave 8 (+25% slow 1.5s), sharp reply 13, ultimate ~36. */
  maha: d => ({
    s1: PROJ({ cd: 300, cost: 20, startup: 16, recovery: 16, look: 'pressure', col: '#8f7bff', speed: 12, dmg: 10, w: 84, h: 100, dy: -112, sfx: 'psy', chargeFx: true, hs: 14, kb: 10, gd: 10, life: 26, p: { slowP: 1 } }),
    s2: PROJ({ cd: 270, cost: 25, startup: 14, recovery: 18, look: 'sonic', col: '#38d8ff', speed: 23, dmg: 16, w: 84, h: 30, dy: -126, sfx: 'zap', chargeFx: true, hs: 16, kb: 9, gd: 12, life: 38, p: { interrupt: 14, noClash: false } }),
    s3: BUFF({ cd: 600, cost: 25, startup: 14, recovery: 12, buffs: { speedUp: [240, 1.2], dmgUp: [240, 1.15], quick: [240, 1], focus: [240, 1] }, call: 'TOP STUDENT FOCUS!', col: '#38d8ff', sfx: 'chime' })
  }),
  /* BAYAN - compact technical fighter. Damage budget (percent of max HP, pre-tuning): panic pulse 8, grid arrow 11, ultimate ~33. */
  bayan: d => ({
    s1: {
      type: 'custom', cd: 300, cost: 20, startup: 14, active: 1, recovery: 20, anim: ANIM_CAST,
      update(f, B, t) {
        if (t === 0) SFX.chargeUp();
        if (t < 14 && t % 3 === 0) { const q = spawnAt(f, 18, -110); B.fx.add({ x: q.x + rnd(-50, 50), y: q.y + rnd(-60, 60), vy: -0.6, life: 14, s: 3, col: pick(['#b79cff', '#c9d4e6', '#2f8fe8']) }); }
        if (t === 14) { SFX.force(); B.fx.ring(f.x, f.y - 110, '#b79cff', 190); B.fx.ring(f.x, f.y - 110, '#c9d4e6', 120); B.fx.flare(f.x, f.y - 110, '#b79cff', 100, 8); B.aoe(f, f.x, GROUND, 150, 230, { dmg: 10, hs: 16, kb: 15, gd: 14, col: '#b79cff', sfx: 'heavy', hitstop: 6, shake: 5 }); }
      }
    },
    s2: PROJ({ cd: 240, cost: 20, startup: 18, recovery: 18, look: 'geo', col: '#b79cff', speed: 20, dmg: 13.5, w: 70, h: 26, dy: -120, sfx: 'digi', chargeFx: true, hs: 14, kb: 5, gd: 10, life: 40 }),
    s3: BUFF({ cd: 600, cost: 25, startup: 16, recovery: 12, buffs: { speedUp: [240, 1.15], dmgUp: [240, 1.1], conf: [240, 1] }, call: 'CONFIDENCE MODE!', col: '#b79cff', sfx: 'chime' })
  }),
  /* RAND - graceful evasive. Access Denied absorbs one eligible hit for 0.7s; Campus Shortcut is a short, clamped, invulnerable reposition; Open Design force wave ~12. */
  rand: d => ({
    s1: {
      type: 'custom', cd: 360, cost: 20, startup: 8, active: 1, recovery: 12, anim: ANIM_CAST,
      update(f, B, t) {
        if (t === 0) SFX.shieldUp();
        if (t === 8) { f.setBuff('gshield', 42, 1); f.bv.gshieldV = { dur: 42, kind: 'holo', col: '#8ff0e8', txt: 'ACCESS DENIED', txtP: 'ACCESS DENIED', perfect: 0 }; B.fx.ring(f.x + f.face * 60, f.y - 115, '#8ff0e8', 90); }
      }
    },
    s2: {
      type: 'custom', cd: 420, cost: 25, startup: 10, active: 6, recovery: 14, anim: ANIM_POSE,
      update(f, B, t) {
        if (t === 0) { f.mData.dir = f.dirHeld() || f.face; SFX.portal(); B.ent({ type: 'door', px: true, x: f.x, life: 26, col: '#8ff0e8' }); }
        if (t < 10) { f.alpha = 1 - t / 10; f.inv = Math.max(f.inv, 2); }
        if (t === 10) {
          const op = f.opp; let nx = clamp(f.x + f.mData.dir * 270, WALL_L + 30, WALL_R - 30);
          if (Math.abs(nx - op.x) < 70) nx = clamp(op.x + (Math.sign(f.x - op.x) || 1) * 90, WALL_L + 30, WALL_R - 30);
          f.x = nx; f.vx = 0; f.faceOpp(); f.alpha = 1; f.inv = Math.max(f.inv, 10); B.ent({ type: 'door', px: true, x: nx, life: 26, col: '#8ff0e8' }); B.fx.glitter(nx, f.y - 100, 16); SFX.portal();
        }
      }
    },
    s3: PROJ({ cd: 270, cost: 20, startup: 18, recovery: 20, look: 'planes', col: '#8ff0e8', speed: 13, dmg: 14.5, w: 70, h: 120, dy: -108, sfx: 'digi', chargeFx: true, hs: 15, kb: 6, gd: 10, life: 56 })
  }),
  /* MAWADDA - mature tactical mid-range. Living Sketch ~12, Library of Wisdom absorbs ONE hit (2.5s), Ink Impression: one 5% hit + 20% slow for 1.2s. */
  mawadda: d => ({
    s1: PROJ({ cd: 240, cost: 20, startup: 18, recovery: 18, look: 'inkbolt', col: '#a45cc0', speed: 14, dmg: 14.5, w: 80, h: 48, dy: -118, sfx: 'digi', chargeFx: true, hs: 15, kb: 6, gd: 10, life: 58 }),
    s2: {
      type: 'custom', cd: 360, cost: 25, startup: 12, active: 1, recovery: 12, anim: ANIM_CAST,
      update(f, B, t) {
        if (t === 0) SFX.shieldUp();
        if (t === 12) { f.setBuff('gshield', 150, 1); f.bv.gshieldV = { dur: 150, kind: 'pages', col: '#f2c14e', txt: 'LIBRARY OF WISDOM', txtP: 'LIBRARY OF WISDOM', perfect: 0 }; B.fx.ring(f.x + f.face * 60, f.y - 115, '#f2c14e', 90); }
      }
    },
    s3: {
      type: 'custom', cd: 420, cost: 25, startup: 14, active: 1, recovery: 16, anim: ANIM_CAST,
      update(f, B, t) {
        if (t === 0) SFX.chargeUp();
        if (t === 14) { B.ents.forEach(e => { if (e.type === 'trap' && e.kind === 'ink' && e.owner === f) e.life = 0; }); B.ent({ type: 'trap', kind: 'ink', owner: f, x: clamp(f.x + f.face * 220, WALL_L, WALL_R), r: 70, life: 480, arm: 12, col: '#a45cc0' }); SFX.zap(); B.fx.ring(f.x + f.face * 220, GROUND - 6, '#f2c14e', 100); }
      }
    }
  }),
  /* DIMA - grounded defender. Zero Absence: one-hit timed guard (0.7s; a hit in the first 0.2s answers with a small counter pulse), Structural Pressure ~13, Silent Fury +18%. */
  dima: d => ({
    s1: {
      type: 'custom', cd: 360, cost: 20, startup: 6, active: 1, recovery: 12, anim: ANIM_CAST,
      update(f, B, t) {
        if (t === 0) SFX.shieldUp();
        if (t === 6) { f.setBuff('gshield', 42, 1); f.bv.gshieldV = { dur: 42, kind: 'seal', col: '#e8456b', txt: 'ZERO ABSENCE', txtP: 'PERFECT ATTENDANCE!', perfect: 12 }; B.fx.ring(f.x + f.face * 60, f.y - 115, '#e8456b', 90); }
      }
    },
    s2: PROJ({ cd: 300, cost: 25, startup: 20, recovery: 22, look: 'press', col: '#e8456b', speed: 10.5, dmg: 15, w: 74, h: 110, dy: -104, sfx: 'heavy', chargeFx: true, hs: 18, kb: 8, gd: 14, life: 62 }),
    s3: BUFF({ cd: 600, cost: 25, startup: 16, recovery: 12, buffs: { dmgUp: [240, 1.18], fury: [240, 1] }, call: 'SILENT FURY!', col: '#e8456b', sfx: 'flame' })
  }),
  /* ROAA (id dima_cousin, formerly DIMA'S COUSIN) - quiet technician. Sensor Lock marks for 3s (next hit +15% once), Servo Strike ~14, Automation Field: one trigger, 7%. */
  dima_cousin: d => ({
    s1: PROJ({ cd: 360, cost: 20, startup: 16, recovery: 18, look: 'bolt', col: '#2fd8ff', speed: 24, dmg: 2, w: 90, h: 26, dy: -122, sfx: 'lockOn', chargeFx: true, hs: 8, kb: 1, gd: 4, life: 30, extra: {}, p: { mark: 180, unblockable: true } }),
    s2: {
      type: 'custom', cd: 300, cost: 25, startup: 16, active: 1, recovery: 22, anim: ANIM_CAST,
      update(f, B, t) {
        if (t === 0) SFX.chargeUp();
        if (t === 16) { SFX.heavy(); const x = f.x + f.face * 70; B.ent({ type: 'armfx', owner: f, x, face: f.face, life: 18 }); B.aoe(f, x + f.face * 85, GROUND, 95, 200, { dmg: 17, hs: 18, kb: 11, gd: 16, col: '#2fd8ff', sfx: 'heavy', hitstop: 7, shake: 6 }); B.fx.ring(x + f.face * 80, f.y - 120, '#8a5cff', 110); }
      }
    },
    s3: {
      type: 'custom', cd: 420, cost: 25, startup: 14, active: 1, recovery: 16, anim: ANIM_CAST,
      update(f, B, t) {
        if (t === 0) SFX.chargeUp();
        if (t === 14) { B.ents.forEach(e => { if (e.type === 'trap' && e.kind === 'auto' && e.owner === f) e.life = 0; }); B.ent({ type: 'trap', kind: 'auto', owner: f, x: clamp(f.x + f.face * 200, WALL_L, WALL_R), r: 75, life: 480, arm: 14, col: '#2fd8ff' }); SFX.zap(); B.fx.ring(f.x + f.face * 200, GROUND - 6, '#8a5cff', 100); }
      }
    }
  }),
  /* HANEEN WAEL - ranged architect. Damage budget (HP ~100): blueprint 11, crystals 3x4.7 = 14, ultimate 35. Approval: +15% attack, -20% damage taken for 4s (cd 10s, cannot stack). */
  haneen: d => ({
    s1: PROJ({ cd: 240, cost: 20, startup: 22, recovery: 22, look: 'blueprint', col: '#b79cff', speed: 11, dmg: 13.5, w: 84, h: 110, dy: -108, sfx: 'digi', chargeFx: true, hs: 16, kb: 5, gd: 10, life: 62 }),
    s2: SEQ({ cd: 360, cost: 25, startup: 18, recovery: 20, look: 'crystal', col: '#6cc4ff', w: 40, h: 54, hs: 12, kb: 3, gd: 8, sfx: 'chime', sfx0: 'shieldUp', chargeFx: true, life: 70,
      shots: [{ t: 0, dy: -138, speed: 13, vy: -0.15, dmg: 6.4 }, { t: 9, dy: -118, speed: 14, dmg: 6.4 }, { t: 18, dy: -98, speed: 15, vy: 0.15, dmg: 6.3 }] }),
    s3: BUFF({ cd: 600, cost: 25, startup: 18, recovery: 14, buffs: { dmgUp: [240, 1.15], dr: [240, 0.2], seal: [240, 1] }, call: "PROFESSOR'S APPROVAL!", col: '#f2c14e', sfx: 'chime' })
  }),
  /* MARYAM FAKHER - close-range fire brawler. Damage budget: fire kick 14 (+3% heal once per cast), solar sphere 12, ultimate 36. Overdrive: +20% speed, +15% power, 4s (cd 10s, cannot stack). */
  maryam: d => ({
    s1: {
      type: 'custom', cd: 420, cost: 25, startup: 26, active: 1, recovery: 24, anim: ANIM_CAST,
      update(f, B, t) {
        if (t === 0) SFX.chargeUp();
        if (t > 3 && t < 26 && t % 3 === 0) { const q = spawnAt(f, 22, -34); B.fx.add({ x: q.x + rnd(-16, 16), y: q.y + rnd(-26, 10), vx: rnd(-0.6, 0.6), vy: -rnd(1.2, 2.6), life: 16, s: 4, col: pick(['#ff8a2a', '#ffbf2e', '#ee5a16']) }); }   // the temporary orange brace around the leg (ends with the move)
        if (t === 26) {
          SFX.flame(); const q = spawnAt(f, 92, -96); B.fx.ring(q.x, q.y, '#ff8a2a', 110); B.fx.flare(q.x, q.y, '#ffbf2e', 90, 8);
          B.proj({ owner: f, type: 'fx', look: 'firewave', x: q.x, y: q.y, vx: f.face * 12.5, vy: 0, w: 70, h: 120, dmg: 15.6, hs: 18, kb: 8, gd: 12, life: 34, col: '#ff8a2a', heavy: true, hitstop: 5, shake: 4 });
          const heal = f.maxHp * 0.03; f.hp = Math.min(f.maxHp, f.hp + heal); B.fx.callout(f, 'PHOENIX RECOVERY +3%', '#ffbf2e');       // once per activation
        }
      }
    },
    s2: PROJ({ cd: 270, cost: 20, startup: 18, recovery: 18, look: 'sun', col: '#ffbf2e', speed: 14, dmg: 14.4, w: 70, h: 70, dy: -112, sfx: 'flame', chargeFx: true, hs: 15, kb: 6, gd: 10, life: 60 }),
    s3: BUFF({ cd: 600, cost: 25, startup: 18, recovery: 14, buffs: { speedUp: [240, 1.2], dmgUp: [240, 1.15], drive: [240, 1] }, call: 'RENEWABLE OVERDRIVE!', col: '#ffbf2e', sfx: 'flame' })
  }),
  /* THE KIND OVERCLOCKER - technical zoner. Damage budget (HP is 100): surge 3x4 = 12, bolt 10, lock 4, ultimate 32. */
  kind_overclocker: d => ({
    s1: SEQ({ cd: 300, cost: 25, startup: 14, recovery: 18, look: 'panel', col: '#38d8ff', w: 76, h: 56, hs: 14, kb: 3, gd: 8, sfx: 'digi', sfx0: 'chargeUp', chargeFx: true, life: 80,
      shots: [{ t: 0, dy: -178, speed: 11, dmg: 4, glyph: '</>' }, { t: 10, dy: -122, speed: 15, dmg: 4, glyph: '{ }' }, { t: 20, dy: -62, speed: 9, dmg: 4, glyph: '0x' }] }),
    s2: PROJ({ cd: 240, cost: 20, startup: 16, recovery: 18, look: 'bolt', col: '#38d8ff', speed: 22, dmg: 10, w: 96, h: 34, dy: -128, sfx: 'zap', chargeFx: true, hs: 14, kb: 4, gd: 12, life: 34, p: { interrupt: 14, noClash: false } }),
    s3: PROJ({ cd: 420, cost: 25, startup: 20, recovery: 20, look: 'lockgrid', col: '#f2c14e', speed: 9.5, dmg: 4, w: 80, h: 150, dy: -100, sfx: 'lockOn', chargeFx: true, hs: 12, kb: 2, gd: 10, life: 52, p: { root: 48, rootT: 'lock' } })
  }),
  /* OBAID - strategic counterattacker. Damage budget: counter pulse 10, formation 3x3.7 = 11, force field 8, ultimate 32. */
  obaid: d => ({
    s1: {
      type: 'custom', cd: 360, cost: 20, startup: 10, active: 45, recovery: 14, anim: ANIM_POSE, kshield: true,
      /* BLOCK_START (0-2) -> crest forms (3, perfect window 0.2s) -> crest holds (4) -> release (5-7) */
      cf: (t, m) => t < 10 ? Math.min(2, Math.floor(t / 10 * 3)) : t < 22 ? 3 : t < 55 ? 4 : 5 + Math.min(2, Math.floor((t - 55) / 14 * 3)),
      update(f, B, t) {
        if (t === 0) SFX.shieldUp();
        if (t === 10) { f.setBuff('kshield', 45, 45); B.fx.ring(f.x + f.face * 50, f.y - 120, '#cfd8e6', 70); }
        if (t >= 10 && t < 55 && !f.buff.kshield) { f.endMove(); }           // shield was consumed by a perfect counter
      }
    },
    s2: SEQ({ cd: 270, cost: 20, startup: 14, recovery: 18, look: 'formation', col: '#cfd8e6', w: 52, h: 40, hs: 12, kb: 3, gd: 8, sfx: 'digi', life: 70, chargeFx: true,
      shots: [{ t: 0, dy: -150, speed: 14, vy: -0.45, dmg: 3.7, glyph: '</>' }, { t: 5, dy: -120, speed: 15, dmg: 3.6, glyph: '{ }' }, { t: 10, dy: -90, speed: 14, vy: 0.45, dmg: 3.7, glyph: '01' }] }),
    s3: {
      type: 'custom', cd: 360, cost: 25, startup: 12, active: 6, recovery: 22, anim: ANIM_CAST,
      update(f, B, t) {
        if (t === 0) SFX.chargeUp();
        if (t === 12) {
          SFX.force(); const x = f.x + f.face * 70; B.ent({ type: 'force', owner: f, x, y: f.y - 100, face: f.face, life: 14 });
          B.fx.ring(x, f.y - 100, '#cfd8e6', 150); B.fx.ring(x, f.y - 100, '#38d8ff', 100);
          const v = f.opp, reach = 175, r = { x: f.face > 0 ? f.x - 20 : f.x - reach + 20, y: f.y - 225, w: reach, h: 235 };
          if (!(v.state === 'victim') && overlap(r, v.hurt())) B.hit(f, v, { dmg: 8, hs: 18, kb: 11, gd: 14, cx: v.x, cy: v.y - 100, col: '#cfd8e6', sfx: 'heavy', hitstop: 6, shake: 5, dir: f.face });
        }
      }
    }
  }),
  mohamed_ahmed: d => ({
    s1: WALL({ cd: 320, cost: 20, look: 'building', col: '#4fd6ff', hp: 4, life: 260, spawnHit: { dmg: 6, lift: -8, kb: 6, hs: 22, knock: true } }),
    s2: PROJ({ cd: 80, cost: 10, look: 'circuit', col: '#4fd6ff', speed: 13, dmg: 9, w: 60, h: 30, sfx: 'zap', chargeFx: true, p: { trail: 'zap' } }),
    s3: BUFF({ cd: 600, buffs: { speedUp: [360, 1.2], meterUp: [360, 2] }, call: 'CAMPUS CONNECTION! "HEY MOHAMED!"', col: '#ffcf3a', sfx: 'ready' })
  }),
  makki: d => ({
    s1: {
      type: 'custom', cd: 420, startup: 14, active: 1, recovery: 10, anim: ANIM_POSE,
      update(f, B, t) {
        if (t !== 14) return; const r = f.opp.def.rate;
        let k, txt; if (r.rng >= 4) { k = ['speedUp', 1.3]; txt = 'MAJORITY SAYS: SPEED!'; } else if (r.atk >= 4) { k = ['dr', 0.35]; txt = 'MAJORITY SAYS: DEFENSE!'; } else { k = ['dmgUp', 1.3]; txt = 'MAJORITY SAYS: POWER!'; }
        f.setBuff(k[0], 360, k[1]); B.fx.callout(f, txt, '#7dff9a'); B.fx.ring(f.x, f.y - 110, '#7dff9a', 130); SFX.ready();
      }
    },
    s2: {
      type: 'custom', cd: 240, startup: 6, active: 1, recovery: 4, anim: ANIM_POSE,
      update(f, B, t) {
        if (t !== 6) return; const o = f.opp;
        let src = o.lastSp && o.lastSp.copyable ? o.lastSp : ['s1', 's2', 's3'].map(k => o.M[k]).find(m => m && m.copyable);
        if (!src) src = KITS.makki_fallback;
        const copy = Object.assign({}, src, { copied: true, cd: 0, cost: 0, name: 'COPY: ' + (src.name || 'VOTE') });
        B.fx.callout(f, 'COPYCAT: ' + (src.name || 'VOTE BLAST'), '#7dff9a'); B.fx.glitter(f.x, f.y - 110, 16); SFX.teleport();
        f.doMove(copy);
      }
    },
    s3: BUFF({ cd: 360, buffs: { shield: [300, 2] }, call: 'GROUP DECISION: SHIELD!', col: '#7dff9a' })
  }),
  barbry: d => ({
    s1: {
      type: 'custom', cd: 330, startup: 14, active: 1, recovery: 14, anim: ANIM_CAST,
      can: (f, B) => !B.ents.some(e => e.type === 'drone' && e.owner === f),
      update(f, B, t) { if (t === 14) { B.ent({ type: 'drone', owner: f, x: f.x, y: f.y - 230, life: 210, delay: 50, hits: 0, failable: true }); SFX.special(); } }
    },
    s2: {
      type: 'custom', copyable: false, cd: 160, startup: 10, active: 1, recovery: 18, anim: ANIM_CAST,
      update(f, B, t) { if (t === 10) { const x = clamp(f.x + f.face * 175, WALL_L, WALL_R); B.ent({ type: 'arm', owner: f, x, face: f.face, life: 48 }); SFX.grab(); } }
    },
    s3: PROJ({ cd: 120, look: 'ball', col: '#4aa8ff', speed: 14, dmg: 10, w: 42, h: 42, dy: -36, hs: 24, kb: 10, p: { knock: true, heavy: true, roll: true, y0: true }, sfx: 'heavy', startup: 16, extra: { anim: { s: [12, 13], a: 14, r: 15 } } })
  }),
  hamza: d => ({
    s1: strike({ copyable: true, cd: 70, startup: 13, active: 5, recovery: 20, dmg: 10, hs: 24, kb: 13, gd: 24, box: [10, -170, 190, 60], anim: { s: [8, 9], a: 10, r: 11 }, sfx: 'heavy', heavy: true, hitstop: 9, shake: 7, lunge: 3, col: '#ffcf6a', pose: (t, f) => t >= 13 && t < 18 ? { sx: 1.1 } : null }),
    s2: BUFF({ cd: 600, startup: 22, buffs: { dr: [360, 0.3] }, meter: 20, call: 'TEA ENERGY!', col: '#ffcf6a', during: (f, B, t) => { if (t % 5 === 0) B.fx.steam(f.x + f.face * 40, f.y - 190); }, extra: {} }),
    s3: WALL({ cd: 300, look: 'steam', col: '#fff1c4', hp: 3, life: 180, dx: 105, push: 4, tick: 1 })
  }),
  ramy: d => ({
    s1: COUNTER({ cd: 150, window: 40, recovery: 28, pf: 11, label: 'I DIDN\'T STUDY...', pose: t => ({ rot: -0.08, sy: 0.96 }), on: CTR.strikeBack('ctrHit', 'JUST KIDDING! A+!', '#ff4fd8') }),
    s2: PROJ({ cd: 110, look: 'glyph', glyph: ['∑', 'π', '∫'], col: '#ff4fd8', n: 3, spread: 0.18, speed: 11, dmg: 3.6, hs: 14, kb: 3, w: 34, h: 34, sfx: 'special' }),
    s3: PROJ({ cd: 240, look: 'heart', col: '#ff6ad5', speed: 6, dmg: 2, hs: 10, kb: 1, w: 40, h: 36, life: 160, p: { stunAfter: 40, stunTxt: 'CHARMED!', homing: 0.08 }, sfx: 'teleport' }),
    extra: { ctrHit: strike({ kind: 'special', startup: 2, active: 6, recovery: 16, dmg: 14, hs: 30, kb: 12, knock: true, gd: 30, box: [0, -175, 105, 90], lunge: 10, sfx: 'heavy', heavy: true, hitstop: 12, shake: 8, noCount: true, col: '#ff4fd8' }) }
  }),
  yazan: d => ({
    s1: WALL({ cd: 330, look: 'notes', col: '#4f9dff', hp: 3, life: 260 }),
    s2: PROJ({ cd: 120, look: 'glyph', glyph: '!', col: '#ffd84a', speed: 12, dmg: 6, w: 50, h: 40, p: { interrupt: 32 }, sfx: 'zap' }),
    s3: PROJ({ cd: 90, look: 'glyph', glyph: 'A+', col: '#ffd84a', speed: 19, dmg: 9, w: 46, h: 30, startup: 10, p: { homing: 0.05 }, sfx: 'laser' })
  }),
  agdda7: d => ({
    s1: PROJ({ cd: 85, look: 'glyph', glyph: ['Φ', '⚖', 'Ψ'], col: '#ffb53a', n: 2, stackY: 40, speed: 10, dmg: 4.5, w: 38, h: 38, sfx: 'special' }),
    s2: PROJ({ cd: 140, startup: 18, recovery: 20, look: 'sonic', col: '#ffd27a', speed: 11, dmg: 9, w: 70, h: 120, kb: 14, hs: 24, p: { knock: true, noClash: false, clash: false, heavy: true }, chargeFx: true, sfx: 'beam' }),
    s3: BUFF({ cd: 480, buffs: { dr: [300, 0.35] }, call: 'STORY OF COURAGE', col: '#ffb53a', sfx: 'guard' })
  }),
  azazy: d => ({
    s1: PROJ({ cd: 70, look: 'glyph', glyph: '</>', col: '#3dff8a', speed: 12, dmg: 8, w: 56, h: 34, sfx: 'zap' }),
    s2: WALL({ cd: 300, look: 'code', col: '#3dff8a', hp: 3, life: 240 }),
    s3: {
      type: 'custom', cd: 300, startup: 10, active: 1, recovery: 12, anim: ANIM_CAST,
      update(f, B, t) { if (t === 10) { B.ent({ type: 'trap', kind: 'lag', owner: f, x: clamp(f.x + f.face * 230, WALL_L, WALL_R), r: 60, life: 420, arm: 20, col: '#3dff8a' }); SFX.zap(); } }
    }
  }),
  hassan: d => ({
    s1: {
      type: 'custom', cd: 260, startup: 6, active: 1, recovery: 8, anim: ANIM_POSE,
      update(f, B, t) {
        if (t !== 6) return;
        B.ents.forEach(e => { if (e.type === 'decoy' && e.owner === f) e.life = 1; });
        B.ent({ type: 'decoy', kind: 'clone', owner: f, x: f.x, face: f.face, life: 240 });
        B.fx.glitter(f.x, f.y - 100, 16); SFX.teleport(); f.x = clamp(f.x - f.face * 170, WALL_L, WALL_R); f.inv = 10; B.fx.callout(f, 'FAKE STORY!', '#b65cff');
      }
    },
    s2: TELE({ cd: 150, fx: (f, B) => B.fx.add({ x: f.x + rnd(-30, 30), y: f.y - rnd(20, 200), vy: -2, life: 20, s: 6, col: '#b65cff', add: 1 }) }),
    s3: PROJ({ cd: 240, look: 'heart', col: '#ff8fd8', n: 3, spread: 0.25, speed: 5, dmg: 1.5, hs: 10, kb: 1, w: 36, h: 32, life: 170, p: { stunAfter: 32, stunTxt: 'IN LOVE!', homing: 0.06 }, sfx: 'teleport' })
  }),
  som3a: d => ({
    s1: BUFF({ cd: 540, startup: 8, buffs: { invis: [180, 1], ambush: [240, 1] }, call: 'ABSENT MODE', col: '#5fffd8', sfx: 'teleport' }),
    s2: TELE({ cd: 140, mode: 'near', dmg: 8, fx: (f, B) => B.fx.add({ x: f.x + rnd(-30, 30), y: f.y - rnd(20, 200), vx: rnd(-3, 3), life: 18, s: 5, col: '#5fffd8', add: 1 }) }),
    s3: {
      type: 'custom', cd: 300, startup: 12, active: 1, recovery: 16, anim: ANIM_CAST,
      update(f, B, t) {
        if (t < 12 && t % 2 === 0) B.fx.flare(f.x, f.y - 110, '#ffd84a', 40 + t * 6, 6);
        if (t === 12) { B.fx.flash(0.7, '#fff6c0'); B.fx.flare(f.x, f.y - 110, '#ffd84a', 260, 14); SFX.zap(); B.aoe(f, f.x, GROUND, 170, 260, { dmg: 3, hs: 14, kb: 6, gd: 10, col: '#ffd84a', stunAfter: 40, stunTxt: 'BLINDED!', unblockable: false }); }
      }
    }
  }),
  beshoy: d => ({
    s1: PROJ({ cd: 90, look: 'page', col: '#4ff0ff', n: 2, stackY: 46, speed: 11, dmg: 5, w: 40, h: 44, sfx: 'whoosh' }),
    s2: BUFF({ cd: 480, buffs: { focus: [240, 1] }, call: 'FRONT ROW FOCUS', col: '#4ff0ff', sfx: 'parry' }),
    s3: WALL({ cd: 300, look: 'notes', col: '#4ff0ff', hp: 4, life: 240 })
  }),
  lattouf: d => ({
    s1: COUNTER({
      cd: 120, window: 26, recovery: 22, pf: 12, label: 'POLITE PARRY',
      on: (def, att, o, B) => {
        SFX.parry(); B.fx.callout(def, 'POLITE PARRY!', '#ffd36a'); B.hitstop = 10; B.fx.ring(def.x + def.face * 50, def.y - 110, '#6af0ff', 120);
        if (o.proj) { const p = o.proj; p.owner = def; p.vx = -p.vx * 1.2; p.dmg *= 1.25; p.target = null; p.boomerang = false; def.endMove(); return 'counter'; }
        att.move = null; att.setState('stun'); att.stunT = 34; att.vx = -att.face * 6; def.endMove(); def.lastBlock = B.frameT; return 'counter';
      }
    }),
    s2: BUFF({ cd: 480, buffs: { dr: [300, 0.4] }, call: 'KINDNESS FIELD', col: '#ffd36a' }),
    s3: strike({
      copyable: true, cd: 100, startup: 9, active: 5, recovery: 18, dmg: 5, hs: 22, kb: 16, gd: 20, box: [10, -170, 120, 110], anim: { s: [12], a: 14, r: 15 }, sfx: 'heavy', heavy: true, hitstop: 8, shake: 6, col: '#6af0ff',
      dynamic: f => (f.B.frameT - (f.lastBlock || -999) < 50 ? { dmg: 12, kb: 22, hs: 30, knock: true } : null),
      update(f, B, t) { if (t === 0 && B.frameT - (f.lastBlock || -999) < 50) B.fx.callout(f, 'GENTLE COUNTER!', '#6af0ff'); if (t === 9) B.ent({ type: 'armfx', owner: f, x: f.x + f.face * 90, face: f.face, life: 14 }); }
    })
  }),
  joo_amr: d => ({
    s1: COUNTER({ cd: 160, window: 42, recovery: 32, pf: 11, label: 'Zzz...', pose: () => ({ rot: -0.25, dy: 6 }), during: (f, B, t) => { if (t % 20 === 0) B.fx.callout(f, 'Z z z', '#c070ff'); }, on: CTR.strikeBack('ctrHit', 'WIDE AWAKE!', '#c070ff') }),
    s2: DODGE({
      cd: 200, dur: 14, speed: 11, pf: 6, dirFn: (f, h) => h || -f.face,
      onDodge: (f, B) => { if (f.mData.dodged) return; f.mData.dodged = 1; f.setBuff('talent', 240, 1); B.fx.callout(f, 'HIDDEN TALENT!', '#c070ff'); B.fx.ring(f.x, f.y - 110, '#c070ff', 120); SFX.ready(); }
    }),
    s3: {
      type: 'custom', cd: 300, startup: 8, active: 1, recovery: 10, anim: ANIM_CAST,
      update(f, B, t) { if (t === 8) { B.ents.forEach(e => { if (e.type === 'decoy' && e.owner === f) e.life = 1; }); B.ent({ type: 'decoy', kind: 'heart', owner: f, x: clamp(f.x + f.face * 120, WALL_L, WALL_R), face: f.face, life: 300 }); SFX.teleport(); } }
    },
    extra: { ctrHit: strike({ kind: 'special', startup: 2, active: 16, recovery: 14, dmg: 4, hs: 18, kb: 2, gd: 10, box: [0, -175, 100, 90], lunge: 6, multi: { n: 3, every: 5 }, last: { dmg: 7, kb: 13, knock: true, hs: 30 }, sfx: 'heavy', hitstop: 6, noCount: true, col: '#c070ff' }) }
  }),
  alaa: d => ({
    s1: PROJ({ cd: 120, look: 'ruler', col: '#ffd24a', speed: 12, dmg: 6, w: 70, h: 20, life: 90, p: { returns: 32, hits: 2, every: 20 }, sfx: 'whoosh' }),
    s2: {
      type: 'custom', cd: 360, startup: 10, active: 1, recovery: 10, anim: ANIM_POSE,
      update(f, B, t) { if (t === 10) { B.ents.forEach(e => { if (e.type === 'orbit' && e.owner === f) e.life = 1; }); B.ent({ type: 'orbit', owner: f, life: 240 }); SFX.guard(); B.fx.callout(f, 'TOOL MAGNET', '#ffd24a'); } }
    },
    s3: PROJ({ cd: 160, look: 'smile', col: '#ffd24a', speed: 8.5, dmg: 5, w: 60, h: 60, dy: -30, hs: 16, kb: 4, p: { ground: true, stunAfter: 26, stunTxt: 'SMILING...' }, sfx: 'special' })
  }),
  shibob: d => ({
    s1: WALL({ cd: 300, look: 'equations', col: '#9b6bff', hp: 3, life: 240 }),
    s2: DODGE({ cd: 110, dur: 18, speed: 14, pf: 11, dirFn: (f, h) => h || f.face, pose: () => ({ rot: Math.PI / 2 * 0.85, dy: -50, sy: 0.9 }), fx: (f, B, t) => { if (t % 3 === 0) B.fx.dust(f.x, GROUND, 2); } }),
    s3: COUNTER({
      cd: 150, window: 34, recovery: 22, pf: 12, label: 'PREDICTING...',
      on: (def, att, o, B) => {
        SFX.parry(); B.fx.callout(def, 'PERFECT SOLUTION!', '#9b6bff'); B.hitstop = 10; def.endMove();
        const tx = o.proj ? o.proj.owner.x : att.x; if (o.proj) o.proj.dead = true;
        const tgt = def.opp; B.fx.ring(tgt.x, tgt.y - 100, '#9b6bff', 140); B.fx.flare(tgt.x, tgt.y - 100, '#9b6bff', 140);
        if (Math.abs(tgt.x - tx) < 200) { tgt.move = null; B.hit(def, tgt, { dmg: 11, hs: 26, kb: 10, knock: true, unblockable: true, cx: tgt.x, cy: tgt.y - 110, col: '#9b6bff', sfx: 'heavy', heavy: true }); }
        return 'counter';
      }
    })
  }),
  marwan_hany: d => ({
    s1: strike({
      copyable: true, cd: 90, startup: 6, active: 30, recovery: 10, dmg: 7, hs: 20, kb: 6, gd: 14, box: [-20, -120, 100, 120], air: false, noLandCancel: true, anim: { s: [5], a: 7, r: 11 }, col: '#ff7a2a',
      update(f, B, t) {
        if (t === 0) { f.vy = -15; f.y -= 1; f.vx = f.face * 9; SFX.jump(); B.fx.dust(f.x, GROUND, 6); }
        if (t < 6) return;
        if (f.vy < 0) f.mHit = true; else if (!f.mData.armed) { f.mData.armed = 1; f.mHit = false; }
        if (t % 2) f.addAfter();
        if (f.grounded && t > 8) { f.mt = f.move.startup + f.move.active - 1; f.vx = 0; }
      },
      pose: (t, f) => (!f.grounded ? { rot: f.vy < 0 ? -t * 0.4 : 0.4, ctr: f.vy < 0 ? 1 : 0 } : null)
    }),
    s2: {
      type: 'custom', cd: 150, startup: 10, active: 1, recovery: 10, anim: { s: [12], a: 13, r: 0 },
      update(f, B, t) {
        if (t === 0) { B.ent({ type: 'door', x: f.x, life: 26, col: '#ff7a2a' }); SFX.portal(); }
        if (t >= 4 && t < 12) { f.alpha = 0; f.inv = Math.max(f.inv, 2); }
        if (t === 8) { const o = f.opp, side = Math.sign(f.x - o.x) || 1; let nx = o.x - side * 150; if (nx < WALL_L || nx > WALL_R) nx = o.x + side * 150; f.x = clamp(nx, WALL_L, WALL_R); f.faceOpp(); B.ent({ type: 'door', x: f.x, life: 26, col: '#ff7a2a' }); }
        if (t >= 12) f.alpha = 1;
      }
    },
    s3: COUNTER({ cd: 240, window: 30, recovery: 14, pf: 4, label: 'NEVER IN CLASS', on: CTR.dodgeBehind('NOT HERE!') })
  }),
  bassem: d => ({
    s1: PROJ({ cd: 110, look: 'bubble', col: '#3dd17a', n: 3, spread: 0.22, speed: 9, dmg: 3.5, w: 44, h: 32, hs: 14, kb: 3, sfx: 'coin' }),
    s2: {
      type: 'custom', cd: 240, startup: 12, active: 1, recovery: 14, anim: ANIM_CAST,
      update(f, B, t) { if (t === 12) { for (let i = 0; i < 2; i++) B.ent({ type: 'pawn', owner: f, x: clamp(f.x + f.face * (60 + i * 55), WALL_L, WALL_R), vx: f.face * (3 + i * 0.4), life: 240, delay: i * 14 }); SFX.special(); } }
    },
    s3: {
      type: 'custom', cd: 140, startup: 12, active: 1, recovery: 4, anim: ANIM_POSE,
      update(f, B, t) {
        if (t !== 12) return; const r = Math.random();
        const pick = r < 0.4 ? 'big' : r < 0.75 ? 'mid' : 'blunder';
        B.fx.callout(f, { big: 'BRILLIANT MOVE!!', mid: 'GOOD MOVE.', blunder: 'BLUNDER??' }[pick], pick === 'blunder' ? '#ff5050' : '#ffcf3a');
        if (pick === 'blunder') { f.setState('stun'); f.stunT = 30; f.move = null; SFX.deny(); return; }
        f.doMove(f.M[pick === 'big' ? 'gBig' : 'gMid']);
      }
    },
    extra: {
      gBig: strike({ kind: 'special', startup: 6, active: 5, recovery: 22, dmg: 16, hs: 30, kb: 14, knock: true, gd: 40, box: [0, -180, 120, 120], lunge: 7, sfx: 'heavy', heavy: true, hitstop: 12, shake: 10, noCount: true, col: '#ffcf3a', bounce: true }),
      gMid: strike({ kind: 'special', startup: 6, active: 4, recovery: 16, dmg: 9, hs: 22, kb: 9, gd: 20, box: [0, -170, 100, 90], lunge: 5, sfx: 'heavy', noCount: true, col: '#3dd17a' })
    }
  }),
  eyad_kareem: d => ({
    s1: {
      type: 'custom', cd: 180, startup: 8, active: 1, recovery: 10, anim: ANIM_POSE, sharedCd: 's2',
      update(f, B, t) { if (t === 8) { f.mode = 'class'; B.fx.callout(f, 'CLASSROOM MODE', '#4ff0ff'); B.fx.ring(f.x, f.y - 110, '#4ff0ff', 180); SFX.guard(); B.aoe(f, f.x, GROUND, 160, 230, { dmg: 3, kb: 14, hs: 14, gd: 10, col: '#4ff0ff' }); } }
    },
    s2: {
      type: 'custom', cd: 180, startup: 6, active: 14, recovery: 8, anim: { s: [12], a: 6, r: 0 }, sharedCd: 's1',
      update(f, B, t) { if (t === 6) { f.mode = 'field'; B.fx.callout(f, 'FIELD MODE', '#5aff6a'); SFX.ready(); } if (t >= 6 && t < 20) { f.vx = f.face * 13; if (t % 2) f.addAfter(); } }
    },
    s3: {
      type: 'custom', copyable: true, cd: 100, startup: 12, active: 1, recovery: 16, anim: ANIM_CAST,
      update(f, B, t) {
        if (t !== 12) return; const p = spawnAt(f, 60, f.mode === 'field' ? -40 : -130);
        if (f.mode === 'field') B.proj({ owner: f, type: 'fx', look: 'ball', x: p.x, y: GROUND - 22, vx: f.face * 16, w: 40, h: 40, dmg: 9, hs: 22, kb: 9, knock: true, gd: 20, life: 120, col: '#5aff6a' });
        else B.proj({ owner: f, type: 'fx', look: 'triangle', x: p.x, y: p.y, vx: f.face * 7.5, w: 80, h: 80, dmg: 10, hs: 24, kb: 8, gd: 24, life: 160, col: '#4ff0ff', clash: false });
        SFX.heavy();
      }
    }
  }),
  maher: d => ({
    s1: BUFF({ cd: 480, startup: 18, buffs: { dmgUp: [360, 1.3] }, call: 'GYM CHARGE!', col: '#ff4a3a', sfx: 'heavy', during: (f, B, t) => { if (t % 3 === 0) B.fx.spark(f.x + rnd(-30, 30), f.y - rnd(20, 200), '#ffcf3a', 1, 2); } }),
    s2: DASH({ cd: 150, startup: 10, active: 22, recovery: 24, speed: 13, dmg: 12, kb: 13, armor: true, col: '#ff4a3a' }),
    s3: BUFF({ cd: 480, buffs: { stamina: [300, 1] }, call: 'IRON STAMINA', col: '#ffcf3a' })
  }),
  taha: d => ({
    s1: DASH({ cd: 90, startup: 6, active: 18, recovery: 16, speed: 17, dmg: 8, kb: 9, knock: false, col: '#ffcf3a', trail: (f, B, t) => { B.fx.add({ k: 'ring', x: f.x - f.face * 20, y: GROUND - 18, r1: 22, life: 10, col: '#ffcf3a' }); B.fx.streak(f.x - f.face * 60, GROUND - rnd(10, 60), f.face); } }),
    s2: {
      type: 'custom', cd: 420, startup: 4, active: 120, recovery: 10, anim: { s: [12], a: 13, r: 0 },
      update(f, B, t) {
        if (t >= 4 && t < 124) { f.vx = 0; if (t % 4 === 0) { f.gainMeter(1, true); B.fx.add({ x: f.x + rnd(-80, 80), y: f.y - 300, vx: 0, vy: 6, life: 30, s: 4, col: '#ffd84a', add: 1 }); } if (t % 30 === 4) B.fx.callout(f, '+ENERGY', '#ffd84a'); }
      }
    },
    s3: DODGE({ cd: 120, dur: 16, speed: 12, pf: 6, dirFn: f => -f.face, pose: () => ({ sy: 0.82, dy: 18 }) })
  }),
  maloka: d => ({
    s1: PROJ({ cd: 140, look: 'gadget', col: '#4ad0ff', speed: 7, dmg: 2, w: 28, h: 28, startup: 10, p: { vy: -8, grav: 0.45, onGround: (B, p) => B.ent({ type: 'bomb', owner: p.owner, x: clamp(p.x, WALL_L, WALL_R), life: 50, r: 85 }) }, sfx: 'whoosh' }),
    s2: {
      type: 'custom', cd: 260, startup: 10, active: 1, recovery: 10, anim: ANIM_CAST,
      update(f, B, t) { if (t === 10) { B.ent({ type: 'trap', kind: 'spring', owner: f, x: clamp(f.x + f.face * 120, WALL_L, WALL_R), r: 65, life: 480, arm: 20, col: '#ff6ad5' }); SFX.coin(); } }
    },
    s3: {
      type: 'custom', cd: 300, startup: 12, active: 1, recovery: 12, anim: ANIM_CAST,
      update(f, B, t) { if (t === 12) { B.ent({ type: 'gear', owner: f, x: clamp(f.x + f.face * 80, WALL_L, WALL_R), vx: f.face * 2.2, life: 190 }); SFX.grab(); } }
    }
  }),
  /* ---- v9 fighters. Each special plays its own sheet pose: 12 = s1, 13 = s2, 14 = s3 (15 = ultimate via ultF). ---- */
  layan: d => ({
    s1: strike({ cd: 80, startup: 7, active: 5, recovery: 14, dmg: 9, hs: 20, bs: 12, kb: 8, gd: 14, box: [0, -175, 125, 95], anim: { s: [12], a: 12, r: 11 }, sfx: 'heavy', lunge: 6, hitstop: 7, shake: 4,
      update(f, B, t) { if (t === 7) { SFX.whoosh(); for (let i = 0; i < 5; i++) B.fx.add({ k: 'ring', x: f.x + f.face * (50 + i * 14), y: f.y - 110 + i * 8, r1: 30 + i * 6, life: 8, col: i % 2 ? '#ffffff' : '#c8d4e8' }); } } }),
    s2: {
      type: 'custom', cd: 360, startup: 12, active: 1, recovery: 16, anim: { s: [13], a: 13, r: 13 },
      update(f, B, t) {
        if (t === 0) B.fx.callout(f, 'SAY CHEESE!', '#fff6c0');
        if (t === 12) { B.fx.flash(0.6, '#ffffff'); B.fx.flare(f.x + f.face * 70, f.y - 150, '#fff6c0', 220, 12); SFX.zap(); B.aoe(f, f.x + f.face * 120, GROUND, 140, 240, { dmg: 3, hs: 14, kb: 4, gd: 10, col: '#fff6c0', stunAfter: 45, stunTxt: 'BLINDED!' }); }
      }
    },
    s3: PROJ({ cd: 150, look: 'photo', col: '#ffe9a8', n: 3, spread: 0.16, speed: 11, dmg: 4, w: 34, h: 30, hs: 12, kb: 3, life: 90, startup: 10, anim: { s: [14], a: 14, r: 14 }, sfx: 'whoosh' })
  }),
  sidra: d => ({
    s1: PROJ({ cd: 240, look: 'bolt', col: '#7fd8ff', speed: 15, dmg: 6, hs: 14, kb: 3, w: 64, h: 24, life: 40, startup: 9, anim: { s: [9], a: 10, r: 11 }, p: { stunAfter: 28, stunTxt: 'SHOCKED!' }, sfx: 'zap', chargeFx: true }),
    s2: COUNTER({ cd: 200, from: 3, window: 42, pf: 13, on: CTR.strikeBack('s3', 'THE STORM!', '#7fd8ff'),
      during: (f, B, t) => { if (t % 6 === 0) B.fx.add({ x: f.x + rnd(-70, 70), y: f.y - 260, vx: rnd(-0.6, 0.6), vy: 0, life: 24, s: 12, col: '#8a93a6' }); } }),
    s3: {
      type: 'custom', copyable: true, cd: 220, startup: 10, active: 1, recovery: 18, anim: { s: [14], a: 14, r: 14 },
      update(f, B, t) {
        if (t === 0) SFX.special();
        if (t === 10) {
          B.fx.flash(0.4, '#dff8ff'); SFX.zap(); B.shake = Math.max(B.shake, 8); B.fx.ring(f.x, f.y - 110, '#7fd8ff', 170);
          for (let i = 0; i < 5; i++) B.fx.bolt(f.x + rnd(-150, 150), f.y - 300, f.x + f.face * rnd(0, 150), GROUND - rnd(0, 40), i % 2 ? '#bff4ff' : '#7fd8ff');
          B.aoe(f, f.x + f.face * 40, GROUND, 160, 240, { dmg: 11, hs: 22, kb: 12, lift: -8, knock: true, gd: 16, col: '#7fd8ff', sfx: 'heavy', hitstop: 8, shake: 6 });
        }
      }
    }
  }),
  rawan: d => {
    const BOOM = (r, dmg) => (B, p, direct) => { const x = clamp(p.x, WALL_L, WALL_R); SFX.boom(); B.fx.hitSpark(x, GROUND - 30, '#ffd21a', true); B.fx.flare(x, GROUND - 40, '#ffb21a', 130, 10); B.fx.dust(x, GROUND, 10); B.shake = Math.max(B.shake, 8); if (!direct) B.aoe(p.owner, x, GROUND, r, 170, { dmg, hs: 20, kb: 9, lift: -8, knock: true, gd: 14, col: '#ffd21a', sfx: 'heavy' }); };
    const bowl = Object.assign(SEQ({ cd: 200, startup: 12, recovery: 16, look: 'ybomb', col: '#ffd21a', w: 30, h: 30, hs: 16, kb: 6, life: 110, sfx: 'whoosh',
      p: { roll: true, y0: true, onGround: null }, shots: [{ t: 0, dy: -18, speed: 8, dmg: 4 }, { t: 8, dy: -18, speed: 6.5, dmg: 4 }, { t: 16, dy: -18, speed: 5, dmg: 5 }] }), { anim: { s: [13], a: 13, r: 13 } });
    return {
      s1: PROJ({ cd: 130, look: 'ybomb', col: '#ffd21a', speed: 7, dmg: 9, hs: 20, kb: 9, gd: 14, w: 30, h: 30, startup: 12, anim: { s: [12], a: 12, r: 12 }, p: { vy: -8, grav: 0.45, knock: true, lift: -8, onGround: BOOM(85, 9) }, sfx: 'whoosh' }),
      s2: bowl,
      s3: {
        type: 'custom', cd: 300, startup: 14, active: 1, recovery: 18, anim: { s: [14], a: 14, r: 14 },
        update(f, B, t) {
          if (t === 2) f.armorHits = 1;
          if (t === 0) B.fx.callout(f, 'HAHAHA!', '#ffd21a');
          if (t === 14) { f.armorHits = 0; SFX.boom(); B.shake = Math.max(B.shake, 12); B.fx.flare(f.x, f.y - 80, '#ffb21a', 260, 14); B.fx.ring(f.x, GROUND - 40, '#ffd21a', 220); B.fx.dust(f.x, GROUND, 24); B.aoe(f, f.x, GROUND, 150, 220, { dmg: 12, hs: 22, kb: 12, lift: -9, knock: true, gd: 18, col: '#ffd21a', sfx: 'heavy', hitstop: 8, shake: 8 }); }
        }
      }
    };
  },
  sama: d => ({
    s1: PROJ({ cd: 120, look: 'cog', col: '#8fc8ff', speed: 12, dmg: 6, w: 40, h: 40, life: 90, anim: { s: [12], a: 12, r: 12 }, p: { returns: 30, hits: 2, every: 20 }, sfx: 'whoosh' }),
    s2: PROJ({ cd: 150, look: 'bolt', col: '#6ad8ff', speed: 22, dmg: 9, w: 70, h: 26, life: 20, startup: 9, anim: { s: [13], a: 13, r: 13 }, p: { interrupt: 14 }, sfx: 'zap', chargeFx: true }),
    s3: {
      type: 'custom', cd: 420, startup: 14, active: 1, recovery: 14, anim: { s: [14], a: 14, r: 14 },
      can: (f, B) => !B.ents.some(e => e.type === 'drone' && e.owner === f),
      update(f, B, t) { if (t === 14) { B.ent({ type: 'drone', owner: f, x: f.x + f.face * 60, y: f.y - 200, life: 190, delay: 20, hits: 0 }); B.fx.callout(f, 'HELPER BOT!', '#6ab8ff'); SFX.special(); } }
    }
  }),
  sara: d => ({
    s1: PROJ({ cd: 140, look: 'cable', col: '#5dff9a', speed: 18, dmg: 7, w: 90, h: 24, life: 22, startup: 10, anim: { s: [12], a: 12, r: 12 }, p: { slowP: 1 }, sfx: 'zap' }),
    s2: {
      type: 'custom', cd: 420, startup: 4, active: 110, recovery: 10, anim: { s: [13], a: 13, r: 13 },
      update(f, B, t) {
        if (t >= 4 && t < 114) { f.vx = 0; if (t % 4 === 0) { f.gainMeter(1.1, true); B.fx.bolt(f.x + f.face * 50, f.y - 170, f.x + rnd(-20, 20), f.y - rnd(60, 140), '#5dff9a'); } if (t % 30 === 4) B.fx.callout(f, '+CHARGE', '#5dff9a'); }
      }
    },
    s3: Object.assign(SEQ({ cd: 170, startup: 12, recovery: 16, look: 'glyph', col: '#c9a8ff', w: 40, h: 40, hs: 14, kb: 4, life: 110, sfx: 'special',
      shots: [{ t: 0, dy: -175, speed: 9, dmg: 4, glyph: 'A' }, { t: 6, dy: -125, speed: 9, dmg: 4, glyph: 'B' }, { t: 12, dy: -75, speed: 9, dmg: 4, glyph: 'C' }] }), { anim: { s: [14], a: 14, r: 14 } })
  }),
  yassin: d => ({
    s1: strike({ cd: 90, startup: 9, active: 5, recovery: 16, dmg: 10, hs: 22, bs: 12, kb: 10, gd: 16, box: [0, -185, 135, 115], anim: { s: [12], a: 12, r: 11 }, sfx: 'heavy', lunge: 4, hitstop: 8, shake: 5,
      update(f, B, t) { if (t === 9) { SFX.whoosh(); for (let i = 0; i < 6; i++) B.fx.add({ k: 'ring', x: f.x + f.face * (40 + i * 16), y: f.y - 150 + i * 18, r1: 26, life: 9, col: '#4a8cff' }); } } }),
    s2: Object.assign(WALL({ cd: 320, look: 'brick', col: '#d0603a', hp: 4, life: 260, spawnHit: { dmg: 5, lift: -7, kb: 6, hs: 20, knock: true } }), { anim: { s: [13], a: 13, r: 13 } }),
    s3: BUFF({ cd: 600, startup: 14, buffs: { dr: [240, 0.2] }, call: 'HELPING HAND!', col: '#4a8cff', sfx: 'chime', anim: { s: [14], a: 14, r: 14 },
      after: (f, B) => { f.hp = Math.min(f.maxHp, f.hp + f.maxHp * 0.08); f.gainMeter(15, true); B.fx.callout(f, '+8% HP', '#5dff9a'); } })
  }),
  /* ---- v10 fighters: 12 = s1, 13 = s2, 14 = s3, 15 = ultimate ---- */
  sondos: d => ({
    s1: PROJ({ cd: 150, look: 'glyph', glyph: '◉', col: '#b48cff', speed: 9, dmg: 5, w: 44, h: 44, hs: 14, kb: 3, life: 150, anim: { s: [12], a: 12, r: 12 }, p: { stunAfter: 32, stunTxt: 'I SEE YOU!' }, sfx: 'teleport' }),
    s2: {
      type: 'custom', cd: 340, startup: 12, active: 1, recovery: 16, anim: { s: [13], a: 13, r: 13 },
      update(f, B, t) {
        if (t === 0) B.fx.callout(f, 'I KNOW YOUR SECRET...', '#c9a8ff');
        if (t === 12) { SFX.zap(); B.fx.ring(f.x + f.face * 80, f.y - 130, '#c9a8ff', 170); B.fx.flare(f.x + f.face * 80, f.y - 140, '#e2d2ff', 180, 10); B.aoe(f, f.x + f.face * 120, GROUND, 150, 240, { dmg: 3, hs: 14, kb: 4, gd: 10, col: '#c9a8ff', stunAfter: 50, stunTxt: 'EXPOSED!' }); }
      }
    },
    s3: PROJ({ cd: 170, look: 'page', col: '#f4efe0', n: 3, spread: 0.18, speed: 11, dmg: 4, w: 34, h: 30, hs: 12, kb: 3, life: 90, startup: 10, anim: { s: [14], a: 14, r: 14 }, sfx: 'whoosh' })
  }),
  lina: d => ({
    s1: PROJ({ cd: 130, look: 'page', col: '#8a5a2b', n: 2, spread: 0.1, speed: 11, dmg: 5, w: 40, h: 36, hs: 16, kb: 5, life: 100, anim: { s: [12], a: 12, r: 12 }, sfx: 'whoosh' }),
    s2: PROJ({ cd: 260, look: 'glyph', glyph: '?', col: '#ffd23a', speed: 8, dmg: 3, w: 46, h: 46, hs: 12, kb: 2, life: 130, startup: 12, anim: { s: [13], a: 13, r: 13 }, p: { stunAfter: 55, stunTxt: 'WRONG ANSWER!' }, sfx: 'chime' }),
    s3: {
      type: 'custom', cd: 300, startup: 12, active: 1, recovery: 18, anim: { s: [14], a: 14, r: 14 },
      update(f, B, t) {
        if (t === 0) B.fx.callout(f, 'PAGE CYCLONE!', '#e0b030');
        if (t === 12) { SFX.force(); B.shake = Math.max(B.shake, 6); B.fx.ring(f.x, f.y - 110, '#f4efe0', 190); B.fx.flare(f.x, f.y - 110, '#e0b030', 120, 8); B.aoe(f, f.x, GROUND, 190, 230, { dmg: 9, hs: 20, kb: 11, lift: -8, knock: true, gd: 16, col: '#e0b030', sfx: 'heavy', hitstop: 7, shake: 5 }); }
      }
    }
  }),
  maryam_ahmad: d => ({
    s1: strike({ cd: 90, startup: 9, active: 5, recovery: 16, dmg: 9, hs: 20, bs: 12, kb: 9, gd: 14, box: [0, -175, 200, 90], anim: { s: [12], a: 12, r: 11 }, sfx: 'heavy', lunge: 5, hitstop: 7, shake: 4,
      update(f, B, t) { if (t === 9) { SFX.whoosh(); for (let i = 0; i < 6; i++) B.fx.add({ k: 'ring', x: f.x + f.face * (50 + i * 22), y: f.y - 140 + (i % 3) * 8, r1: 26 + i * 3, life: 9, col: i % 2 ? '#ffe9a8' : '#e8a030' }); } } }),
    s2: {
      type: 'custom', cd: 320, startup: 14, active: 1, recovery: 18, anim: { s: [13], a: 13, r: 13 },
      update(f, B, t) {
        if (t === 0) B.fx.callout(f, 'ALMOST DONE!', '#ffe9a8');
        if (t === 14) { SFX.boom(); B.shake = Math.max(B.shake, 8); B.fx.dust(f.x + f.face * 90, GROUND, 14); B.fx.ring(f.x + f.face * 90, GROUND - 30, '#c0392b', 150); B.fx.flare(f.x + f.face * 90, GROUND - 60, '#ffb090', 150, 10); B.aoe(f, f.x + f.face * 95, GROUND, 170, 170, { dmg: 11, hs: 22, kb: 11, lift: -8, knock: true, gd: 16, col: '#e8a030', sfx: 'heavy', hitstop: 8, shake: 7 }); }
      }
    },
    s3: PROJ({ cd: 140, look: 'ball', col: '#c0392b', n: 3, spread: 0.12, speed: 11, dmg: 4, w: 36, h: 36, hs: 14, kb: 4, life: 100, startup: 10, anim: { s: [14], a: 14, r: 14 }, sfx: 'whoosh' })
  }),
  maryam_radwan: d => ({
    s1: strike({ cd: 80, startup: 6, active: 6, recovery: 14, dmg: 8, hs: 18, bs: 10, kb: 8, gd: 12, box: [0, -170, 150, 100], anim: { s: [12], a: 12, r: 11 }, sfx: 'heavy', lunge: 15, hitstop: 6, shake: 4,
      update(f, B, t) { if (t >= 6 && t < 12 && t % 2 === 0) f.addAfter('#5fb0ff'); if (t === 6) { SFX.whoosh(); B.fx.callout(f, 'ZOOM!', '#5fb0ff'); } } }),
    s2: strike({ cd: 130, startup: 8, active: 7, recovery: 18, dmg: 10, hs: 22, bs: 12, kb: 11, gd: 16, box: [0, -150, 150, 110], anim: { s: [13], a: 13, r: 13 }, sfx: 'heavy', lunge: 12, hitstop: 8, shake: 5, knock: true, lift: -6,
      update(f, B, t) { if (t === 8) { SFX.whoosh(); B.fx.streak && B.fx.streak(f.x + f.face * 60, f.y - 110, f.face); } if (t >= 8 && t < 15 && t % 2 === 0) f.addAfter('#ff8a2a'); } }),
    s3: {
      type: 'custom', cd: 260, startup: 8, active: 1, recovery: 16, anim: { s: [14], a: 14, r: 14 },
      update(f, B, t) {
        if (t === 0) B.fx.callout(f, 'CANNOT STOP!', '#ff8a2a');
        if (t === 8) { SFX.force(); B.shake = Math.max(B.shake, 6); B.fx.ring(f.x, f.y - 100, '#3a8cff', 190); B.fx.ring(f.x, f.y - 100, '#ff8a2a', 130); B.aoe(f, f.x, GROUND, 170, 220, { dmg: 9, hs: 20, kb: 10, lift: -7, knock: true, gd: 14, col: '#3a8cff', sfx: 'heavy', hitstop: 7, shake: 5 }); }
      }
    }
  }),
  hadeel: d => ({
    s1: PROJ({ cd: 110, look: 'ball', col: '#5fe0b0', speed: 15, dmg: 6, w: 38, h: 38, hs: 16, kb: 5, life: 90, anim: { s: [12], a: 12, r: 12 }, sfx: 'whoosh' }),
    s2: {
      type: 'custom', cd: 300, startup: 12, active: 1, recovery: 18, anim: { s: [13], a: 13, r: 13 },
      update(f, B, t) {
        if (t === 0) B.fx.callout(f, 'STEP STEP STEP!', '#5fe0b0');
        if (t === 12) { SFX.boom(); B.shake = Math.max(B.shake, 7); B.fx.dust(f.x + f.face * 80, GROUND, 12); B.fx.ring(f.x + f.face * 120, GROUND - 20, '#5fe0b0', 200); B.aoe(f, f.x + f.face * 150, GROUND, 300, 140, { dmg: 9, hs: 20, kb: 9, lift: -7, knock: true, gd: 14, col: '#5fe0b0', sfx: 'heavy', hitstop: 7, shake: 6 }); }
      }
    },
    s3: PROJ({ cd: 170, look: 'ball', col: '#ffd23a', speed: 7, dmg: 8, w: 40, h: 40, hs: 18, kb: 7, life: 140, startup: 12, anim: { s: [14], a: 14, r: 14 }, p: { vy: -10, grav: 0.45, knock: true, lift: -7 }, sfx: 'whoosh' })
  }),
  asmaa: d => ({
    s1: PROJ({ cd: 120, look: 'bolt', col: '#ff9fd0', speed: 20, dmg: 7, w: 70, h: 26, hs: 16, kb: 5, life: 22, startup: 10, anim: { s: [12], a: 12, r: 12 }, sfx: 'zap', chargeFx: true }),
    s2: {
      type: 'custom', cd: 360, startup: 14, active: 1, recovery: 18, anim: { s: [13], a: 13, r: 13 },
      update(f, B, t) {
        if (t === 2) f.armorHits = 1;
        if (t === 0) B.fx.callout(f, 'PLUSHIE POWER!', '#ff9fd0');
        if (t === 14) { f.armorHits = 0; SFX.boom(); B.shake = Math.max(B.shake, 9); B.fx.flare(f.x + f.face * 40, f.y - 80, '#ffe9a8', 240, 12); B.fx.ring(f.x, GROUND - 40, '#ff9fd0', 210); B.aoe(f, f.x + f.face * 60, GROUND, 190, 220, { dmg: 10, hs: 20, kb: 11, lift: -8, knock: true, gd: 16, col: '#ff9fd0', sfx: 'heavy', hitstop: 7, shake: 6 }); }
      }
    },
    s3: PROJ({ cd: 140, look: 'glyph', glyph: ['★', '✦'], col: '#9ad0ff', n: 2, spread: 0.2, speed: 11, dmg: 5, w: 40, h: 40, hs: 14, kb: 4, life: 110, startup: 10, anim: { s: [14], a: 14, r: 14 }, sfx: 'whoosh' })
  })
};
/* Makki's fallback copy when nothing copyable exists */
KITS.makki_fallback = PROJ({ look: 'glyph', glyph: '✓', col: '#7dff9a', speed: 11, dmg: 8, w: 40, h: 40 });
KITS.makki_fallback.name = 'VOTE BLAST';

/* =====================================================================
   FIGHTER: state machine, physics, drawing. Driven by a Ctrl (human or AI)
   ===================================================================== */
let MOVE_ID = 0;
const SK = 1.16, RK = 1.1, SPR_H = 232;
/* per-arena lighting: tint over fighters, rim light side, floor reflection strength */
class Fighter {
  constructor(def, slot, alt) {
    this.def = def; this.slot = slot; this.alt = alt; this.ctrl = CT[slot];
    this.M = buildMoves(def);
    this.name = nameOf(def) + (alt ? ' 2.0' : '');
    this.col = alt ? '#5fffe0' : def.col;
    this.maxHp = def.hp || 100; this.guardMax = def.guardMax || 100; this.hm = def.hm || 1;
    this.stats = { hits: 0, dmg: 0, taken: 0, specials: 0, ults: 0, maxCombo: 0, parries: 0, attacks: 0, throws: 0 };
    this.meter = 0;
    this.reset();
  }
  reset() {
    this.x = this.slot === 0 ? 430 : 850; this.y = GROUND; this.vx = 0; this.vy = 0; this.face = this.slot === 0 ? 1 : -1;
    this.hp = this.maxHp; this.hpTrail = this.maxHp; this.lastHurt = -99; this.guard = this.guardMax;
    this.state = 'idle'; this.st = 0; this.move = null; this.mt = 0; this.hitstun = 0; this.bst = 0; this.stunT = 0;
    this.inv = 0; this.cd = { s1: 0, s2: 0, s3: 0 }; this.buff = {}; this.combo = 0; this.juggle = 0; this.flash = 0;
    this.airJ = 0; this.after = []; this.alpha = 1; this.armorHits = 0; this.knock = false; this.ultD = null; this.ultPose = null;
    this.roundDmg = 0; this.spin = 0; this.landLag = 0; this.hidden = false; this.dead = false; this.bubble = null; this.chain = 0; this.anim = 0; this.wph = 0; this.relT = 0; this.landT = 0;
    this.bounce = false; this.splat = 0; this.hitHeavy = false; this.squash = 0; this.lastChance = false; this.lcUsed = false;
    this.bv = {}; this.mode = this.def.id === 'eyad_kareem' ? 'class' : null; this.lastSp = null; this.idleT = 0; this.emoteT = 0; this.lastBlock = -999; this.focusCD = 0;
  }
  get opp() { return this.B.P[1 - this.slot]; }
  get grounded() { return this.y >= GROUND - 0.5; }
  hurt() { const h = ((this.state === 'down' || this.state === 'ko') ? 56 : this.state === 'roll' ? 90 : this.grounded ? 210 : 174) * this.hm; return { x: this.x - 34, y: this.y - h, w: 68, h }; }
  body() { return { x: this.x - 32, y: this.y - 196 * this.hm, w: 64, h: 196 * this.hm }; }
  speed() {
    const b = this.buff;
    return this.def.walk * (b.coffee > 0 ? 1.3 : 1) * (b.speed > 0 ? 1.2 : 1) * (b.speedUp > 0 ? this.bv.speedUp : 1) * (b.slow > 0 ? 0.5 : 1) * (b.slowInk > 0 ? 0.8 : 1) * (b.slowP > 0 ? 0.75 : 1) * (b.talent > 0 ? 1.25 : 1)
      * (this.mode === 'field' ? 1.25 : this.mode === 'class' ? 0.92 : 1);
  }
  setBuff(k, dur, val = 1) { this.buff[k] = dur; this.bv[k] = val; }
  outMul() { const b = this.buff; return (this.lastChance ? 1.15 : 1) * (b.dmgUp > 0 ? this.bv.dmgUp : 1) * (b.talent > 0 ? 1.25 : 1) * (this.mode === 'field' ? 1.1 : 1); }
  inMul() { const b = this.buff; return (b.dr > 0 ? 1 - this.bv.dr : 1) * (b.exposed > 0 ? 1.2 : 1) * (this.mode === 'class' ? 0.85 : this.mode === 'field' ? 1.1 : 1) * (this.def.id === 'marwan_hany' && this.state === 'idle' ? 1.15 : 1); }
  setState(s) { if (s !== this.state) { if (this.state === 'block' || this.state === 'blockstun') this.relT = 6; this.prevState = this.state; } this.state = s; this.st = 0; }
  faceOpp() { const o = this.opp; if (Math.abs(o.x - this.x) > 6) this.face = o.x > this.x ? 1 : -1; }
  counterLabel() { return this.state === 'attack' && this.move && this.move.counter && this.move.label && this.mt < this.move.cw[1]; }
  addAfter(col) { const P = this.pose(); this.after.push({ f: P.f, x: this.x, y: this.y, face: this.face, rot: P.rot || 0, a: 0.6, col: col || null }); if (this.after.length > 10) this.after.shift(); }
  gainMeter(v, raw) { this.meter = Math.min(100, this.meter + v * (raw ? 1 : (this.def.meterGain || 1) * (this.buff.meterUp > 0 ? this.bv.meterUp : 1))); }
  dirHeld() { const c = this.ctrl; return (c.isHeld('right') ? 1 : 0) - (c.isHeld('left') ? 1 : 0); }

  doMove(m) {
    this.move = m; this.mt = 0; this.state = 'attack'; this.st = 0; this.mHit = false; this.mHits = 0; this.mLast = -99; this.mid = ++MOVE_ID; this.mConnected = false; this.mData = {};
    if (!m.noCount) this.stats.attacks++;
    if (m.type === 'strike' && m.kind !== 'special') SFX.whoosh();
  }
  endMove() { this.move = null; this.alpha = 1; this.armorHits = 0; this.state = this.grounded ? 'idle' : 'jump'; this.st = 0; }
  isActive() { const m = this.move; return m && this.state === 'attack' && m.type === 'strike' && this.mt >= m.startup && this.mt < m.startup + m.active; }
  hitRect() { const b = this.move.box, x0 = b[0] * RK, w = b[2] * RK; return { x: this.face > 0 ? this.x + x0 : this.x - x0 - w, y: this.y + b[1] * SK, w, h: b[3] * SK }; }
  recover() { this.setState(this.grounded ? 'idle' : 'jump'); this.combo = 0; this.juggle = 0; this.knock = false; this.bounce = false; this.splat = 0; this.move = null; this.alpha = 1; }
  toDown() {
    const B = this.B; this.setState(this.dead ? 'ko' : 'down'); this.knock = false; this.bounce = false; this.vy = 0; this.combo = 0; this.juggle = 0; this.move = null;
    if (!this.dead) this.inv = 62;
    SFX.thud(); B.shake = Math.max(B.shake, 5); B.fx.dust(this.x, GROUND, 12);
  }

  tryActions(B, air = false) {
    const c = this.ctrl;
    if (c.take('ult')) {
      if (this.meter >= 100 && !air) { B.startUlt(this); return true; }
      B.fx.callout(this, this.meter >= 100 ? 'GROUND ONLY' : 'NEED FULL ENERGY', '#999'); SFX.deny();
    }
    for (const [k, w] of [['sp1', 's1'], ['sp2', 's2'], ['sp3', 's3']]) if (c.take(k)) { if (this.trySpecial(w, B, air)) return true; }
    if (c.take('heavy')) {
      if (!air && c.isHeld('block') && Math.abs(this.opp.x - this.x) < 130) { this.doMove(this.M.grab); return true; }
      this.doMove(air ? this.M.airHeavy : this.M.heavy); return true;
    }
    if (c.take('light')) {
      this.chain = 1; this.doMove(air ? this.M.airLight : this.M.light); return true;
    }
    return false;
  }
  trySpecial(w, B, air) {
    const m = this.M[w];
    if (!m) return false;
    if (air && !m.air) { B.fx.callout(this, 'GROUND ONLY', '#999'); return false; }
    if (this.cd[w] > 0) { B.fx.callout(this, 'COOLDOWN', '#999'); SFX.deny(); return false; }
    if (m.cost && this.meter < m.cost) { B.fx.callout(this, 'NEED ' + m.cost + ' ENERGY', '#999'); SFX.deny(); return false; }
    if (m.can && !m.can(this, B)) { B.fx.callout(this, 'ALREADY ACTIVE', '#999'); SFX.deny(); return false; }
    this.cd[w] = m.cd; if (m.sharedCd) this.cd[m.sharedCd] = Math.max(this.cd[m.sharedCd], m.cd); if (m.cost) this.meter -= m.cost;
    this.lastSp = m; this.stats.specials++; this.doMove(m); B.fx.callout(this, m.name, this.col); SFX.special();
    if (this.buff.invis > 0 && w !== 's1') this.buff.invis = Math.min(this.buff.invis, 1);
    return true;
  }

  update(B) {
    const c = this.ctrl;
    if (this.inv > 0 && this.inv < 9000) this.inv--;
    for (const k in this.cd) if (this.cd[k] > 0) this.cd[k]--;
    for (const k in this.buff) if (this.buff[k] > 0) this.buff[k]--;
    if (this.flash > 0) this.flash--;
    if (this.squash > 0) this.squash--;
    if (this.state !== 'block' && this.state !== 'blockstun') this.guard = Math.min(this.guardMax, this.guard + (this.mode === 'class' ? 0.4 : 0.22));
    if (this.focusCD > 0) this.focusCD--;
    if (this.state === 'idle' && !B.lock) { if (++this.idleT === 180 && this.def.emote) { { const m = this._m || (this._m = mot(this.def.id)); this.emoteT = m.gHold + 26; this.gestIdx = ((this.gestIdx || 0) + 1) % m.gest.length; this.gestKey = m.gest[this.gestIdx]; this.idleT = -m.gEvery; } } } else this.idleT = 0;
    if (this.emoteT > 0) this.emoteT--;
    if (this.buff.invis > 0 && this.anim % 4 === 0) B.fx.add({ x: this.x + rnd(-30, 30), y: this.y - rnd(10, 200), vy: -0.6, life: 14, s: 3, col: 'rgba(160,255,240,0.6)' });
    for (const a of this.after) a.a -= 0.05; this.after = this.after.filter(a => a.a > 0);
    this.st++; this.anim++; animTick(this);
    if (B.frameT - this.lastHurt > 40) this.hpTrail = Math.max(this.hp, this.hpTrail - 0.6);
    if (this.buff.coffee > 0 && this.anim % 6 === 0) B.fx.steam(this.x + rnd(-20, 20), this.y - 210);
    if (this.buff.iron > 0 && this.anim % 5 === 0) B.fx.spark(this.x + rnd(-35, 35), this.y - rnd(10, 200), '#ffae2e', 1, 1);
    if (this.landLag > 0 && (this.state === 'idle' || this.state === 'jump')) { this.landLag--; this.vx *= 0.6; this.physics(B); return; }
    switch (this.state) {
      case 'idle': case 'walk': this.updNeutral(B); break;
      case 'run': this.updRun(B); break;
      case 'jumpsquat': this.vx *= 0.7; if (this.st >= 3) this.launchJump(B); break;
      case 'block':
        this.vx *= 0.5;
        if (B.lock) { this.setState('idle'); break; }
        if (!c.isHeld('block') || !this.grounded) { this.setState('idle'); break; }
        this.faceOpp(); this.tryActions(B); break;
      case 'jump': this.updAir(B); break;
      case 'dash': this.updDash(B); break;
      case 'attack': this.updAttack(B); break;
      case 'hit':
        this.hitstun--;
        if (this.splat > 0) { this.splat--; this.vx = 0; this.vy = 0; if (this.splat === 0) { this.vy = 2; this.vx = -Math.sign(this.x - W / 2) * 2; } return; }
        if (this.grounded) { this.vx *= 0.82; if (Math.abs(this.vx) > 3 && this.st % 3 === 0) B.fx.dust(this.x, GROUND, 1); if (this.knock && this.st > 2) { this.toDown(); break; } if (this.hitstun <= 0) this.recover(); }
        else if (this.hitstun <= 0 && !this.knock && !this.dead && this.juggle <= 2 && !B.lock) {
          this.setState('jump'); this.spin = 1; this.inv = 8; this.combo = 0; this.juggle = 0; this.vy = Math.min(this.vy, -4); B.fx.ring(this.x, this.y - 100, '#fff', 60); B.fx.callout(this, 'AIR RECOVER', '#9fe8ff'); SFX.jump2();
        }
        break;
      case 'blockstun': this.vx *= 0.85; if (--this.bst <= 0) this.setState(c.isHeld('block') && !B.lock ? 'block' : 'idle'); break;
      case 'stun': this.vx *= 0.85; if (this.st % 12 === 0) B.fx.spark(this.x, this.y - 235, '#ffee55', 2, 1); if (--this.stunT <= 0) this.recover(); break;
      case 'down':
        this.vx *= 0.85;
        if (this.st > 12 && !B.lock && !this.dead) {
          const d = this.dirHeld();
          if (d) { this.setState('roll'); this.rollDir = d; this.inv = 26; SFX.whoosh(); B.fx.dust(this.x, GROUND, 6); break; }
          if (c.take('up', 6)) { this.setState('getup'); break; }
        }
        if (this.st > 40) this.setState('getup');
        break;
      case 'roll': this.vx = this.rollDir * 8 * (1 - this.st / 24); if (this.st % 4 === 0) B.fx.dust(this.x, GROUND, 1); if (this.st >= 24) { this.recover(); this.inv = 4; this.faceOpp(); } break;
      case 'getup': if (this.st >= 18) { this.recover(); this.inv = 10; } break;
      case 'ult': B.ultUpdate(this); break;
      case 'victim': {
        const o = this.opp;
        if (!(o.state === 'ult' || (o.state === 'attack' && o.move && o.move.kind === 'grab'))) { this.hidden = false; this.setState('hit'); this.hitstun = 12; this.knock = true; break; }
        this.vx = 0; this.vy = 0; return;
      }
      case 'ko': this.vx *= 0.9; break;
      case 'win': this.vx *= 0.8; if (this.def.winStyle === 'walk' && this.st > 70) { this.face = this.x < W / 2 ? -1 : 1; this.vx = this.face * 2.4; } break;
    }
    if (this.state !== 'victim') this.physics(B);
  }
  updNeutral(B) {
    const c = this.ctrl;
    if (!this.grounded) { this.setState('jump'); return; }
    if (B.lock) { this.vx *= 0.7; if (this.state !== 'idle') this.setState('idle'); return; }
    this.faceOpp();
    if (this.tryActions(B)) return;
    const rooted = this.buff.root > 0;            // DEBUG LOCK: movement restricted (attacks and blocking stay available)
    const d = rooted ? (c.takeDash(), 0) : c.takeDash();
    if (d) { this.setState('dash'); this.dashDir = d; if (d !== this.face) this.inv = Math.max(this.inv, 6); SFX.whoosh(); B.fx.dust(this.x, GROUND, 6); return; }
    if (c.isHeld('block')) { this.setState('block'); this.vx *= 0.3; return; }
    if (!rooted && (c.isHeld('up') || c.take('up', 5))) { this.setState('jumpsquat'); return; }
    const dir = rooted ? 0 : this.dirHeld();
    const target = dir * this.speed() * (dir === this.face ? 1 : 0.78);
    this.vx = lerp(this.vx, target, dir ? 0.3 : 0.4);
    if (dir) {
      if (this.state !== 'walk') this.setState('walk'); this.walkDir = dir;
      if (this.anim % 15 === 0) { B.fx.dust(this.x - dir * 12, GROUND, 1); SFX.step(); }
    } else if (this.state !== 'idle') this.setState('idle');
  }
  launchJump(B) {
    const c = this.ctrl, dir = this.dirHeld(), fromRun = this.runJump;
    this.vy = this.def.jump; this.vx = dir * this.speed() * (fromRun ? 1.7 : 1.05); this.y -= 1; this.setState('jump'); this.runJump = false;
    this.airJ = this.def.airJumps || 0; this.spin = 0; c.pt.up = null; SFX.jump(); B.fx.dust(this.x, GROUND, 6);
  }
  updAir(B) {
    const c = this.ctrl;
    if (this.grounded) { this.setState('idle'); return; }
    if (B.lock) return;
    if (this.tryActions(B, true)) return;
    if (c.take('up', 4) && this.airJ > 0 && this.st > 4) { this.airJ--; this.vy = this.def.jump * 0.85; this.spin = 1; SFX.jump2(); B.fx.ring(this.x, this.y, this.col, 50); }
    const dir = this.buff.root > 0 ? 0 : this.dirHeld();
    this.vx = lerp(this.vx, dir * this.speed() * 1.05, Math.abs(this.vx) > this.speed() * 1.2 ? 0.02 : 0.06);
  }
  updDash(B) {
    const D = this.def.dash;
    if (this.st < D.t) { this.vx = this.dashDir * D.spd * (1 - this.st / D.t * 0.5); if (this.st % 2 === 0) { this.addAfter(); B.fx.streak(this.x - this.dashDir * 40, this.y - rnd(40, 180), this.dashDir); } }
    else {
      if (this.dashDir === this.face && this.ctrl.isHeld(this.face > 0 ? 'right' : 'left')) { this.setState('run'); return; }
      this.setState('idle'); return;
    }
    if (this.st > 4 && !B.lock && this.tryActions(B)) return;
  }
  updRun(B) {
    const c = this.ctrl;
    if (B.lock || !this.grounded) { this.setState(this.grounded ? 'idle' : 'jump'); return; }
    if (this.tryActions(B)) return;
    if (c.isHeld('up') || c.take('up', 5)) { this.runJump = true; this.setState('jumpsquat'); return; }
    if (c.isHeld('block') || !c.isHeld(this.face > 0 ? 'right' : 'left')) { this.setState('idle'); B.fx.dust(this.x, GROUND, 8); SFX.land(); return; }
    this.vx = lerp(this.vx, this.face * this.speed() * 1.8, 0.3);
    if (this.anim % 3 === 0) B.fx.streak(this.x - this.face * 40, this.y - rnd(30, 190), this.face);
    if (this.anim % 9 === 0) { B.fx.dust(this.x - this.face * 14, GROUND, 2); SFX.step(); }
    const o = this.opp; if ((o.x - this.x) * this.face < 0 && Math.abs(o.x - this.x) > 20) { this.setState('idle'); this.faceOpp(); }
  }
  updAttack(B) {
    const m = this.move, t = this.mt, c = this.ctrl;
    if (m.update) { m.update(this, B, t); if (this.move !== m || this.state !== 'attack') return; }
    const S0 = m.startup, A0 = S0 + m.active, T = A0 + m.recovery;
    if (m.lunge && t < A0 && this.grounded) this.vx = m.lunge * this.face * (t < S0 ? 0.5 : 1);
    else if (this.grounded && !m.update) this.vx *= 0.8;
    if (this.mConnected && t >= S0 && !B.lock) {
      if (c.take('ult', 6) && this.meter >= 100 && this.grounded) { B.startUlt(this); return; }
      if (m.cancel) for (const [k, w] of [['sp1', 's1'], ['sp2', 's2'], ['sp3', 's3']]) if (c.take(k, 8) && this.trySpecial(w, B, !this.grounded)) return;
      if ((m.kind === 'light' || m.kind === 'lightfin') && c.take('heavy', 8)) { this.doMove(this.M.heavy); return; }
      if (m.kind === 'light' && c.take('light', 10)) {
        if (this.chain < this.def.chain) { this.chain++; this.doMove(this.chain >= this.def.chain ? this.M.lightFin : this.M.light); return; }
      }
    }
    this.mt++;
    if (this.buff.quick > 0 && this.mt > A0 && this.mt % 7 === 0) this.mt++;     // Top Student Focus: ~15% shorter recovery
    if (this.mode === 'field' && (m.kind === 'light' || m.kind === 'heavy' || m.kind === 'lightfin') && this.anim % 3 === 0) this.mt++;
    if (this.mt >= T) this.endMove();
  }
  physics(B) {
    const wasAir = this.y < GROUND - 0.5;
    this.x += this.vx; this.y += this.vy;
    if (this.y < GROUND) this.vy += GRAV;
    if (this.y >= GROUND) { this.y = GROUND; if (wasAir && this.vy >= 0) { const v = this.vy; this.vy = 0; this.land(B, v); } else if (this.vy > 0) this.vy = 0; }
    for (const [wall, s] of [[WALL_L, -1], [WALL_R, 1]]) {
      if ((s < 0 && this.x < wall) || (s > 0 && this.x > wall)) {
        this.x = wall;
        if (this.state === 'hit' && this.vx * s > 9 && !this.dead) {
          this.splat = 16; this.vx = 0; this.vy = 0; B.shake = Math.max(B.shake, 9); SFX.thud(); B.fx.ring(this.x + s * 30, this.y - 110, '#fff', 90); B.fx.dust(this.x + s * 30, this.y - 110, 10); B.fx.callout(this, 'WALL SPLAT!', '#ffdf40');
        } else if (this.state === 'hit' && this.vx * s > 6) { this.vx = -this.vx * 0.35; B.fx.dust(this.x, this.y - 90, 6); B.shake = Math.max(B.shake, 4); }
        else if (this.vx * s > 0) this.vx = 0;
      }
    }
  }
  land(B, v = 0) {
    this.spin = 0; this.airJ = this.def.airJumps || 0;
    if (v > 8) this.squash = 6;
    if (this.state === 'jump') { this.setState('idle'); this.landLag = 4; SFX.land(); B.fx.dust(this.x, GROUND, 6); }
    else if (this.state === 'attack' && this.move.air && !this.move.noLandCancel) { this.endMove(); this.landLag = 6; SFX.land(); }
    else if (this.state === 'hit') {
      if (this.bounce) { this.bounce = false; this.vy = -7.5; this.y = GROUND - 1; this.vx *= 0.6; SFX.thud(); B.shake = Math.max(B.shake, 6); B.fx.dust(this.x, GROUND, 14); B.fx.callout(this, 'GROUND BOUNCE!', '#ffae2e'); return; }
      if (this.knock || this.juggle > 0 || this.dead) this.toDown();
    }
    else if (this.state === 'ko' || this.dead) { this.toDown(); }
  }

  /* ---------- Animation ---------- */
  pose() { if (this.def.clips) { const Q = { f: 0, rot: 0, dx: 0, dy: 0, sx: 1, sy: 1, piv: 0, ctr: 0 }; if (clipPose(this, Q)) return Q; } return this.pose0(); }
  pose0() {
    const s = this.state, t = this.st, P = { f: 0, rot: 0, dx: 0, dy: 0, sx: 1, sy: 1, piv: 0, ctr: 0 };
    if (animPose(this, P)) return P;
    switch (s) {
      case 'idle': {
        P.f = Math.floor(this.anim / 9) % 4;
        if (this.emoteT > 0 && this.def.emote) { P.f = this.def.emote.f === 4 ? 4 + Math.floor(this.anim / 5) % 4 : this.def.emote.f; P.prop = this.def.emote.prop; } const b = Math.sin(this.anim * 0.07); P.sy = 1 + b * 0.012; P.sx = 1 - b * 0.006;
        if (this.landLag > 0 || this.squash > 0) { P.sy = 0.93; P.sx = 1.05; }
        break;
      }
      case 'walk': { const w = Math.floor(this.anim / 6) % 4; P.f = 4 + (this.walkDir === this.face ? w : 3 - w); P.dy = -Math.abs(Math.sin(this.anim * 0.26)) * 2; P.rot = this.walkDir === this.face ? 0.03 : -0.03; break; }
      case 'run': { P.f = 4 + Math.floor(this.anim / 4) % 4; P.rot = 0.13; P.dy = -Math.abs(Math.sin(this.anim * 0.4)) * 4; break; }
      case 'jumpsquat': P.f = 5; P.sy = 0.88; P.sx = 1.07; break;
      case 'jump': P.f = this.vy < 0 ? 5 : 7; P.rot = this.vy < 0 ? -0.08 : 0.08; P.sy = this.vy < -8 ? 1.04 : 1; if (this.spin) { P.rot = -Math.min(1, t / 18) * Math.PI * 2; P.ctr = 1; } break;
      case 'dash': P.f = 6; P.rot = this.dashDir === this.face ? 0.14 : -0.12; break;
      case 'block': P.f = 0; P.dx = -5; P.rot = -0.05; P.sy = 0.98; break;
      case 'blockstun': P.f = 0; P.dx = -9; P.rot = -0.1; break;
      case 'attack': {
        const m = this.move; P.f = m.frame ? m.frame(this.mt, this) : defFrame(m, this.mt);
        if (m.pose) { const q = m.pose(this.mt, this); if (q) Object.assign(P, q); }
        if (m.coffee && this.mt < m.startup) P.cup = 1;
        if (m.kbd) P.kbd = 1;
        attackLayer(this, P);
        break;
      }
      case 'hit':
        P.f = 11;
        if (this.splat > 0) { P.rot = 0.05; P.sx = 0.92; P.dx = 4; break; }
        P.rot = this.grounded ? (this.hitHeavy ? -0.3 : -0.14) * Math.min(1, (this.st + 2) / 4) : -0.5; P.dx = this.hitHeavy ? -10 : -5; break;
      case 'stun': P.f = 11; P.rot = Math.sin(t * 0.25) * 0.14; break;
      case 'down': case 'ko': P.f = 11; P.rot = -1.5; P.piv = 1; break;
      case 'roll': P.f = 11; P.rot = -this.rollDir * this.face * (t / 24) * Math.PI * 2; P.ctr = 1; P.sy = 0.8; P.dy = 20; break;
      case 'getup': P.f = 0; P.rot = -1.5 * (1 - t / 18); P.piv = 1 - t / 18; break;
      case 'win': {
        const ws = this.def.winStyle;
        if (ws === 'walk') { if (t > 70) { P.f = 4 + Math.floor(this.anim / 6) % 4; } else P.f = 0; }
        else if (ws === 'calm' || ws === 'write' || ws === 'ruler' || ws === 'fade') { P.f = Math.floor(this.anim / 9) % 4; if (ws === 'write') P.prop = 'notes'; }
        else if (ws === 'tea') { P.f = 0; P.prop = 'tea'; }
        else if (ws === 'wave') { P.f = 12 + Math.floor(t / 14) % 2; P.dy = -Math.abs(Math.sin(t * 0.06)) * 6; }
        else { P.f = 12 + Math.floor(t / 10) % 2; P.dy = -Math.abs(Math.sin(t * 0.09)) * 12; }
        break;
      }
      case 'victim': P.f = 11; P.rot = -0.22 + Math.random() * 0.1; P.dx = (Math.random() - 0.5) * 6; break;
      case 'ult': Object.assign(P, this.ultPose || { f: 14 }); if (this.def.ultF != null && P.f >= 12 && P.f <= 14) P.f = this.def.ultF; break;
      case 'pre': { const w = Math.floor(this.anim / 6) % 4; P.f = this.vx ? 4 + w : Math.floor(this.anim / 9) % 4; break; }
    }
    return P;
  }
  /* draws just the body (used for the main sprite, floor reflections and impact frames) */
  drawBody(ctx, B, opt = {}) {
    if (this.hidden) return;
    const id = this.def.id, fr = this.def.frames, atlas = this.alt ? A.alt[id] : A.atlas[id];
    const P = this.pose(), r = fr[P.f] || fr[0], L = lightOf(B.arena);
    ctx.save();
    const invis = this.buff.invis > 0 ? 0.1 + 0.06 * Math.sin(this.anim * 0.5) : 1;
    const fade = this.state === 'win' && this.def.winStyle === 'fade' ? clamp(1 - (this.st - 90) / 60, 0, 1) : 1;
    ctx.globalAlpha = this.alpha * (opt.alpha || 1) * invis * fade;
    let dy = P.dy; if (P.piv) dy -= r[4] * 0.8 * P.piv;
    ctx.translate(Math.round(this.x + P.dx * this.face), Math.round(this.y + dy));
    ctx.scale(this.face * P.sx * ((this.def.flipF && this.def.flipF.includes(P.f)) ? -1 : 1), P.sy);
    if (P.rot) { if (P.ctr) { ctx.translate(0, -110); ctx.rotate(P.rot); ctx.translate(0, 110); } else ctx.rotate(P.rot); }
    const blit = (im, ox = 0, oy = 0) => rigDraw(ctx, im, fr, P, ox, oy);
    if (opt.sil) { blit(silhouetteCache(id, opt.sil)); ctx.restore(); return; }
    if (!opt.refl) {
      // rim light from the arena's main light source
      ctx.globalAlpha = this.alpha * 0.75; blit(silhouetteCache(id, L.rim), L.dir * 3 * this.face, -1);
      const aura = this.state === 'ult' || this.buff.iron > 0 || this.buff.coffee > 0 || this.buff.dr > 0 || this.buff.dmgUp > 0 || this.buff.talent > 0 || this.buff.stamina > 0 || this.buff.focus > 0 || this.state === 'win' || (this.state === 'attack' && this.move.counter && this.mt >= this.move.cw[0] && this.mt < this.move.cw[1]);
      if (aura) {
        const pulse = 0.35 + 0.25 * Math.sin(this.anim * 0.3);
        ctx.globalAlpha = this.alpha * pulse; const g = this.buff.iron > 0 ? A.glow.makki : this.alt ? A.glowAlt[id] : A.glow[id];
        for (const [ox, oy] of [[-5, 0], [5, 0], [0, -5], [0, 5]]) blit(g, ox, oy);
      }
      ctx.globalAlpha = this.alpha;
    }
    blit(atlas);
    // arena colour grade so fighters sit inside the scene
    ctx.globalAlpha = this.alpha * L.a * (opt.alpha || 1); blit(silhouetteCache(id, L.tint));
    if (!opt.refl) {
      if (this.flash > 0) { ctx.globalAlpha = this.alpha * this.flash / 6; blit(A.white[id]); }
      else if (this.hp > 0 && this.hp < 25 && B.frameT % 40 < 6) { ctx.globalAlpha = 0.35; blit(silhouetteCache(id, '#ff2a2a')); }
    }
    ctx.globalAlpha = this.alpha * (opt.alpha || 1);
    if (P.cup) ctx.drawImage(PIXC.coffee, 34, -175, 34, 38);
    if (P.prop && !opt.refl) drawProp(ctx, P.prop, this);
    if (P.kbd) drawKeyboard(ctx, this.anim);
    ctx.restore();
  }
  draw(ctx, B) {
    if (this.hidden) return;
    const id = this.def.id, fr = this.def.frames;
    for (const a of this.after) {
      const r = fr[a.f]; ctx.save(); ctx.globalAlpha = a.a * 0.6; ctx.translate(Math.round(a.x), Math.round(a.y)); ctx.scale(a.face, 1); ctx.rotate(a.rot);
      ctx.drawImage(this.alt ? A.glowAlt[id] : A.glow[id], r[0], r[1], r[2], r[3], -r[4], -r[5], r[2], r[3]); ctx.restore();
    }
    this.drawBody(ctx, B);
    if (this.state === 'block' || this.state === 'blockstun') {
      ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = this.state === 'blockstun' ? 0.75 : 0.35; ctx.strokeStyle = this.col; ctx.lineWidth = 4;
      const cx = this.x + this.face * 50, cy = this.y - 116;
      ctx.beginPath(); for (let i = 0; i < 6; i++) { const a = Math.PI / 3 * i + Math.PI / 6; ctx.lineTo(cx + Math.cos(a) * 22, cy + Math.sin(a) * 104); } ctx.closePath(); ctx.stroke();
      ctx.globalAlpha *= 0.4; ctx.fillStyle = this.col; ctx.fill(); ctx.restore();
    }
    if (this.state === 'attack' && this.move.counter && this.mt >= this.move.cw[0] && this.mt < this.move.cw[1]) txt(ctx, '?', this.x, this.y - 262 + Math.sin(this.anim * 0.3) * 4, 28, '#7ab8ff', 'center');
    if (this.emoteT > 0 && this.state === 'idle') { ctx.globalAlpha = Math.min(1, this.emoteT / 15); txt(ctx, this.def.emote.txt, this.x, this.y - 292 * this.hm, 18, '#fff', 'center', 'vt'); ctx.globalAlpha = 1; }
    if (this.counterLabel()) txt(ctx, this.move.label, this.x, this.y - 280 * this.hm, 16, this.col, 'center', 'vt');
    if (this.state === 'win' && this.def.winStyle === 'ruler' && this.st > 40) drawProp(ctx, 'bigruler', this);
    if (this.state === 'win' && this.def.winStyle === 'tea' && this.st > 30) { const o = this.opp, k = clamp((this.st - 30) / 60, 0, 1); ctx.save(); ctx.translate(lerp(this.x + this.face * 60, o.x, k * 0.8), this.y - 150 - Math.sin(k * Math.PI) * 60); drawProp(ctx, 'tea', null); ctx.restore(); }
    if (this.state === 'stun') { for (let i = 0; i < 3; i++) { const a = this.anim * 0.12 + i * 2.1; txt(ctx, '*', this.x + Math.cos(a) * 34, this.y - 238 + Math.sin(a) * 8, 18, '#ffee55', 'center'); } }
  }
}
function defFrame(m, t) {
  const a = m.anim || { s: [9], a: 10, r: 11 };
  if (t < m.startup) { const n = a.s.length; return a.s[Math.min(n - 1, Math.floor(t / m.startup * n))]; }
  if (t < m.startup + m.active) return a.a;
  if (a.r === 11 && m.kind !== 'special' && (t - m.startup - m.active) / Math.max(1, m.recovery) > 0.62) return 0;   // settle back into stance
  return a.r;
}
const SILC = {};
function silhouetteCache(id, col) { const k = id + col; return SILC[k] || (SILC[k] = silhouette(A.atlas[id], col)); }
const PIXC = {};
function drawKeyboard(ctx, t) {
  ctx.save(); ctx.translate(70, -150); ctx.rotate(Math.sin(t * 0.5) * 0.4);
  ctx.fillStyle = '#222'; ctx.fillRect(-10, -8, 76, 26); ctx.fillStyle = '#ddd';
  for (let i = 0; i < 3; i++) for (let j = 0; j < 8; j++) ctx.fillRect(-7 + j * 9, -5 + i * 8, 7, 6);
  ctx.fillStyle = '#ff9b3d'; ctx.fillRect(-7, 11, 70, 3); ctx.restore();
}

/* small props held during emotes / victories (drawn in sprite-local space, facing right) */
function drawProp(ctx, k, f) {
  const h = f ? ((f.def.hand && f.def.hand[0]) || [55, -150]) : [0, 0];
  ctx.save(); if (f) ctx.translate(h[0], h[1]);
  const T = Date.now();
  if (k === 'tea') { ctx.fillStyle = 'rgba(255,255,255,0.75)'; ctx.fillRect(-8, -18, 26, 26); ctx.fillStyle = '#b5421a'; ctx.fillRect(-6, -8, 22, 14); ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.strokeRect(-8, -18, 26, 26); ctx.fillStyle = 'rgba(255,255,255,0.5)'; ctx.fillRect(-2, -34 + Math.sin(T / 200) * 3, 4, 12); ctx.fillRect(8, -30 + Math.cos(T / 200) * 3, 4, 10); }
  else if (k === 'notes') { ctx.fillStyle = '#2d4c9f'; ctx.fillRect(-6, -22, 34, 42); ctx.fillStyle = '#f5f0dc'; ctx.fillRect(-2, -18, 26, 34); ctx.fillStyle = '#9ab'; for (let i = 0; i < 5; i++) ctx.fillRect(1, -14 + i * 6, 20, 2); }
  else if (k === 'gadget') { ctx.fillStyle = '#333'; ctx.fillRect(-4, -14, 24, 18); ctx.fillStyle = '#4ad0ff'; ctx.fillRect(0, -10, 8, 8); ctx.fillStyle = T % 600 < 300 ? '#ff3b3b' : '#550'; ctx.fillRect(12, -10, 5, 5); ctx.fillStyle = '#999'; ctx.fillRect(14, -26, 2, 12); }
  else if (k === 'chess') { ctx.fillStyle = '#ffcf3a'; ctx.beginPath(); ctx.arc(8, -26, 7, 0, 6.29); ctx.fill(); ctx.fillRect(2, -20, 12, 18); ctx.fillRect(-2, -4, 20, 6); }
  else if (k === 'triangle') { ctx.strokeStyle = '#ffd24a'; ctx.lineWidth = 5; ctx.beginPath(); ctx.moveTo(-6, 6); ctx.lineTo(30, 6); ctx.lineTo(-6, -34); ctx.closePath(); ctx.stroke(); }
  else if (k === 'ball') { ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(10, -12, 14, 0, 6.29); ctx.fill(); ctx.fillStyle = '#111'; ctx.beginPath(); ctx.arc(10, -12, 5, 0, 6.29); ctx.fill(); }
  else if (k === 'holo') { ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = 'rgba(61,255,138,0.35)'; ctx.fillRect(-10, -6, 70, 22); ctx.fillStyle = '#3dff8a'; for (let i = 0; i < 3; i++) for (let j = 0; j < 7; j++) ctx.fillRect(-7 + j * 9, -3 + i * 6, 6, 4); }
  else if (k === 'bigruler') { ctx.restore(); ctx.save(); ctx.translate(f.x - f.face * 60, f.y - 120); ctx.rotate(-0.4 * f.face); ctx.fillStyle = '#ffd24a'; ctx.fillRect(-14, -120, 28, 240); ctx.fillStyle = '#7a5a10'; for (let i = 0; i < 20; i++) ctx.fillRect(-14, -116 + i * 12, i % 2 ? 8 : 14, 2); }
  ctx.restore();
}

/* =====================================================================
   ANIMATION LAYER
   - Sprite sheets are KEYFRAMES (0-3 idle/gesture, 4-7 walk cycle, 8-10 wind-up/strike,
     11 recovery stance, 12-15 special poses).
   - Every pose is ONE complete, unsplit keyframe from the artist's sheet. The earlier torso/leg band rig
     was removed because it produced visible seams at the waist; a body is never cut or recombined now.
     Motion comes from choosing the right keyframe at the right time plus whole-body pixel offsets.
   - Walk phase is driven by DISTANCE travelled (no foot sliding). All timing uses the fixed 60 Hz tick.
   ===================================================================== */
const MOTION_DEF = { stride: 150, bob: 1, lean: 3, breath: 120, amp: 1, sway: 2, gest: [2], gHold: 84, gEvery: 220, idleSeq: [[0, 70], [1, 64], [0, 70], [3, 64]] };
/* per-fighter movement personality */
const MOTION = {
  hamza: { stride: 215, bob: 1, lean: 2, breath: 170, amp: 1, sway: 3, gHold: 120 },
  marwan_hany: { stride: 118, bob: 2, lean: 5, breath: 62, amp: 2, sway: 1, gest: [2, 'jog'], gEvery: 160 },
  som3a: { stride: 165, bob: 0, lean: 2, breath: 140, amp: 1, sway: 1 },
  maher: { stride: 170, bob: 2, lean: 4, breath: 100, amp: 2, sway: 2 },
  beshoy: { stride: 120, bob: 0, lean: 1, breath: 180, amp: 1, sway: 0, gHold: 110 },
  joo_amr: { stride: 175, bob: 0, lean: 1, breath: 160, amp: 1, sway: 3, gHold: 100 },
  barbry: { stride: 140, bob: 0, lean: 1, breath: 190, amp: 1, sway: 0 },
  hassan: { stride: 140, bob: 1, lean: 3, gest: [12, 2] },
  makki: { stride: 130, bob: 1, lean: 3, breath: 90 },
  eyad_kareem: { stride: 150, bob: 1, lean: 2, breath: 150, sway: 1 },
  shibob: { stride: 135, bob: 1, lean: 2, sway: 2 },
  taha: { stride: 150, bob: 0, lean: 2, breath: 150, sway: 1 },
  mohamed_ahmed: { stride: 128 },
  kind_overclocker: { stride: 132 },
  obaid: { stride: 136 },
  haneen: { stride: 124 },
  maryam: { stride: 126 },
  bayan: { stride: 108 },
  rand: { stride: 130 },
  mawadda: { stride: 122 },
  dima: { stride: 126 },
  dima_cousin: { stride: 120 },
  maha: { stride: 112 },
  yazan: { stride: 150, bob: 0, lean: 1, breath: 140, sway: 1, gest: [0], noKeys: true }
};
const mot = id => Object.assign({}, MOTION_DEF, MOTION[id] || {});
const ease = t => t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t);
const sat = t => t < 0 ? 0 : t > 1 ? 1 : t;
const q15 = r => Math.round(r / 0.2618) * 0.2618;    // pixel-art friendly rotation steps (only for falls / tumbles)
const R = Math.round;

/* advance walk phase by distance travelled (called once per tick) */
function animTick(f) {
  const m = f._m || (f._m = mot(f.def.id));
  const sp = Math.abs(f.vx), run = f.state === 'run';
  if ((f.state === 'walk' || f.state === 'run' || f.state === 'pre' || f.state === 'idle') && sp > 0.15) f.wph = (f.wph || 0) + sp / (m.stride * f.hm * (run ? 1.25 : 1)) * 4;
  else if (f.state !== 'walk' && f.state !== 'run') f.wph = 0;
  if (f.relT > 0) f.relT--;
  if (f.state === 'idle' && f.prevState !== 'idle' && f.landT > 0) f.landT--;
}

/* --------------------------------------------------------------- poses --- */
function animPose(f, P) {
  const m = f._m || (f._m = mot(f.def.id)), s = f.state, t = f.st, sp = Math.abs(f.vx);
  const walkFrame = () => { const i = Math.floor(f.wph || 0) % 4; return 4 + (f.walkDir === f.face || f.state === 'run' || f.state === 'pre' ? i : 3 - i); };
  switch (s) {
    case 'idle': case 'pre': {
      if (sp > 0.9) { P.f = walkFrame(); break; }                    // still decelerating: keep stepping until the body stops
      const T = f.anim, seq = m.idleSeq, tot = seq.reduce((a, e) => a + e[1], 0);
      let k = T % tot, fr = 0; for (const [q, d] of seq) { if (k < d) { fr = q; break; } k -= d; }
      P.f = fr;
      if (f.landT > 0 || f.squash > 0 || f.landLag > 0) { P.f = 11; P.dx = -1; }                     // landing compression: low stance
      else if (f.relT > 0) { P.f = 11; P.dx = -2; }                                                   // guard release
      if (f.emoteT > 0 && f.def.emote && f.state === 'idle' && P.f !== 11) {
        const L = m.gHold + 26, p = L - f.emoteT, g = f.gestKey != null ? f.gestKey : m.gest[0];
        if (g === 'jog') { P.f = 4 + Math.floor(T / 6) % 4; break; }
        if (p > 3 && p < L - 3) P.f = g;
        P.prop = f.def.emote.prop && (m.noKeys || (f.def.emote.f === 0 && g === 0)) ? f.def.emote.prop : null;
      }
      break;
    }
    case 'walk': P.f = walkFrame(); break;
    case 'run': P.f = walkFrame(); P.dx = 3; break;
    case 'jumpsquat': P.f = 11; P.dx = -1; break;
    case 'jump': {
      const near = f.y > GROUND - 46 && f.vy > 3;
      P.f = near ? 11 : f.vy < -5 ? 5 : f.vy < 2.5 ? 6 : 7;
      break;
    }
    case 'dash': { const fw = f.dashDir === f.face; P.f = 6; P.dx = fw ? 5 : -4; break; }
    case 'block': P.f = 11; P.dx = -3; break;
    case 'blockstun': P.f = 11; P.dx = -7 + Math.min(4, t); break;
    case 'hit': {
      const h = f.hitHeavy ? 1.7 : 1, k = ease(sat(t / 3)) * (1 - 0.45 * sat((t - 6) / 24));
      if (f.splat > 0) { P.f = 0; P.dx = 4; break; }
      P.f = f.hitHeavy ? 11 : 0; P.dx = -R(6 * h * k);
      if (!f.grounded) { P.f = 11; P.rot = q15(-0.5); P.dx = 0; }
      break;
    }
    case 'stun': P.f = 0; P.dx = R(Math.sin(t * 0.25) * 2); break;
    case 'down': case 'ko': {
      const k = sat(t / 10); P.f = 0; P.rot = q15(-1.5 * k * k); P.piv = 1;
      if (t > 9 && t < 17) P.dy = -R(Math.sin((t - 9) / 8 * Math.PI) * 9);       // body bounce on impact
      break;
    }
    case 'getup': { P.f = 0; const k = 1 - t / 18; P.rot = q15(-1.5 * k); P.piv = k; break; }
    default: return false;
  }
  return true;
}

/* attack: anticipation → strike → follow-through → recovery.
   The keyframe sequence comes from the move (8 wind-up, 9 extend, 10 contact, 11/0 recovery); here the whole body also
   shifts back before the strike and forward through it, so weight visibly transfers. Whole pixels only. */
function attackLayer(f, P) {
  const m = f.move, t = f.mt; if (!m || m.air) return;
  if (P.rot && !P.ctr && Math.abs(P.rot) <= 0.3) P.rot = 0;
  if (P.sx !== 1 || P.sy !== 1) { P.sx = 1; P.sy = 1; }
  const heavy = !!m.heavy, A = heavy ? 1.7 : 1, S = Math.max(1, m.startup), E = m.startup + m.active;
  let dx;
  if (t < S) dx = -R(3 * A * ease(t / S));
  else if (t < E) dx = R(-3 * A + 7 * A * ease(sat((t - S) / Math.min(4, m.active))));
  else dx = R(4 * A * (1 - ease(sat((t - E) / Math.max(1, m.recovery)))));
  P.dx = (P.dx || 0) + dx;
}

/* ------------------------------------------------------------- drawing --- */
function rigDraw(ctx, im, fr, P, ox, oy) {
  const r = fr[P.f] || fr[0];
  ctx.drawImage(im, r[0], r[1], r[2], r[3], -r[4] + ox, -r[5] + oy, r[2], r[3]);
}

/* =====================================================================
   CLIP CONTROLLER  (characters that ship a def.clips table; currently MOHAMED AHMED only)
   - Every clip is a list of whole-body frames cut from the artist's sprite sheets (see process_mohamed.py);
     frames are normalised to one scale and aligned by the feet, so switching clips never makes him jump or resize.
   - Playback is driven by the 60 Hz fixed simulation tick (f.anim / f.st / f.mt), never by key presses and never
     reset while a button is held. Because the engine uses a fixed timestep with an accumulator, timing is identical at any display FPS.
   - Attack frames are scheduled against the move's own startup / active / recovery windows, so the visible contact
     frame is exactly the frame in which the hitbox is live.
   - Whole-body offsets, torso rotation and stretching are NOT used by clips.
   - States with no dedicated sheet yet (hit, stun, knockdown, KO, getup, air attacks, grab...) return false and fall back
     to the existing pose code, whose legacy frame numbers 0-15 now point at frames of the NEW art (so he never changes look).
   ===================================================================== */
const CLIP_IDLE = [16, 12, 12, 16, 16, 12, 12, 16];          // ticks per frame (breathing + hologram gesture, ~108 tick loop)
const CLIP_WIN = [10, 12, 12, 12, 14, 14, 16, 16];           // victory plays once, then holds its last frame
const CLIP_SP = { sp1: 5, sp2: 5, sp3: 5 };                  // frame in which the effect is released (blueprint / blast / flare)
/* Per-character clip configuration (everything not listed falls back to the Mohamed defaults).
   idle:null  -> no dedicated IDLE sheet: a still guard frame with breathing is used (temporary, reported to the user)
   walkb      -> dedicated WALK BACKWARD sheet      hit  -> dedicated HIT REACTION sheet     crouch -> CROUCH sheet (landing/get-up; there is no crouch key)
   sp         -> frame in which each special releases      spClip -> which sheet a special plays (Yazan re-uses his block/light/heavy sheets)
   ult        -> 'portal' (Mohamed), 'release' (new ultimates, frame chosen by the ULT script) or 'victory' (Yazan: no ultimate sheet) */
const CLIPCFG = {
  _def: { idle: 'idle', sp: CLIP_SP, spClip: { sp1: 'sp1', sp2: 'sp2', sp3: 'sp3' }, ult: 'portal' },
  kind_overclocker: { crouch: true, sp: { sp1: 4, sp2: 5, sp3: 4 }, ult: 'release' },
  obaid: { walkb: true, hit: true, crouch: true, sp: { sp1: 5, sp2: 5, sp3: 5 }, ult: 'release' },
  haneen: { walkb: true, hit: true, crouch: true, kd: true, sp: { sp1: 4, sp2: 4, sp3: 4 }, ult: 'release' },
  bayan: { walkb: true, hit: true, crouch: true, kd: true, sp: { sp1: 4, sp2: 4, sp3: 4 }, ult: 'release' },
  rand: { walkb: true, hit: true, crouch: true, kd: true, sp: { sp1: 4, sp2: 4, sp3: 4 }, ult: 'release' },
  mawadda: { walkb: true, hit: true, crouch: true, kd: true, sp: { sp1: 4, sp2: 4, sp3: 4 }, ult: 'release' },
  dima: { walkb: true, hit: true, crouch: true, kd: true, sp: { sp1: 4, sp2: 4, sp3: 4 }, ult: 'release' },
  dima_cousin: { walkb: true, hit: true, crouch: true, kd: true, sp: { sp1: 4, sp2: 4, sp3: 4 }, ult: 'release' },
  maha: { walkb: true, hit: true, crouch: true, kd: true, sp: { sp1: 4, sp2: 4, sp3: 4 }, ult: 'release' },
  maryam: { walkb: true, hit: true, crouch: true, kd: true, sp: { sp1: 4, sp2: 4, sp3: 4 }, ult: 'release' },
  yazan: { idle: null, walkb: false, hit: true, crouch: true, sp: { sp1: 4, sp2: 4, sp3: 4 }, spClip: { sp1: 'block', sp2: 'light', sp3: 'heavy' }, ult: 'victory' }
};
function clipCfg(def) { return Object.assign({}, CLIPCFG._def, CLIPCFG[def.id] || {}); }
function clipIdx(durs, T, loop) {
  const tot = durs.reduce((a, b) => a + b, 0); let k = loop ? T % tot : Math.min(T, tot - 1);
  for (let i = 0; i < durs.length; i++) { if (k < durs[i]) return i; k -= durs[i]; }
  return durs.length - 1;
}
/* which clip + frame a move is showing (exported for the Animation Lab) */
function moveClip(f) {
  const m = f.move, t = f.mt; if (!m || m.air) return null;
  const S = m.startup, A = m.active, R = Math.max(1, m.recovery);
  if (m.kind === 'light' || m.kind === 'lightfin' || m.kind === 'heavy') {
    const name = m.kind === 'light' ? 'light' : m.kind === 'lightfin' ? 'kick' : 'heavy';
    let i;
    if (t < S) i = Math.min(3, Math.floor(t / Math.max(1, S) * 4));                       // frames 1-4: preparation / chamber
    else if (t < S + A) i = name === 'light' ? 4 : 4 + ((t - S) * 2 >= A ? 1 : 0);          // contact frames (hitbox live)
    else { const r = (t - S - A) / R; i = name === 'light' ? Math.min(7, 5 + Math.floor(r * 3)) : Math.min(7, 6 + Math.floor(r * 2)); }
    return { name, i };
  }
  if (m.slot) {
    const cfg = clipCfg(f.def), key = m.slot === 's1' ? 'sp1' : m.slot === 's2' ? 'sp2' : 'sp3', name = cfg.spClip[key];
    if (!f.def.clips[name]) return null;
    if (m.cf) return { name, i: Math.max(0, Math.min(7, m.cf(t, m, f))) };
    const rel = cfg.sp[key], T = S + m.active + m.recovery;
    const i = t < S ? Math.min(rel - 1, Math.floor(t / Math.max(1, S) * rel)) : rel + Math.min(7 - rel, Math.floor((t - S) / Math.max(1, T - S) * (8 - rel)));
    return { name, i };
  }
  return null;
}
function clipPose(f, P) {
  const C = f.def.clips; if (!C) return false;
  const cfg = f._cc || (f._cc = clipCfg(f.def));
  const s = f.state, t = f.st, sp = Math.abs(f.vx), at = (n, i) => { P.f = C[n][i]; P.clip = n; P.ci = i; };
  const back = () => !(f.walkDir === f.face || f.state === 'run' || f.state === 'pre');
  const walkI = () => { const i = Math.floor((f.wph || 0) * 2) % 8; return (!cfg.walkb && back()) ? 7 - i : i; };
  const walkN = () => (cfg.walkb && back()) ? 'walkb' : 'walk';
  const idle = () => {
    if (cfg.idle) at('idle', clipIdx(CLIP_IDLE, f.anim, true));
    else { at('light', 0); const b = Math.sin(f.anim * 0.045); P.sy = 1 + 0.006 * b; P.sx = 1 - 0.004 * b; }   // temporary: no IDLE sheet for this fighter
  };
  switch (s) {
    case 'idle': case 'pre':
      if (sp > 0.9) { at(walkN(), walkI()); return true; }                                   // still decelerating: keep stepping
      if (f.landLag > 0 || f.squash > 0) { at('jump', f.landLag > 2 || f.squash > 3 ? 6 : 7); return true; }   // LAND
      if (f.relT > 0) { at('block', f.relT > 3 ? 6 : 7); return true; }                       // BLOCK_RELEASE
      idle(); return true;
    case 'walk': at(walkN(), walkI()); return true;
    case 'run': at('walk', walkI()); return true;
    case 'jumpsquat': at('jump', Math.min(2, t)); return true;                               // JUMP_START: stance, crouch, take-off
    case 'jump': { const near = f.y > GROUND - 46 && f.vy > 3; at('jump', near ? 6 : f.vy < -5 ? 3 : f.vy < 2.5 ? 4 : 5); return true; }   // rise / apex / fall / pre-landing
    case 'dash': at(cfg.walkb && f.dashDir !== f.face ? 'walkb' : 'walk', f.dashDir === f.face ? 3 : cfg.walkb ? 3 : 7); return true;
    case 'block': at('block', f.prevState === 'blockstun' ? 4 : t < 8 ? Math.min(3, Math.floor(t / 2)) : 4); return true;   // BLOCK_START → BLOCK_HOLD (never replays the entry after an impact)
    case 'blockstun': at('block', 5); return true;                                           // BLOCK_IMPACT
    case 'attack': { const c = moveClip(f); if (!c) return false; at(c.name, c.i); return true; }
    case 'hit': {
      if (cfg.kd && C.kd && (f.knock || f.y < GROUND - 0.5)) { at('kd', f.vy < -2 ? 0 : 1); return true; }   // launched: lean-back / fall frames
      if (!cfg.hit || f.knock || f.y < GROUND - 0.5 || !C.hit) return false;                // knock-downs / juggles keep the existing fall poses
      const r = f.hitstun, i = r <= 4 ? 6 : r <= 8 ? 5 : t < 2 ? 1 : t < 5 ? 2 : t < 9 ? 3 : 4; at('hit', i); return true;
    }
    case 'down': case 'ko': if (!cfg.kd || !C.kd) return false; at('kd', 2); return true;                    // KNOCKDOWN: the lying pose is held until recovery is allowed
    case 'getup': if (cfg.kd && C.kd && t < 9) { at('kd', 3); return true; }                                    // kneeling, then rises through the crouch sheet
      if (!cfg.crouch || !C.crouch) return false; at('crouch', t < 5 ? 4 : t < 10 ? 5 : t < 15 ? 6 : 7); return true;   // rises through the CROUCH sheet
    case 'ult': {
      const D = f.ultD; if (!D) return false; let i;
      if (cfg.ult === 'release') { at('ult', D.ci || 0); return true; }
      if (cfg.ult === 'victory') { at('victory', Math.min(3, Math.floor(D.t / 14))); return true; }
      if (D.ph === 'cap' || D.ph === 'miss') i = (D.ct || 0) < 16 ? 10 : 11; else i = Math.min(9, Math.floor(Math.max(0, D.t - 1) / 44 * 10));
      at('ult', i); return true;
    }
    case 'win': at('victory', clipIdx(CLIP_WIN, t, false)); return true;
  }
  return false;                                                                              // stun / down / ko / victim … → legacy poses (new-art frames)
}

/* =====================================================================
   BATTLE: rounds, hit resolution, projectiles, ultimates, camera, render
   ===================================================================== */
function txt(ctx, s, x, y, size, col, align = 'left', font = 'px', stroke = true) {
  ctx.font = font === 'px' ? `${size}px "Press Start 2P", monospace` : `${size}px VT323, monospace`;
  ctx.textAlign = align; ctx.textBaseline = 'middle';
  if (stroke) { ctx.lineWidth = Math.max(3, size / 4); ctx.strokeStyle = '#000'; ctx.lineJoin = 'round'; ctx.strokeText(s, x, y); }
  ctx.fillStyle = col; ctx.fillText(s, x, y);
}

/* ---------------- Particles & effects ---------------- */
class FX {
  constructor(B) { this.B = B; this.p = []; this.flashA = 0; this.flashC = '#fff'; }
  add(o) { if (this.p.length < 900) this.p.push(Object.assign({ x: 0, y: 0, vx: 0, vy: 0, g: 0, life: 30, max: 0, s: 4, col: '#fff', k: 'sq', drag: 1 }, o)); const q = this.p[this.p.length - 1]; if (!q.max) q.max = q.life; return q; }
  spark(x, y, col, n = 8, spd = 6) { for (let i = 0; i < n; i++) this.add({ x, y, vx: rnd(-1, 1) * spd, vy: rnd(-1, 1) * spd - 1, g: 0.25, life: rint(14, 26), s: rint(3, 6), col, add: 1 }); }
  streak(x, y, dir) { this.add({ k: 'streak', x, y, dir, len: rnd(40, 110), life: 8, col: 'rgba(255,255,255,0.7)' }); }
  flare(x, y, col, r = 60, life = 8) { this.add({ k: 'flare', x, y, r, life, col }); }
  muzzle(x, y, face, col, s = 1) { this.flare(x, y, col, 46 * s, 6); this.flare(x, y, '#ffffff', 22 * s, 4); for (let i = 0; i < 6 * s; i++) this.add({ x, y, vx: face * rnd(3, 9), vy: rnd(-2.5, 2.5), life: rint(5, 10), s: rint(3, 5), col: pick([col, '#fff', '#ffdf40']), add: 1 }); this.add({ k: 'ray', x, y, a: face > 0 ? 0 : Math.PI, len: 70 * s, life: 5, col: '#fff' }); }
  hitSpark(x, y, col, big) {
    this.flare(x, y, col, big ? 120 : 70, big ? 10 : 7); this.ring(x, y, col, big ? 90 : 55); this.ring(x, y, '#fff', big ? 50 : 30);
    this.spark(x, y, col, big ? 18 : 9, big ? 10 : 6); this.spark(x, y, '#fff', big ? 8 : 4, big ? 8 : 5);
    for (let i = 0; i < (big ? 8 : 5); i++) { const a = rnd(0, 6.28); this.add({ k: 'ray', x, y, a, len: rnd(30, big ? 110 : 70), life: 8, col: i % 2 ? col : '#fff' }); }
  }
  blockSpark(x, y, col) { this.ring(x, y, col, 45); this.spark(x, y, '#cfe8ff', 6, 4); }
  ring(x, y, col, r = 60, life = 16) { this.add({ k: 'ring', x, y, r1: r, life, col }); }
  dust(x, y, n = 6) { for (let i = 0; i < n; i++) this.add({ k: 'dust', x: x + rnd(-20, 20), y: y - rnd(0, 10), vx: rnd(-3, 3), vy: -rnd(0.5, 2.5), drag: 0.93, s: rint(5, 10), life: rint(18, 30), col: pick(['#d8c7a8', '#bfae90', '#e8dcc4']) }); }
  glitter(x, y, n = 6) { for (let i = 0; i < n; i++) this.add({ x: x + rnd(-40, 40), y: y + rnd(-80, 80), vx: rnd(-1.5, 1.5), vy: rnd(-2, 0.5), life: rint(16, 34), s: rint(3, 6), col: pick(['#ffcf3a', '#ff6ad5', '#fff', '#ffe98a']), k: 'star' }); }
  steam(x, y) { this.add({ k: 'dust', x, y, vx: rnd(-0.4, 0.4), vy: -rnd(0.8, 1.6), s: rint(5, 9), life: 30, col: 'rgba(255,255,255,0.55)' }); }
  portal(x, y) { this.add({ k: 'portal', x, y, life: 26, col: '#7dff5a' }); this.spark(x, y, '#7dff5a', 10, 4); }
  num(x, y, v, col) { this.add({ k: 'num', x: x + rnd(-10, 10), y, vy: -1.6, drag: 0.96, life: 42, txt: v, col }); }
  callout(f, t, col = '#fff') {
    const n = this.p.filter(p => p.k === 'call' && p.f === f && p.life > 15).length;
    this.add({ k: 'call', f, x: f.x, y: f.y - 290 - n * 24, vy: -0.4, life: 58, txt: t, col });
  }
  bolt(x1, y1, x2, y2, col) {
    const pts = [[x1, y1]], n = 9; for (let i = 1; i < n; i++) { const t = i / n; pts.push([lerp(x1, x2, t) + rnd(-22, 22), lerp(y1, y2, t) + rnd(-8, 8)]); } pts.push([x2, y2]);
    this.add({ k: 'bolt', pts, life: 10, col });
  }
  flash(a, col) { this.flashA = Math.max(this.flashA, a); this.flashC = col; }
  update() {
    for (const p of this.p) { p.vx *= p.drag; p.vy *= p.drag; p.x += p.vx; p.y += p.vy; p.vy += p.g; p.life--; }
    this.p = this.p.filter(p => p.life > 0); this.flashA *= 0.86;
  }
  draw(ctx) {
    for (const p of this.p) {
      const a = p.life / p.max; ctx.globalAlpha = Math.min(1, a * 1.5);
      ctx.globalCompositeOperation = (p.add || ADD_K[p.k]) ? 'lighter' : 'source-over';
      switch (p.k) {
        case 'streak': ctx.strokeStyle = p.col; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x - p.dir * p.len * a, p.y); ctx.stroke(); break;
        case 'flare': { const r = p.r * (0.6 + 0.4 * a), g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, r); g.addColorStop(0, p.col); g.addColorStop(1, 'rgba(0,0,0,0)'); ctx.fillStyle = g; ctx.fillRect(p.x - r, p.y - r, r * 2, r * 2); break; }
        case 'sq': case 'dust': ctx.fillStyle = p.col; const s = p.k === 'dust' ? p.s * (1.4 - a * 0.4) : p.s; ctx.fillRect(Math.round(p.x - s / 2), Math.round(p.y - s / 2), s, s); break;
        case 'star': ctx.fillStyle = p.col; ctx.fillRect(p.x - p.s / 2, p.y - 1, p.s, 2); ctx.fillRect(p.x - 1, p.y - p.s / 2, 2, p.s); break;
        case 'ring': ctx.strokeStyle = p.col; ctx.lineWidth = 4 * a + 1; ctx.beginPath(); ctx.arc(p.x, p.y, p.r1 * (1 - a * a) + 4, 0, 6.29); ctx.stroke(); break;
        case 'ray': ctx.strokeStyle = p.col; ctx.lineWidth = 4 * a + 1; ctx.beginPath(); const l1 = p.len * (1 - a) * 0.5, l2 = p.len * (1 - a * 0.5); ctx.moveTo(p.x + Math.cos(p.a) * l1, p.y + Math.sin(p.a) * l1); ctx.lineTo(p.x + Math.cos(p.a) * l2, p.y + Math.sin(p.a) * l2); ctx.stroke(); break;
        case 'portal': ctx.strokeStyle = p.col; ctx.lineWidth = 5; for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.ellipse(p.x, p.y, 20 + 25 * i * (1 - a * 0.5), 70 + 25 * i * (1 - a * 0.5), 0, 0, 6.29); ctx.stroke(); } break;
        case 'num': txt(ctx, p.txt, p.x, p.y, 14, p.col, 'center'); break;
        case 'call': txt(ctx, p.txt, p.x, p.y, 12, p.col, 'center'); break;
        case 'bolt': ctx.strokeStyle = p.col; ctx.lineWidth = 6 * a + 1; ctx.shadowColor = p.col; ctx.shadowBlur = 16; ctx.beginPath(); p.pts.forEach((q, i) => i ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1])); ctx.stroke(); ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.stroke(); ctx.shadowBlur = 0; break;
      }
    }
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  }
}
const ADD_K = { star: 1, ring: 1, ray: 1, portal: 1, bolt: 1, streak: 1, flare: 1 };

/* ---------------- Battle ---------------- */
class Battle {
  constructor(cfg) {
    this.cfg = cfg; this.mode = cfg.mode; this.arena = cfg.arena;
    this.P = [new Fighter(cfg.d1, 0, false), new Fighter(cfg.d2, 1, cfg.d1 === cfg.d2)];
    this.P.forEach(f => f.B = this);
    this.ai = cfg.mode === 'cpu' ? new AI(this.P[1], S.diff) : null; this.training = cfg.mode === 'training'; this.tags = cfg.tags || null; this.story = cfg.story || null; this.lastCombo = { n: 0, dmg: 0, t: 0 };
    cpuSlot = this.ai ? 1 : -1;
    this.fx = new FX(this); this.wins = [0, 0]; this.round = 1; this.frameT = 0; this.cam = { x: W / 2, z: 1, top: 0 };
    this.amb = ambFor(cfg.arena); this.ambS = this.amb.init();
    if (cfg.d1 === cfg.d2) ACHS.unlock('mirror');
    this.startRound(true);
  }
  isHuman(s) { return this.mode === '2p' || s === 0; }
  startRound(first) {
    this.P.forEach(f => { const m = f.meter; f.reset(); f.meter = first ? 0 : Math.max(m, 20); });
    this.projs = []; this.ents = []; this.ticker = null; this.impact = 0;
    this.timer = 60 * 60; this.phase = first ? 'pre' : 'intro'; this.pt = 0; this.lock = true;
    this.hitstop = 0; this.shake = 0; this.slowT = 0; this.slowAcc = 0; this.cine = null; this.sudden = false; this.confirmed = false;
    this.combo = [{ n: 0, t: 0, lab: '' }, { n: 0, t: 0, lab: '' }]; this.ann = null; this.firstHit = false; this.ultKO = false; this.how = null; this.winner = -1;
    CT.forEach(c => c.clear());
    if (first && !this.training) { this.P[0].x = 330; this.P[1].x = 950; this.P.forEach(f => f.setState('pre')); }
    if (this.training) { this.phase = 'intro'; this.ticker = { txt: 'TRAINING: INFINITE ENERGY, HEALTH REFILLS. P2 KEYS CONTROL THE DUMMY.', t: 400 }; }
    const fin = this.wins[0] === 1 && this.wins[1] === 1;
    MUS.play(fin ? 'final' : ARENAS[this.arena].song);
  }
  confirm() { if (this.sTalk) { this.sTalk.adv = true; return; } this.confirmed = true; if (this.phase === 'pre' && this.pt > 20) this.toIntro(); }
  toIntro() { this.phase = 'intro'; this.pt = 0; this.P.forEach(f => { if (f.state === 'pre') { f.setState('idle'); f.vx = 0; } f.bubble = null; }); }
  announce(t, sub = '', dur = 70, style = '') { this.ann = { t, sub, dur, k: 0, style }; }

  /* ---------- main step ---------- */
  update() {
    if (this.paused) return;
    if (this.slowT > 0) { this.slowT--; this.slowAcc += 0.3; if (this.slowAcc < 1) { this.updCam(); return; } this.slowAcc -= 1; }
    this.frameT++;
    AU.hush(this.P.some(f => f.state === 'ult' && f.def.ult && f.def.ult.hush && f.ultD && f.ultD.t < f.def.ult.stages[3] + 10) ? 0.22 : 1);
    if (this.impact > 0) this.impact--;
    if (this.ann) this.ann.k++;
    if (this.sTalk) { this.storyTalkTick(); this.updCam(); return; }
    if (this.cine) {
      this.cine.t++; this.fx.update();
      const f = this.cine.f; if (this.cine.t % 2 === 0) this.fx.add({ x: f.x + rnd(-60, 60), y: f.y - rnd(0, 200), vy: -rnd(2, 5), life: 24, s: rint(4, 8), col: pick([f.col, '#fff']) });
      if (this.cine.t >= this.cine.dur) this.cine = null;
      this.updCam(); return;
    }
    if (this.hitstop > 0) { this.hitstop--; this.updCam(); return; }
    TICK++;
    this.phaseUpdate();
    if (this.ai) { if (!this.lock) this.ai.update(this); else CT[1].held = {}; }
    for (const f of this.P) f.update(this);
    if (this.phase === 'pre') this.P.forEach(f => { f.vx = 0; });
    this.resolveStrikes();
    this.updProjs(); this.updEnts();
    if (this.training) this.trainingTick();
    this.separate();
    if (this.phase === 'fight' && !this.training && !this.sudden) this.lastChanceTick();
    if (this.story && this.story.boss && this.phase === 'fight') this.bossTick();
    this.checkKO();
    this.fx.update(); this.amb.update(this.ambS, this);
    for (const c of this.combo) if (c.t > 0) c.t--;
    for (const f of this.P) if (f.bubble && --f.bubble.t <= 0) f.bubble = null;
    if (this.ticker && --this.ticker.t <= 0) this.ticker = null;
    this.shake *= 0.86; if (this.shake < 0.3) this.shake = 0;
    if (this.phase === 'fight' && this.frameT % (this.P.some(f => f.lastChance && f.hp > 0) ? 38 : 55) === 0 && this.P.some((f, i) => this.isHuman(i) && f.hp > 0 && (f.hp < 25 || f.lastChance))) SFX.heartbeat();
    this.updCam();
  }
  phaseUpdate() {
    this.pt++;
    const P = this.P;
    switch (this.phase) {
      case 'pre':
        if (this.pt === 1 && this.story) { this.toIntro(); break; }
        if (this.pt === 1) { const it = interactionFor(P[0].def.id, P[1].def.id); this.talk = it ? [it.first, 1 - it.first].map((s, k) => [s, it.lines[k]]) : [[0, P[0].def.intro], [1, P[1].def.intro]]; }
        if (this.pt === 10) { const [sl, ln] = this.talk[0]; P[sl].bubble = { txt: ln, t: 100 }; AU.say(P[0].name + ' versus ' + P[1].name); }
        if (this.pt === 80) { const [sl, ln] = this.talk[1]; P[sl].bubble = { txt: ln, t: 100 }; }
        if (this.pt >= 190) this.toIntro();
        break;
      case 'intro': {
        const fin = this.wins[0] === 1 && this.wins[1] === 1;
        if (this.pt === 1) {
          this.announce(this.sudden ? 'SUDDEN DEATH' : fin ? 'FINAL ROUND' : 'ROUND ' + this.round, this.sudden ? 'FIRST CLEAN HIT WINS' : ARENAS[this.arena].name, 76, 'round');
          SFX.round(); AU.say(this.sudden ? 'Sudden death' : fin ? 'Final round' : 'Round ' + ['one', 'two', 'three'][this.round - 1]);
        }
        if (this.pt === 80) { this.announce('FIGHT!', '', 50, 'fight'); SFX.fight(); AU.say('Fight!'); this.phase = 'fight'; this.lock = false; CT.forEach(c => { c.pt = {}; }); }
        break;
      }
      case 'fight':
        if (!this.training) this.timer--;
        if (this.timer <= 0) { this.timer = 0; this.timeUp(); }
        else if (this.timer % 60 === 0 && this.timer <= 600) SFX.tick();
        break;
      case 'timeup': if (this.pt === 80) this.decideTime(); break;
      case 'dean':
        if (this.pt % 6 === 0 && this.pt < 130) SFX.coin();
        if (this.pt === 150) this.endRound(this.deanWinner, 'dean');
        break;
      case 'ko': {
        const Wf = P[this.winner];
        if (this.pt >= 110 && Wf.state !== 'win' && Wf.grounded && !['attack', 'ult', 'hit', 'down', 'getup', 'stun'].includes(Wf.state)) {
          Wf.setState('win'); Wf.vx = 0; SFX.victory(); Wf.bubble = { txt: Wf.def.win, t: 170 };
          const perfect = Wf.hp >= Wf.maxHp;
          this.announce(Wf.name + ' WINS ROUND ' + this.round + '!', (perfect ? 'PERFECT!   ' : '') + `ROUND SCORE  ${this.wins[0]} - ${this.wins[1]}`, 9999, 'win');
          AU.say(Wf.name + ' wins' + (perfect ? '. Perfect!' : ''));
          this.confirmed = false;
        }
        if (Wf.state === 'win' && (Wf.st > 220 || (Wf.st > 60 && this.confirmed))) this.next();
        if (this.pt > 600) this.next();
        break;
      }
      case 'matchEnd': if (this.pt >= 210 || (this.pt > 70 && this.confirmed)) G.results(this); break;
    }
  }
  next() {
    if (this.phase !== 'ko') return;
    const w = this.wins[0] >= 2 ? 0 : this.wins[1] >= 2 ? 1 : -1;
    if (w >= 0) {
      this.phase = 'matchEnd'; this.pt = 0; this.confirmed = false;
      this.announce(this.P[w].name, 'WINS THE MATCH!', 9999, 'match'); AU.say(this.P[w].name + ' wins the match!'); SFX.victory();
    } else { this.round++; this.startRound(false); }
  }
  timeUp() { this.phase = 'timeup'; this.pt = 0; this.lock = true; this.announce('TIME!', '', 70, 'round'); AU.say('Time!'); SFX.ko(); }
  decideTime() {
    const [a, b] = this.P, pa = a.hp / a.maxHp, pb = b.hp / b.maxHp;
    if (this.sudden) { this.phase = 'dean'; this.pt = 0; this.deanWinner = Math.random() < 0.5 ? 0 : 1; this.announce("DEAN'S DECISION", 'FLIPPING THE OFFICIAL COIN...', 140, 'round'); AU.say("Dean's decision"); return; }
    if (Math.abs(pa - pb) > 1e-4) { this.endRound(pa > pb ? 0 : 1, 'time'); return; }
    this.sudden = true; this.round = this.round; this.phase = 'intro'; this.pt = 0; this.timer = 15 * 60;
    this.P.forEach(f => { f.reset(); f.hp = 1; f.hpTrail = 1; }); this.projs = []; this.ents = []; 
  }
  checkKO() {
    if (this.phase !== 'fight' || this.training) return;
    if (this.P.some(f => f.state === 'ult')) return;
    const k0 = this.P[0].hp <= 0, k1 = this.P[1].hp <= 0;
    if (!k0 && !k1) return;
    let w;
    if (k0 && k1) { const d0 = this.P[0].roundDmg, d1 = this.P[1].roundDmg; w = d0 === d1 ? (Math.random() < 0.5 ? 0 : 1) : d0 > d1 ? 0 : 1; this.ticker = { txt: 'DOUBLE K.O.! MORE DAMAGE DEALT TAKES THE ROUND', t: 200 }; }
    else w = k0 ? 1 : 0;
    this.endRound(w, 'ko');
  }
  endRound(w, how) {
    this.phase = 'ko'; this.pt = 0; this.lock = true; this.how = how; this.winner = w; this.confirmed = false;
    const L = this.P[1 - w], Wf = this.P[w];
    this.projs = []; this.ents = [];
    L.hidden = false; Wf.hidden = false; Wf.alpha = 1; L.alpha = 1;
    if (how === 'ko') {
      L.dead = true; L.hp = Math.min(L.hp, 0); L.move = null;
      if (L.state === 'down' || L.state === 'getup') L.setState('ko');
      else { L.setState('hit'); L.knock = true; L.vy = -9; L.y = Math.min(L.y, GROUND - 1); L.vx = (Math.sign(L.x - Wf.x) || 1) * 7; L.hitstun = 999; }
      this.P.forEach(f => { if (this.isHuman(f.slot)) PAD.rumble(f.slot, 1, 1, 650); }); this.slowT = 70; SFX.ko(); AU.say('K.O.!'); this.announce('K.O.', '', 110, 'ko'); this.fx.flash(0.9, '#fff'); this.shake = 14;
    } else {
      this.pt = 60;
      if (how === 'time') this.announce('TIME!', `${Wf.name} HAS MORE HEALTH`, 60, 'round');
      if (how === 'dean') this.announce('THE DEAN CHOOSES', Wf.name, 60, 'round');
    }
    this.wins[w]++;
    if (this.isHuman(w)) {
      if (Wf.hp >= Wf.maxHp) ACHS.unlock('perfect');
      if (Wf.hp > 0 && Wf.hp < 10) ACHS.unlock('comeback');
      if (how === 'time') ACHS.unlock('timeout');
      if (how === 'ko' && this.ultKO) ACHS.unlock('ult_ko');
    }
  }

  /* ---------- combat ---------- */
  canBlock(def, att, o) {
    if (o.unblockable || this.lock) return false;
    if (!def.grounded || !['idle', 'walk', 'block', 'blockstun'].includes(def.state)) return false;
    if (!def.ctrl.isHeld('block')) return false;
    const src = o.proj ? o.proj.x : att ? att.x : def.x;
    return Math.sign(src - def.x) === def.face || Math.abs(src - def.x) < 14;
  }
  hit(att, def, o) {
    if (def.state === 'ult' && def.ultD && def.ultD.absorbing) { def.ultD.absorbed = (def.ultD.absorbed || 0) + 1; this.fx.callout(def, 'ABSORBED!', '#ffd36a'); this.fx.ring(def.x, def.y - 110, '#ffd36a', 140); SFX.guard(); if (o.proj) o.proj.dead = true; return 'miss'; }
    if (def.inv > 0) { if (def.state === 'attack' && def.move && def.move.onDodge && this.phase === 'fight') def.move.onDodge(def, this); return 'miss'; }
    if (def.state === 'ko' || def.dead || this.phase !== 'fight') return 'miss';
    if (def.hidden && !o.lock && !o.ult) return 'miss';
    const wasAtk = def.state === 'attack';
    // character counters (stances with an active window)
    const dm = def.move;
    if (wasAtk && dm && dm.counter && def.mt >= dm.cw[0] && def.mt < dm.cw[1] && !o.ult && !o.lock && (att || o.proj)) return dm.onCounter(def, att, o, this) || 'counter';
    const cx = o.cx != null ? o.cx : def.x, cy = o.cy != null ? o.cy : def.y - 110;
    // Beshoy front-row focus: auto perfect block
    if (def.buff.focus > 0 && def.focusCD <= 0 && ['idle', 'walk', 'block', 'jump', 'run'].includes(def.state) && !o.ult && !o.unblockable && !o.lock) {
      def.focusCD = 40; def.stats.parries++; this.fx.callout(def, 'PREDICTED!', '#4ff0ff'); SFX.parry(); this.hitstop = 8; this.fx.ring(cx, cy, '#4ff0ff', 90);
      if (att && !o.proj && att.state === 'attack') { att.move = null; att.setState('stun'); att.stunT = 22; }
      if (o.proj) o.proj.dead = true;
      return 'parry';
    }
    // Obaid KNIGHT'S INSIGHT: frontal energy shield (0.75s). First 0.2s = perfect-counter window. Never stops ultimates, unblockables or grabs.
    if (def.buff.kshield > 0 && !o.ult && !o.unblockable && !o.lock && (att || o.proj)) {
      const src = o.proj ? o.proj.x : att.x;
      if (Math.sign(src - def.x) === def.face) {
        const el = (def.bv.kshield || 45) - def.buff.kshield, perfect = el <= 12;
        if (o.proj) o.proj.dead = true; if (att) att.mConnected = true;
        if (perfect) {
          def.buff.kshield = 0; def.stats.parries++; this.hitstop = Math.max(this.hitstop, 9); this.shake = Math.max(this.shake, 4);
          this.fx.callout(def, 'PERFECT COUNTER!', '#e8f2ff'); SFX.parry(); this.fx.ring(cx, cy, '#e8f2ff', 110); this.fx.hitSpark(cx, cy, '#e8f2ff', true);
          const p0 = spawnAt(def, 70, -125);
          this.proj({ owner: def, type: 'fx', look: 'knightpulse', x: p0.x, y: p0.y, vx: def.face * 17, vy: 0, w: 96, h: 96, dmg: 10, hs: 20, kb: 8, gd: 14, life: 40, col: '#e8f2ff', heavy: false, hitstop: 7, shake: 5, noClash: true });
          this.fx.flash(0.12, '#ffffff');
        } else { this.fx.callout(def, 'BLOCKED', '#cfd8e6'); SFX.block(); this.fx.blockSpark(cx, cy, '#cfd8e6'); this.fx.ring(cx, cy, '#cfd8e6', 70); this.hitstop = Math.max(this.hitstop, 4); def.gainMeter(2); }
        return 'block';
      }
    }
    // Queens: timed frontal shield (Access Denied / Library of Wisdom / Zero Absence). Absorbs ONE eligible hit, never ultimates/unblockables/grabs, never reflects (except Zero Absence's timing window).
    if (def.buff.gshield > 0 && !o.ult && !o.unblockable && !o.lock && (att || o.proj)) {
      const src = o.proj ? o.proj.x : att.x, V = def.bv.gshieldV || {};
      if (Math.sign(src - def.x) === def.face || Math.abs(src - def.x) < 14) {
        const el = (V.dur || 42) - def.buff.gshield, perfect = V.perfect && el <= V.perfect; def.buff.gshield = 0;
        if (o.proj) o.proj.dead = true; if (att) att.mConnected = true;
        this.fx.callout(def, perfect ? V.txtP : V.txt, V.col); SFX.shieldUp(); this.fx.ring(cx, cy, V.col, perfect ? 110 : 80); this.fx.hitSpark(cx, cy, V.col, !!perfect); this.hitstop = Math.max(this.hitstop, perfect ? 8 : 5);
        if (perfect) { const p0 = spawnAt(def, 70, -120); this.proj({ owner: def, type: 'fx', look: 'press', x: p0.x, y: p0.y, vx: def.face * 15, vy: 0, w: 70, h: 90, dmg: 6, hs: 16, kb: 7, gd: 10, life: 34, col: V.col, noClash: true }); }
        return 'block';
      }
    }
    // Makki vote shield: absorbs whole hits
    if (def.buff.shield > 0 && def.bv.shield > 0 && !o.ult && !o.lock) {
      def.bv.shield--; if (def.bv.shield <= 0) def.buff.shield = 0;
      this.fx.callout(def, 'VETOED! (' + def.bv.shield + ' LEFT)', '#7dff9a'); this.fx.ring(cx, cy, '#7dff9a', 90); SFX.block(); this.hitstop = Math.max(this.hitstop, 5);
      if (o.proj) o.proj.dead = true; if (att) att.mConnected = true;
      return 'block';
    }
    if (att && o.slowP && !def.dead && !(def.buff.slowP > 0) && !this.canBlock(def, att, o)) { def.setBuff('slowP', 90, 1); this.fx.callout(def, 'PRESSURE -25% SPEED', '#38d8ff'); }
    if (att && o.mark) { def.setBuff('mark', o.mark, 1); def.markBy = att; this.fx.callout(def, 'SENSOR LOCK', '#2fd8ff'); SFX.lockOn(); }
    let out = 1, mkMul = 1;
    if (att && def.buff.mark > 0 && def.markBy === att && !o.mark && o.dmg > 0 && !o.fixed) { mkMul = 1.15; def.buff.mark = 0; this.fx.callout(att, 'LOCKED HIT +15%', '#8fecff'); this.fx.ring(def.x, def.y - 120, '#2fd8ff', 90); }
    if (att && !o.fixed) {
      out = mkMul * att.def.pow * att.outMul() * (att.buff.coffee > 0 ? 1.15 : 1) * (att.move && att.move.copied && !o.proj ? 0.6 : 1);
      if (att.buff.ambush > 0 && !o.proj) { out *= 1.3; att.buff.ambush = 0; att.buff.invis = 0; this.fx.callout(att, 'AMBUSH!', '#5fffd8'); }
    }
    if (att && att.buff.invis > 0) att.buff.invis = 0;
    const dmgBase = o.dmg * out;
    if (this.canBlock(def, att, o)) {
      const parry = !o.ult && TICK - def.ctrl.blockT <= 8 && def.state !== 'blockstun';
      if (parry) {
        def.stats.parries++; def.gainMeter(12); this.fx.callout(def, 'PERFECT BLOCK!', '#9fe8ff'); SFX.parry(); this.hitstop = 10;
        this.fx.ring(cx, cy, '#9fe8ff', 80); this.fx.spark(cx, cy, '#fff', 10, 6);
        if (att && !o.proj && att.state === 'attack') { att.move = null; att.setState('stun'); att.stunT = 24; }
        def.setState('block'); def.ctrl.blockT = -99; def.lastBlock = this.frameT;
        if (def.stats.parries >= 5 && this.isHuman(def.slot)) ACHS.unlock('parry5');
        return 'parry';
      }
      const chip = this.sudden ? 0 : dmgBase * (o.ult ? 0.25 : 0.12) * def.def.defm * def.inMul();
      def.hp -= chip; def.lastHurt = this.frameT; if (att) { att.roundDmg += chip; att.stats.dmg += chip; }
      def.guard -= (o.gd || 8); def.lastBlock = this.frameT;
      def.setState('blockstun'); def.bst = o.bs || 10;
      const dir = Math.sign(def.x - (o.proj ? o.proj.x - o.proj.vx * 5 : att ? att.x : def.x - def.face)) || -def.face;
      def.vx = dir * ((o.kb || 4) * 0.6 + 2.5);
      def.gainMeter(2); if (att) { att.gainMeter(3); att.mConnected = true; }
      this.fx.blockSpark(cx, cy, def.col); SFX.block(); this.hitstop = Math.max(this.hitstop, 4);
      if (def.guard <= 0) { def.guard = def.guardMax * 0.4; def.setState('stun'); def.stunT = 70; this.fx.callout(def, 'GUARD BREAK!', '#ff5050'); SFX.brk(); this.shake = 10; }
      return 'block';
    }
    // ---- clean hit ----
    let dmg = dmgBase * def.def.defm * def.inMul() * (def.buff.iron > 0 ? 0.5 : 1);
    const counter = wasAtk && dm && def.mt < dm.startup && !dm.counter && !o.lock && !o.ult && dm.kind !== 'shoot';
    if (counter) { dmg *= 1.2; this.fx.callout(def, 'COUNTER HIT!', '#ff5050'); this.hitstop += 4; }
    const scale = o.ult ? Math.max(0.7, 1 - 0.05 * def.combo) : Math.max(0.35, 1 - 0.1 * def.combo);
    dmg *= scale;
    if (this.sudden) dmg = 999;
    def.hp -= dmg; def.lastHurt = this.frameT; def.flash = o.lock ? 3 : 6; def.stats.taken += dmg;
    if (this.isHuman(def.slot)) PAD.rumble(def.slot, Math.min(1, 0.25 + dmg / 25), Math.min(1, 0.35 + dmg / 30), Math.min(260, 70 + dmg * 6));
    if (att && this.isHuman(att.slot)) PAD.rumble(att.slot, 0, Math.min(0.6, 0.15 + dmg / 40), 60);
    if (att) { att.stats.hits++; att.stats.dmg += dmg; att.roundDmg += dmg; att.gainMeter(o.meter != null ? (o.ult ? 0 : o.meter) : 6); att.mConnected = true; }
    def.gainMeter(o.ult ? 2 : 4);
    if (o.proj && o.proj.src) o.proj.src.hits = (o.proj.src.hits || 0) + 1;
    if (def.hp <= 0) { if (this.training) def.hp = 0.01; else { def.hp = 0; this.ultKO = !!o.ult; this.impact = 5; this.impactPt = { x: cx, y: cy }; } }
    if (o.ult && !o.lock && o.knock && !this.impact) { this.impact = 4; this.impactPt = { x: cx, y: cy }; }
    if (att) { if (def.combo === 0) this.lastCombo = { n: 0, dmg: 0, t: 0 }; this.lastCombo.n = def.combo + 1; this.lastCombo.dmg += dmg; this.lastCombo.t = 150; }
    const big = o.heavy || o.ult;
    this.fx.hitSpark(cx, cy, o.col || (att ? att.col : '#fff'), big);
    this.fx.num(cx, cy - 30, Math.max(1, Math.round(dmg)), big ? '#ffdf40' : '#fff');
    (SFX[o.sfx] || SFX.punch)();
    this.hitstop = Math.max(this.hitstop, o.hitstop || (big ? 8 : 4));
    this.shake = Math.max(this.shake, o.shake || (big ? 6 : 2));
    if (!this.firstHit && att) { this.firstHit = true; this.fx.callout(att, 'FIRST CLASS!', '#ffdf40'); }
    const armored = !o.lock && !o.ult && ((def.armorHits > 0) || ((def.buff.iron > 0 || def.buff.stamina > 0) && !o.heavy));
    if (armored) {
      if (def.armorHits > 0) def.armorHits--;
      this.fx.callout(def, def.buff.stamina > 0 ? 'IRON STAMINA' : 'ARMOR', '#ffae2e');
      if (def.hp <= 0) { def.dead = true; def.move = null; def.setState('hit'); def.knock = true; def.hitstun = 20; }
      return 'armor';
    }
    if (!o.lock) {
      def.move = null; def.alpha = 1; def.combo++;
      if (def.state === 'victim') def.hidden = false;
      def.setState('hit');
      def.hitstun = Math.round((o.hs || 16) * Math.max(0.55, 1 - 0.05 * (def.combo - 1)) * (def.def.recov || 1));
      const dir = att ? (Math.sign(def.x - att.x) || att.face) : (o.dir || 1);
      def.vx = dir * (o.kb != null ? o.kb : 4) * ((def.buff.iron > 0 || def.buff.stamina > 0) ? 0.3 : 1);
      if (o.lift || !def.grounded) {
        def.juggle++;
        if (def.juggle > 4) { def.vy = Math.max(def.vy, 1); def.knock = true; }
        else { def.vy = o.lift || -5; def.y = Math.min(def.y, GROUND - 1); }
      }
      if (o.knock) def.knock = true;
      if (o.bounce) def.bounce = true;
      def.hitHeavy = !!(o.heavy || (o.kb || 0) >= 8);
      if (counter) def.hitstun += 8;
      def.buff.kshield = 0;
      if (o.root && !def.dead && !(def.buff.rootImm > 0)) { def.setBuff('root', o.root, 1); def.setBuff('rootImm', o.root + 200, 1); this.fx.callout(def, 'DEBUG LOCK!', '#f2c14e'); SFX.lockOn(); }
      if (o.stunAfter && !def.dead) { def.setState('stun'); def.stunT = o.stunAfter; this.fx.callout(def, o.stunTxt || 'STUNNED!', '#ffee55'); }
      if (o.interrupt && wasAtk && !def.dead) { def.setState('stun'); def.stunT = o.interrupt; this.fx.callout(def, 'INTERRUPTED!', '#ffd84a'); }
      if (def.combo >= 15) { def.knock = true; def.vy = Math.min(def.vy, -6); def.y = Math.min(def.y, GROUND - 1); }
      if (def.hp <= 0) { def.dead = true; def.knock = true; if (def.grounded) { def.vy = -7; def.y = GROUND - 1; } }
    } else def.combo++;
    if (att) {
      const n = def.combo; att.stats.maxCombo = Math.max(att.stats.maxCombo, n);
      if (n >= 2) this.combo[att.slot] = { n, t: 90, lab: n >= 12 ? 'SUMMA CUM LAUDE' : n >= 8 ? 'DISTINCTION' : n >= 5 ? 'MERIT' : n >= 3 ? 'PASS' : '' };
      if (n >= 8 && this.isHuman(att.slot)) ACHS.unlock('combo8');
    }
    return 'hit';
  }
  resolveStrikes() {
    const hits = [];
    for (const f of this.P) {
      if (!f.isActive()) continue;
      const m = f.move, o = f.opp;
      if (m.multi) { if (f.mHits >= m.multi.n || f.mt - f.mLast < m.multi.every) continue; }
      else if (f.mHit) continue;
      if (o.state === 'victim') continue;
      const hr = f.hitRect(), hu = o.hurt();
      const ent = this.ents.find(e => (e.type === 'wall' || e.type === 'decoy') && e.owner === o && overlap(hr, this.entRect(e)) && (e.type === 'decoy' || Math.sign(e.x - f.x) === f.face));
      if (ent) { f.mHit = true; f.mHits++; f.mLast = f.mt; if (ent.type === 'wall') { ent.hp--; this.fx.blockSpark(ent.x, hr.y + hr.h / 2, ent.col); SFX.block(); this.hitstop = Math.max(this.hitstop, 4); } else this.popDecoy(ent, f); continue; }
      if (overlap(hr, hu)) hits.push([f, o, m, hr, hu]);
    }
    for (const [f, o, m, hr, hu] of hits) {
      let opt = m; if (m.multi && f.mHits === m.multi.n - 1 && m.last) opt = Object.assign({}, m, m.last);
      if (m.dynamic) { const dyn = m.dynamic(f); if (dyn) opt = Object.assign({}, opt, dyn); }
      const cx = (Math.max(hr.x, hu.x) + Math.min(hr.x + hr.w, hu.x + hu.w)) / 2, cy = (Math.max(hr.y, hu.y) + Math.min(hr.y + hr.h, hu.y + hu.h)) / 2;
      const r = this.hit(f, o, Object.assign({}, opt, { cx, cy }));
      if (r === 'miss') continue;
      if (f.move === m) { f.mHit = true; f.mHits++; f.mLast = f.mt; }
      if (r === 'hit' && m.onHit) m.onHit(f, o, this);
    }
  }
  entRect(e) { return e.type === 'wall' ? { x: e.x - e.w / 2, y: GROUND - e.h, w: e.w, h: e.h } : { x: e.x - 34, y: GROUND - 200, w: 68, h: 200 }; }
  blockByEnts(p) {
    if (p.ult) return false;
    const victim = p.target === 'self' ? p.owner : p.owner.opp, r = { x: p.x - p.w / 2, y: p.y - p.h / 2, w: p.w, h: p.h };
    for (const e of this.ents) {
      if ((e.type !== 'wall' && e.type !== 'decoy' && e.type !== 'arm') || e.owner !== victim || e.dead) continue;
      const er = e.type === 'arm' ? { x: e.x - 40, y: GROUND - 220, w: 80, h: 220 } : this.entRect(e);
      if (!overlap(r, er)) continue;
      p.dead = true; this.fx.spark(p.x, p.y, e.col || '#fff', 10, 5);
      if (e.type === 'wall') { e.hp--; SFX.block(); this.fx.blockSpark(p.x, p.y, e.col); }
      else if (e.type === 'decoy') this.popDecoy(e, p.owner);
      return true;
    }
    return false;
  }
  popDecoy(e, att) {
    e.dead = true; this.fx.glitter(e.x, GROUND - 110, 30); SFX.teleport();
    if (e.kind === 'clone') { this.fx.callout(e.owner, 'IT WAS A STORY!', '#b65cff'); if (att && att !== e.owner && att.state !== 'ult') { att.move = null; att.setState('stun'); att.stunT = 26; this.fx.callout(att, 'CONFUSED!', '#ffee55'); } }
    else { this.fx.callout(e.owner, 'HEART DECOY!', '#ff6ad5'); if (att && att !== e.owner && att.state !== 'ult') { att.move = null; att.setState('stun'); att.stunT = 30; this.fx.callout(att, 'CHARMED!', '#ff6ad5'); } }
  }
  separate() {
    for (const e of this.ents) {
      if (e.type !== 'wall') continue; const o = e.owner.opp;
      if (!o.grounded || o.hidden || o.state === 'victim') continue;
      const lim = e.w / 2 + 30, d = o.x - e.x;
      if (Math.abs(d) < lim) { const side = Math.sign(d) || Math.sign(e.x - e.owner.x) || e.owner.face; o.x = clamp(e.x + side * lim, WALL_L, WALL_R); if (e.push) o.vx = side * e.push; }
    }
    const [a, b] = this.P;
    if (a.hidden || b.hidden) return;
    const skip = s => ['down', 'ko', 'victim', 'getup', 'roll'].includes(s);
    if (skip(a.state) || skip(b.state) || a.state === 'ult' || b.state === 'ult') return;
    if (Math.abs(a.y - b.y) > 110) return;
    const dx = b.x - a.x, min = 64;
    if (Math.abs(dx) < min) {
      const s = dx === 0 ? (a.face > 0 ? 1 : -1) : Math.sign(dx), push = (min - Math.abs(dx)) / 2;
      a.x -= s * push; b.x += s * push;
      if (a.x < WALL_L) { b.x += WALL_L - a.x; a.x = WALL_L; } if (a.x > WALL_R) { b.x -= a.x - WALL_R; a.x = WALL_R; }
      if (b.x < WALL_L) { a.x += WALL_L - b.x; b.x = WALL_L; } if (b.x > WALL_R) { a.x -= b.x - WALL_R; b.x = WALL_R; }
    }
  }

  /* ---------- projectiles & entities ---------- */
  proj(o) { const p = Object.assign({ t: 0, vx: 0, vy: 0, grav: 0, hits: 1, every: 6, last: -99, dead: false, clash: true, rot: 0 }, o); p.hitsLeft = p.hits; if (p.owner && p.owner.move && p.owner.move.copied) { p.dmg *= 0.6; p.copied = true; } this.projs.push(p); return p; }
  ent(o) { this.ents.push(Object.assign({ t: 0, dead: false }, o)); }
  updProjs() {
    for (const p of this.projs) {
      if (p.dead) continue;
      p.t++; p.x += p.vx; p.y += p.vy; p.vy += p.grav; p.life--; p.rot += 0.25 * Math.sign(p.vx || 1);
      if (p.type === 'fireball' && p.t % 2 === 0) this.fx.add({ x: p.x - p.vx * 2, y: p.y + rnd(-10, 10), vx: -p.vx * 0.2, vy: rnd(-1, 0), life: 16, s: rint(5, 9), col: pick(['#ff7a1a', '#ffd23f', '#ff3b1a']) });
      if (p.type === 'ball' || p.type === 'mega') { if (p.t % 2 === 0) this.fx.add({ x: p.x - p.vx * 2, y: p.y + rnd(-p.h / 3, p.h / 3), vx: -p.vx * 0.15, vy: rnd(-1.5, 0), life: 18, s: rint(5, p.type === 'mega' ? 16 : 9), col: pick(['#ff7a1a', '#ffd23f', '#b65cff']) }); }
      if (p.type === 'wave' && p.t % 3 === 0) this.fx.dust(p.x, GROUND, 2);
      if (p.type === 'tornado' && p.t % 2 === 0) this.fx.add({ x: p.x + rnd(-50, 50), y: p.y + rnd(-100, 100), vx: rnd(-3, 3), vy: rnd(-3, 1), life: 20, s: rint(6, 10), col: pick(['#fff', '#f4efe6', '#ffe7a0']) });
      if (p.boomerang && p.t === 26) { p.vx = -p.vx; p.target = 'self'; p.unblockable = true; this.fx.callout(p.owner, 'F?! SEE ME AFTER CLASS', '#ff5050'); }
      if (p.flask && p.y >= GROUND - 14) { p.dead = true; this.explode(p); continue; }
      if (p.roll && p.y >= GROUND - p.h / 2) { p.y = GROUND - p.h / 2; p.vy = 0; }
      if (p.onGround && p.y >= GROUND - 12) { p.dead = true; p.onGround(this, p, false); continue; }
      if (p.bullet && p.t % 1 === 0) this.fx.add({ k: 'streak', x: p.x, y: p.y, dir: Math.sign(p.vx), len: p.type === 'laser' ? 80 : 50, life: 5, col: p.col });
      if (p.x < -150 || p.x > W + 150 || p.life <= 0) { p.dead = true; if (p.fin) this.explode(p); continue; }
      if (p.homing && p.target !== 'self') { const tv = p.owner.opp, ty = tv.y - 110 * tv.hm; p.vy = lerp(p.vy, clamp((ty - p.y) * 0.08, -6, 6), p.homing); }
      if (p.returns && p.t === p.returns) { p.vx = -p.vx; p.last = -99; }
      if (p.returns && p.t > p.returns && Math.abs(p.x - p.owner.x) < 40) { p.dead = true; continue; }
      if (this.blockByEnts(p)) continue;
      const victim = p.target === 'self' ? p.owner : p.owner.opp;
      if (victim.state === 'ko' || victim.state === 'victim' || victim.dead) continue;
      if (p.ground && !victim.grounded) continue;
      const r = { x: p.x - p.w / 2, y: p.y - p.h / 2, w: p.w, h: p.h };
      if (p.t - p.last >= p.every && overlap(r, victim.hurt())) {
        const att = p.target === 'self' ? null : p.owner;
        const isFin = p.fin && p.hitsLeft === 1;
        const opts = Object.assign({}, p, { proj: p, cx: p.x, cy: p.y, dir: Math.sign(p.vx) || 1, col: p.col, sfx: p.heavy || p.ult ? 'heavy' : 'punch', hitstop: p.ult ? 3 : null }, isFin ? Object.assign({ hitstop: 12, shake: 14, heavy: true }, p.fin) : {});
        const res = this.hit(att, victim, opts);
        if (res === 'counter') continue;
        if (res !== 'miss') {
          p.last = p.t; p.hitsLeft--;
          if (p.pull && res === 'hit') { victim.x = clamp(lerp(victim.x, p.x, 0.55), WALL_L, WALL_R); victim.vx = p.vx; }
          if (p.hitsLeft <= 0) { p.dead = true; this.explode(p); }
          if (p.flask) { p.dead = true; this.explode(p); }
          else if (p.onGround && !p.dead) { p.dead = true; p.onGround(this, p, true); }
        }
      }
    }
    for (let i = 0; i < this.projs.length; i++) for (let j = i + 1; j < this.projs.length; j++) {
      const a = this.projs[i], b = this.projs[j];
      if (a.dead || b.dead || a.owner === b.owner || a.noClash || b.noClash) continue;
      if (Math.abs(a.x - b.x) < (a.w + b.w) / 2 && Math.abs(a.y - b.y) < (a.h + b.h) / 2) {
        if (a.clash) a.dead = true; if (b.clash) b.dead = true;
        this.fx.hitSpark((a.x + b.x) / 2, (a.y + b.y) / 2, '#fff', true); SFX.boom(); this.fx.callout(a.owner, 'CLASH!', '#fff');
      }
    }
    this.projs = this.projs.filter(p => !p.dead);
  }
  explode(p) {
    if (p.flask) { this.ent({ type: 'fire', owner: p.owner, x: clamp(p.x, WALL_L, WALL_R), w: 150, life: 90 }); SFX.fire(); this.fx.spark(p.x, GROUND - 20, '#7dff5a', 14, 6); this.fx.ring(p.x, GROUND - 20, '#ff7a1a', 80); return; }
    if (p.type === 'mega' || p.type === 'tornado' || p.big) { this.fx.hitSpark(p.x, p.y, p.col, true); this.fx.ring(p.x, p.y, '#fff', 160); SFX.boom(); this.shake = Math.max(this.shake, 12); return; }
    this.fx.spark(p.x, p.y, p.col, 8, 4);
  }
  updEnts() {
    for (const e of this.ents) {
      e.t++;
      if (e.type === 'drone') {
        const o = e.owner;
        if (o.dead || e.t >= e.life) {
          e.dead = true; this.fx.spark(e.x, e.y, '#4aa8ff', 10, 4);
          if (e.failable && !e.hits && !o.dead) { this.ent({ type: 'drawing', owner: o, life: 100 }); o.setBuff('exposed', 120, 1); this.fx.callout(o, 'ENGINEERING DRAWING: F', '#ff5050'); SFX.deny(); }
          continue;
        }
        e.x = lerp(e.x, o.x - o.face * 40, 0.08); e.y = lerp(e.y, o.y - 275 + Math.sin(e.t * 0.1) * 10, 0.1);
        if (e.t === 40 + (e.delay || 0) || e.t === 95 + (e.delay || 0) || e.t === 150 + (e.delay || 0)) {
          const t = o.opp, dx = t.x - e.x, dy = (t.y - 100) - e.y, n = Math.hypot(dx, dy) || 1;
          this.proj({ owner: o, type: 'bolt', x: e.x, y: e.y, vx: dx / n * 11, vy: dy / n * 11, w: 24, h: 24, dmg: 4, hs: 14, kb: 3, gd: 8, life: 120, col: '#4aa8ff', src: e }); SFX.zap();
        }
      } else if (e.type === 'well') {
        if (--e.life <= 0) { e.dead = true; continue; }
        const o = e.owner.opp, dx = e.x - o.x;
        if (e.t % 2 === 0) { const a = rnd(0, 6.28), r = rnd(60, 160); this.fx.add({ x: e.x + Math.cos(a) * r, y: GROUND - 40 + Math.sin(a) * r * 0.3, vx: -Math.cos(a) * r / 14, vy: -Math.sin(a) * r * 0.3 / 14, life: 14, s: 4, col: pick(['#b77dff', '#7dff5a']), add: 1 }); }
        if (o.grounded && o.inv <= 0 && !o.hidden && !['victim', 'ko', 'down', 'getup', 'ult', 'roll'].includes(o.state) && Math.abs(dx) < 400 && Math.abs(dx) > 8) o.x = clamp(o.x + Math.sign(dx) * 2.6, WALL_L, WALL_R);
        if (e.t % 22 === 0 && Math.abs(dx) < 75) this.hit(e.owner, o, { dmg: 2, hs: 12, kb: 0, gd: 5, bs: 6, cx: o.x, cy: GROUND - 60, col: '#b77dff', sfx: 'zap', meter: 2, hitstop: 2 });
      } else if (e.type === 'rain') {
        if (--e.life <= 0) { e.dead = true; continue; }
        if (e.t > 12 && e.t % 8 === 0) this.proj({ owner: e.owner, type: 'drop', x: e.x + rnd(-150, 150), y: 90, vy: 7, grav: 0.35, w: 16, h: 24, dmg: 3, hs: 12, kb: 1, gd: 4, life: 120, col: '#9dff3b', noClash: true, onGround: (B, p) => { B.fx.spark(p.x, GROUND - 6, '#9dff3b', 6, 3); } });
      } else if (e.type === 'force') {
        if (--e.life <= 0) e.dead = true;
      } else if (e.type === 'wall') {
        if (--e.life <= 0 || e.hp <= 0) { e.dead = true; this.fx.spark(e.x, GROUND - 100, e.col, 16, 5); SFX.block(); continue; }
        if (e.tick && e.t % 20 === 0) { const o = e.owner.opp; if (Math.abs(o.x - e.x) < 70 && o.grounded) this.hit(e.owner, o, { dmg: e.tick, hs: 8, kb: 7, gd: 4, cx: o.x, cy: o.y - 100, col: e.col, sfx: 'block', meter: 1, hitstop: 1 }); }
      } else if (e.type === 'decoy') {
        if (--e.life <= 0) { e.dead = true; this.fx.glitter(e.x, GROUND - 110, 14); continue; }
        if (e.kind === 'heart') { const o = e.owner.opp; if (Math.abs(o.x - e.x) < 50 && o.grounded && !['stun', 'victim', 'ko', 'down'].includes(o.state)) this.popDecoy(e, o); }
      } else if (e.type === 'trap') {
        if (--e.life <= 0) { e.dead = true; continue; }
        const o = e.owner.opp;
        if (e.t > e.arm && o.grounded && Math.abs(o.x - e.x) < e.r && o.inv <= 0 && !['victim', 'ko', 'down', 'getup'].includes(o.state)) {
          e.dead = true; this.fx.ring(e.x, GROUND - 20, e.col, 120);
          if (e.kind === 'ink') { o.setBuff('slowInk', 72, 1); this.hit(e.owner, o, { dmg: 6.2, hs: 10, kb: 1, gd: 4, unblockable: true, cx: o.x, cy: GROUND - 60, col: e.col, sfx: 'zap' }); this.fx.callout(o, 'INK IMPRESSION: -20% SPEED', '#a45cc0'); this.fx.spark(o.x, GROUND - 30, '#f2c14e', 10, 4); }
          else if (e.kind === 'auto') { this.hit(e.owner, o, { dmg: 8.7, hs: 16, kb: 8, gd: 8, unblockable: true, cx: o.x, cy: GROUND - 80, col: e.col, sfx: 'zap', hitstop: 5, shake: 4 }); this.fx.callout(o, 'AUTOMATION PULSE', '#2fd8ff'); this.fx.ring(e.x, GROUND - 60, '#8a5cff', 130); }
          else if (e.kind === 'lag') { o.setBuff('slow', 180, 1); this.hit(e.owner, o, { dmg: 3, hs: 14, kb: 2, gd: 6, unblockable: true, cx: o.x, cy: GROUND - 60, col: e.col, sfx: 'zap' }); this.fx.callout(o, 'LAG! 50% SPEED', '#3dff8a'); }
          else { this.hit(e.owner, o, { dmg: 7, hs: 26, kb: 4, lift: -13, knock: true, gd: 10, unblockable: true, cx: o.x, cy: GROUND - 50, col: e.col, sfx: 'heavy' }); this.fx.callout(o, 'PRANKED!', '#ff6ad5'); this.fx.glitter(e.x, GROUND - 60, 20); }
        }
      } else if (e.type === 'bomb') {
        const o = e.owner.opp, near = Math.abs(o.x - e.x) < 70 && o.y > GROUND - 160;
        if (--e.life <= 0 || near) { e.dead = true; SFX.boom(); this.fx.hitSpark(e.x, GROUND - 30, '#4ad0ff', true); this.shake = Math.max(this.shake, 8); this.aoe(e.owner, e.x, GROUND, e.r, 160, { dmg: 8, hs: 22, kb: 9, lift: -8, knock: true, gd: 16, col: '#4ad0ff', sfx: 'heavy' }); }
      } else if (e.type === 'gear') {
        if (--e.life <= 0) { e.dead = true; this.fx.spark(e.x, GROUND - 40, '#4ad0ff', 10, 4); continue; }
        e.x += e.vx; if (e.x < WALL_L || e.x > WALL_R) { e.vx = -e.vx; e.x = clamp(e.x, WALL_L, WALL_R); }
        if (e.t % 4 === 0) this.fx.spark(e.x, GROUND - 10, '#ffdf40', 1, 3);
        const o = e.owner.opp; if (e.t % 14 === 0 && Math.abs(o.x - e.x) < 60) this.aoe(e.owner, e.x, GROUND, 60, 100, { dmg: 2.5, hs: 12, kb: 2, gd: 6, col: '#4ad0ff', sfx: 'zap', hitstop: 2 });
      } else if (e.type === 'arm') {
        if (--e.life <= 0) { e.dead = true; continue; }
        if (e.t === 12 || e.t === 26) { SFX.heavy(); this.aoe(e.owner, e.x + e.face * 30, GROUND, 75, 200, { dmg: 4.5, hs: 18, kb: e.t === 26 ? 10 : 3, knock: e.t === 26, gd: 14, col: '#4aa8ff', sfx: 'heavy' }); this.fx.spark(e.x + e.face * 40, GROUND - 120, '#9fe8ff', 8, 5); }
      } else if (e.type === 'pawn') {
        if (e.delay > 0) { e.delay--; continue; }
        if (--e.life <= 0) { e.dead = true; continue; }
        e.x += e.vx; if (e.x < WALL_L - 40 || e.x > WALL_R + 40) { e.dead = true; continue; }
        const o = e.owner.opp; if (Math.abs(o.x - e.x) < 45 && o.y > GROUND - 120) { e.dead = true; this.aoe(e.owner, e.x, GROUND, 45, 120, { dmg: 5, hs: 18, kb: 7, gd: 10, col: '#3dd17a', sfx: 'punch' }); this.fx.spark(e.x, GROUND - 40, '#ffcf3a', 10, 4); }
      } else if (e.type === 'orbit') {
        const f = e.owner; if (--e.life <= 0 || f.dead) { e.dead = true; continue; }
        e.x = f.x; const o = f.opp;
        for (const p of this.projs) if (p.owner === o && !p.ult && Math.hypot(p.x - f.x, p.y - (f.y - 110)) < 110) { p.dead = true; this.fx.spark(p.x, p.y, '#ffd24a', 8, 4); SFX.block(); }
        if (e.t % 20 === 0 && Math.abs(o.x - f.x) < 110) this.aoe(f, f.x, GROUND, 110, 220, { dmg: 2, hs: 10, kb: 5, gd: 4, col: '#ffd24a', sfx: 'block', hitstop: 2 });
      } else if (e.type === 'door' || e.type === 'armfx' || e.type === 'drawing') {
        if (--e.life <= 0) e.dead = true;
      } else if (e.type === 'fire') {

        if (--e.life <= 0) { e.dead = true; continue; }
        if (e.t % 3 === 0) this.fx.add({ x: e.x + rnd(-e.w / 2, e.w / 2), y: GROUND - rnd(0, 10), vy: -rnd(1, 3), life: 20, s: rint(5, 10), col: pick(['#ff7a1a', '#ffd23f', '#ff3b1a', '#7dff5a']) });
        const o = e.owner.opp;
        if (e.t % 16 === 0 && o.grounded && overlap({ x: e.x - e.w / 2, y: GROUND - 40, w: e.w, h: 40 }, o.hurt())) this.hit(e.owner, o, { dmg: 1.3, hs: 8, kb: 2, gd: 5, bs: 6, cx: o.x, cy: GROUND - 30, col: '#ff7a1a', sfx: 'fire', meter: 2, hitstop: 1 });
      }
    }
    this.ents = this.ents.filter(e => !e.dead);
  }
  aoe(att, x, y, rx, ry, o) {
    const v = att.opp, r = { x: x - rx, y: y - ry, w: rx * 2, h: ry };
    if (v.state !== 'victim' && overlap(r, v.hurt())) return this.hit(att, v, Object.assign({ cx: v.x, cy: v.y - 80 }, o));
    return 'miss';
  }
  trainingTick() {
    for (const f of this.P) {
      f.meter = 100; f.dead = false;
      if (this.frameT - f.lastHurt > 80 && f.hp < f.maxHp && !['hit', 'down', 'victim', 'stun'].includes(f.state)) { f.hp = f.maxHp; f.hpTrail = f.maxHp; }
    }
    if (this.lastCombo.t > 0) this.lastCombo.t--;
  }

  /* ---------- last chance: under 20% health a fighter gets one comeback boost per round ---------- */
  lastChanceTick() {
    for (const f of this.P) {
      if (!f.lcUsed && f.hp > 0 && f.hp <= f.maxHp * 0.2) {
        f.lcUsed = true; f.lastChance = true; f.gainMeter(25, true);
        this.slowT = Math.max(this.slowT, 26); this.shake = Math.max(this.shake, 6); this.fx.flash(0.35, '#ff2030');
        this.fx.callout(f, 'LAST CHANCE!', '#ff3b3b'); this.fx.ring(f.x, f.y - 110, '#ff3b3b', 170); this.fx.ring(f.x, f.y - 110, '#ffdf40', 110);
        if (!this.banner) this.banner = { txt: f.name + ': LAST CHANCE!', col: '#ff3b3b', t: 0, small: 1 };
        SFX.chargeUp(); AU.say('Last chance!');
      }
      if (f.lastChance && f.hp > 0 && this.frameT % 3 === 0) this.fx.add({ x: f.x + rnd(-45, 45), y: f.y - rnd(0, 200), vx: rnd(-0.6, 0.6), vy: -rnd(2, 4.5), life: 26, s: rint(4, 7), col: pick(['#ff3b3b', '#ff8a1a', '#ffdf40']), add: 1 });
    }
  }
  /* ---------- story boss: the Dean transforms at half health, the squad cheers, the hero's ultimate is ready ---------- */
  bossTick() {
    const d = this.P[1];
    if (this.transformed || d.def.id !== 'st_dean' || d.hp <= 0 || d.hp > d.maxHp * 0.5) return;
    if (this.P.some(f => f.state === 'ult' || f.state === 'victim') || this.cine) return;
    this.transformed = true; const mid = this.story.mid || [];
    const cut = mid[1] && mid[1][0][0] === '@' ? 2 : 1;   // the dean's line, then the transformation clip, then the swap
    this.sTalk = { lines: mid.slice(0, cut), i: 0, t: 0, done: () => this.deanTransform(mid.slice(cut)) };
    if (mid[0]) STORY.playVoice(mid[0][0]); SFX.chargeUp(); this.fx.flash(0.4, '#ff2440');
  }
  deanTransform(rest) {
    const f = this.P[1], d2 = CHAR_BY.st_dean2; if (!d2) return;
    f.def = d2; f.M = buildMoves(d2); f.name = nameOf(d2); f.col = d2.col; f.hm = d2.hm || f.hm; f.cd = { s1: 0, s2: 0, s3: 0 };
    f.hp = Math.max(f.hp, f.maxHp * 0.6); f.hpTrail = f.hp; f.move = null; f.setState('idle'); f.vx = 0; f.vy = 0; f.y = GROUND; f.lastChance = false; f.lcUsed = false;
    this.shake = 14; this.fx.flash(0.9, '#ff2440'); this.fx.ring(f.x, f.y - 120, '#ff2440', 260); this.fx.ring(f.x, f.y - 120, '#ffcf3a', 180); this.fx.flare(f.x, f.y - 120, '#ff2440', 220, 14);
    for (let i = 0; i < 40; i++) this.fx.add({ x: f.x + rnd(-80, 80), y: f.y - rnd(0, 240), vx: rnd(-3, 3), vy: -rnd(2, 7), life: 40, s: rint(4, 9), col: pick(['#ff2440', '#ffcf3a', '#1a0008']), add: 1 });
    SFX.boom(); this.banner = { txt: 'DEAN SAQR: THE BLACK ROBE', col: '#ff2440', t: 0 };
    this.sTalk = { lines: rest, i: 0, t: 0, done: () => { const h = this.P[0]; h.meter = 100; this.fx.callout(h, 'THE SQUAD IS WITH YOU!', '#3fa9ff'); this.fx.ring(h.x, h.y - 110, '#3fa9ff', 200); this.banner = { txt: 'ULTIMATE READY!', col: '#3fa9ff', t: 0, small: 1 }; SFX.ready(); } };
    if (rest[0]) STORY.playVoice(rest[0][0]);
  }
  storyTalkTick() {
    const T = this.sTalk; T.t++; this.fx.update();
    const L = T.lines[T.i], isV = !!(L && L[0][0] === '@');
    if (isV && !T.vOn) { T.vOn = true; const v = L[0].slice(1); if (STORY.videos.has(v)) STORY.playVideo(v, () => { T.vEnd = true; }); else T.vEnd = true; }
    const au = STORY.au, need = !L || isV ? 0 : (au && au.duration && isFinite(au.duration)) ? au.duration * 60 + 30 : Math.max(110, L[2].length * 4);
    STORY.duck(isV ? 0.15 : STORY.voiceOn() ? 0.45 : 1);
    if (!L || (isV ? (T.vEnd || (T.adv && T.t > 12)) : ((T.adv && T.t > 12) || T.t > need))) {
      T.adv = false; T.t = 0; T.i++; T.vOn = false; T.vEnd = false; T.m = {}; STORY.stopVoice(); STORY.stopVideo();
      if (T.i >= T.lines.length) { this.sTalk = null; STORY.duck(1); if (T.done) T.done(); CT.forEach(c => c.clear()); return; }
      const N = T.lines[T.i]; if (N[0][0] !== '@') STORY.playVoice(N[0]);
    }
  }
  /* ---------- ultimates ---------- */
  startUlt(f) {
    f.meter = 0; f.stats.ults++; f.inv = 99999; f.move = null; f.setState('ult'); f.ultD = { t: 0 }; f.vx = 0; f.alpha = 1;
    this.cine = { f, t: 0, dur: 72 }; SFX.ultStart(); AU.say(f.def.ult.name.replace(/!+/g, '!')); this.fx.flash(0.6, '#fff');
    if (f.def.ult.banner) this.banner = { txt: f.def.ult.banner, col: f.col, t: 0, delay: 4 };
  }
  ultUpdate(f) {
    const D = f.ultD, o = f.opp, t = D.t++;
    const done = ULT[f.def.ult.type](f, o, this, D, t, f.def.ult);
    if (done) {
      f.inv = 12; f.ultD = null; f.ultPose = null; f.alpha = 1; f.recover();
      if (o.state === 'victim') { o.hidden = false; o.setState('hit'); o.hitstun = 20; o.knock = true; if (o.grounded) { o.vy = -4; o.y = GROUND - 1; } }
    }
  }
  lockVictim(f, o, dist) {
    o.x = clamp(f.x + f.face * dist, WALL_L, WALL_R);
    if (Math.abs(o.x - f.x) < dist - 2) f.x = clamp(o.x - f.face * dist, WALL_L, WALL_R);
    o.vx = 0; o.vy = 0; if (o.y < GROUND) o.y = Math.min(GROUND, o.y + 3);
  }

  /* ---------- camera ---------- */
  updCam() {
    const [a, b] = this.P; let cx = (a.x + b.x) / 2, z = clamp(1180 / (Math.abs(a.x - b.x) + 560), 1, 1.22), fy = null;
    const minY = Math.min(a.y, b.y); z = Math.min(z, Math.max(1, H / (H - minY + 300)));
    if (this.cine) { const f = this.cine.f; cx = f.x; z = 1.6; fy = f.y - 110; }
    else if (this.phase === 'ko' && this.pt < 70 && this.how === 'ko') { const L = this.P[1 - this.winner]; cx = L.x; z = 1.3; }
    const c = this.cam; c.z = lerp(c.z, z, this.cine ? 0.18 : 0.07); c.x = lerp(c.x, cx, 0.12);
    const vw = W / c.z, vh = H / c.z; c.x = clamp(c.x, vw / 2, W - vw / 2);
    const top = fy != null ? clamp(fy - vh / 2, 0, H - vh) : H - vh; c.top = clamp(lerp(c.top, top, 0.15), 0, H - vh);
  }

  /* ---------- rendering ---------- */
  render(ctx) {
    const c = this.cam, z = c.z, vw = W / z;
    const sh = S.shake ? this.shake : 0, sx = (Math.random() - 0.5) * sh, sy = (Math.random() - 0.5) * sh;
    ctx.setTransform(z, 0, 0, z, -(c.x - vw / 2) * z + sx, -c.top * z + sy);
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(A.arenas[this.arena], 0, 0, W, H);
    ctx.imageSmoothingEnabled = false;
    this.amb.back(ctx, this.ambS, this);
    const dark = this.cine ? Math.min(0.72, this.cine.t / 8 * 0.72) : this.P.some(f => f.state === 'ult') ? 0.4 : 0;
    if (dark) { ctx.fillStyle = `rgba(6,0,18,${dark})`; ctx.fillRect(0, 0, W, H); }
    const LT = lightOf(this.arena);
    if (LT.refl && !this.impact) drawReflections(ctx, this, LT.refl);
    for (const f of this.P) {
      if (f.hidden) continue; const k = clamp(1 - (GROUND - f.y) / 400, 0.3, 1);
      ctx.fillStyle = 'rgba(0,0,0,0.22)'; ctx.beginPath(); ctx.ellipse(f.x - LT.dir * 14 * k, GROUND + 2, 70 * k, 13 * k, 0, 0, 6.29); ctx.fill();
      ctx.fillStyle = 'rgba(0,0,0,0.38)'; ctx.beginPath(); ctx.ellipse(f.x, GROUND + 1, 42 * k, 7 * k, 0, 0, 6.29); ctx.fill();
    }
    for (const e of this.ents) { if (e.type === 'fire') drawFire(ctx, e, this); else if (e.type === 'well') drawWell(ctx, e, this); else if (['trap', 'bomb', 'door', 'pawn', 'decoy', 'arm', 'armfx'].includes(e.type)) drawEnt(ctx, e, this); }
    for (const f of this.P) if (f.state === 'ult') drawUltFX(ctx, f, this, false);
    const order = [...this.P].sort((a, b) => (a.state === 'attack' || a.state === 'ult' ? 1 : 0) - (b.state === 'attack' || b.state === 'ult' ? 1 : 0));
    for (const f of order) f.draw(ctx, this);
    for (const p of this.projs) drawProj(ctx, p, this);
    for (const e of this.ents) { if (e.type === 'drone') drawDrone(ctx, e); else if (e.type === 'rain') drawRainCloud(ctx, e); else if (['wall', 'gear', 'orbit', 'drawing'].includes(e.type)) drawEnt(ctx, e, this); }
    for (const f of this.P) if (f.state === 'ult') drawUltFX(ctx, f, this, true);
    for (const f of this.P) drawStatusFX(ctx, f, this);
    this.fx.draw(ctx);
    if (this.impact > 0) {
      // manga-style impact frame: black world, white silhouettes and a burst
      ctx.fillStyle = 'rgba(0,0,0,0.9)'; ctx.fillRect(0, 0, W, H);
      const ip = this.impactPt || { x: W / 2, y: H / 2 };
      ctx.strokeStyle = '#fff'; ctx.lineWidth = 6;
      for (let i = 0; i < 18; i++) { const a = i / 18 * 6.28 + this.impact; ctx.beginPath(); ctx.moveTo(ip.x + Math.cos(a) * 40, ip.y + Math.sin(a) * 40); ctx.lineTo(ip.x + Math.cos(a) * 900, ip.y + Math.sin(a) * 900); ctx.stroke(); }
      for (const f of this.P) f.drawBody(ctx, this, { sil: f.slot === 0 ? '#ffffff' : '#ff3b3b' });
    }
    for (const f of this.P) {
      if (f.hidden || f.state === 'ko') continue;
      const lab = this.tags ? this.tags[f.slot] : this.ai && f.slot === 1 ? 'CPU' : 'P' + (f.slot + 1), col = f.slot === 0 ? '#3fa9ff' : '#ff4d5e';
      const ty = f.y - 264 + Math.sin(this.frameT * 0.1) * 2;
      ctx.globalAlpha = 0.85; ctx.fillStyle = col; ctx.beginPath(); ctx.moveTo(f.x - 7, ty + 12); ctx.lineTo(f.x + 7, ty + 12); ctx.lineTo(f.x, ty + 20); ctx.fill();
      txt(ctx, lab, f.x, ty, 10, col, 'center'); ctx.globalAlpha = 1;
      if (f.bubble) drawBubble(ctx, f.x, f.y - 298, f.bubble.txt);
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    this.amb.front(ctx, this.ambS, this);
    ctx.drawImage(getVignette(), 0, 0);
    // low health vignette
    this.P.forEach((f, i) => {
      if (f.hp > 0 && (f.hp < 25 || f.lastChance) && this.phase === 'fight') {
        const a = (f.lastChance ? 0.3 : 0.18) + (f.lastChance ? 0.18 : 0.12) * Math.sin(this.frameT * (f.lastChance ? 0.2 : 0.12)); const g = ctx.createLinearGradient(i ? W : 0, 0, i ? W - 260 : 260, 0);
        g.addColorStop(0, `rgba(255,0,30,${a})`); g.addColorStop(1, 'rgba(255,0,30,0)'); ctx.fillStyle = g; ctx.fillRect(i ? W - 260 : 0, 0, 260, H);
      }
    });
    if (this.fx.flashA > 0.02 && !this.impact) { ctx.globalAlpha = this.fx.flashA; ctx.fillStyle = this.fx.flashC; ctx.fillRect(0, 0, W, H); ctx.globalAlpha = 1; }
    drawHUD(ctx, this);
    if (this.cine) drawCine(ctx, this);
    drawBanner(ctx, this);
    drawAnn(ctx, this);
    if (this.sTalk) drawStoryTalk(ctx, this);
  }
}

/* ---------------- Ultimate scripts ---------------- */
/* phase / sheet-frame of a 'release' ultimate at tick t (shared with the Animation Lab) */
function ultStage(S, t) {
  const ph = t < S[0] ? 0 : t < S[1] ? 1 : t < S[2] ? 2 : t < S[3] ? 3 : 4;
  return {
    ph, name: ['prep', 'charge', 'overload', 'release', 'recover'][ph],
    ci: ph === 0 ? Math.min(3, Math.floor(t / S[0] * 4)) : ph === 1 ? 4 + Math.min(3, Math.floor((t - S[0]) / (S[1] - S[0]) * 4)) : ph === 2 ? 8 : ph === 3 ? (t < S[2] + 7 ? 9 : 10) : 11,
    k: ph === 1 ? (t - S[0]) / (S[1] - S[0]) : ph === 2 ? 1 + (t - S[1]) / (S[2] - S[1]) : ph === 3 ? 2 : 0
  };
}
/* sheet frame of a 'release' ultimate: sheets with only 4 ultimate frames map each phase through u.fmap */
function ultFrame(u, t) {
  const st = ultStage(u.stages, t);
  if (u.fmap) { const m = u.fmap[st.name]; st.ci = Array.isArray(m) ? (t < u.stages[2] + 8 ? m[0] : m[1]) : m; }
  return st;
}
const ULT = {
  /* SEMESTER OVERLOAD / BLACK KNIGHT PROTOCOL: prep -> multitask/charge -> overload -> RELEASE -> recovery.
     No damage exists until the release tick, when a single projectile is spawned; it can be blocked (chip) or jumped. */
  release(f, o, B, D, t, u) {
    const S = u.stages; f.vx = 0;
    const st = ultFrame(u, t), ph = st.ph; D.ph = st.name; D.ci = st.ci; D.k = st.k;
    const h = spawnAt(f, 62, -118);
    if (t === 0) SFX.chargeUp();
    if ((ph === 1 || ph === 2) && t % 2 === 0) { const a = rnd(0, 6.28), r = ph === 2 ? 95 : 130; B.fx.add({ x: h.x + Math.cos(a) * r, y: h.y + Math.sin(a) * r, vx: -Math.cos(a) * r / 14, vy: -Math.sin(a) * r / 14, life: 14, s: 4, col: pick([f.col, '#ffffff', f.def.col2]) }); }
    if (ph === 2 && t % 10 === 0) { B.shake = Math.max(B.shake, 2); SFX.digi(); }
    if (t === S[2]) {
      SFX.release(); if (u.look === 'phoenix') SFX.flame(); B.shake = Math.max(B.shake, 10); B.fx.ring(h.x, h.y, f.col, 170); B.fx.ring(h.x, h.y, '#ffffff', 110); B.fx.flare(h.x, h.y, f.col, 150, 10);
      B.proj({ owner: f, type: 'fx', look: u.look, x: h.x + f.face * 30, y: GROUND - u.h / 2 - 6, vx: f.face * u.speed, vy: 0, w: u.w, h: u.h, vs: u.vs || 1, dmg: u.total, ult: true, fixed: true, hs: 40, kb: 13, knock: true, lift: -8, gd: 45, bs: 22, life: 96, col: f.col, col2: f.def.col2, noClash: true, big: true, heavy: true, fin: { hitstop: 14, shake: 16, heavy: true } });
    }
    return t >= S[4];
  },
  rush(f, o, B, D, t, u) {
    if (!D.ph) D.ph = u.intro === 'sleep' ? 'sleep' : 'rush';
    if (D.ph === 'sleep') { f.ultPose = { f: 11, dx: -2 }; if (t % 12 === 0) B.fx.callout(f, 'Z z z', u.col || f.col); if (t >= 30) { D.ph = 'rush'; D.t0 = t; B.fx.flash(0.5, '#fff'); B.fx.callout(f, 'WIDE AWAKE!', f.col); } return false; }
    if (D.t0) t -= D.t0;
    if (D.ph === 'rush') {
      f.ultPose = { f: 6, dx: 6 }; f.vx = f.face * u.speed; if (t % 2 === 0) f.addAfter();
      B.fx.spark(f.x - f.face * 20, f.y - rnd(20, 160), f.col, 2, 3);
      const hb = { x: f.face > 0 ? f.x - 10 : f.x - 80, y: f.y - 200, w: 90, h: 200 };
      if (o.inv <= 0 && !o.dead && !['ko', 'down', 'getup', 'victim'].includes(o.state) && overlap(hb, o.hurt())) {
        if (B.canBlock(o, f, {})) { B.hit(f, o, { dmg: u.total, ult: true, fixed: true, gd: 60, bs: 26, kb: 12, cx: o.x, cy: o.y - 100 }); D.ph = 'end'; D.pt = 0; f.vx = -f.face * 5; return false; }
        D.ph = 'lock'; D.n = 0; D.pt = 0; o.setState('victim'); o.move = null; o.alpha = 1; f.vx = 0; SFX.heavy(); B.hitstop = 6;
      } else if (t > u.rushT) { D.ph = 'whiff'; D.pt = 0; B.fx.callout(f, 'MISSED!', '#aaa'); }
      return false;
    }
    D.pt++;
    if (D.ph === 'lock') {
      B.lockVictim(f, o, 80); f.vx = 0;
      f.ultPose = { f: (D.pt >> 1) % 2 ? 10 : 9, dx: (Math.random() - 0.5) * 6 };
      if (D.pt % u.every === 0) {
        D.n++; B.hit(f, o, { dmg: u.dmg, ult: true, fixed: true, lock: true, hitstop: 2, shake: 3, cx: o.x - f.face * 10, cy: o.y - rnd(80, 150), col: f.col, sfx: 'punch' });
        if (u.bolts) B.fx.bolt(f.x, f.y - rnd(60, 160), o.x, o.y - rnd(60, 160), f.col); else B.fx.streak(o.x + rnd(-60, 60), o.y - rnd(40, 200), f.face);
        f.addAfter();
      }
      if (D.n >= u.hits) { D.ph = 'fin'; D.pt = 0; }
      return false;
    }
    if (D.ph === 'fin') {
      if (u.fin.fx === 'upslam') return ULT.upslam(f, o, B, D, u);
      f.ultPose = { f: D.pt < 12 ? 13 : 14 }; f.vx = 0;
      if (D.pt < 12) B.lockVictim(f, o, 80);
      if (D.pt === 12) {
        if (u.fin.fx === 'goal') { B.banner = { txt: 'GOAL!!', col: '#5aff6a', t: 0 }; B.fx.flare(o.x, o.y - 100, '#5aff6a', 260, 16); for (let i = 0; i < 30; i++) B.fx.add({ x: o.x, y: o.y - 100, vx: rnd(-12, 12), vy: rnd(-12, 4), g: 0.3, life: 40, s: 6, col: pick(['#5aff6a', '#fff', '#4ff0ff']), add: 1 }); }
        if (u.fin.fx === 'impact') { B.fx.flare(o.x, o.y - 100, '#ff4a3a', 300, 18); B.fx.ring(o.x, o.y - 100, '#ffcf3a', 260); B.fx.dust(o.x, GROUND, 30); SFX.boom(); }
        if (u.fin.fx === 'violet') { B.fx.flare(o.x, o.y - 100, '#c070ff', 280, 16); for (let i = 0; i < 6; i++) B.fx.add({ k: 'ray', x: o.x, y: o.y - 100, a: i * 1.05, len: 260, life: 12, col: '#c070ff' }); }
        if (u.fin.fx === 'thunder') { for (let i = 0; i < 4; i++) B.fx.bolt(o.x + rnd(-40, 40), B.cam.top, o.x, o.y - 60, i % 2 ? '#bff4ff' : '#45cfff'); B.fx.flash(0.8, '#dff8ff'); SFX.zap(); SFX.boom(); }
        B.hit(f, o, { dmg: u.fin.dmg, ult: true, fixed: true, kb: 16, lift: -12, knock: true, hs: 40, hitstop: 14, shake: 18, heavy: true, cx: o.x, cy: o.y - 100, col: f.col, sfx: 'heavy' });
      }
      return D.pt >= 44;
    }
    f.ultPose = { f: 11 }; f.vx *= 0.85;
    return D.pt >= (D.ph === 'whiff' ? 30 : 24);
  },
  upslam(f, o, B, D, u) {
    const p = D.pt; f.vx = 0;
    if (p < 8) { f.ultPose = { f: 9 }; B.lockVictim(f, o, 80); return false; }
    if (p === 8) { B.hit(f, o, { dmg: 4, ult: true, fixed: true, lock: true, hitstop: 6, shake: 8, cx: o.x, cy: o.y - 150, col: f.col, sfx: 'heavy' }); SFX.whoosh(); D.ox = o.x; }
    if (p >= 8 && p < 24) { const k = (p - 8) / 16, e = 1 - (1 - k) * (1 - k); o.y = GROUND - 280 * e; f.y = o.y + 20; f.vy = 0; o.x = D.ox; f.ultPose = { f: 10, rot: -0.4 }; if (p % 2) f.addAfter(); return false; }
    if (p < 32) { f.y = o.y - 60; f.vy = 0; f.x = clamp(o.x - f.face * 30, WALL_L, WALL_R); f.ultPose = { f: 13, rot: 0.3 }; if (p === 24) { B.fx.ring(f.x, f.y - 100, '#ffdf40', 140); B.fx.flash(0.4, '#ffd27a'); } return false; }
    if (p < 40) { const k = (p - 32) / 8; o.y = lerp(GROUND - 280, GROUND, k * k); f.y = o.y - 60; f.vy = 0; f.ultPose = { f: 10, rot: 0.9 }; f.addAfter('#ffdf40'); return false; }
    if (p === 40) {
      o.y = GROUND; f.y = GROUND - 2; f.vy = 0;
      B.hit(f, o, { dmg: u.fin.dmg - 4, ult: true, fixed: true, knock: true, lift: -6, kb: 10, hs: 40, hitstop: 16, shake: 22, heavy: true, cx: o.x, cy: GROUND - 30, col: '#ffdf40', sfx: 'heavy' });
      SFX.boom(); B.fx.dust(o.x, GROUND, 30); B.fx.ring(o.x, GROUND - 10, '#ffdf40', 260); B.fx.flash(0.6, '#ffe2a0');
    }
    f.ultPose = { f: 14 };
    return p >= 64;
  },
  flurry(f, o, B, D, t, u) {
    if (t < 10) { f.ultPose = { f: 12 }; f.alpha = 1 - t / 10; B.fx.glitter(f.x, f.y - 90, 3); return false; }
    if (t === 10) {
      f.alpha = 1; D.pt = 0;
      if (o.inv > 0 || o.dead || ['ko', 'down', 'getup', 'victim'].includes(o.state)) { D.ph = 'whiff'; B.fx.callout(f, 'NO SHOW!', '#aaa'); return false; }
      f.x = clamp(o.x + o.face * 76, WALL_L, WALL_R); f.y = GROUND; f.face = o.x > f.x ? 1 : -1; B.fx.glitter(f.x, f.y - 90, 22); SFX.teleport();
      if (B.canBlock(o, f, {})) { B.hit(f, o, { dmg: u.total, ult: true, fixed: true, gd: 60, bs: 26, kb: 12, cx: o.x, cy: o.y - 100 }); D.ph = 'end'; return false; }
      o.setState('victim'); o.move = null; D.ph = 'lock'; D.n = 0; return false;
    }
    D.pt++;
    if (D.ph === 'lock') {
      f.ultPose = { f: D.pt % u.every < 4 ? 10 : 9 };
      if (D.pt % u.every === 0) {
        D.n++; const side = D.n % 2 ? 1 : -1;
        if (u.style === 'photo') { B.banner = { txt: ['CLICK!', 'SMILE!', 'SAY CHEESE!', 'ONE MORE!', 'FLASH!', 'PERFECT SHOT!'][(D.n - 1) % 6], col: '#fff6c0', t: 0, small: 1 }; B.fx.flash(0.5, '#ffffff'); }
        if (u.style === 'locations') B.banner = { txt: ['LIBRARY!', 'CAFETERIA!', 'PARKING LOT!', 'LAB 3!', 'MOSQUE STEPS!', 'FOOTBALL PITCH!', 'MAIN GATE!'][(D.n - 1) % 7], col: f.col, t: 0, small: 1 };
        if (u.style === 'illusion' || u.style === 'wind') f.addAfter(u.style === 'wind' ? '#5fffd8' : '#b65cff');
        B.fx.glitter(f.x, f.y - 90, 8); f.x = clamp(o.x + side * 76, WALL_L, WALL_R); f.face = o.x > f.x ? 1 : -1; B.fx.glitter(f.x, f.y - 90, 8);
        B.fx.flash(0.3, u.style === 'wind' ? '#fff6c0' : '#fff'); SFX.teleport();
        B.hit(f, o, { dmg: u.dmg, ult: true, fixed: true, lock: true, hitstop: 3, shake: 4, cx: o.x - f.face * 12, cy: o.y - rnd(90, 150), col: f.col, sfx: 'punch' });
      }
      if (D.n >= u.hits) { D.ph = 'fin'; D.pt = 0; if (u.style === 'wind') B.fx.callout(f, '*adjusts sunglasses*', '#5fffd8'); }
      return false;
    }
    if (D.ph === 'fin') {
      f.ultPose = { f: D.pt < 14 ? 13 : 14 };
      if (D.pt === 14) { B.fx.flare(o.x, o.y - 100, f.col, 300, 16); B.fx.ring(o.x, o.y - 100, f.col, 220); B.fx.flash(0.6, '#fff'); B.hit(f, o, { dmg: u.fin.dmg, ult: true, fixed: true, kb: 16, lift: -11, knock: true, hs: 40, hitstop: 14, shake: 16, heavy: true, cx: o.x, cy: o.y - 110, col: f.col, sfx: 'heavy' }); SFX.boom(); }
      return D.pt >= 46;
    }
    f.ultPose = { f: 11 }; return D.pt >= 26;
  },
  portal(f, o, B, D, t, u) {
    f.vx = 0; f.ultPose = { f: t < 20 ? 13 : 14 };
    if (t === 0) { D.tx = o.x; D.r = 0; D.ph = 'open'; SFX.portal(); B.fx.callout(o, 'RUN!', '#7dff5a'); }
    if (D.ph === 'open') {
      if (t < 14) D.tx = lerp(D.tx, o.x, 0.25);
      D.r = Math.min(105, D.r + 4);
      if (t % 3 === 0) B.fx.spark(D.tx + rnd(-D.r, D.r), GROUND - 5, f.col, 1, 3);
      if (t === 44) {
        if (Math.abs(o.x - D.tx) < D.r && o.inv <= 0 && !o.dead && !['ko', 'down', 'getup', 'victim'].includes(o.state) && o.y > GROUND - 150) {
          D.ph = 'cap'; D.ct = 0; o.setState('victim'); o.move = null; o.hidden = true; o.x = D.tx; o.y = GROUND; SFX.portal(); B.shake = 10; B.fx.ring(D.tx, GROUND - 40, f.col, 160);
        } else { D.ph = 'miss'; D.ct = 0; B.fx.callout(o, 'ESCAPED!', '#fff'); }
      }
      return false;
    }
    D.ct++;
    if (D.ph === 'cap') {
      if (D.ct % 10 === 0 && D.ct <= 40) { B.hit(f, o, { dmg: 5, ult: true, fixed: true, lock: true, hitstop: 2, shake: 6, cx: D.tx, cy: GROUND - 30, col: f.col, sfx: 'zap' }); B.fx.bolt(D.tx + rnd(-60, 60), GROUND - 140, D.tx, GROUND, f.col); }
      if (D.ct === 46) { D.sky = 1; o.hidden = false; o.y = GROUND - 340; B.fx.portal(o.x, o.y - 90); SFX.portal(); }
      if (D.ct > 46 && D.ct < 60) o.y = Math.min(GROUND - 40, o.y + (D.ct - 46) * 3);
      if (D.ct === 60) { D.sky = 0; B.hit(f, o, { dmg: 10, ult: true, fixed: true, knock: true, kb: 5, lift: 8, hs: 40, hitstop: 12, shake: 16, heavy: true, cx: o.x, cy: o.y - 90, col: f.col, sfx: 'heavy' }); B.fx.flare(o.x, o.y - 90, f.col, 260, 14); }
      return D.ct >= 84;
    }
    D.r = Math.max(0, D.r - 5); return D.ct >= 24;
  },
  beam(f, o, B, D, t, u) {
    f.vx = 0;
    if (t < u.charge) {
      f.ultPose = { f: t % 8 < 4 ? 12 : 13 };
      for (let i = 0; i < 2; i++) { const a = rnd(0, 6.28), r = rnd(60, 120), hx = f.x + f.face * 60, hy = f.y - 145; B.fx.add({ x: hx + Math.cos(a) * r, y: hy + Math.sin(a) * r, vx: -Math.cos(a) * r / 12, vy: -Math.sin(a) * r / 12, life: 12, s: 5, col: pick(['#ff7a1a', '#ffd23f']) }); }
      return false;
    }
    const end = u.charge + u.hits * u.every;
    if (t === u.charge) { SFX.beam(); B.shake = 10; D.on = true; D.n = 0; }
    if (t < end) {
      f.ultPose = { f: 14, dx: -3 + Math.random() * 2 }; B.shake = Math.max(B.shake, 4);
      D.rect = f.face > 0 ? { x: f.x + 50, y: f.y - 210, w: W - f.x, h: 120 } : { x: 0, y: f.y - 210, w: f.x - 50, h: 120 };
      if ((t - u.charge) % u.every === 0) {
        D.n++;
        if (overlap(D.rect, o.hurt()) && !o.dead) { const last = D.n === u.hits; B.hit(f, o, { dmg: u.dmg, ult: true, fixed: true, hs: last ? 40 : 18, kb: last ? 14 : 3, knock: last, lift: last ? -10 : 0, gd: 12, bs: 12, hitstop: 3, shake: 6, cx: o.x - f.face * 20, cy: o.y - 120, col: f.col, sfx: u.style === 'sonic' ? 'beam' : 'fire' }); }
      }
      return false;
    }
    D.on = false; f.ultPose = { f: 15 }; return t >= end + 18;
  },
  tornado(f, o, B, D, t, u) {
    f.vx = 0; f.ultPose = { f: t < 16 ? 12 + ((t >> 2) % 2) : 14 };
    if (t === 16) { B.proj({ owner: f, type: 'tornado', x: f.x + f.face * 90, y: GROUND - 110, vx: f.face * 5.5, w: 120, h: 220, dmg: u.dmg, hits: u.hits + 1, every: u.every, hs: 16, kb: 1, gd: 10, bs: 10, ult: true, fixed: true, pull: true, clash: false, life: 180, fin: { dmg: u.fin.dmg, lift: -14, knock: true, kb: 8, hs: 40 }, col: '#ffe7a0' }); SFX.whoosh(); SFX.special(); }
    return t >= 44;
  },
  mega(f, o, B, D, t, u) {
    f.vx = 0; f.ultPose = { f: t < 24 ? 12 + ((t >> 2) % 2) : 14 }; D.charge = t < 24 ? t : 0;
    if (t === 24) { B.proj({ look: u.look || 'ball', owner: f, type: 'mega', x: f.x + f.face * 80, y: GROUND - 72, vx: f.face * 9.5, w: 130, h: 130, dmg: u.dmg, hits: u.hits + 1, every: 6, hs: 14, kb: 2, gd: 12, bs: 10, ult: true, fixed: true, pull: true, clash: false, life: 170, fin: { dmg: u.fin.dmg, lift: -12, knock: true, kb: 16, hs: 40 }, col: '#ffcf3a' }); SFX.heavy(); SFX.boom(); B.shake = 12; }
    return t >= 50;
  },
  strikes(f, o, B, D, t, u) {
    f.vx = 0; const intro = u.intro === 'surrender' ? 42 : 18;
    if (t === 0) { D.tx = o.x; D.n = 0; D.drops = []; if (u.intro === 'surrender') B.fx.callout(f, 'I GIVE UP...', '#fff'); }
    if (t < intro) { f.ultPose = u.intro === 'surrender' ? { f: 11, rot: -0.12, sy: 0.95 } : { f: 12 + ((t >> 2) % 2) }; if (u.intro === 'surrender' && t === intro - 1) { B.fx.callout(f, 'JUST KIDDING!', f.col); B.fx.flash(0.5, '#fff'); } return false; }
    const k = t - intro, i = Math.floor(k / u.every), ph = k % u.every, hitPh = u.every - 2;
    f.ultPose = { f: 13 + (ph < 4 ? 1 : 0) };
    if (i < u.n) {
      if (ph === 0) { D.tx = o.state === 'victim' ? o.x : clamp(lerp(D.tx, o.x, 0.75), WALL_L, WALL_R); D.drops.push({ x: D.tx + rnd(-14, 14), t0: t, t1: t + hitPh, art: u.art, i, col: f.col }); }
      if (ph === hitPh) {
        const inZone = Math.abs(o.x - D.tx) < 70 && o.y > GROUND - 170 && o.inv <= 0 && !o.dead && !['ko', 'down', 'getup'].includes(o.state);
        B.fx.ring(D.tx, GROUND - 60, f.col, 90); B.shake = Math.max(B.shake, 5);
        if (o.state === 'victim' || inZone) {
          if (o.state !== 'victim' && B.canBlock(o, f, {})) { B.hit(f, o, { dmg: u.total, ult: true, fixed: true, gd: 60, bs: 26, kb: 12, cx: o.x, cy: o.y - 100 }); D.blocked = true; D.endT = t; return false; }
          if (o.state !== 'victim') { o.setState('victim'); o.move = null; }
          B.hit(f, o, { dmg: u.dmg, ult: true, fixed: true, lock: true, hitstop: 3, shake: 6, cx: o.x + rnd(-20, 20), cy: o.y - rnd(60, 170), col: f.col, sfx: 'heavy' }); D.n++;
        } else B.fx.callout(o, 'DODGED!', '#fff');
      }
      if (D.blocked) { f.ultPose = { f: 11 }; return t - D.endT > 24; }
      return false;
    }
    const fk = k - u.n * u.every;
    if (fk === 0) { D.drops.push({ x: o.x, t0: t, t1: t + 12, art: u.art, big: 1, col: f.col }); }
    if (fk === 12) {
      if (o.state === 'victim' || (Math.abs(o.x - D.tx) < 110 && o.inv <= 0 && !o.dead && !['ko', 'down', 'getup'].includes(o.state))) {
        B.hit(f, o, { dmg: u.fin, ult: true, fixed: true, kb: 14, lift: -12, knock: true, hs: 40, hitstop: 14, shake: 18, heavy: true, cx: o.x, cy: o.y - 110, col: f.col, sfx: 'heavy' });
      }
      B.fx.flare(o.x, o.y - 100, f.col, 320, 18); B.fx.ring(o.x, o.y - 100, '#fff', 260); SFX.boom(); B.fx.flash(0.5, '#fff');
    }
    return fk >= 44;
  },
  shock(f, o, B, D, t, u) {
    f.vx = 0; const charge = u.absorb ? 50 : 30;
    if (t === 0) { D.r = 0; D.hit = false; D.absorbed = 0; if (u.absorb) { D.absorbing = true; B.fx.callout(f, 'ABSORBING...', f.col); } }
    if (t < charge) { f.ultPose = { f: 12 + ((t >> 3) % 2) }; if (t % 3 === 0) B.fx.flare(f.x, f.y - 120, f.col, 60 + t * 3, 8); return false; }
    if (t === charge) { D.absorbing = false; SFX.quake(); B.shake = 18; B.fx.flash(0.6, '#fff4c8'); if (D.absorbed) B.fx.callout(f, 'RELEASING ' + D.absorbed + ' ABSORBED HITS!', f.col); }
    f.ultPose = { f: 14 };
    D.r += 20;
    if (!D.hit && Math.abs(o.x - f.x) <= D.r && o.state !== 'ko' && !o.dead) {
      D.hit = true;
      if (o.y < GROUND - 140) B.fx.callout(o, 'JUMPED IT!', '#fff');
      else B.hit(f, o, { dmg: u.dmg + Math.min(4, D.absorbed || 0) * 2, ult: true, fixed: true, kb: 16, lift: -10, knock: true, hs: 40, hitstop: 14, shake: 18, heavy: true, gd: 60, bs: 24, cx: o.x, cy: o.y - 100, col: f.col, sfx: 'heavy' });
    }
    if (D.r > 1300) { f.ultPose = { f: 0, prop: u.art === 'tea' ? 'tea' : null }; }
    return D.r > 1500;
  },
  quake(f, o, B, D, t, u) {
    if (t === 0) { f.vy = -14; f.y -= 1; f.vx = 0; D.slam = -1; }
    if (D.slam < 0) {
      f.ultPose = { f: 12, rot: -0.1 };
      if ((t > 6 && f.grounded) || t > 80) { D.slam = t; SFX.quake(); B.shake = 24; B.fx.dust(f.x, GROUND, 30); B.fx.ring(f.x, GROUND - 10, '#ffae2e', 300); }
      else return false;
    }
    const dt = t - D.slam; f.ultPose = { f: 10 }; f.vx = 0;
    const wi = [0, 22, 44].indexOf(dt);
    if (wi >= 0) {
      B.shake = Math.max(B.shake, 18); if (wi) SFX.quake(); D.wave = dt;
      for (let i = 0; i < 22; i++) B.fx.add({ x: rnd(0, W), y: B.cam.top + rnd(-30, 0), vy: rnd(2, 6), g: 0.4, col: pick(['#8a7a66', '#a89478', '#5d5144']), s: rint(5, 11), life: 60 });
      const can = o.state === 'victim' || (o.grounded && o.inv <= 0 && !o.dead && !['ko', 'down', 'getup'].includes(o.state));
      if (can) {
        if (wi < 2) { if (o.state !== 'victim') { o.setState('victim'); o.move = null; } B.hit(f, o, { dmg: u.dmg[wi], ult: true, fixed: true, lock: true, hitstop: 4, shake: 10, cx: o.x, cy: o.y - 40, col: '#ffae2e', sfx: 'heavy' }); }
        else { o.hidden = false; B.hit(f, o, { dmg: u.dmg[wi], ult: true, fixed: true, unblockable: true, knock: true, lift: -15, kb: 6, hs: 40, hitstop: 12, shake: 20, heavy: true, cx: o.x, cy: o.y - 40, col: '#ffae2e', sfx: 'heavy' }); }
      } else if (o.state !== 'ko') B.fx.callout(o, 'DODGED!', '#fff');
    }
    if (o.state === 'victim') o.y = GROUND - Math.abs(Math.sin(dt * 0.3)) * 18;
    return dt >= 70;
  }
};

/* ---------------- Drawing helpers ---------------- */
function drawBubble(ctx, x, y, s) {
  ctx.font = '22px VT323, monospace';
  const words = s.split(' '), lines = []; let cur = '';
  for (const w of words) { const t = cur ? cur + ' ' + w : w; if (ctx.measureText(t).width > 250 && cur) { lines.push(cur); cur = w; } else cur = t; }
  lines.push(cur);
  const wdt = Math.max(...lines.map(l => ctx.measureText(l).width)) + 24, h = lines.length * 20 + 14;
  const bx = clamp(x - wdt / 2, 10, W - wdt - 10), by = y - h;
  ctx.fillStyle = '#fff'; ctx.strokeStyle = '#000'; ctx.lineWidth = 4;
  ctx.beginPath(); ctx.rect(bx, by, wdt, h); ctx.fill(); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(x - 8, by + h - 2); ctx.lineTo(x + 8, by + h - 2); ctx.lineTo(x, by + h + 12); ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#fff'; ctx.fillRect(x - 6, by + h - 4, 12, 4);
  lines.forEach((l, i) => txt(ctx, l, bx + wdt / 2, by + 17 + i * 20, 22, '#111', 'center', 'vt', false));
}
function drawProj(ctx, p, B) {
  ctx.save(); ctx.translate(p.x, p.y);
  switch (p.type) {
    case 'fx': drawFxProj(ctx, p, B); break;
    case 'fireball': case 'bolt': {
      const r = p.type === 'bolt' ? 12 : 22;
      ctx.globalAlpha = 0.4; ctx.fillStyle = p.col; ctx.beginPath(); ctx.arc(0, 0, r * 1.6 + Math.sin(p.t) * 3, 0, 6.29); ctx.fill();
      ctx.globalAlpha = 1; ctx.fillStyle = p.type === 'bolt' ? '#d6ffb0' : '#ffd23f'; ctx.beginPath(); ctx.arc(0, 0, r, 0, 6.29); ctx.fill();
      ctx.fillStyle = '#fff'; ctx.fillRect(-r / 2, -r / 2, r, r); break;
    }
    case 'paper': {
      ctx.rotate(p.rot * 0.5); ctx.fillStyle = '#f4efe6'; ctx.fillRect(-18, -22, 36, 44); ctx.strokeStyle = '#000'; ctx.lineWidth = 3; ctx.strokeRect(-18, -22, 36, 44);
      ctx.fillStyle = '#9ab'; for (let i = 0; i < 4; i++) ctx.fillRect(-12, -14 + i * 7, 24, 2);
      txt(ctx, p.grade, 2, 4, p.grade === 'A+' ? 14 : 18, p.col === '#ffffff' ? '#2d6cdf' : p.col, 'center'); break;
    }
    case 'book': {
      ctx.rotate(p.rot); ctx.fillStyle = '#2d6cdf'; ctx.fillRect(-24, -18, 48, 36); ctx.fillStyle = '#f5f0dc'; ctx.fillRect(18, -16, 6, 32); ctx.fillStyle = '#ffcf3a'; ctx.fillRect(-18, -6, 30, 6);
      ctx.strokeStyle = '#000'; ctx.lineWidth = 3; ctx.strokeRect(-24, -18, 48, 36); break;
    }
    case 'flask': {
      ctx.rotate(p.rot * 0.6); ctx.fillStyle = '#7dff5a'; ctx.beginPath(); ctx.moveTo(-6, -16); ctx.lineTo(6, -16); ctx.lineTo(6, -4); ctx.lineTo(14, 14); ctx.lineTo(-14, 14); ctx.lineTo(-6, -4); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = '#fff'; ctx.lineWidth = 3; ctx.stroke(); ctx.fillStyle = '#c33'; ctx.fillRect(-7, -20, 14, 5); break;
    }
    case 'ball': case 'mega': {
      const r = p.w / 2;
      if (p.look === 'sphere') { ctx.globalCompositeOperation = 'lighter'; const g = ctx.createRadialGradient(0, 0, 0, 0, 0, r * 1.5); g.addColorStop(0, '#fff'); g.addColorStop(0.4, p.col || '#9b6bff'); g.addColorStop(1, 'rgba(0,0,0,0)'); ctx.fillStyle = g; ctx.fillRect(-r * 1.5, -r * 1.5, r * 3, r * 3); ctx.rotate(p.t * 0.1); glowText(ctx, '∫', 0, 0, 40, '#fff'); glowText(ctx, '∞', r * 0.6, r * 0.4, 18, '#5fffd8'); break; }
      if (p.look === 'car') { ctx.globalCompositeOperation = 'lighter'; ctx.scale(Math.sign(p.vx) || 1, 1); ctx.strokeStyle = p.col || '#ffcf3a'; ctx.lineWidth = 5; ctx.globalAlpha = 0.9; ctx.beginPath(); ctx.moveTo(-90, 30); ctx.lineTo(-90, 5); ctx.lineTo(-50, 0); ctx.lineTo(-25, -30); ctx.lineTo(35, -30); ctx.lineTo(60, 0); ctx.lineTo(90, 8); ctx.lineTo(90, 30); ctx.closePath(); ctx.stroke(); ctx.globalAlpha = 0.25; ctx.fillStyle = p.col || '#ffcf3a'; ctx.fill(); ctx.globalAlpha = 1; for (const wx of [-55, 55]) { ctx.beginPath(); ctx.arc(wx, 32, 16, 0, 6.29); ctx.stroke(); } ctx.fillStyle = '#fff'; ctx.fillRect(84, 6, 8, 8); for (let i = 0; i < 4; i++) { ctx.globalAlpha = 0.5; ctx.fillRect(-150 - i * 30, -20 + i * 14, 50, 3); } break; } ctx.globalAlpha = 0.45; ctx.fillStyle = '#ff7a1a'; ctx.beginPath(); ctx.arc(-Math.sign(p.vx) * r * 0.3, 0, r * 1.35, 0, 6.29); ctx.fill(); ctx.globalAlpha = 1;
      ctx.rotate(p.rot); ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(0, 0, r, 0, 6.29); ctx.fill(); ctx.fillStyle = '#111';
      for (let i = 0; i < 5; i++) { const a = i * 1.2566; ctx.beginPath(); ctx.arc(Math.cos(a) * r * 0.62, Math.sin(a) * r * 0.62, r * 0.2, 0, 6.29); ctx.fill(); }
      ctx.beginPath(); ctx.arc(0, 0, r * 0.25, 0, 6.29); ctx.fill(); ctx.strokeStyle = '#000'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(0, 0, r, 0, 6.29); ctx.stroke(); break;
    }
    case 'bullet': {
      ctx.globalCompositeOperation = 'lighter'; const a = Math.atan2(p.vy, p.vx); ctx.rotate(a);
      ctx.fillStyle = p.col; ctx.globalAlpha = 0.5; ctx.fillRect(-26, -4, 34, 8); ctx.globalAlpha = 1; ctx.fillStyle = '#fff'; ctx.fillRect(-8, -2, 14, 4); break;
    }
    case 'laser': {
      ctx.globalCompositeOperation = 'lighter'; const j = Math.sin(p.t * 0.9) * 3;
      ctx.globalAlpha = 0.45; ctx.fillStyle = p.col; ctx.beginPath(); ctx.ellipse(0, 0, 52, 20 + j, 0, 0, 6.29); ctx.fill();
      ctx.globalAlpha = 1; ctx.fillStyle = '#ff9ff0'; ctx.beginPath(); ctx.ellipse(0, 0, 36, 10, 0, 0, 6.29); ctx.fill(); ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.ellipse(0, 0, 24, 4, 0, 0, 6.29); ctx.fill(); break;
    }
    case 'gbomb': {
      ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = 0.4; ctx.fillStyle = '#ff6ad5'; ctx.beginPath(); ctx.arc(0, 0, 24 + Math.sin(p.t) * 3, 0, 6.29); ctx.fill();
      ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1; ctx.fillStyle = '#ffcf3a'; ctx.beginPath(); ctx.arc(0, 0, 13, 0, 6.29); ctx.fill(); ctx.fillStyle = '#ff6ad5'; ctx.fillRect(-4, -18, 8, 8); ctx.fillStyle = '#fff'; ctx.fillRect(-6, -6, 5, 5); break;
    }
    case 'grenade': {
      ctx.rotate(p.rot); ctx.fillStyle = '#3d2b5a'; ctx.beginPath(); ctx.ellipse(0, 0, 12, 15, 0, 0, 6.29); ctx.fill(); ctx.strokeStyle = '#b77dff'; ctx.lineWidth = 3; ctx.stroke();
      ctx.fillStyle = '#7dff5a'; ctx.fillRect(-3, -4, 6, 8); ctx.fillStyle = '#999'; ctx.fillRect(-5, -20, 10, 6); break;
    }
    case 'drop': { ctx.fillStyle = '#9dff3b'; ctx.beginPath(); ctx.moveTo(0, -14); ctx.quadraticCurveTo(10, 4, 0, 10); ctx.quadraticCurveTo(-10, 4, 0, -14); ctx.fill(); ctx.fillStyle = '#eaffd0'; ctx.fillRect(-3, -2, 3, 5); break; }
    case 'pencil': {
      ctx.rotate(Math.atan2(p.vy, p.vx)); ctx.fillStyle = '#ffcf3a'; ctx.fillRect(-18, -5, 28, 10); ctx.fillStyle = '#ff9ad5'; ctx.fillRect(-24, -5, 6, 10);
      ctx.fillStyle = '#e8c39a'; ctx.beginPath(); ctx.moveTo(10, -5); ctx.lineTo(20, 0); ctx.lineTo(10, 5); ctx.fill(); ctx.fillStyle = '#222'; ctx.fillRect(17, -1, 3, 2); break;
    }
    case 'wave': {
      ctx.fillStyle = '#ffae2e';
      for (let i = 0; i < 6; i++) { const h = 20 + ((i * 37 + p.t * 5) % 40); ctx.fillStyle = i % 2 ? '#ffae2e' : '#c9792a'; ctx.fillRect(-30 + i * 10, 30 - h, 10, h); }
      ctx.globalAlpha = 0.5; ctx.fillStyle = '#fff3c0'; ctx.fillRect(-32, 24, 64, 6); break;
    }
    case 'tornado': {
      for (let i = 0; i < 9; i++) {
        const y = 100 - i * 25, rw = 18 + i * 7, off = Math.sin(p.t * 0.3 + i) * 10;
        ctx.globalAlpha = 0.55; ctx.strokeStyle = i % 2 ? '#fff' : '#ffe7a0'; ctx.lineWidth = 6; ctx.beginPath(); ctx.ellipse(off, y, rw, 8, 0, 0, 6.29); ctx.stroke();
        ctx.globalAlpha = 1; const a = p.t * 0.4 + i * 1.7; ctx.fillStyle = '#f4efe6'; ctx.fillRect(off + Math.cos(a) * rw - 7, y + Math.sin(a) * 6 - 9, 14, 18); ctx.fillStyle = '#9ab'; ctx.fillRect(off + Math.cos(a) * rw - 4, y + Math.sin(a) * 6 - 4, 8, 2);
      }
      break;
    }
  }
  ctx.restore(); ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
}
function drawReflections(ctx, B, a) {
  const rc = REFL.c || (REFL.c = mkCanvas(W, 170)), r = rc.getContext('2d');
  r.setTransform(1, 0, 0, 1, 0, 0); r.clearRect(0, 0, W, 170); r.globalCompositeOperation = 'source-over';
  r.setTransform(1, 0, 0, -1, 0, GROUND);
  for (const f of B.P) f.drawBody(r, B, { refl: 1 });
  r.setTransform(1, 0, 0, 1, 0, 0); r.globalCompositeOperation = 'destination-in';
  const g = r.createLinearGradient(0, 0, 0, 170); g.addColorStop(0, 'rgba(0,0,0,1)'); g.addColorStop(1, 'rgba(0,0,0,0)'); r.fillStyle = g; r.fillRect(0, 0, W, 170);
  ctx.save(); ctx.globalAlpha = a; ctx.drawImage(rc, 0, GROUND); ctx.restore();
}
const REFL = {};
let VIGN = null;
function getVignette() {
  if (VIGN) return VIGN; VIGN = mkCanvas(W, H); const x = VIGN.getContext('2d');
  const g = x.createRadialGradient(W / 2, H / 2, H * 0.45, W / 2, H / 2, H * 0.95); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,0.42)'); x.fillStyle = g; x.fillRect(0, 0, W, H); return VIGN;
}
function drawWell(ctx, e, B) {
  const a = Math.min(1, e.life / 20);
  ctx.save(); ctx.translate(e.x, GROUND - 10); ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 4; i++) { ctx.globalAlpha = a * (0.7 - i * 0.14); ctx.strokeStyle = i % 2 ? '#7dff5a' : '#b77dff'; ctx.lineWidth = 5; ctx.beginPath(); ctx.ellipse(0, 0, 40 + i * 28 + Math.sin(B.frameT * 0.2 + i) * 6, (40 + i * 28) * 0.22, B.frameT * 0.02 * (i % 2 ? 1 : -1), 0, 6.29); ctx.stroke(); }
  ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 0.6 * a; ctx.fillStyle = '#12001f'; ctx.beginPath(); ctx.ellipse(0, 0, 34, 8, 0, 0, 6.29); ctx.fill();
  ctx.restore();
}
function drawRainCloud(ctx, e) {
  const a = Math.min(1, e.life / 15, e.t / 10);
  ctx.save(); ctx.globalAlpha = a * 0.85; ctx.fillStyle = '#2e4a22';
  for (let i = 0; i < 6; i++) { ctx.beginPath(); ctx.ellipse(e.x - 140 + i * 56, 70 + Math.sin(e.t * 0.1 + i) * 4, 48, 26, 0, 0, 6.29); ctx.fill(); }
  ctx.fillStyle = '#9dff3b'; ctx.globalAlpha = a * 0.5; for (let i = 0; i < 6; i++) ctx.fillRect(e.x - 150 + i * 60, 86, 30, 4);
  ctx.restore();
}
function drawDrone(ctx, e) {
  ctx.save(); ctx.translate(e.x, e.y);
  ctx.fillStyle = '#444b55'; ctx.fillRect(-26, -14, 52, 30); ctx.fillStyle = '#9fd18a'; ctx.fillRect(-20, -9, 40, 12);
  txt(ctx, ['3.14', '1337', '9.81', 'E=MC'][Math.floor(e.t / 20) % 4], 0, -3, 8, '#173', 'center', 'px', false);
  ctx.fillStyle = '#222'; for (let i = 0; i < 3; i++) for (let j = 0; j < 4; j++) ctx.fillRect(-18 + j * 10, 6 + i * 3, 7, 2);
  ctx.strokeStyle = '#7dff5a'; ctx.lineWidth = 3; const s = (e.t % 4) * 6; ctx.beginPath(); ctx.moveTo(-34 - s / 2, -20); ctx.lineTo(-10 + s / 2, -20); ctx.moveTo(10 - s / 2, -20); ctx.lineTo(34 + s / 2, -20); ctx.stroke();
  ctx.globalAlpha = 0.3; ctx.fillStyle = '#7dff5a'; ctx.beginPath(); ctx.arc(0, 0, 40 + Math.sin(e.t * 0.2) * 4, 0, 6.29); ctx.fill();
  ctx.restore(); ctx.globalAlpha = 1;
}
function drawFire(ctx, e, B) {
  const a = Math.min(1, e.life / 20);
  ctx.globalAlpha = 0.5 * a; ctx.fillStyle = '#ff7a1a'; ctx.beginPath(); ctx.ellipse(e.x, GROUND - 2, e.w / 2, 12, 0, 0, 6.29); ctx.fill();
  ctx.globalAlpha = a; for (let i = 0; i < 8; i++) { const x = e.x - e.w / 2 + i * e.w / 8 + 6, h = 14 + Math.abs(Math.sin(B.frameT * 0.3 + i)) * 26; ctx.fillStyle = i % 2 ? '#ffd23f' : '#ff3b1a'; ctx.fillRect(x, GROUND - h, 10, h); }
  ctx.globalAlpha = 1;
}
/* Debug Lock grid on a rooted fighter / Knight's Insight shield on Obaid */
function drawStatusFX(ctx, f, B) {
  if (f.hidden || f.state === 'ko') return;
  if (f.buff.root > 0) {
    const a = Math.min(1, f.buff.root / 10), x = f.x, T = B.frameT;
    ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = 0.85 * a; ctx.strokeStyle = '#f2c14e'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.ellipse(x, GROUND - 2, 64, 12, 0, 0, 6.29); ctx.stroke();
    for (let i = -3; i <= 3; i++) { const gx = x + i * 18; ctx.globalAlpha = (0.55 - Math.abs(i) * 0.06) * a; ctx.beginPath(); ctx.moveTo(gx, GROUND - 2); ctx.lineTo(gx, GROUND - 120 - ((T + i * 5) % 14)); ctx.stroke(); }
    for (let j = 1; j < 5; j++) { ctx.globalAlpha = 0.4 * a; ctx.beginPath(); ctx.moveTo(x - 60, GROUND - j * 26); ctx.lineTo(x + 60, GROUND - j * 26); ctx.stroke(); }
    ctx.restore();
  }
  if (f.buff.seal > 0) {      // PROFESSOR'S APPROVAL: golden academic seal orbiting her (fades out in the last 0.3s)
    const a = Math.min(1, f.buff.seal / 18), T = B.frameT, r = 78;
    ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = 0.45 * a; ctx.strokeStyle = '#f2c14e'; ctx.lineWidth = 3; ctx.beginPath(); ctx.ellipse(f.x, GROUND - 4, r, 14, 0, 0, 6.29); ctx.stroke(); ctx.restore();
    for (let i = 0; i < 3; i++) { const an = T * 0.04 + i * 2.09; PX.draw(ctx, PX.seal(), f.x + Math.cos(an) * r, f.y - 110 + Math.sin(an) * 22 * 0 - 60 + Math.sin(an) * 70, 0.9, false, a * (0.55 + 0.4 * Math.sin(an))); }
    if (T % 7 === 0) B.fx.add({ x: f.x + rnd(-40, 40), y: f.y - rnd(20, 200), vy: -0.8, life: 18, s: 3, col: '#ffe9a0' });
  }
  if (f.buff.drive > 0) {      // RENEWABLE OVERDRIVE: sun halo + wind streaks
    const a = Math.min(1, f.buff.drive / 18), T = B.frameT;
    ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = 0.35 * a; const g = ctx.createRadialGradient(f.x, f.y - 110, 20, f.x, f.y - 110, 130); g.addColorStop(0, '#ffe36a'); g.addColorStop(1, 'rgba(255,120,20,0)'); ctx.fillStyle = g; ctx.fillRect(f.x - 130, f.y - 240, 260, 260);
    ctx.globalAlpha = 0.6 * a; ctx.strokeStyle = '#ffd04a'; ctx.lineWidth = 3; for (let i = 0; i < 4; i++) { const y = f.y - 40 - i * 46, x = f.x - f.face * (30 + ((T * 5 + i * 31) % 70)); ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - f.face * 34, y); ctx.stroke(); }
    ctx.restore(); if (T % 5 === 0) B.fx.add({ x: f.x + rnd(-36, 36), y: f.y - rnd(0, 40), vx: -f.face * 0.6, vy: -rnd(1.5, 3), life: 20, s: 4, col: pick(['#ffbf2e', '#ff8a2a', '#fff0a0']) });
  }
  if (f.buff.gshield > 0) {      // timed frontal shield: holographic plane (Rand) / floating pages (Mawadda) / focus seal (Dima)
    const V = f.bv.gshieldV || {}, a = Math.min(1, f.buff.gshield / 8), T = B.frameT, x = f.x + f.face * 66, y = f.y - 112;
    if (V.kind === 'holo') { ctx.save(); ctx.globalAlpha = 0.9 * a; PX.draw(ctx, PX.planes(Math.floor(T / 4) % 2), x, y, 2.7, f.face < 0); ctx.restore(); }
    else if (V.kind === 'pages') { for (let i = 0; i < 6; i++) { const an = T * 0.06 + i * 1.047, px = x + Math.cos(an) * 30, py = y + Math.sin(an) * 78; ctx.save(); ctx.translate(px, py); ctx.rotate(an * 0.5); ctx.globalAlpha = a; ctx.fillStyle = '#f1e4c4'; ctx.fillRect(-14, -10, 28, 20); ctx.fillStyle = '#6e2a86'; ctx.fillRect(-14, -10, 3, 20); ctx.fillStyle = '#f2c14e'; ctx.fillRect(-8, -5, 18, 2); ctx.fillRect(-8, 0, 14, 2); ctx.fillRect(-8, 5, 16, 2); ctx.restore(); } ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = 0.3 * a; ctx.strokeStyle = '#f2c14e'; ctx.lineWidth = 3; ctx.beginPath(); ctx.ellipse(x, y, 34, 82, 0, 0, 6.29); ctx.stroke(); ctx.restore(); }
    else { ctx.save(); ctx.globalAlpha = a; ctx.translate(x, y); for (const [r, c, w] of [[56, '#6e1226', 6], [48, '#e8456b', 3], [40, '#aab4c2', 3]]) { ctx.strokeStyle = c; ctx.lineWidth = w; ctx.beginPath(); for (let i = 0; i < 6; i++) { const an = i * 1.047 + T * 0.02; ctx[i ? 'lineTo' : 'moveTo'](Math.cos(an) * r, Math.sin(an) * r * 1.3); } ctx.closePath(); ctx.stroke(); } ctx.fillStyle = '#e6edf5'; ctx.fillRect(-14, -3, 10, 6); ctx.fillRect(-8, 3, 22, 6); ctx.fillRect(4, -9, 10, 6); ctx.restore(); }
  }
  if (f.buff.mark > 0) {         // SENSOR LOCK reticle on the marked fighter
    const T = B.frameT, a = Math.min(1, f.buff.mark / 10), x = f.x, y = f.y - 118;
    ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = a; ctx.strokeStyle = '#2fd8ff'; ctx.lineWidth = 3; ctx.translate(x, y); ctx.rotate(T * 0.04); for (let i = 0; i < 4; i++) { ctx.rotate(1.5708); ctx.beginPath(); ctx.moveTo(44, -10); ctx.lineTo(44, -26); ctx.lineTo(28, -26); ctx.stroke(); } ctx.rotate(-T * 0.04); ctx.strokeStyle = '#8a5cff'; ctx.beginPath(); ctx.arc(0, 0, 18, 0, 6.29); ctx.stroke(); ctx.fillStyle = '#ffffff'; ctx.fillRect(-2, -2, 4, 4); ctx.restore();
  }
  if (f.buff.focus > 0) {      // TOP STUDENT FOCUS: violet illumination, thin cyan lines, silver geometric particles
    const a = Math.min(1, f.buff.focus / 18), T = B.frameT;
    ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = 0.3 * a; const g = ctx.createRadialGradient(f.x, f.y - 100, 15, f.x, f.y - 100, 125); g.addColorStop(0, '#8f7bff'); g.addColorStop(1, 'rgba(0,0,0,0)'); ctx.fillStyle = g; ctx.fillRect(f.x - 125, f.y - 230, 250, 250);
    ctx.globalAlpha = 0.8 * a; ctx.fillStyle = '#38d8ff'; for (let i = 0; i < 4; i++) { const x = f.x + (i - 1.5) * 26, h = 40 + ((T * 3 + i * 41) % 90); ctx.fillRect(Math.round(x / 2) * 2, Math.round((f.y - 8 - h) / 2) * 2, 2, h); }
    ctx.fillStyle = '#c9d4e6'; for (let i = 0; i < 5; i++) { const an = T * 0.05 + i * 1.256; ctx.fillRect(Math.round((f.x + Math.cos(an) * 62) / 4) * 4, Math.round((f.y - 110 + Math.sin(an) * 84) / 4) * 4, 4, 4); }
    ctx.restore();
  }
  if (f.buff.conf > 0 || f.buff.fury > 0) {   // CONFIDENCE MODE (violet/silver) / SILENT FURY (crimson/steel)
    const fur = f.buff.fury > 0, a = Math.min(1, (fur ? f.buff.fury : f.buff.conf) / 18), T = B.frameT, c1 = fur ? '#e8456b' : '#b79cff', c2 = fur ? '#aab4c2' : '#c9d4e6';
    ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = 0.3 * a; const g = ctx.createRadialGradient(f.x, f.y - 100, 15, f.x, f.y - 100, 120); g.addColorStop(0, c1); g.addColorStop(1, 'rgba(0,0,0,0)'); ctx.fillStyle = g; ctx.fillRect(f.x - 120, f.y - 230, 240, 250);
    ctx.globalAlpha = 0.7 * a; ctx.fillStyle = c2; for (let i = 0; i < 5; i++) { const y = f.y - 20 - i * 40 - ((T * 3 + i * 23) % 20), x = f.x - f.face * (24 + ((T * 4 + i * 37) % 50)); ctx.fillRect(x - f.face * 26, y, 26, 3); }
    ctx.restore(); if (T % 6 === 0) B.fx.add({ x: f.x + rnd(-30, 30), y: f.y - rnd(0, 180), vy: -1.4, life: 18, s: 3, col: c1 });
  }
  if (f.buff.kshield > 0) {
    const el = (f.bv.kshield || 45) - f.buff.kshield, perfect = el <= 12, a = Math.min(1, f.buff.kshield / 8, el / 4 + 0.2);
    ctx.save(); ctx.globalCompositeOperation = 'lighter'; const x = f.x + f.face * 62, y = f.y - 110;
    ctx.globalAlpha = a * (perfect ? 0.95 : 0.55); ctx.strokeStyle = perfect ? '#ffffff' : '#cfd8e6'; ctx.lineWidth = perfect ? 7 : 4;
    ctx.beginPath(); ctx.ellipse(x, y, 34, 112, 0, f.face > 0 ? -1.25 : Math.PI - 1.25, f.face > 0 ? 1.25 : Math.PI + 1.25); ctx.stroke();
    ctx.globalAlpha = a * 0.22; ctx.fillStyle = '#cfd8e6'; ctx.beginPath(); ctx.ellipse(x, y, 34, 112, 0, f.face > 0 ? -1.25 : Math.PI - 1.25, f.face > 0 ? 1.25 : Math.PI + 1.25); ctx.fill();
    const img = A.logo && A.logo.obaid; if (img) { ctx.globalCompositeOperation = 'source-over'; ctx.imageSmoothingEnabled = false; ctx.globalAlpha = a * 0.8; ctx.drawImage(img, x - 14 + f.face * 12, y - 16, 28, 32); }
    ctx.restore();
  }
}
function drawUltFX(ctx, f, B, front) {
  const D = f.ultD, u = f.def.ult; if (!D) return;
  if (front && u.type === 'strikes') drawStrikeDrops(ctx, f, B);
  if (front && u.type === 'shock') drawShock(ctx, f, B);
  if (!front && u.type === 'release' && u.dim) {        // the arena dims while the ultimate gathers, then lifts at the release
    const k = D.k, a = (k <= 0 ? 0 : k < 1 ? k : k < 2 ? 1 : Math.max(0, 1 - (D.t - u.stages[2]) / (u.stages[3] - u.stages[2]))) * u.dim; if (a > 0.01) { ctx.save(); ctx.globalAlpha = a; ctx.fillStyle = '#05030d'; ctx.fillRect(-80, -80, 1440, 880); ctx.restore(); }
  }
  if (!front && u.type === 'release' && u.stage && D.k > 0) {      // the set piece rises in front of her (rises from the ground, then fades at the release); art pieces orbit her
    const rise = Math.min(1, D.k / 1.6), fade = D.t > u.stages[2] ? Math.max(0, 1 - (D.t - u.stages[2]) / 26) : 1, c = PX[u.stage](), S = 3.1, w = c.width * S, h = c.height * S, x = f.x + f.face * 250, y = GROUND + 6;
    ctx.save(); ctx.globalAlpha = fade; ctx.globalCompositeOperation = 'lighter'; const g = ctx.createRadialGradient(x, y - h / 2, 10, x, y - h / 2, h * 0.9); g.addColorStop(0, u.glow || 'rgba(183,156,255,0.55)'); g.addColorStop(1, 'rgba(20,10,60,0)'); ctx.fillStyle = g; ctx.fillRect(x - h, y - h * 1.5, h * 2, h * 2); ctx.restore();
    ctx.save(); ctx.globalAlpha = fade; ctx.beginPath(); ctx.rect(x - w / 2 - 20, y - h * rise, w + 40, h * rise + 4); ctx.clip(); ctx.imageSmoothingEnabled = false; ctx.drawImage(c, x - w / 2, y - h, w, h); ctx.restore();
    const orb = u.orbit || 'blueprint';
    for (let i = 0; i < 4; i++) { const an = D.t * 0.05 + i * 1.57, sp = PX[orb](orb === 'blueprint' ? i : undefined); PX.draw(ctx, sp, f.x + Math.cos(an) * 120, f.y - 130 + Math.sin(an) * 40, orb === 'blueprint' ? 1.5 : 1.8, false, Math.min(1, D.k) * fade * 0.85); }
  }
  if (!front && u.type === 'release' && u.look === 'verdict' && D.k > 0) {      // PHASE 1-4: silence (silver particles) -> concentration (frequency bars behind her, rings compress) -> release
    const k = Math.min(1, D.k / 1.6), T = D.t, cx = f.x + f.face * 40, cy = f.y - 120, fade = T > u.stages[2] ? Math.max(0, 1 - (T - u.stages[2]) / 24) : 1;
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = 0.7 * fade; ctx.fillStyle = '#c9d4e6'; for (let i = 0; i < 26; i++) { const x = ((i * 97 + T * (0.4 + (i % 3) * 0.2)) % 1280), y = 80 + ((i * 61 + T * 0.6) % 560); ctx.fillRect(Math.round(x / 4) * 4, Math.round(y / 4) * 4, 4, 4); }
    ctx.globalAlpha = 0.8 * k * fade; for (let i = 0; i < 15; i++) { const x = f.x - f.face * (40 + i * 11), h = 14 + Math.abs(Math.sin(T * 0.18 + i * 0.7)) * 90 * k * (1 - i / 22); ctx.fillStyle = i % 3 ? '#38d8ff' : '#8f7bff'; ctx.fillRect(Math.round(x / 4) * 4, Math.round((f.y - 110 - h / 2) / 4) * 4, 6, Math.round(h / 4) * 4); }
    const R = 150 - 120 * Math.min(1, D.k / 1.8); ctx.globalAlpha = 0.9 * fade; for (let i = 0; i < 3; i++) PX.arc(ctx, cx, cy, R + i * 26, 0, 6.28, ['#e6dcff', '#38d8ff', '#7a58e6'][i], 4, 3 + i);
    ctx.restore();
  }
  if (!front && u.type === 'release' && u.look === 'phoenix' && D.k > 0 && D.t < u.stages[2] + 6) {   // solar flames gather; the phoenix forms above her before it is released
    const k = Math.min(1, D.k / 1.8), h = spawnAt(f, 0, -110), T = D.t;
    for (let i = 0; i < 3; i++) { const an = T * 0.09 + i * 2.09, r = 70 - 24 * k; ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = 0.5 * k; ctx.fillStyle = '#ffbf2e'; ctx.fillRect(h.x + Math.cos(an) * r - 5, h.y + Math.sin(an) * 40 - 5 + 30, 10, 10); ctx.restore(); }
    if (D.k > 0.9) PX.draw(ctx, PX.phoenix(Math.floor(T / 3) % 3), f.x - f.face * 20, f.y - 215, 2.2 * Math.min(1, (D.k - 0.9) / 0.9), f.face < 0, 0.4 + 0.5 * Math.min(1, D.k - 0.9));
  }
  if (!front && u.type === 'release' && D.k > 0 && D.k < 2) {      // charge orb while the ultimate is being prepared (no strobing: smooth growth only)
    const h = spawnAt(f, 62, -118), k = Math.min(1.6, D.k), r = 14 + k * 30;
    ctx.save(); ctx.globalCompositeOperation = 'lighter'; const g = ctx.createRadialGradient(h.x, h.y, 0, h.x, h.y, r * 1.6); g.addColorStop(0, '#ffffff'); g.addColorStop(0.4, f.col); g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.globalAlpha = 0.55; ctx.fillStyle = g; ctx.fillRect(h.x - r * 1.6, h.y - r * 1.6, r * 3.2, r * 3.2);
    if (u.look === 'knightwave' && A.logo && A.logo.obaid) { ctx.globalCompositeOperation = 'source-over'; ctx.imageSmoothingEnabled = false; ctx.globalAlpha = Math.min(1, D.k) * 0.9; const S = 28 + k * 26; ctx.drawImage(A.logo.obaid, h.x - S * 0.45, h.y - S / 2, S * 0.9, S); }
    ctx.restore();
  }
  if (!front) {
    if (u.type === 'portal' && D.r > 0) {
      ctx.save(); ctx.translate(D.tx, GROUND - 4);
      for (let i = 0; i < 4; i++) { ctx.globalAlpha = 0.85 - i * 0.18; ctx.strokeStyle = i % 2 ? '#ffffff' : f.col; ctx.lineWidth = 6; ctx.beginPath(); ctx.ellipse(0, 0, D.r - i * 18 + Math.sin(B.frameT * 0.3 + i) * 4, (D.r - i * 18) * 0.22, 0, 0, 6.29); ctx.stroke(); }
      ctx.globalAlpha = 0.5; ctx.fillStyle = '#061020'; ctx.beginPath(); ctx.ellipse(0, 0, D.r * 0.7, D.r * 0.15, 0, 0, 6.29); ctx.fill();
      // style: rising cage of blueprints / code / pages around the target zone
      ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = 0.7; ctx.strokeStyle = f.col; ctx.fillStyle = f.col; ctx.lineWidth = 2;
      const hgt = Math.min(260, D.r * 2.4), T = B.frameT;
      if (u.style === 'blueprint') { for (let i = -2; i <= 2; i++) { ctx.beginPath(); ctx.moveTo(i * D.r / 2.2, 0); ctx.lineTo(i * D.r / 2.2, -hgt); ctx.stroke(); } for (let j = 1; j < 6; j++) { ctx.beginPath(); ctx.moveTo(-D.r, -j * hgt / 5); ctx.lineTo(D.r, -j * hgt / 5); ctx.stroke(); } if (D.ph === 'cap') { ctx.strokeRect(-60, -hgt - 120, 120, 120); ctx.beginPath(); ctx.moveTo(-70, -hgt - 120); ctx.lineTo(0, -hgt - 170); ctx.lineTo(70, -hgt - 120); ctx.stroke(); } }
      else if (u.style === 'code') { ctx.font = '14px "Press Start 2P", monospace'; ctx.textAlign = 'center'; for (let i = -3; i <= 3; i++) for (let j = 0; j < 8; j++) ctx.fillText(((i * 7 + j + (T >> 2)) % 3) ? '1' : '0', i * D.r / 3, -((j * 34 + T * 3) % hgt)); }
      else if (u.style === 'pages') { for (let i = 0; i < 10; i++) { const a = T * 0.08 + i * 0.63; ctx.save(); ctx.translate(Math.cos(a) * D.r, -60 - Math.sin(a * 1.3) * 60 - (i % 3) * 50); ctx.rotate(a); ctx.strokeRect(-12, -16, 24, 32); ctx.restore(); } }
      ctx.restore(); ctx.globalAlpha = 1;
    }
    if (u.type === 'quake' && D.slam >= 0) {
      const dt = D.t - D.slam; ctx.strokeStyle = 'rgba(40,20,0,0.8)'; ctx.lineWidth = 4;
      for (let k = 0; k < 6; k++) { ctx.beginPath(); let x = f.x, y = GROUND; ctx.moveTo(x, y); const dir = k % 2 ? 1 : -1; for (let i = 0; i < 12 && i < dt; i++) { x += dir * 45; y = GROUND + ((k * 7 + i * 13) % 9) - 4; ctx.lineTo(x, y); } ctx.stroke(); }
    }
    return;
  }
  if (u.type === 'beam' && u.style === 'volt' && D.t < u.charge + 4) {      // Sara: battery fills to 100% above her head
    const k = Math.min(1, D.t / u.charge), x = f.x - 34, y = f.y - 330; ctx.save(); ctx.strokeStyle = '#5dff9a'; ctx.lineWidth = 5; ctx.shadowColor = '#5dff9a'; ctx.shadowBlur = 14; ctx.strokeRect(x, y, 68, 34); ctx.fillStyle = '#5dff9a'; ctx.fillRect(x + 68, y + 10, 7, 14); ctx.fillRect(x + 5, y + 5, 58 * k, 24); ctx.shadowBlur = 0; glowText(ctx, Math.round(k * 100) + '%', f.x, y - 18, 14, '#5dff9a'); ctx.restore();
  }
  if (u.type === 'beam' && D.on && D.rect) {
    const r = D.rect, cy = r.y + r.h / 2, j = Math.sin(B.frameT * 0.8) * 6;
    if (u.style === 'sonic') { ctx.save(); ctx.globalCompositeOperation = 'lighter'; for (let i = 0; i < 9; i++) { const xx = f.x + f.face * (80 + ((i * 120 + B.frameT * 24) % 1100)); ctx.globalAlpha = 0.6; ctx.strokeStyle = i % 2 ? '#fff' : f.col; ctx.lineWidth = 10; ctx.beginPath(); ctx.ellipse(xx, cy, 30, 90 + i * 4, 0, f.face > 0 ? -1.2 : Math.PI - 1.2, f.face > 0 ? 1.2 : Math.PI + 1.2); ctx.stroke(); } ctx.restore(); }
    const vt = u.style === 'volt'; if (vt && B.frameT % 3 === 0) B.fx.bolt(r.x + rnd(0, r.w), cy - 60, r.x + rnd(0, r.w), cy + 60, '#bfffd8');
    ctx.globalAlpha = 0.45; ctx.fillStyle = vt ? '#1aa85a' : u.style === 'sonic' ? '#ff9b1a' : '#ff3b1a'; ctx.fillRect(r.x, cy - 62 - j, r.w, 124 + j * 2);
    ctx.globalAlpha = 0.85; ctx.fillStyle = vt ? '#2aff8a' : u.style === 'sonic' ? '#ffb53a' : '#ff7a1a'; ctx.fillRect(r.x, cy - 42 + j, r.w, 84 - j * 2);
    ctx.globalAlpha = 1; ctx.fillStyle = vt ? '#b8ffd6' :'#ffd23f'; ctx.fillRect(r.x, cy - 24, r.w, 48); ctx.fillStyle = '#fff'; ctx.fillRect(r.x, cy - 10, r.w, 20);
    for (let i = 0; i < 6; i++) B.fx.add({ x: rnd(r.x, r.x + r.w), y: cy + rnd(-55, 55), vx: f.face * rnd(4, 10), life: 10, s: rint(5, 9), col: pick(vt ? ['#5dff9a', '#fff', '#b8ffd6'] : ['#ffd23f', '#fff', '#ff7a1a']) });
    const hx = f.x + f.face * 50; ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(hx, cy, 46 + j, 0, 6.29); ctx.fill();
  }
  if (u.type === 'mega' && D.charge) {
    const r = 10 + D.charge * 2.4, x = f.x + f.face * 70, y = GROUND - r;
    ctx.globalAlpha = 0.5; ctx.fillStyle = '#ff7a1a'; ctx.beginPath(); ctx.arc(x, y, r * 1.4, 0, 6.29); ctx.fill(); ctx.globalAlpha = 1;
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(x, y, r, 0, 6.29); ctx.fill(); ctx.strokeStyle = '#000'; ctx.lineWidth = 3; ctx.stroke();
  }
  if (u.type === 'rush' && f.def.id === 'mohamed' && B.frameT % 3 === 0) B.fx.bolt(f.x + rnd(-40, 40), f.y - rnd(150, 220), f.x + rnd(-40, 40), f.y - rnd(0, 60), '#45cfff');
}
/* in-fight story dialogue (boss phase change): letterbox + portrait + Arabic line */
function drawStoryTalk(ctx, B) {
  const T = B.sTalk, L = T.lines[T.i]; if (!L) return;
  if (L[0][0] === '@') { if (T.vOn && !T.vEnd) STORY.paintVideo(T.t); return; }
  const who = L[1], d = STORY.defOf(who), col = d ? d.col : '#ffcf3a', k = Math.min(1, T.t / 8);
  ctx.fillStyle = 'rgba(0,0,0,0.85)'; ctx.fillRect(0, 0, W, 60 * k); ctx.fillRect(0, H - 150 * k, W, 150 * k);
  const art = d && A.full[d.id], hero = ST_HEROES.includes(who), face = STORY.faceOf(who);
  if (face) {   // talking close-up in the corner, mouth driven by the voice
    const sh = (L[3] || 'C a').split(' '), txt = STORY.say(L[2]), kk = Math.min(txt.length, T.t * 1.4);
    const cell = STORY.mouthCell(T.m || (T.m = {}), STORY.amp(L[0], txt, kk, T.t), sh[1] || 'a'), sz = 330, x = hero ? 30 + sz / 2 : W - 30 - sz / 2, y = H - sz / 2 + 10 - (1 - k) * 60;
    ctx.save(); ctx.globalAlpha = k; ctx.fillStyle = col; ctx.fillRect(x - sz / 2 - 4, y - sz / 2 + 30, sz + 8, sz); ctx.fillStyle = '#0a0614'; ctx.fillRect(x - sz / 2, y - sz / 2 + 34, sz, sz); ctx.restore();
    ctx.save(); ctx.beginPath(); ctx.rect(x - sz / 2, y - sz / 2 + 34, sz, sz); ctx.clip(); STORY.drawFace(face, cell, x, y + 20, sz * 1.1, k); ctx.restore();
  } else if (art && art.width) { const h = 300, s = h / art.height, w = art.width * s, x = hero ? 30 : W - 30 - w; ctx.save(); ctx.globalAlpha = k; if (!hero) { ctx.translate(x + w, H - h); ctx.scale(-1, 1); ctx.drawImage(art, 0, 0, w, h); } else ctx.drawImage(art, x, H - h, w, h); ctx.restore(); }
  ctx.save(); ctx.globalAlpha = k; ctx.direction = 'rtl'; ctx.textAlign = 'center';
  ctx.font = 'bold 28px "Segoe UI", Tahoma, sans-serif'; ctx.fillStyle = col; ctx.fillText(STORY.nameOf(who), W / 2, H - 100);
  ctx.font = '32px "Segoe UI", Tahoma, sans-serif'; ctx.fillStyle = '#fff'; ctx.fillText(STORY.say(L[2]), W / 2, H - 52);
  ctx.restore();
}
function drawCine(ctx, B) {
  const c = B.cine, f = c.f, o = f.opp, t = c.t, dur = c.dur, L = f.slot === 0, dir = L ? 1 : -1;
  const ease = q => 1 - Math.pow(1 - Math.min(1, Math.max(0, q)), 3), k = ease(t / 10), out = t > dur - 10 ? Math.max(0, (dur - t) / 10) : 1;
  ctx.save(); ctx.globalAlpha = out;
  // letterbox bars
  const bar = 78 * k; ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, bar); ctx.fillRect(0, H - bar, W, bar);
  // diagonal band
  const y0 = 150, y1 = 590, sk = 70 * dir;
  ctx.beginPath(); ctx.moveTo(0, y0 + sk); ctx.lineTo(W, y0 - sk); ctx.lineTo(W, y1 - sk); ctx.lineTo(0, y1 + sk); ctx.closePath();
  const gr = ctx.createLinearGradient(L ? 0 : W, 0, L ? W : 0, 0); gr.addColorStop(0, f.col); gr.addColorStop(0.45, 'rgba(10,4,30,0.92)'); gr.addColorStop(1, 'rgba(10,4,30,0.96)');
  ctx.fillStyle = gr; ctx.globalAlpha = out * 0.95 * k; ctx.fill(); ctx.globalAlpha = out;
  ctx.save(); ctx.clip();
  for (let i = 0; i < 26; i++) { const yy = y0 - 80 + ((i * 41) % (y1 - y0 + 160)), len = 120 + (i * 37) % 220, x = (((i * 173 + t * (30 + i % 4 * 10) * dir) % (W + 500)) + W + 500) % (W + 500) - 250; ctx.fillStyle = i % 3 ? 'rgba(255,255,255,0.18)' : f.col; ctx.fillRect(x, yy, len, i % 5 ? 2 : 4); }
  // full-body art
  const im = f.alt ? A.fullAlt[f.def.id] : A.full[f.def.id];
  if (im && im.width) {
    const ih = 560 * (1 + 0.05 * Math.min(1, t / dur)), iw = im.width * ih / im.height, base = L ? 90 : W - 90 - iw, px = base - dir * (1 - k) * (iw + 200), py = (y0 + y1) / 2 - ih / 2 + 20;
    ctx.shadowColor = f.col; ctx.shadowBlur = 40;
    ctx.save(); if (!L) { ctx.translate(px + iw, py); ctx.scale(-1, 1); ctx.drawImage(im, 0, 0, iw, ih); } else ctx.drawImage(im, px, py, iw, ih); ctx.restore();
    ctx.shadowBlur = 0;
  }
  ctx.restore();
  // edge lines of the band
  ctx.strokeStyle = '#fff'; ctx.lineWidth = 4; ctx.globalAlpha = out * k;
  ctx.beginPath(); ctx.moveTo(0, y0 + sk); ctx.lineTo(W, y0 - sk); ctx.moveTo(0, y1 + sk); ctx.lineTo(W, y1 - sk); ctx.stroke(); ctx.globalAlpha = out;
  // text
  const tk = ease((t - 6) / 10), tx = L ? lerp(W + 300, W - 70, tk) : lerp(-300, 70, tk), al = L ? 'right' : 'left';
  txt(ctx, 'ULTIMATE', tx, 300, 22, '#ffdf40', al);
  const nm = f.def.ult.name, fs = nm.length > 22 ? 30 : nm.length > 14 ? 40 : 54;
  ctx.shadowColor = f.col; ctx.shadowBlur = 24; txt(ctx, nm, tx, 370, fs, '#fff', al); ctx.shadowBlur = 0;
  txt(ctx, f.name, tx, 430, 18, f.col, al);
  // the opponent's reaction
  if (o && t > 14) {
    const pk = ease((t - 14) / 8), pw = 150, px2 = L ? lerp(W + 10, W - pw - 30, pk) : lerp(-pw - 10, 30, pk), py2 = H - bar - pw - 30;
    const po = o.alt ? A.portraitAlt[o.def.id] : A.portrait[o.def.id];
    ctx.fillStyle = '#000'; ctx.fillRect(px2 - 4, py2 - 4, pw + 8, pw + 8); ctx.fillStyle = '#ff3b3b'; ctx.fillRect(px2 - 2, py2 - 2, pw + 4, pw + 4);
    if (po && po.width) ctx.drawImage(po, px2, py2, pw, pw);
    ctx.fillStyle = 'rgba(255,40,40,0.25)'; ctx.fillRect(px2, py2, pw, pw);
    txt(ctx, '!?', px2 + pw / 2 + Math.sin(t * 0.9) * 3, py2 - 12, 26, '#fff', 'center');
  }
  ctx.restore();
}function drawAnn(ctx, B) {
  const a = B.ann; if (!a) return;
  if (a.k > a.dur) { B.ann = null; return; }
  const pop = a.k < 8 ? 2.2 - 1.2 * a.k / 8 : 1, fade = a.dur < 9000 && a.k > a.dur - 10 ? (a.dur - a.k) / 10 : 1;
  ctx.save(); ctx.globalAlpha = Math.max(0, fade); ctx.translate(W / 2, 300); ctx.scale(pop, pop);
  const big = { ko: 120, fight: 96, round: 64, win: 44, match: 54 }[a.style] || 60;
  const col = { ko: '#ff3b3b', fight: '#ffdf40', round: '#ffffff', win: '#ffdf40', match: '#ffdf40' }[a.style] || '#fff';
  if (a.style === 'match' || a.style === 'win') { ctx.fillStyle = 'rgba(0,0,0,0.55)'; ctx.fillRect(-W / 2, -70, W, a.sub ? 150 : 110); }
  ctx.shadowColor = col; ctx.shadowBlur = 24;
  txt(ctx, a.t, 0, 0, a.t.length > 18 ? big * 0.7 : big, col, 'center');
  ctx.shadowBlur = 0;
  if (a.sub) txt(ctx, a.sub, 0, big * 0.5 + 34, a.style === 'match' ? 30 : 18, '#fff', 'center');
  ctx.restore();
  if ((B.phase === 'ko' && B.P[B.winner].state === 'win' && B.P[B.winner].st > 60) || (B.phase === 'matchEnd' && B.pt > 70)) {
    if (Math.floor(B.frameT / 25) % 2) txt(ctx, 'PRESS ATTACK TO CONTINUE', W / 2, 520, 14, '#fff', 'center');
  }
}
/* character accent colours for the HUD: [accent, deep tone] */
const HUDC = {
  mohamed_ahmed: ['#ff9a2e', '#14224d'], makki: ['#2ee59a', '#0b3a2a'], barbry: ['#5aa0d8', '#16283a'], hamza: ['#ffb43a', '#3a2408'], ramy: ['#ff4fd0', '#3a0f33'],
  yazan: ['#4a78ff', '#2a2208'], agdda7: ['#d4414f', '#3a2a08'], azazy: ['#2ee8f0', '#082a30'], hassan: ['#b45cff', '#241040'], som3a: ['#26d6bd', '#08302c'],
  beshoy: ['#4aa8ff', '#0c2440'], lattouf: ['#d8c060', '#2a3010'], joo_amr: ['#9a5cff', '#3a1020'], alaa: ['#6cf0b0', '#3a3a08'], shibob: ['#6a7cff', '#2a1050'],
  marwan_hany: ['#ff6a3a', '#3a1208'], bassem: ['#2fb070', '#08301c'], eyad_kareem: ['#4cd070', '#0c1a40'], maher: ['#e8344a', '#3a0810'], taha: ['#ffd23a', '#101a40'], maloka: ['#9ad0a0', '#083038'],
  kind_overclocker: ['#38d8ff', '#0a1840'], obaid: ['#cfd8e6', '#14161c'], haneen: ['#b79cff', '#1c1038'], maryam: ['#ff8a2a', '#1a0c08'], bayan: ['#b79cff', '#141024'], rand: ['#8ff0e8', '#0a2428'], mawadda: ['#a45cc0', '#1a0b22'], dima: ['#e8456b', '#240a14'], dima_cousin: ['#2fd8ff', '#0a1230'],
  layan: ['#d8344a', '#141c40'], sidra: ['#ff7fae', '#2a1020'], rawan: ['#ffd21a', '#1a1a1a'], sama: ['#6ab8ff', '#0c1c3a'], sara: ['#b48cff', '#1a1430'], yassin: ['#e0603a', '#2a1208'], maha: ['#38d8ff', '#0e0a2a'],
  sondos: ['#b48cff', '#1a1030'], lina: ['#e0b030', '#10203a'], maryam_ahmad: ['#e8a030', '#2a0e0a'], maryam_radwan: ['#3a8cff', '#0a1830'], hadeel: ['#5fe0b0', '#0a2a20'], asmaa: ['#ff9fd0', '#2a1030']
};
/* ---- HUD pixel-art helpers ---- */
const HUD_ICON = {
  bolt: ['....##..', '...##...', '..###...', '.######.', '...###..', '..##....', '.##.....', '.#......'],
  star: ['...##...', '...##...', '########', '.######.', '..####..', '.##..##.', '##....##', '#......#'],
  burst: ['#..##..#', '.#.##.#.', '..####..', '########', '########', '..####..', '.#.##.#.', '#..##..#'],
  crown: ['#..##..#', '#.####.#', '########', '########', '.######.', '........', '........', '........']
};
function pxIcon(ctx, k, x, y, sc, col) { ctx.fillStyle = col; HUD_ICON[k].forEach((row, j) => { for (let i = 0; i < row.length; i++) if (row[i] === '#') ctx.fillRect(x + i * sc, y + j * sc, sc, sc); }); }
function pxFrame(ctx, x, y, w, h, col, fill) {   // beveled arcade frame
  ctx.fillStyle = '#000'; ctx.fillRect(x - 3, y - 3, w + 6, h + 6);
  ctx.fillStyle = col; ctx.fillRect(x - 2, y - 2, w + 4, h + 4);
  ctx.fillStyle = 'rgba(255,255,255,0.45)'; ctx.fillRect(x - 2, y - 2, w + 4, 2); ctx.fillRect(x - 2, y - 2, 2, h + 4);
  ctx.fillStyle = 'rgba(0,0,0,0.35)'; ctx.fillRect(x - 2, y + h, w + 4, 2); ctx.fillRect(x + w, y - 2, 2, h + 4);
  ctx.fillStyle = '#000'; ctx.fillRect(x, y, w, h); ctx.fillStyle = fill || '#12091f'; ctx.fillRect(x + 1, y + 1, w - 2, h - 2);
}
function pxBar(ctx, x, y, w, h, p, c1, c2, rtl) {   // two-tone gradient bar with highlight + pixel ticks
  const fw = Math.round(w * p), fx = rtl ? x + w - fw : x; if (fw <= 0) return;
  const g = ctx.createLinearGradient(0, y, 0, y + h); g.addColorStop(0, c1); g.addColorStop(1, c2); ctx.fillStyle = g; ctx.fillRect(fx, y, fw, h);
  ctx.fillStyle = 'rgba(255,255,255,0.45)'; ctx.fillRect(fx, y, fw, 2); ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.fillRect(fx, y + h - 2, fw, 2);
}
function drawHUD(ctx, B) {
  const P = B.P;
  // top gradient for readability
  const g = ctx.createLinearGradient(0, 0, 0, 130); g.addColorStop(0, 'rgba(0,0,0,0.65)'); g.addColorStop(1, 'rgba(0,0,0,0)'); ctx.fillStyle = g; ctx.fillRect(0, 0, W, 130);
  P.forEach((f, s) => {
    const L = s === 0, px = L ? 16 : W - 104, hc = (HUDC[f.def.id] || [f.col, '#1a1030']), ac = hc[0], dk = hc[1];
    const T = B.frameT, hurtAge = T - f.lastHurt, flashK = hurtAge >= 0 && hurtAge < 10 ? 1 - hurtAge / 10 : 0;
    const winner = (B.phase === 'ko' || B.phase === 'matchEnd') && B.winner === s && f.hp > 0;
    // portrait
    if (winner) { ctx.save(); ctx.shadowColor = '#ffdf40'; ctx.shadowBlur = 12 + 6 * Math.sin(T * 0.2); }
    pxFrame(ctx, px, 14, 88, 88, winner ? '#ffdf40' : ac, '#111'); if (winner) ctx.restore();
    const im = f.alt ? A.portraitAlt[f.def.id] : A.portrait[f.def.id];
    ctx.save(); ctx.beginPath(); ctx.rect(px, 14, 88, 88); ctx.clip(); ctx.imageSmoothingEnabled = true;
    if (!L) { ctx.translate(px * 2 + 88, 0); ctx.scale(-1, 1); }
    ctx.drawImage(im, px - 6, 8, 100, 100); ctx.restore();
    if (f.hp <= 0) { ctx.fillStyle = 'rgba(120,0,0,0.6)'; ctx.fillRect(px, 14, 88, 88); }
    if (flashK > 0) { ctx.fillStyle = `rgba(255,255,255,${0.35 * flashK})`; ctx.fillRect(px, 14, 88, 88); }
    ctx.fillStyle = '#000'; ctx.fillRect(px, 88, 26, 14); ctx.fillStyle = s ? '#ff4d5e' : '#3fa9ff'; ctx.fillRect(px + 1, 89, 24, 12); txt(ctx, s ? 'P2' : 'P1', px + 13, 96, 8, '#000', 'center', 'px', false);
    ctx.fillStyle = ac; for (const [cx, cy] of [[px - 5, 9], [px + 83, 9], [px - 5, 97], [px + 83, 97]]) { ctx.fillRect(cx, cy, 6, 6); ctx.fillStyle = '#000'; ctx.fillRect(cx + 2, cy + 2, 2, 2); ctx.fillStyle = ac; }
    // name + title
    const hn = f.name.length * 16 <= 250 ? [f.name, 16] : f.name.length * 12 <= 250 ? [f.name, 12] : [(f.def.short || f.name) + (f.alt ? ' 2.0' : ''), 16];   // long names shrink / fall back to the short name so they never run into the title
    txt(ctx, hn[0], L ? 112 : W - 112, 24, hn[1], '#fff', L ? 'left' : 'right');
    txt(ctx, f.def.title.replace('THE ', ''), L ? 552 : W - 552, 24, 8, ac, L ? 'right' : 'left');
    // health
    const bx = L ? 112 : W - 552, by = 38, bw = 440, bh = 26, pct = clamp(f.hp / f.maxHp, 0, 1), tr = clamp(f.hpTrail / f.maxHp, 0, 1), crit = pct > 0 && pct <= 0.25;
    if (crit) { ctx.save(); ctx.shadowColor = '#ff2a2a'; ctx.shadowBlur = 6 + 5 * (0.5 + 0.5 * Math.sin(T * 0.12)); }
    pxFrame(ctx, bx, by, bw, bh, crit ? '#c85a5a' : '#8a8fb0', dk); if (crit) ctx.restore();
    ctx.fillStyle = '#2a0a10'; ctx.fillRect(bx + 1, by + 1, bw - 2, bh - 2);
    pxBar(ctx, bx, by, bw, bh, tr, '#ffb3a0', '#c8402e', !L);                          // delayed damage bar
    const hcol = pct > 0.5 ? ['#5dff8f', '#14a84a'] : pct > 0.25 ? ['#ffe066', '#d08a00'] : ['#ff7a6a', '#b01414'];
    pxBar(ctx, bx, by, bw, bh, pct, hcol[0], hcol[1], !L);
    { const sh = ((T * 3) % (bw + 120)) - 60, fw = bw * pct; ctx.save(); ctx.beginPath(); ctx.rect(L ? bx : bx + bw - fw, by, fw, bh); ctx.clip(); ctx.fillStyle = 'rgba(255,255,255,0.18)'; ctx.fillRect(L ? bx + sh : bx + bw - sh - 24, by, 24, bh); ctx.restore(); }
    if (flashK > 0) { ctx.fillStyle = `rgba(255,255,255,${0.5 * flashK})`; ctx.fillRect(bx + 1, by + 1, bw - 2, bh - 2); }
    ctx.fillStyle = 'rgba(0,0,0,0.35)'; for (let i = 1; i < 10; i++) ctx.fillRect(bx + bw * i / 10 - 1, by + 2, 2, bh - 4);
    txt(ctx, Math.ceil(f.hp) + '%', L ? bx + bw - 8 : bx + 8, by + 14, 10, '#fff', L ? 'right' : 'left');
    // energy: segmented, eased, with drifting sparks; shows the real f.meter
    f.mDisp = f.mDisp == null ? f.meter : lerp(f.mDisp, f.meter, 0.2);
    const ex = L ? 112 : W - 412, ey = 72, ew = 300, eh = 14, full = f.meter >= 100, SEG = 10, gap = 2, sw = (ew - 2 - gap * (SEG - 1)) / SEG;
    if (full) { ctx.save(); ctx.shadowColor = ac; ctx.shadowBlur = 8 + 4 * Math.sin(T * 0.2); }
    pxFrame(ctx, ex, ey, ew, eh, full ? '#ffdf40' : '#5a6a90', '#0b1220'); if (full) ctx.restore();
    for (let i = 0; i < SEG; i++) {
      const i2 = L ? i : SEG - 1 - i, sx0 = ex + 1 + i * (sw + gap), lo = i2 * 10, k = clamp((f.mDisp - lo) / 10, 0, 1);
      ctx.fillStyle = '#16213a'; ctx.fillRect(sx0, ey + 1, sw, eh - 2);
      if (k > 0) {
        const w2 = Math.round(sw * k), fx = L ? sx0 : sx0 + sw - w2, g = ctx.createLinearGradient(0, ey, 0, ey + eh);
        g.addColorStop(0, full ? '#fff6c4' : ac); g.addColorStop(1, full ? '#e0a010' : dk === '#1a1030' ? '#222' : ac); ctx.fillStyle = g; ctx.fillRect(fx, ey + 1, w2, eh - 2);
        ctx.fillStyle = 'rgba(255,255,255,0.5)'; ctx.fillRect(fx, ey + 1, w2, 2);
      }
    }
    { const n = 6, fl = ew * clamp(f.mDisp / 100, 0, 1); ctx.fillStyle = '#fff'; for (let i = 0; i < n; i++) { const ph = ((T * (0.6 + i * 0.13) + i * 37) % 60) / 60, xx = (L ? ex + 1 + ph * fl : ex + ew - 1 - ph * fl), yy = ey + 3 + ((i * 5 + T * 0.3) % (eh - 6)); if (fl > 8) { ctx.globalAlpha = (1 - ph) * 0.8; ctx.fillRect(Math.round(xx), Math.round(yy), 2, 2); } } ctx.globalAlpha = 1; }
    if (full) {
      const k = keyName(S.keys[s ? 'p2' : 'p1'].ult), tw = 150, tx = L ? ex + 6 : ex + ew - 6 - tw;
      ctx.fillStyle = 'rgba(0,0,0,0.55)'; ctx.fillRect(tx, ey + 2, tw, eh - 4);
      txt(ctx, 'ULTIMATE READY [' + k + ']', tx + tw / 2, ey + 8, 7, T % 50 < 40 ? '#ffdf40' : '#fff', 'center', 'px', false);
    } else txt(ctx, 'ENERGY ' + Math.floor(f.meter) + '%', L ? ex : ex + ew, ey + 26, 7, '#9ab', L ? 'left' : 'right', 'px', false);
    // guard
    const gx = L ? 112 : W - 312, gy = 100, gw = 200, gp = f.guard / f.guardMax;
    ctx.fillStyle = '#000'; ctx.fillRect(gx - 2, gy - 2, gw + 4, 9); ctx.fillStyle = '#0d1b2c'; ctx.fillRect(gx, gy, gw, 5); pxBar(ctx, gx, gy, gw, 5, gp, gp < 0.3 && T % 24 < 12 ? '#ff9090' : '#bfe6ff', gp < 0.3 ? '#b02020' : '#4a92c8', !L);
    txt(ctx, 'GUARD', L ? gx + gw + 8 : gx - 8, gy + 3, 7, '#8fd3ff', L ? 'left' : 'right');
    // special cooldowns
    ['s1', 's2', 's3'].forEach((k, i) => {
      const ix = L ? 422 + i * 44 : W - 422 - 40 - i * 44, iy = 66, iw = 40, ih = 24, m = f.M[k], cd = f.cd[k];
      pxFrame(ctx, ix, iy, iw, ih, cd > 0 ? '#555a70' : ac, cd > 0 ? '#1a1a24' : '#1a1030');
      if (cd > 0) { ctx.fillStyle = 'rgba(160,170,200,0.35)'; ctx.fillRect(ix + 1, iy + 1, (iw - 2) * (1 - cd / m.cd), ih - 2); }
      const kn = keyName(S.keys[s ? 'p2' : 'p1']['sp' + (i + 1)]), aff = !m.cost || f.meter >= m.cost;
      if (!aff && cd <= 0) { ctx.fillStyle = 'rgba(0,0,0,0.55)'; ctx.fillRect(ix + 1, iy + 1, iw - 2, ih - 2); }
      pxIcon(ctx, ['bolt', 'star', 'burst'][i], ix + 5, iy + 8, 1.5, cd > 0 ? '#8a8fa8' : ac);
      ctx.fillStyle = '#000'; ctx.fillRect(ix + iw - 16, iy + 11, 15, 12); ctx.fillStyle = cd > 0 ? '#888' : '#e6e9ff'; ctx.fillRect(ix + iw - 15, iy + 12, 13, 10); txt(ctx, kn.length > 2 ? 'SP' + (i + 1) : kn, ix + iw - 8, iy + 18, 7, '#000', 'center', 'px', false);
    });
    // buffs
    const buffs = []; if (f.buff.iron > 0) buffs.push(['IRON GUARD', f.buff.iron, '#ffae2e']);
    const BN = { dr: ['DEFENSE UP', '#ffd36a'], dmgUp: ['POWER UP', '#ff4a3a'], speedUp: ['SPEED UP', '#4fd6ff'], shield: ['VOTE SHIELD', '#7dff9a'], invis: ['INVISIBLE', '#5fffd8'], focus: ['FOCUS', '#4ff0ff'], talent: ['HIDDEN TALENT', '#c070ff'], stamina: ['IRON STAMINA', '#ffcf3a'], slow: ['LAGGING', '#ff5050'], exposed: ['EXPOSED', '#ff5050'] };
    for (const k in BN) if (f.buff[k] > 0) buffs.push([BN[k][0], f.buff[k], BN[k][1]]);
    if (f.mode) buffs.push([f.mode === 'class' ? 'CLASSROOM MODE' : 'FIELD MODE', 0, f.mode === 'class' ? '#4ff0ff' : '#5aff6a']); if (f.buff.coffee > 0) buffs.push(['COFFEE RUSH', f.buff.coffee, '#ff9b3d']); if (f.buff.speed > 0) buffs.push(['FREE COFFEE', f.buff.speed, '#c58a4a']);
    let by0 = 122;
    buffs.slice(0, 4).forEach((b, i) => txt(ctx, b[1] ? `${b[0]} ${(b[1] / 60).toFixed(1)}s` : b[0], L ? 16 : W - 16, by0 + i * 16, 9, b[2], L ? 'left' : 'right'));
    // round pips
    for (let i = 0; i < 2; i++) {
      const x = L ? 640 - 70 - i * 24 : 640 + 70 + i * 24, y = 98, won = B.wins[s] > i;
      B.pipT = B.pipT || {}; const key = s + '_' + i; if (won && B.pipT[key] == null) B.pipT[key] = B.frameT; if (!won) delete B.pipT[key];
      const age = won ? B.frameT - B.pipT[key] : 99, pop = won && age < 18 ? 1 + 1.4 * (1 - age / 18) : 1;
      ctx.save(); ctx.translate(x, y); ctx.scale(pop, pop); pxIcon(ctx, 'star', -13, -13, 3.4, '#000'); pxIcon(ctx, 'star', -12, -12, 3, won ? '#ffdf40' : '#2d2a40'); if (won) pxIcon(ctx, 'star', -8, -9, 1.5, '#fff7c0'); ctx.restore();
    }
    // combo
    const c = B.combo[s];
    if (c.t > 0 && c.n >= 2) {
      const sc = c.t > 82 ? 1 + (c.t - 82) / 10 : 1, x = L ? 40 : W - 40;
      ctx.save(); ctx.translate(x, 250); ctx.scale(sc, sc); ctx.globalAlpha = Math.min(1, c.t / 20);
      txt(ctx, c.n + ' HITS', 0, 0, 30, f.col, L ? 'left' : 'right'); if (c.lab) txt(ctx, c.lab, 0, 36, 14, '#fff', L ? 'left' : 'right');
      ctx.restore();
    }
  });
  // timer
  pxFrame(ctx, 640 - 46, 12, 92, 62, '#ffdf40', '#1a1030');
  const secs = B.training ? 99 : Math.ceil(B.timer / 60);
  if (B.training) { txt(ctx, 'TRAINING', 640, 118, 9, '#7ab8ff', 'center'); if (B.lastCombo.t > 0 || B.lastCombo.n) txt(ctx, `LAST COMBO: ${B.lastCombo.n} HITS  ${Math.round(B.lastCombo.dmg)} DMG`, 640, 136, 9, '#fff', 'center'); }
  txt(ctx, B.phase === 'pre' ? '60' : String(secs).padStart(2, '0'), 640, 45, 34, secs <= 10 && B.phase === 'fight' ? (B.frameT % 30 < 15 ? '#ff3b3b' : '#fff') : '#fff', 'center');
  txt(ctx, B.sudden ? 'SUDDEN DEATH' : 'ROUND ' + B.round, 640, 98, 8, '#ffdf40', 'center');
  if (B.ticker) { const a = Math.min(1, B.ticker.t / 20); ctx.globalAlpha = a; ctx.fillStyle = 'rgba(0,0,0,0.7)'; ctx.fillRect(W / 2 - 360, 136, 720, 30); txt(ctx, B.ticker.txt, W / 2, 151, 10, '#ffdf40', 'center'); ctx.globalAlpha = 1; }
  if (B.phase === 'dean') {
    const t = B.pt, sx = Math.abs(Math.cos(t * 0.35)) * (t < 130 ? 1 : 1);
    ctx.save(); ctx.translate(W / 2, 430 - Math.sin(Math.min(1, t / 130) * Math.PI) * 120); ctx.scale(Math.max(0.08, sx), 1);
    ctx.fillStyle = '#ffcf3a'; ctx.beginPath(); ctx.arc(0, 0, 48, 0, 6.29); ctx.fill(); ctx.strokeStyle = '#a07000'; ctx.lineWidth = 6; ctx.stroke();
    if (t >= 130) txt(ctx, B.deanWinner ? 'P2' : 'P1', 0, 0, 22, '#a07000', 'center', 'px', false);
    ctx.restore();
  }
  if (B.phase === 'pre' && Math.floor(B.frameT / 25) % 2) txt(ctx, 'PRESS ATTACK TO SKIP', W / 2, H - 30, 10, '#fff', 'center');
}

/* ---------------- Arena ambience ---------------- */

/* ---------------- CPU opponent ---------------- */
class AI {
  constructor(f, diff) {
    this.f = f;
    this.C = { easy: { block: 0.18, think: 26, agg: 0.45, combo: 0.25, anti: 0.15 }, normal: { block: 0.45, think: 15, agg: 0.62, combo: 0.55, anti: 0.4 }, hard: { block: 0.75, think: 8, agg: 0.8, combo: 0.9, anti: 0.7 } }[diff] || {};
    this.t = 0; this.hold = {}; this.holdT = 0; this.seen = 0; this.wb = false; this.pd = null;
  }
  special(w) { const f = this.f, c = f.ctrl, m = w && f.M[w]; if (!m || f.cd[w] > 0 || (m.cost && f.meter < m.cost)) return false; c.press('sp' + w[1]); return true; }
  update(B) {
    const f = this.f, o = f.opp, c = f.ctrl, C = this.C, ai = f.def.ai;
    c.held = {};
    if (B.phase !== 'fight' || f.state === 'ult' || f.state === 'victim') return;
    // decoys fool the CPU most of the time; invisibility makes it lose track
    const dec = B.ents.find(e => e.type === 'decoy' && e.owner === o && e.kind === 'clone');
    if (dec !== this.dec) { this.dec = dec; this.fooled = Math.random() < 0.75; }
    if (o.buff.invis > 0) { if (B.frameT % 50 === 0) this.seenX = o.x + rnd(-120, 120); } else this.seenX = o.x;
    const tx = dec && this.fooled ? dec.x : this.seenX;
    const dx = tx - f.x, dist = Math.abs(dx), toK = dx > 0 ? 'right' : 'left', awK = dx > 0 ? 'left' : 'right';
    if (f.state === 'down' && f.st > 12 && f.st < 16 && Math.random() < C.block * 0.35) { c.held[Math.random() < 0.5 ? toK : awK] = true; return; }
    // dodge earthquakes & rifts
    if (o.state === 'ult' && o.ultD) {
      const u = o.def.ult.type;
      if (u === 'quake' && o.ultD.slam >= 0) { const dt = o.ultD.t - o.ultD.slam; if ([16, 38].includes(dt) && Math.random() < C.block) { c.held.up = true; return; } }
      if (u === 'portal' && o.ultD.ph === 'open' && Math.random() < C.block + 0.2) { c.held[Math.abs(f.x - WALL_L) > Math.abs(f.x - WALL_R) ? 'left' : 'right'] = true; return; }
    }
    if (o.state === 'attack' && o.mid !== this.seen) { this.seen = o.mid; this.wb = Math.random() < C.block; }
    const threat = (o.state === 'attack' && o.move && dist < 270 && o.mt < o.move.startup + o.move.active + 2) || (o.state === 'ult' && dist < 520);
    const proj = B.projs.find(p => p.owner === o && p.target !== 'self' && Math.sign(f.x - p.x) === Math.sign(p.vx) && Math.abs(p.x - f.x) < 320);
    if (proj && this.pd !== proj) { this.pd = proj; this.pdAct = Math.random() < C.block ? (proj.ground || Math.random() < 0.4 ? 'jump' : 'block') : 'none'; }
    if (proj && this.pdAct === 'block' && f.grounded) { c.held.block = true; return; }
    if (proj && this.pdAct === 'jump' && Math.abs(proj.x - f.x) < 190 && f.grounded) { c.held.up = true; c.held[toK] = true; return; }
    if (threat && this.wb && f.grounded) { c.held.block = true; return; }
    if (f.state === 'attack' && f.mConnected && Math.random() < C.combo * 0.35) {
      if (f.move.kind === 'light') c.press(Math.random() < 0.6 ? 'light' : 'heavy');
      else if (f.move.kind === 'heavy' || f.move.kind === 'lightfin') { if (f.meter >= 100 && Math.random() < 0.5) c.press('ult'); else this.special(ai.close || ai.mid); }
    }
    // buffs / utility specials used opportunistically
    if (f.grounded && ['idle', 'walk'].includes(f.state) && Math.random() < 0.004 * C.agg * 3) {
      const util = ['s1', 's2', 's3'].find(k => f.cd[k] <= 0 && f.M[k] && !f.M[k].copyable && !f.M[k].counter && k !== ai.far && k !== ai.mid && k !== ai.close);
      if (util) { this.special(util); return; }
    }
    if (!o.grounded && o.vy > 0 && dist < 210 && f.grounded && Math.random() < C.anti * 0.25) { c.press('heavy'); return; }
    if (this.holdT > 0) { this.holdT--; Object.assign(c.held, this.hold); return; }
    if (++this.t < C.think) return; this.t = 0;
    const r = Math.random();
    if (f.meter >= 100 && dist < ai.ultR && !['down', 'getup'].includes(o.state) && o.inv <= 0 && Math.random() < C.agg * 0.6) { c.press('ult'); return; }
    const go = (k, n) => { this.hold = { [k]: true }; this.holdT = n; c.held[k] = true; };
    if (dist < 120 && (o.state === 'block' || o.state === 'blockstun') && r < 0.4 + C.agg * 0.3) { c.held.block = true; this.hold = { block: true }; this.holdT = 2; c.press('heavy'); return; }
    if (dist > 420) {
      if (ai.far && r < 0.45 && this.special(ai.far)) return;
      if (r < 0.8) go(toK, 22); else if (r < 0.9) { c.dashDir = dx > 0 ? 1 : -1; c.dashT = TICK; }
    } else if (dist > 170) {
      if (r < C.agg * 0.45) go(toK, 14);
      else if (r < C.agg * 0.65) { this.hold = { up: true, [toK]: true }; this.holdT = 10; }
      else if (r < C.agg * 0.85) { if (!this.special(ai.mid)) go(toK, 10); }
      else if (r < 0.93) go(awK, 10);
    } else {
      if (r < C.agg * 0.5) c.press('light');
      else if (r < C.agg * 0.72) c.press('heavy');
      else if (r < C.agg * 0.85) { if (!this.special(ai.close)) c.press('light'); }
      else if (r < 0.9) { this.hold = { block: true }; this.holdT = 18; }
      else go(awK, 12);
    }
  }
}

/* ================= v3 character visuals ================= */
function glowText(ctx, s, x, y, size, col) {
  ctx.save(); ctx.font = `${size}px "Press Start 2P", monospace`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.shadowColor = col; ctx.shadowBlur = 14; ctx.fillStyle = col; ctx.fillText(s, x, y); ctx.shadowBlur = 0; ctx.fillStyle = '#fff'; ctx.globalAlpha *= 0.7; ctx.fillText(s, x, y); ctx.restore();
}
function drawFxProj(ctx, p, B) {
  const c = p.col || '#fff'; if (p.vs) ctx.scale(p.vs, p.vs);
  ctx.globalCompositeOperation = 'lighter';
  const hk = p.look === 'knightwave' || p.look === 'knightpulse' ? 0.5 : ['pressure', 'sonic', 'verdict', 'phoenix', 'jury', 'blueprint', 'crystal', 'geo', 'planes', 'inkbolt', 'press', 'pavilion', 'masterkey', 'library', 'deadline', 'override'].includes(p.look) ? 0.45 : 1;     // softer halo for the knight: the silhouette must stay readable
  const g = ctx.createRadialGradient(0, 0, 0, 0, 0, Math.max(p.w, p.h) * 0.9 * hk); g.addColorStop(0, c); g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.globalAlpha = 0.45; ctx.fillStyle = g; ctx.fillRect(-p.w * hk, -p.h * hk, p.w * 2 * hk, p.h * 2 * hk); ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
  const dir = Math.sign(p.vx) || 1;
  switch (p.look) {
    case 'glyph': glowText(ctx, p.glyph || '?', 0, 0, p.glyph && p.glyph.length > 2 ? 16 : 24, c); break;
    case 'circuit': ctx.strokeStyle = c; ctx.lineWidth = 4; ctx.beginPath(); for (let i = 0; i < 6; i++) ctx.lineTo(-30 + i * 12, (i % 2 ? -10 : 10) + rnd(-3, 3)); ctx.stroke(); ctx.fillStyle = '#fff'; ctx.fillRect(18, -4, 10, 8); break;
    case 'panel': {     // holographic code panel (Kind Overclocker)
      const w = p.w, h = p.h, fl = (p.t % 6) < 1 ? 0.8 : 1; ctx.globalAlpha = fl;
      ctx.fillStyle = 'rgba(8,24,56,0.82)'; ctx.fillRect(-w / 2, -h / 2, w, h); ctx.strokeStyle = c; ctx.lineWidth = 3; ctx.strokeRect(-w / 2, -h / 2, w, h);
      ctx.fillStyle = c; ctx.fillRect(-w / 2, -h / 2, w, 9); ctx.fillStyle = '#ffffff'; ctx.fillRect(-w / 2 + 4, -h / 2 + 3, 12, 3);
      for (let i = 0; i < 3; i++) { ctx.fillStyle = i === 1 ? '#f2c14e' : '#9ff1ff'; const L = 16 + ((i * 7 + p.idx * 5) % 4) * 9; ctx.fillRect(-w / 2 + 7 + (i === 1 ? 8 : 0), -h / 2 + 15 + i * 10, L, 4); }
      ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = 0.5; ctx.fillStyle = c; for (let i = 1; i < 4; i++) ctx.fillRect(-dir * (w / 2 + i * 12), -h / 2 + 6 + i * 4, 18 - i * 4, 4);
      break;
    }
    case 'bolt': {      // fast electric bolt (Circuit Command)
      ctx.globalCompositeOperation = 'lighter'; const L = p.w, n = 9, sd = Math.floor(p.t / 2) * 7.13;
      for (const [col, lw] of [[c, 9], ['#ffffff', 3]]) {
        ctx.strokeStyle = col; ctx.lineWidth = lw; ctx.lineJoin = 'round'; ctx.beginPath();
        for (let i = 0; i <= n; i++) { const x = -dir * L / 2 + dir * i * L / n, y = i === 0 || i === n ? 0 : Math.sin(sd + i * 12.9898) * 11; i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); }
        ctx.stroke();
      }
      ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.arc(dir * L / 2, 0, 9, 0, 6.29); ctx.fill();
      break;
    }
    case 'lockgrid': {  // Debug Lock - telegraphed grid reticle with a padlock
      const w = p.w, h = p.h, k = 0.5 + 0.5 * Math.sin(p.t * 0.35);
      ctx.strokeStyle = c; ctx.lineWidth = 2; ctx.globalAlpha = 0.9; ctx.strokeRect(-w / 2, -h / 2, w, h);
      ctx.globalAlpha = 0.55; for (let i = 1; i < 4; i++) { ctx.beginPath(); ctx.moveTo(-w / 2 + i * w / 4, -h / 2); ctx.lineTo(-w / 2 + i * w / 4, h / 2); ctx.stroke(); }
      for (let i = 1; i < 5; i++) { ctx.beginPath(); ctx.moveTo(-w / 2, -h / 2 + i * h / 5); ctx.lineTo(w / 2, -h / 2 + i * h / 5); ctx.stroke(); }
      ctx.globalAlpha = 1; ctx.fillStyle = '#071a3a'; ctx.fillRect(-16, -4, 32, 26); ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(0, -6, 11, Math.PI, 0); ctx.stroke(); ctx.fillStyle = c; ctx.fillRect(-12, 2, 24, 14);
      ctx.fillStyle = '#071a3a'; ctx.fillRect(-2, 6, 4, 6);
      ctx.globalAlpha = 0.35 + 0.4 * k; ctx.strokeStyle = '#fff'; ctx.strokeRect(-w / 2 - 4, -h / 2 - 4, w + 8, h + 8);
      break;
    }
    case 'formation': { // Code Formation - clean silver diamond with a code glyph
      const s = p.w / 2; ctx.fillStyle = 'rgba(14,18,26,0.9)'; ctx.beginPath(); ctx.moveTo(s, 0); ctx.lineTo(0, -s * 0.8); ctx.lineTo(-s, 0); ctx.lineTo(0, s * 0.8); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = '#e8f2ff'; ctx.lineWidth = 3; ctx.stroke(); ctx.strokeStyle = '#38d8ff'; ctx.lineWidth = 1; ctx.stroke();
      glowText(ctx, p.glyph || '</>', 0, 1, 12, '#e8f2ff');
      ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = 0.45; ctx.fillStyle = '#e8f2ff'; for (let i = 1; i < 4; i++) ctx.fillRect(-dir * (s + i * 11), -2, 9 - i * 2, 4);
      break;
    }
    case 'knightpulse': case 'knightwave': {   // the supplied knight-head logo, as an energy pulse
      const big = p.look === 'knightwave', img = A.logo && A.logo.obaid, S = big ? p.h * 1.05 : p.h;
      if (big) { ctx.globalCompositeOperation = 'lighter'; for (let i = 3; i >= 1; i--) { ctx.globalAlpha = 0.07 * (4 - i); ctx.save(); ctx.translate(-dir * i * 26, 0); ctx.scale(dir, 1); if (img) ctx.drawImage(img, -S * 0.45, -S / 2, S * 0.9, S); ctx.restore(); }
        ctx.globalAlpha = 0.7; ctx.strokeStyle = '#cfd8e6'; ctx.lineWidth = 4; for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.arc(-dir * (S * 0.6 + i * 18), 0, S * 0.42 + i * 16, -0.8, 0.8); ctx.stroke(); }
        ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1; }
      ctx.save(); ctx.scale(dir, 1); ctx.imageSmoothingEnabled = false;
      if (img) { ctx.shadowColor = '#e8f2ff'; ctx.shadowBlur = big ? 10 : 8; ctx.drawImage(img, -S * 0.45, -S / 2, S * 0.9, S); }
      else { ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(0, 0, S / 3, 0, 6.29); ctx.fill(); }
      ctx.restore();
      break;
    }
    case 'overload': {  // Semester Overload - wide electric discharge carrying code panels
      const w = p.w, h = p.h; ctx.globalCompositeOperation = 'lighter';
      const g = ctx.createRadialGradient(0, 0, 0, 0, 0, h * 0.8); g.addColorStop(0, '#ffffff'); g.addColorStop(0.35, c); g.addColorStop(1, 'rgba(0,0,0,0)'); ctx.globalAlpha = 0.8; ctx.fillStyle = g; ctx.fillRect(-w / 2, -h, w, h * 2);
      ctx.globalAlpha = 1; ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 3; const sd = Math.floor(p.t / 2) * 3.7;
      for (let k = 0; k < 4; k++) { ctx.beginPath(); for (let i = 0; i <= 8; i++) { const x = -dir * (w * 0.5) + dir * i * w / 8, y = Math.sin(sd + i * 3.3 + k * 1.9) * h * 0.38; i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); } ctx.stroke(); }
      ctx.globalCompositeOperation = 'source-over';
      for (let i = 0; i < 4; i++) { const x = -dir * (w * 0.1 + i * 36) + 0, y = ((i * 37 + p.t * 2) % 120) - 60; ctx.globalAlpha = 0.85 - i * 0.15; ctx.fillStyle = 'rgba(8,24,56,0.85)'; ctx.fillRect(x - 22, y - 15, 44, 30); ctx.strokeStyle = i % 2 ? '#f2c14e' : c; ctx.lineWidth = 2; ctx.strokeRect(x - 22, y - 15, 44, 30); ctx.fillStyle = '#9ff1ff'; ctx.fillRect(x - 16, y - 7, 22, 3); ctx.fillRect(x - 16, y + 1, 30, 3); }
      break;
    }
    case 'blueprint': { const c = PX.blueprint(Math.floor(p.t / 4) % 3); PX.draw(ctx, c, 0, 0, 2.4, dir < 0); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = 0.5; ctx.fillStyle = '#b79cff'; for (let i = 1; i < 5; i++) ctx.fillRect(-dir * (36 + i * 12) - 4, -34 + i * 14 - (i % 2) * 18, 9 - i, 3); break; }
    case 'crystal': { const c = PX.crystal(); ctx.save(); ctx.rotate(Math.atan2(p.vy, Math.abs(p.vx)) * dir + (dir > 0 ? 1.57 : -1.57)); PX.draw(ctx, c, 0, 0, 2.6, false); ctx.restore(); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = 0.55; ctx.fillStyle = '#8fd8ff'; for (let i = 1; i < 4; i++) ctx.fillRect(-dir * (22 + i * 11) - 3, -3 + ((i * 5 + p.t) % 6) - 3, 6 - i, 4); break; }
    case 'sun': { PX.draw(ctx, PX.sun(Math.floor(p.t / 3) % 4), 0, 0, 2.1, false); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = 0.5; ctx.fillStyle = '#ffbf2e'; for (let i = 1; i < 5; i++) ctx.fillRect(-dir * (30 + i * 12) - 4, -3 + ((i * 7 + p.t) % 9) - 4, 10 - i * 1.5, 6 - i); break; }
    case 'firewave': { PX.draw(ctx, PX.firewave(Math.floor(p.t / 3) % 3), 0, 0, 3.2, dir < 0); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = 0.6; ctx.fillStyle = '#ffbf2e'; for (let i = 1; i < 5; i++) ctx.fillRect(-dir * (24 + i * 14) - 4, -18 + ((i * 11 + p.t * 2) % 36), 9 - i, 5); break; }
    case 'phoenix': { PX.draw(ctx, PX.phoenix(Math.floor(p.t / 3) % 3), 0, -4, 2.7, dir < 0); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = 0.7; for (let i = 1; i < 9; i++) { ctx.fillStyle = i % 2 ? '#ffbf2e' : '#ff7a1a'; ctx.fillRect(-dir * (100 + i * 18) - 5, -30 + ((i * 29 + p.t * 3) % 80) - 10 , 12 - i, 8); } break; }
    case 'jury': {   // forward architectural shockwave: blueprint gate, golden seal, blue crystals
      PX.draw(ctx, PX.blueprint(Math.floor(p.t / 3) % 3), 0, -6, 3.4, dir < 0, 0.95);
      PX.draw(ctx, PX.seal(), dir * 6, -4, 1.7, false, 0.95);
      for (let i = 0; i < 3; i++) PX.draw(ctx, PX.crystal(), -dir * (60 + i * 38), -34 + i * 34 + Math.sin(p.t * 0.2 + i) * 6, 1.8, false, 0.9 - i * 0.2);
      ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = 0.55; ctx.fillStyle = '#b79cff'; for (let i = 1; i < 7; i++) ctx.fillRect(-dir * (86 + i * 16) - 5, -50 + ((i * 23 + p.t * 2) % 100), 13 - i, 4);
      break;
    }
    case 'geo': { PX.draw(ctx, PX.geo(Math.floor(p.t / 3) % 2), 0, 0, 2.1, dir < 0); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = 0.5; ctx.fillStyle = '#c9d4e6'; for (let i = 1; i < 6; i++) ctx.fillRect(-dir * (40 + i * 12) - 4, -2 + ((i * 3) % 5) - 2, 10 - i, 2); break; }
    case 'planes': { PX.draw(ctx, PX.planes(Math.floor(p.t / 3) % 2), 0, 0, 2.2, dir < 0, 0.92); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = 0.5; ctx.fillStyle = '#8ff0e8'; for (let i = 1; i < 5; i++) ctx.fillRect(-dir * (46 + i * 14) - 4, -26 + ((i * 17 + p.t) % 52), 10 - i, 3); break; }
    case 'inkbolt': { PX.draw(ctx, PX.inkbolt(Math.floor(p.t / 3) % 3), 0, 0, 2.3, dir < 0); ctx.globalAlpha = 0.9; ctx.fillStyle = '#1a0b22'; for (let i = 1; i < 6; i++) ctx.fillRect(-dir * (46 + i * 12) - 4, -6 + ((i * 7 + p.t) % 14) - 7, 11 - i, 5 - (i > 3 ? 2 : 0)); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = 0.5; ctx.fillStyle = '#f2c14e'; ctx.fillRect(dir * 26, -4, 6, 3); break; }
    case 'press': { PX.draw(ctx, PX.press(Math.floor(p.t / 3) % 3), 0, 0, 2.1, dir < 0); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = 0.5; ctx.fillStyle = '#e8456b'; for (let i = 1; i < 5; i++) ctx.fillRect(-dir * (36 + i * 13) - 4, -28 + ((i * 19 + p.t * 2) % 56), 10 - i, 4); break; }
    case 'pavilion': case 'masterkey': case 'library': case 'deadline': case 'override': {   // ultimate shockwaves: the set piece sweeps forward as a translucent wall with a bright leading arc
      const Q = { pavilion: ['pavilion', '#9fd8ff', '#b79cff'], masterkey: ['masterkey', '#8ff0e8', '#ffffff'], library: ['library', '#f2c14e', '#a45cc0'], deadline: ['deadline', '#e8456b', '#e6edf5'], override: ['override', '#2fd8ff', '#8a5cff'] }[p.look];
      PX.draw(ctx, PX[Q[0]](), -dir * 6, -2, 1.5, dir < 0, 0.6);
      ctx.globalCompositeOperation = 'lighter'; ctx.strokeStyle = Q[1]; ctx.lineWidth = 7; ctx.globalAlpha = 0.85; ctx.beginPath(); ctx.arc(-dir * 30, 0, 96, dir > 0 ? -1.1 : Math.PI - 1.1, dir > 0 ? 1.1 : Math.PI + 1.1); ctx.stroke();
      ctx.strokeStyle = Q[2]; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(-dir * 30, 0, 82, dir > 0 ? -1.0 : Math.PI - 1.0, dir > 0 ? 1.0 : Math.PI + 1.0); ctx.stroke();
      ctx.globalAlpha = 0.6; for (let i = 1; i < 9; i++) { ctx.fillStyle = i % 2 ? Q[1] : Q[2]; ctx.fillRect(-dir * (80 + i * 17) - 5, -56 + ((i * 29 + p.t * 3) % 112), 13 - i, 5); }
      break;
    }
    case 'pressure': {   // Silent Pressure: compressed psychic wave, concentric violet/silver arcs + cyan lines
      const f = Math.floor(p.t / 3) % 3, d = dir > 0 ? 0 : Math.PI;
      for (let i = 0; i < 4; i++) { const r = 18 + i * 13 + f * 2, col = ['#e6dcff', '#b79cff', '#7a58e6', '#4a2da8'][i]; PX.arc(ctx, -dir * 36, 0, r, d - 0.95, d + 0.95, col, 4, i === 3 ? 3 : 0); }
      ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = 0.85; ctx.fillStyle = '#38d8ff'; for (let i = 0; i < 5; i++) ctx.fillRect(-dir * (50 + i * 15) - 6, -22 + i * 11, 14 - i * 2, 3);
      ctx.fillStyle = '#c9d4e6'; for (let i = 0; i < 6; i++) ctx.fillRect(dir * (10 + ((p.t * 3 + i * 17) % 40)) - 2, -30 + ((i * 23 + p.t) % 60), 4, 4); break;
    }
    case 'sonic': {      // Sharp Reply: narrow, crisp cyan sound waves
      const d = dir > 0 ? 0 : Math.PI;
      for (let i = 0; i < 3; i++) PX.arc(ctx, -dir * (30 - i * 18), 0, 20 + i * 11, d - 0.62, d + 0.62, i === 0 ? '#ffffff' : i === 1 ? '#8fecff' : '#38d8ff', 4);
      ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = 0.8; ctx.fillStyle = '#c9d4e6'; for (let i = 1; i < 6; i++) ctx.fillRect(-dir * (46 + i * 14) - 6, -12 + ((i * 11 + p.t * 2) % 24), 16 - i * 2, 2);
      for (let i = 0; i < 3; i++) PX.shard(ctx, -dir * (30 + i * 24), -14 + i * 14, 5, i % 2 ? '#7a58e6' : '#b79cff', p.t * 0.2 + i); break;
    }
    case 'verdict': {    // Final Verdict: forward psychic-sonic shockwave - compressed rings, deep violet core, cyan sound arcs, silver fragments
      const d = dir > 0 ? 0 : Math.PI, k = Math.floor(p.t / 3) % 3;
      for (let i = 0; i < 6; i++) PX.arc(ctx, -dir * (20 + i * 7), 0, 34 + i * 17 + k * 2, d - 1.05, d + 1.05, ['#ffffff', '#8fecff', '#38d8ff', '#b79cff', '#7a58e6', '#3b2a88'][i], 4, i > 3 ? 3 : 0);
      ctx.fillStyle = '#241450'; ctx.globalAlpha = 0.55; ctx.beginPath(); ctx.ellipse(-dir * 6, 0, 36, 62, 0, 0, 6.29); ctx.fill(); ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = 0.85; for (let i = 0; i < 9; i++) { ctx.fillStyle = i % 2 ? '#38d8ff' : '#e6dcff'; ctx.fillRect(-dir * (70 + i * 17) - 6, -74 + ((i * 31 + p.t * 3) % 148), 18 - i, 3); }
      ctx.globalAlpha = 1; for (let i = 0; i < 8; i++) PX.shard(ctx, dir * (30 + ((p.t * 5 + i * 29) % 90)) - dir * 50, -66 + i * 19, 6 + (i % 3) * 2, i % 2 ? '#c9d4e6' : '#8fecff', p.t * 0.15 + i); break;
    }
    case 'heart': ctx.fillStyle = c; ctx.beginPath(); ctx.moveTo(0, 14); ctx.bezierCurveTo(-24, -4, -12, -22, 0, -8); ctx.bezierCurveTo(12, -22, 24, -4, 0, 14); ctx.fill(); ctx.fillStyle = '#fff'; ctx.fillRect(-8, -10, 4, 4); break;
    case 'page': ctx.rotate(Math.sin(p.t * 0.3) * 0.3); ctx.fillStyle = '#eaffff'; ctx.fillRect(-16, -20, 32, 40); ctx.strokeStyle = c; ctx.lineWidth = 3; ctx.strokeRect(-16, -20, 32, 40); ctx.fillStyle = c; for (let i = 0; i < 5; i++) ctx.fillRect(-11, -13 + i * 7, 22, 2); break;
    case 'sonic': ctx.strokeStyle = c; for (let i = 0; i < 4; i++) { ctx.lineWidth = 6 - i; ctx.globalAlpha = 1 - i * 0.2; ctx.beginPath(); ctx.arc(-dir * (20 + i * 16), 0, 40 + i * 12, -0.9, 0.9); ctx.stroke(); } ctx.globalAlpha = 1; glowText(ctx, '!!', dir * 10, 0, 18, '#fff'); break;
    case 'ball': ctx.rotate(p.rot); ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(0, 0, p.w / 2, 0, 6.29); ctx.fill(); ctx.fillStyle = '#111'; for (let i = 0; i < 5; i++) { const a = i * 1.2566; ctx.beginPath(); ctx.arc(Math.cos(a) * p.w * 0.3, Math.sin(a) * p.w * 0.3, p.w * 0.1, 0, 6.29); ctx.fill(); } ctx.strokeStyle = c; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(0, 0, p.w / 2, 0, 6.29); ctx.stroke(); break;
    case 'ruler': ctx.rotate(p.t * 0.5); ctx.fillStyle = '#ffd24a'; ctx.fillRect(-36, -9, 72, 18); ctx.fillStyle = '#7a5a10'; for (let i = 0; i < 12; i++) ctx.fillRect(-34 + i * 6, -9, 2, i % 2 ? 6 : 10); break;
    case 'smile': ctx.strokeStyle = c; ctx.lineWidth = 6; ctx.beginPath(); ctx.arc(0, -6, 22, 0.2, Math.PI - 0.2); ctx.stroke(); ctx.fillStyle = c; ctx.fillRect(-12, -22, 6, 8); ctx.fillRect(6, -22, 6, 8); for (let i = 0; i < 3; i++) ctx.fillRect(-30 + i * 22, 22, 14, 6); break;
    case 'bubble': ctx.fillStyle = c; ctx.fillRect(-20, -14, 40, 26); ctx.beginPath(); ctx.moveTo(-10 * dir, 12); ctx.lineTo(-18 * dir, 22); ctx.lineTo(-2 * dir, 12); ctx.fill(); ctx.fillStyle = '#fff'; for (let i = 0; i < 3; i++) ctx.fillRect(-11 + i * 9, -3, 5, 5); ctx.fillStyle = '#ff3b3b'; ctx.beginPath(); ctx.arc(18, -14, 7, 0, 6.29); ctx.fill(); break;
    case 'triangle': ctx.rotate(p.t * 0.12); ctx.strokeStyle = c; ctx.lineWidth = 6; ctx.beginPath(); for (let i = 0; i < 3; i++) { const a = i * 2.094 - 1.57; ctx.lineTo(Math.cos(a) * 38, Math.sin(a) * 38); } ctx.closePath(); ctx.stroke(); ctx.fillStyle = c; ctx.globalAlpha = 0.25; ctx.fill(); break;
    case 'gadget': ctx.rotate(p.rot); ctx.fillStyle = '#333'; ctx.fillRect(-12, -10, 24, 20); ctx.fillStyle = c; ctx.fillRect(-8, -6, 8, 8); ctx.fillStyle = p.t % 10 < 5 ? '#ff3b3b' : '#550'; ctx.fillRect(4, -6, 5, 5); break;
    case 'ybomb': {      // Rawan: round yellow smiley bomb with a lit fuse
      ctx.save(); ctx.rotate(p.rot * 0.3); ctx.fillStyle = '#ffd21a'; ctx.beginPath(); ctx.arc(0, 0, 15, 0, 6.29); ctx.fill(); ctx.strokeStyle = '#3a2a00'; ctx.lineWidth = 3; ctx.stroke();
      ctx.fillStyle = '#3a2a00'; ctx.fillRect(-6, -5, 3, 4); ctx.fillRect(3, -5, 3, 4); ctx.beginPath(); ctx.arc(0, 2, 7, 0.2, Math.PI - 0.2); ctx.stroke();
      ctx.fillStyle = '#555'; ctx.fillRect(-3, -21, 6, 7); ctx.restore(); ctx.fillStyle = (p.t % 4 < 2) ? '#fff6a0' : '#ff7a1a'; ctx.fillRect(-2 + Math.sin(p.t) * 2, -28, 5, 5); break;
    }
    case 'photo': {      // Layan: instant photo card
      ctx.rotate(p.rot * 0.4); ctx.fillStyle = '#f8f4ea'; ctx.fillRect(-15, -17, 30, 34); ctx.fillStyle = '#4a8cff'; ctx.fillRect(-12, -14, 24, 20); ctx.fillStyle = '#ffd84a'; ctx.beginPath(); ctx.arc(5, -8, 4, 0, 6.29); ctx.fill();
      ctx.fillStyle = '#3a7a3a'; ctx.beginPath(); ctx.moveTo(-12, 6); ctx.lineTo(-3, -5); ctx.lineTo(6, 6); ctx.fill(); ctx.strokeStyle = '#000'; ctx.lineWidth = 2; ctx.strokeRect(-15, -17, 30, 34); break;
    }
    case 'cog': {        // Sama: spinning metal gear
      ctx.rotate(p.t * 0.35 * dir); ctx.fillStyle = '#b8c8d8'; for (let i = 0; i < 8; i++) { ctx.rotate(0.785); ctx.fillRect(-5, -21, 10, 9); }
      ctx.beginPath(); ctx.arc(0, 0, 15, 0, 6.29); ctx.fill(); ctx.strokeStyle = '#5a6a7a'; ctx.lineWidth = 2; ctx.stroke(); ctx.fillStyle = c; ctx.beginPath(); ctx.arc(0, 0, 6, 0, 6.29); ctx.fill(); break;
    }
    case 'cable': {      // Sara: glowing USB cable whip
      ctx.strokeStyle = c; ctx.lineWidth = 5; ctx.shadowColor = c; ctx.shadowBlur = 12; ctx.beginPath();
      for (let i = 0; i <= 10; i++) { const x = -dir * 45 + dir * i * 9; const y = Math.sin(i * 0.9 + p.t * 0.8) * 9; i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); } ctx.stroke(); ctx.shadowBlur = 0;
      ctx.fillStyle = '#e8e8e8'; ctx.fillRect(dir > 0 ? 42 : -56, -6, 14, 12); ctx.fillStyle = '#888'; ctx.fillRect(dir > 0 ? 52 : -60, -3, 8, 6); break;
    }
    default: ctx.fillStyle = c; ctx.beginPath(); ctx.arc(0, 0, p.w / 2.4, 0, 6.29); ctx.fill(); ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(0, 0, p.w / 5, 0, 6.29); ctx.fill();
  }
}
function drawEnt(ctx, e, B) {
  const T = B.frameT;
  ctx.save();
  switch (e.type) {
    case 'force': {     // Dynamics Flow - expanding directional field
      const k = 1 - e.life / 14, d = e.face; ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < 3; i++) { ctx.globalAlpha = (1 - k) * (0.8 - i * 0.2); ctx.strokeStyle = i === 1 ? '#38d8ff' : '#e8f2ff'; ctx.lineWidth = 6 - i * 1.5; ctx.beginPath(); ctx.ellipse(e.x + d * (i * 16 + k * 55), e.y, 40 + k * 50 + i * 12, 82 + k * 14, 0, -1.1, 1.1); ctx.stroke(); }
      ctx.globalAlpha = (1 - k) * 0.5; ctx.strokeStyle = '#cfd8e6'; ctx.lineWidth = 3; for (let i = 0; i < 5; i++) { const y = e.y - 70 + i * 35; ctx.beginPath(); ctx.moveTo(e.x - d * 30, y); ctx.lineTo(e.x + d * (60 + k * 90), y); ctx.stroke(); }
      break;
    }
    case 'wall': {
      const a = Math.min(1, e.life / 20, e.t / 6), x = e.x - e.w / 2, y = GROUND - e.h, hpK = e.hp / e.maxHp;
      ctx.globalAlpha = a; ctx.globalCompositeOperation = 'lighter';
      const g = ctx.createLinearGradient(x, 0, x + e.w, 0); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(0.5, e.col); g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.globalAlpha = a * 0.35; ctx.fillStyle = g; ctx.fillRect(x - 10, y, e.w + 20, e.h);
      ctx.globalAlpha = a * (0.6 + 0.3 * hpK); ctx.strokeStyle = e.col; ctx.lineWidth = 3; ctx.strokeRect(x, y, e.w, e.h);
      ctx.fillStyle = e.col;
      if (e.look === 'building') { for (let i = 0; i < 6; i++) for (let j = 0; j < 2; j++) ctx.fillRect(x + 6 + j * 18, y + 14 + i * 32, 12, 18); ctx.beginPath(); ctx.moveTo(x - 6, y); ctx.lineTo(e.x, y - 30); ctx.lineTo(x + e.w + 6, y); ctx.stroke(); }
      else if (e.look === 'brick') { ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = a; for (let r = 0; r * 16 < e.h; r++) for (let q = -1; q < 3; q++) { const bx = x + q * 22 + (r % 2 ? 11 : 0), by = y + r * 16; if (bx + 20 < x || bx > x + e.w) continue; ctx.fillStyle = (r * 3 + q) % 4 ? '#c8562e' : '#a8461e'; ctx.fillRect(Math.max(x, bx), by, Math.min(20, x + e.w - Math.max(x, bx)), 14); } ctx.fillStyle = '#2a1208'; ctx.beginPath(); ctx.arc(e.x, y + e.h * 0.62, e.w * 0.28, Math.PI, 0); ctx.fillRect(e.x - e.w * 0.28, y + e.h * 0.62, e.w * 0.56, e.h * 0.38); ctx.fill(); }
      else if (e.look === 'steam') { ctx.globalCompositeOperation = 'source-over'; for (let i = 0; i < 8; i++) { ctx.globalAlpha = a * 0.5; ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(e.x + Math.sin(T * 0.1 + i) * 14, GROUND - 20 - i * 26 - (T * 2 % 26), 18 + i % 3 * 4, 0, 6.29); ctx.fill(); } }
      else { ctx.font = '12px "Press Start 2P", monospace'; ctx.textAlign = 'center'; const sym = { notes: ['≡', '✎', 'A+', '≡'], code: ['{', '}', '01', '</>'], equations: ['∫', 'x²', 'π', 'Σ'], holo: ['+'] }[e.look] || ['+']; for (let i = 0; i < 7; i++) ctx.fillText(sym[i % sym.length], e.x, y + 18 + ((i * 30 + T) % e.h)); }
      break;
    }
    case 'decoy': {
      const f = e.owner, a = Math.min(1, e.life / 20);
      if (e.kind === 'clone') {
        const r = f.def.frames[Math.floor(T / 9) % 4], im = f.alt ? A.alt[f.def.id] : A.atlas[f.def.id];
        ctx.globalAlpha = 0.85 * a; ctx.translate(e.x, GROUND); ctx.scale(e.face, 1); ctx.drawImage(im, r[0], r[1], r[2], r[3], -r[4], -r[5], r[2], r[3]);
        ctx.globalAlpha = 0.25 * a; ctx.drawImage(silhouetteCache(f.def.id, '#b65cff'), r[0], r[1], r[2], r[3], -r[4], -r[5], r[2], r[3]);
      } else { ctx.translate(e.x, GROUND - 100 + Math.sin(T * 0.1) * 6); ctx.scale(2.6, 2.6); ctx.globalAlpha = 0.85 * a; drawFxProj(ctx, { look: 'heart', col: '#ff6ad5', w: 30, h: 30, vx: 1, t: T }, B); }
      break;
    }
    case 'trap': {
      if (e.kind === 'ink' || e.kind === 'auto') { const k = Math.min(1, e.t / 10) * Math.min(1, e.life / 12); ctx.restore(); ctx.save(); PX.draw(ctx, e.kind === 'ink' ? PX.sigil() : PX.field(), e.x, GROUND - 8, e.r / 20, false, (e.t < e.arm ? 0.9 : 0.6 + 0.25 * Math.sin(T * 0.2)) * k); break; }
      ctx.globalAlpha = e.t < e.arm ? 0.8 : 0.35 + 0.15 * Math.sin(T * 0.2);
      if (e.kind === 'lag') { ctx.strokeStyle = e.col; ctx.lineWidth = 2; for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.ellipse(e.x, GROUND - 4, e.r - i * 14, 8 - i * 2, 0, 0, 6.29); ctx.stroke(); } glowText(ctx, '01', e.x, GROUND - 18, 10, e.col); }
      else { ctx.globalAlpha = 1; ctx.fillStyle = '#ff6ad5'; ctx.fillRect(e.x - 20, GROUND - 38, 40, 38); ctx.fillStyle = '#ffdf40'; ctx.fillRect(e.x - 4, GROUND - 38, 8, 38); ctx.fillRect(e.x - 20, GROUND - 22, 40, 6); ctx.fillRect(e.x - 10, GROUND - 46, 20, 8); }
      break;
    }
    case 'bomb': { ctx.translate(e.x, GROUND - 14); ctx.fillStyle = '#333'; ctx.fillRect(-12, -10, 24, 20); ctx.fillStyle = e.life % 10 < 5 ? '#ff3b3b' : '#4ad0ff'; ctx.fillRect(-4, -6, 8, 8); ctx.globalAlpha = 0.3; ctx.strokeStyle = '#4ad0ff'; ctx.beginPath(); ctx.arc(0, 0, e.r * (1 - e.life / 50), 0, 6.29); ctx.stroke(); break; }
    case 'gear': { ctx.translate(e.x, GROUND - 40); ctx.rotate(T * 0.25 * Math.sign(e.vx)); ctx.fillStyle = '#9fb3c8'; for (let i = 0; i < 8; i++) { ctx.rotate(0.785); ctx.fillRect(-7, -42, 14, 14); } ctx.beginPath(); ctx.arc(0, 0, 32, 0, 6.29); ctx.fill(); ctx.fillStyle = '#4ad0ff'; ctx.beginPath(); ctx.arc(0, 0, 12, 0, 6.29); ctx.fill(); break; }
    case 'arm': case 'armfx': {
      const k = e.type === 'arm' ? Math.min(1, e.t / 10) * Math.min(1, e.life / 8) : Math.min(1, e.life / 6), ext = e.type === 'arm' ? (e.t > 10 && e.t < 30 ? 30 : 0) : 40;
      ctx.translate(e.x, GROUND); ctx.scale(e.face, 1); ctx.globalAlpha = k;
      ctx.fillStyle = '#5b6b80'; ctx.fillRect(-10, -170 * k, 20, 170 * k); ctx.fillStyle = '#4aa8ff'; ctx.fillRect(-14, -170 * k, 28, 10);
      ctx.fillStyle = '#7f93aa'; ctx.fillRect(0, -175 * k, 40 + ext, 16); ctx.fillStyle = e.type === 'armfx' ? '#6af0ff' : '#9fe8ff'; ctx.fillRect(38 + ext, -186 * k, 18, 38);
      break;
    }
    case 'pawn': { if (e.delay > 0) break; ctx.translate(e.x, GROUND); ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = '#3dd17a'; ctx.globalAlpha = 0.8; ctx.beginPath(); ctx.arc(0, -66, 14, 0, 6.29); ctx.fill(); ctx.fillRect(-10, -54, 20, 34); ctx.fillRect(-20, -20, 40, 20); ctx.globalAlpha = 0.5; ctx.fillStyle = '#ffcf3a'; ctx.fillRect(-20, -4, 40, 4); break; }
    case 'orbit': {
      const f = e.owner, cy = f.y - 110, tools = ['ruler', 'triangle', 'pencil', 'compass'];
      for (let i = 0; i < 4; i++) { const a = T * 0.12 + i * 1.57; ctx.save(); ctx.translate(f.x + Math.cos(a) * 95, cy + Math.sin(a) * 60); ctx.rotate(a); const t = tools[i];
        if (t === 'ruler') { ctx.fillStyle = '#ffd24a'; ctx.fillRect(-26, -6, 52, 12); } else if (t === 'triangle') { ctx.strokeStyle = '#7dff9a'; ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(-16, 12); ctx.lineTo(16, 12); ctx.lineTo(-16, -18); ctx.closePath(); ctx.stroke(); }
        else if (t === 'pencil') { ctx.fillStyle = '#ffcf3a'; ctx.fillRect(-20, -4, 34, 8); ctx.fillStyle = '#e8c39a'; ctx.fillRect(14, -4, 8, 8); } else { ctx.strokeStyle = '#ddd'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(0, -20); ctx.lineTo(-10, 16); ctx.moveTo(0, -20); ctx.lineTo(10, 16); ctx.stroke(); }
        ctx.restore(); }
      break;
    }
    case 'door': { const k = Math.sin(Math.min(1, e.t / e.life) * Math.PI); if (e.px) { ctx.restore(); ctx.save(); PX.draw(ctx, PX.door(), e.x, GROUND - 105, 2.7 * (0.4 + 0.6 * k), false, k); break; } ctx.globalAlpha = k; ctx.strokeStyle = e.col; ctx.lineWidth = 5; ctx.strokeRect(e.x - 40 * k, GROUND - 220, 80 * k, 220); ctx.fillStyle = 'rgba(20,10,0,0.6)'; ctx.fillRect(e.x - 36 * k, GROUND - 216, 72 * k, 216); glowText(ctx, 'EXIT', e.x, GROUND - 236, 10, '#3dff7a'); break; }
    case 'drawing': {
      const f = e.owner; ctx.translate(f.x, f.y - 330); ctx.rotate(Math.sin(T * 0.1) * 0.05); ctx.globalAlpha = Math.min(1, e.life / 15);
      ctx.fillStyle = '#f5f0dc'; ctx.fillRect(-70, -50, 140, 100); ctx.strokeStyle = '#333'; ctx.lineWidth = 2; ctx.strokeRect(-70, -50, 140, 100);
      ctx.beginPath(); ctx.moveTo(-50, 30); ctx.lineTo(-20, -30); ctx.lineTo(10, 25); ctx.lineTo(-45, -5); ctx.lineTo(40, -20); ctx.lineTo(30, 35); ctx.stroke();
      ctx.beginPath(); ctx.arc(20, 0, 18, 0, 4); ctx.stroke(); txt(ctx, 'F', 50, -32, 18, '#e33', 'center', 'px', false); break;
    }
  }
  ctx.restore(); ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
}
function drawStrikeDrops(ctx, f, B) {
  const D = f.ultD, t = D.t;
  for (const d of D.drops || []) {
    const k = clamp((t - d.t0) / (d.t1 - d.t0), 0, 1); if (t > d.t1 + 10) continue;
    const y = lerp(B.cam.top - 80, GROUND - (d.big ? 120 : 80), k * k), s = d.big ? 2.4 : 1.2, a = t > d.t1 ? 1 - (t - d.t1) / 10 : 1;
    ctx.save(); ctx.globalAlpha = a;
    ctx.strokeStyle = d.col; ctx.lineWidth = 2; ctx.globalAlpha = 0.5 * a; ctx.beginPath(); ctx.ellipse(d.x, GROUND - 4, 60 * s * (0.4 + 0.6 * k), 10, 0, 0, 6.29); ctx.stroke(); ctx.globalAlpha = a;
    ctx.translate(d.x, y); ctx.scale(s, s);
    const art = d.art;
    if (art === 'votes') { ctx.fillStyle = '#123'; ctx.fillRect(-24, -24, 48, 48); ctx.strokeStyle = d.col; ctx.lineWidth = 4; ctx.strokeRect(-24, -24, 48, 48); glowText(ctx, '✓', 0, 2, 24, d.col); }
    else if (art === 'arms') { ctx.fillStyle = '#7f93aa'; ctx.fillRect(-8, -60, 16, 70); ctx.fillStyle = '#4aa8ff'; ctx.fillRect(-20, 6, 40, 16); ctx.fillRect(-26, -66, 52, 10); }
    else if (art === 'aplus') glowText(ctx, 'A+', 0, 0, 34, d.col);
    else if (art === 'symbols') glowText(ctx, ['Σ', 'π', 'A+', '∫', '⚙', 'Ω'][(d.i || 0) % 6], 0, 0, 30, d.col);
    else if (art === 'tools') { ctx.rotate(t * 0.2); ctx.fillStyle = '#ffd24a'; ctx.fillRect(-30, -7, 60, 14); ctx.strokeStyle = '#7dff9a'; ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(-18, 18); ctx.lineTo(18, 18); ctx.lineTo(-18, -18); ctx.closePath(); ctx.stroke(); }
    else if (art === 'chess') glowText(ctx, ['♜', '♝', '♞', '♛', '♚'][(d.i || 0) % 5], 0, 0, 44, d.col);
    else if (art === 'gadgets') { ctx.rotate(t * 0.15); ctx.fillStyle = ['#ff6ad5', '#4ad0ff', '#ffdf40', '#7dff9a'][(d.i || 0) % 4]; ctx.fillRect(-18, -14, 36, 28); ctx.fillStyle = '#222'; ctx.fillRect(-10, -8, 10, 10); ctx.fillStyle = '#fff'; ctx.fillRect(4, -8, 6, 6); }
    else if (art === 'ybombs') { ctx.fillStyle = '#ffd21a'; ctx.beginPath(); ctx.arc(0, 0, 18, 0, 6.29); ctx.fill(); ctx.strokeStyle = '#3a2a00'; ctx.lineWidth = 3; ctx.stroke(); ctx.fillStyle = '#3a2a00'; ctx.fillRect(-7, -6, 3, 5); ctx.fillRect(4, -6, 3, 5); ctx.beginPath(); ctx.arc(0, 3, 8, 0.2, Math.PI - 0.2); ctx.stroke(); ctx.fillStyle = '#555'; ctx.fillRect(-3, -25, 6, 8); ctx.fillStyle = t % 4 < 2 ? '#fff6a0' : '#ff7a1a'; ctx.fillRect(-2, -32, 5, 5); }
    else if (art === 'bricks') { if ((d.i || 0) % 2) { ctx.fillStyle = '#7f93aa'; ctx.fillRect(-44, -8, 88, 16); ctx.fillStyle = '#4a5a6a'; ctx.fillRect(-44, -2, 88, 4); } else { for (let r = 0; r < 3; r++) for (let q = 0; q < 2; q++) { ctx.fillStyle = (r + q) % 2 ? '#c8562e' : '#e0703a'; ctx.fillRect(-26 + q * 26 + (r % 2 ? 6 : 0), -21 + r * 14, 24, 12); } } ctx.strokeStyle = '#4a8cff'; ctx.globalAlpha *= 0.6; ctx.strokeRect(-30, -24, 60, 46); }
    else if (art === 'stars') glowText(ctx, ['★', '✦', '☆', '✧'][(d.i || 0) % 4], 0, 0, 34, ['#ff9fd0', '#9ad0ff', '#ffe9a8', '#c9a8ff'][(d.i || 0) % 4]);
    else if (art === 'meatball') { ctx.rotate(t * 0.12); ctx.fillStyle = '#8a3a1a'; ctx.beginPath(); ctx.arc(0, 0, 17, 0, 6.29); ctx.fill(); ctx.strokeStyle = '#c0392b'; ctx.lineWidth = 4; ctx.stroke(); ctx.strokeStyle = '#ffe08a'; ctx.lineWidth = 3; for (let q = 0; q < 3; q++) { ctx.beginPath(); ctx.arc(-10 + q * 10, -18, 9, 0, Math.PI); ctx.stroke(); } }
    else glowText(ctx, '*', 0, 0, 30, d.col);
    ctx.restore();
  }
  if (f.def.ult.art === 'chess') { ctx.save(); ctx.globalAlpha = 0.18; for (let i = -6; i < 6; i++) for (let j = 0; j < 2; j++) { ctx.fillStyle = (i + j) % 2 ? '#fff' : '#000'; ctx.fillRect(f.opp.x + i * 50, GROUND - 6 + j * 6, 50, 6); } ctx.restore(); }
  if (f.def.ult.art === 'votes') { ctx.save(); ctx.globalAlpha = 0.5; ctx.fillStyle = '#0a1a12'; ctx.fillRect(f.opp.x - 160, B.cam.top + 140, 320, 90); ctx.strokeStyle = '#7dff9a'; ctx.lineWidth = 3; ctx.strokeRect(f.opp.x - 160, B.cam.top + 140, 320, 90); ctx.globalAlpha = 1; glowText(ctx, 'VOTES: ' + (40 + D.t * 7), f.opp.x, B.cam.top + 185, 14, '#7dff9a'); ctx.restore(); }
}
function drawShock(ctx, f, B) {
  const D = f.ultD; if (!D) return;
  if (D.absorbing) { ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = 0.55 + 0.2 * Math.sin(B.frameT * 0.4); ctx.strokeStyle = f.col; ctx.lineWidth = 8; ctx.beginPath(); ctx.ellipse(f.x + f.face * 40, f.y - 110, 70, 130, 0, 0, 6.29); ctx.stroke(); ctx.fillStyle = f.col; ctx.globalAlpha = 0.18; ctx.fill(); ctx.restore(); }
  if (f.def.ult.art === 'storm' && (D.absorbing || D.r > 0)) { ctx.save(); ctx.globalAlpha = 0.75; for (let i = 0; i < 6; i++) { ctx.fillStyle = i % 2 ? '#6a7386' : '#8a93a6'; ctx.beginPath(); ctx.arc(f.x - 150 + i * 60, f.y - 300 + Math.sin(B.frameT * 0.08 + i) * 6, 36, 0, 6.29); ctx.fill(); } ctx.restore(); if (!D.absorbing && B.frameT % 4 === 0) B.fx.bolt(f.x + rnd(-150, 150), f.y - 290, f.x + rnd(-D.r, D.r) * 0.4, GROUND, '#bff4ff'); }
  if (f.def.ult.art === 'tea' && D.t < 60) { ctx.save(); ctx.translate(f.x, f.y - 360); ctx.scale(4, 4); ctx.globalAlpha = Math.min(1, D.t / 10); drawProp(ctx, 'tea', null); ctx.restore(); }
  if (D.r > 0) { ctx.save(); ctx.globalCompositeOperation = 'lighter'; for (let i = 0; i < 3; i++) { ctx.globalAlpha = Math.max(0, 0.7 - D.r / 1600) * (1 - i * 0.25); ctx.strokeStyle = i ? '#fff' : f.col; ctx.lineWidth = 18 - i * 6; ctx.beginPath(); ctx.ellipse(f.x, GROUND - 60, Math.max(1, D.r - i * 20), 90, 0, 0, 6.29); ctx.stroke(); } ctx.restore(); }
}
function drawBanner(ctx, B) {
  const b = B.banner; if (!b || B.cine) return;
  if (b.delay > 0) { b.delay--; return; }
  b.t++; const dur = b.small ? 26 : 70; if (b.t > dur) { B.banner = null; return; }
  const k = b.t < 6 ? b.t / 6 : b.t > dur - 10 ? (dur - b.t) / 10 : 1, sz = b.small ? 30 : b.txt.length > 14 ? 40 : 64;
  ctx.save(); ctx.globalAlpha = k; ctx.translate(W / 2 + rnd(-3, 3) * (b.t < 12 ? 1 : 0), b.small ? 210 : 230); ctx.rotate(-0.05); ctx.scale(1 + (1 - k) * 0.5, 1 + (1 - k) * 0.5);
  ctx.fillStyle = 'rgba(0,0,0,0.55)'; ctx.fillRect(-W / 2, -sz * 0.9, W, sz * 1.8);
  ctx.shadowColor = b.col; ctx.shadowBlur = 30; txt(ctx, b.txt, 0, 0, sz, b.col, 'center'); ctx.restore();
}

/* =====================================================================
   ARENA ENVIRONMENT ENGINE
   Data-driven: every arena in ARENAS lists which effects its artwork supports (arena.fx) and where.
   Real independent layers: foliage / grass pixels were cut out of the artwork (build step) and are re-drawn
   over the still background in horizontal strips that sway with a shared wind; nothing larger is warped.
   Other effects are procedural: sun dapple, dust, falling leaves, steam, monitor / projector / LED screens,
   lamp glow, clock second hands. All timing runs on the fixed 60 Hz tick (B.frameT), so it is frame-rate independent.
   ===================================================================== */
const ARENA_DEFAULT_LIGHT = { tint: '#ffe2a8', a: 0.10, rim: '#fff3c8', dir: 1, refl: 0.2 };
const lightOf = i => (ARENAS[i] && ARENAS[i].light) || ARENA_DEFAULT_LIGHT;
let DAPPLE = null;
function getDapple() {
  if (DAPPLE) return DAPPLE; const c = mkCanvas(256, 256), x = c.getContext('2d'); let seed = 7; const rd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  x.fillStyle = '#fff'; for (let i = 0; i < 90; i++) { const cx = rd() * 256 | 0, cy = rd() * 256 | 0, n = 3 + (rd() * 5 | 0); for (let k = 0; k < n; k++) { const w = 2 + (rd() * 8 | 0), h = 2 + (rd() * 6 | 0), ox = (rd() - 0.5) * 18 | 0, oy = (rd() - 0.5) * 12 | 0; x.fillRect((cx + ox) & 255, (cy + oy) & 255, w, h); } }
  return DAPPLE = c;
}
function ambFor(ai) {
  return { init: () => ambInit(ARENAS[ai]), update: (s, B) => ambUpdate(s, B, ARENAS[ai]), back: (ctx, s, B) => ambBack(ctx, s, B, ARENAS[ai]), front() { } };
}
const hasFx = (M, k) => M.fx && M.fx.includes(k);
function ambInit(M) {
  const s = { leaves: [], dust: [], steam: [], wind: [], react: 0, lastShake: 0, flick: {}, slide: 0 };
  if (hasFx(M, 'dust')) s.dust = Array.from({ length: 34 }, () => ({ x: rnd(0, W), y: rnd(40, 560), vx: rnd(-0.12, 0.12), vy: rnd(-0.08, 0.05), ph: rnd(0, 6) }));
  return s;
}
function ambUpdate(s, B, M) {
  const t = B.frameT;
  if (hasFx(M, 'leaves')) {
    if (s.leaves.length < 10 && t % 55 === 0 && Math.random() < 0.7) s.leaves.push({ x: rnd(0, W), y: rnd(-10, 60), vy: rnd(0.35, 0.8), ph: rnd(0, 6), c: pick(['#8cc43c', '#a6d04a', '#6aa82e', '#d8c23a']), s: rint(3, 5) });
    for (const l of s.leaves) { l.y += l.vy; l.x += Math.sin(l.ph += 0.05) * 0.9 + 0.35 + (s.react > 0 ? 1.2 : 0); }
    s.leaves = s.leaves.filter(l => l.y < GROUND + 70 && l.x < W + 20);
  }
  for (const d of s.dust) { d.x += d.vx + Math.sin(d.ph += 0.01) * 0.1; d.y += d.vy; if (d.y < 30) d.y = 560; if (d.y > 570) d.y = 40; if (d.x < 0) d.x = W; if (d.x > W) d.x = 0; }
  if (M.steam) {
    for (const [sx, sy] of M.steam) if (t % 9 === 0) s.steam.push({ x: sx + rnd(-3, 3), y: sy, r: 3, a: 0.32, ph: rnd(0, 6) });
    for (const p of s.steam) { p.y -= 0.55; p.x += Math.sin(p.ph += 0.06) * 0.35; p.r += 0.05; p.a -= 0.0042; }
    s.steam = s.steam.filter(p => p.a > 0);
  }
  if (hasFx(M, 'wind') && t % 260 === 0 && Math.random() < 0.7) s.wind.push({ x: -90, y: rnd(30, 300), v: rnd(5, 8), l: rnd(60, 120) });
  for (const w of s.wind) w.x += w.v; s.wind = s.wind.filter(w => w.x < W + 120);
  // tubes: rare short flicker
  if (M.tubes) M.tubes.forEach((_, i) => { if (s.flick[i] > 0) s.flick[i]--; else if (Math.random() < 0.0009) s.flick[i] = rint(3, 9); });
  // projector slide change
  if (M.screens && t % 640 === 0) s.slide = 7; if (s.slide > 0) s.slide--;
  // environment reacts to strong hits / ultimates (visual only; never touches combat data)
  if (B.shake > 6 && s.lastShake <= 6) {
    s.react = 18;
    if (hasFx(M, 'leaves')) for (let i = 0; i < 6; i++) s.leaves.push({ x: rnd(120, W - 120), y: rnd(0, 120), vy: rnd(0.8, 1.6), ph: rnd(0, 6), c: pick(['#8cc43c', '#a6d04a', '#d8c23a']), s: rint(3, 5) });
    for (const d of s.dust) { d.vy += rnd(-0.4, 0.4); d.vx += rnd(-0.5, 0.5); }
  }
  s.lastShake = B.shake; if (s.react > 0) s.react--;
  for (const d of s.dust) { d.vx *= 0.995; d.vy *= 0.995; if (Math.abs(d.vx) < 0.05) d.vx += rnd(-0.01, 0.01); }
}
function drawSway(ctx, L, t, gust) {
  const im = L.img; if (!im) return; const k = im.width / L.w, strip = L.kind === 'grass' ? 8 : 16, sp = L.kind === 'grass' ? 0.05 : 0.032;
  for (let y = 0; y < L.h; y += strip) {
    const hh = Math.min(strip, L.h - y), rel = (y + hh / 2) / L.h;
    const amp = (L.kind === 'grass' ? 1.9 * (1 - rel * 0.8) : 1.15) * gust;
    const off = Math.sin(t * sp + y * 0.05 + L.x * 0.013) * amp + Math.sin(t * sp * 2.3 + y * 0.11) * amp * 0.35;
    ctx.drawImage(im, 0, y * k, im.width, hh * k, L.x + off, L.y + y, L.w, hh);
  }
}
function ambBack(ctx, s, B, M) {
  const t = B.frameT, gust = 0.7 + 0.5 * Math.sin(t * 0.011) * Math.sin(t * 0.0037 + 1) + (s.react > 0 ? 0.6 : 0);
  ctx.save();
  // 1) independently swaying foliage / grass layers
  ctx.imageSmoothingEnabled = true;
  if (M.layers) for (const L of M.layers) drawSway(ctx, L, t, gust);
  ctx.imageSmoothingEnabled = false;
  // 2) moving sun dapple on the ground / walls
  const pat = (M.dapple || M.sun) ? ctx.createPattern(getDapple(), 'repeat') : null;
  const dap = (poly, a, sp) => {
    ctx.save(); ctx.beginPath(); poly.forEach((p, i) => i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])); ctx.closePath(); ctx.clip();
    ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = pat; ctx.globalAlpha = a * (0.65 + 0.35 * Math.sin(t * 0.021 + poly[0][0]));
    ctx.translate(Math.sin(t * 0.007 * sp) * 14 + t * 0.05 * sp, Math.cos(t * 0.006 * sp) * 6); ctx.fillRect(-300, -100, W + 600, H + 200); ctx.restore();
  };
  if (M.dapple) M.dapple.forEach(r => dap([[r[0], r[1]], [r[2], r[1]], [r[2], r[3]], [r[0], r[3]]], 0.075, 1));
  if (M.sun) M.sun.forEach(p => dap(p, 0.11, 0.7));
  // 3) lamps / tubes
  if (M.lamps) M.lamps.forEach(([x, y, rx, ry], i) => { const a = 0.13 + 0.05 * Math.sin(t * 0.03 + i * 1.7) + (s.react > 0 ? 0.12 * s.react / 18 : 0); glow(ctx, x, y, rx * 2.4, ry * 3, a, '255,214,150'); });
  if (M.tubes) M.tubes.forEach(([x, y, rx, ry], i) => { const f = s.flick[i] > 0 ? (s.flick[i] % 2 ? 0.02 : 0.2) : 0.15 + 0.03 * Math.sin(t * 0.04 + i); glow(ctx, x, y, rx * 1.4, ry * 3.2, f, '235,245,255'); });
  // 4) projector beam
  if (M.beam) {
    const [bx, by] = M.beam.src, [rx, ry, rw, rh] = M.beam.rect; ctx.save(); ctx.globalCompositeOperation = 'lighter';
    const g = ctx.createLinearGradient(0, by, 0, ry + rh); g.addColorStop(0, 'rgba(190,225,255,0.10)'); g.addColorStop(1, 'rgba(190,225,255,0.02)'); ctx.fillStyle = g; ctx.globalAlpha = 0.8 + 0.2 * Math.sin(t * 0.05);
    ctx.beginPath(); ctx.moveTo(bx - 14, by); ctx.lineTo(bx + 14, by); ctx.lineTo(rx + rw, ry + rh * 0.6); ctx.lineTo(rx, ry + rh * 0.6); ctx.closePath(); ctx.fill(); ctx.restore();
  }
  // 5) screens
  if (M.screens) M.screens.forEach((sc, i) => drawScreen(ctx, sc, i, t, s));
  // 6) clocks
  if (M.clock) M.clock.forEach(([cx, cy, rx, ry]) => { const a = (t / 60 % 60) / 60 * 6.2832; ctx.strokeStyle = '#2a1a1a'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx + Math.sin(a) * rx * 0.8, cy - Math.cos(a) * ry * 0.8); ctx.stroke(); ctx.fillStyle = '#2a1a1a'; ctx.fillRect(cx - 1.5, cy - 1.5, 3, 3); });
  // 7) steam, falling leaves, dust, wind
  for (const p of s.steam) { ctx.globalAlpha = Math.max(0, p.a); ctx.fillStyle = '#fff'; ctx.fillRect(Math.round(p.x - p.r), Math.round(p.y), Math.round(p.r * 2), Math.round(p.r)); ctx.fillRect(Math.round(p.x - p.r * 0.5), Math.round(p.y - p.r * 0.6), Math.round(p.r), Math.round(p.r * 0.6)); }
  ctx.globalAlpha = 1;
  for (const l of s.leaves) { ctx.fillStyle = l.c; ctx.fillRect(Math.round(l.x), Math.round(l.y), l.s, Math.max(2, l.s - 2)); ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.fillRect(Math.round(l.x), Math.round(l.y) + 1, l.s, 1); }
  for (const d of s.dust) { ctx.globalAlpha = 0.15 + 0.22 * (0.5 + 0.5 * Math.sin(d.ph * 3)); ctx.fillStyle = '#fff1c8'; ctx.fillRect(Math.round(d.x), Math.round(d.y), 2, 2); }
  ctx.globalAlpha = 0.12; ctx.fillStyle = '#fff'; for (const w of s.wind) ctx.fillRect(w.x, w.y, w.l, 1); ctx.globalAlpha = 1;
  ctx.restore();
}
function glow(ctx, x, y, rx, ry, a, rgb) {
  ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.translate(x, y); ctx.scale(1, ry / rx); const g = ctx.createRadialGradient(0, 0, 0, 0, 0, rx);
  g.addColorStop(0, `rgba(${rgb},${a})`); g.addColorStop(1, `rgba(${rgb},0)`); ctx.fillStyle = g; ctx.fillRect(-rx, -rx, rx * 2, rx * 2); ctx.restore();
}
function drawScreen(ctx, sc, i, t, s) {
  const [x, y, w, h] = sc.r; ctx.save(); ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();
  if (sc.kind === 'mon') {
    ctx.fillStyle = `rgba(110,170,255,${0.05 + 0.04 * Math.sin(t * 0.07 + i)})`; ctx.fillRect(x, y, w, h);
    let seed = 11 + i * 7; const rd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, rows = Math.max(3, Math.floor(h / 7));
    for (let r = 0; r < rows; r++) { const ww = (0.25 + rd() * 0.6) * w, ind = (rd() < 0.4 ? 0.12 : 0) * w, yy = y + ((r * 7 + t * 0.18 * (1 + (i % 3) * 0.3)) % (h + 7)) - 3; ctx.fillStyle = `rgba(190,230,255,${0.32 + 0.1 * rd()})`; ctx.fillRect(x + 4 + ind, Math.round(yy), Math.round(ww - ind), 2); }
    if (t % 50 < 28) { ctx.fillStyle = 'rgba(255,255,255,0.7)'; ctx.fillRect(x + w * 0.18, y + h * 0.78, 3, 4); }
  } else if (sc.kind === 'proj') {
    const f = s.slide > 0 ? 0.2 * s.slide / 7 : 0; ctx.fillStyle = `rgba(255,255,255,${0.035 + f + 0.02 * Math.sin(t * 0.09)})`; ctx.fillRect(x, y, w, h);
    ctx.fillStyle = 'rgba(255,255,255,0.05)'; ctx.fillRect(x, y + ((t * 0.6) % (h + 20)) - 10, w, 6);
  } else if (sc.kind === 'led') {
    ctx.fillStyle = `rgba(255,255,255,${0.04 + 0.03 * Math.sin(t * 0.05)})`; ctx.fillRect(x, y, w, h);
    ctx.fillStyle = 'rgba(0,30,60,0.07)'; for (let yy = y; yy < y + h; yy += 3) ctx.fillRect(x, yy, w, 1);
    const sw = ((t * 1.4) % 520) - 120; ctx.globalCompositeOperation = 'lighter'; const g = ctx.createLinearGradient(x + sw, 0, x + sw + 70, 0); g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(0.5, 'rgba(255,255,255,0.20)'); g.addColorStop(1, 'rgba(255,255,255,0)'); ctx.fillStyle = g; ctx.fillRect(x, y, w, h);
  }
  ctx.restore();
}

/* PIXEL-ART EFFECT SPRITES (Queens of Campus update)
   Every sprite is painted once into a tiny canvas, alpha is hard-thresholded and the colours snapped to a small palette, so they scale up
   with nearest-neighbour into real pixel art (no smooth gradients, no plain rectangles). Used by the Haneen / Maryam abilities. */
const PX = (() => {
  const cache = {};
  const PAL = {
    fire: ['#6e1208', '#b52a14', '#ee5a16', '#ff8f1c', '#ffbf2e', '#ffe36a', '#fff7cf'],
    violet: ['#241450', '#4a2da8', '#7a58e6', '#b79cff', '#e6dcff', '#f2c14e', '#ffe9a0', '#2f8fe8', '#8fd8ff', '#ffffff'],
    gold: ['#8a5a10', '#c8921c', '#f2c14e', '#ffe9a0', '#fff7d6'],
    crystal: ['#1d5fb8', '#2f8fe8', '#6cc4ff', '#b6ecff', '#ffffff']
  };
  const rgb = h => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
  function mk(key, w, h, fn, pal) {
    if (cache[key]) return cache[key];
    const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); fn(g, w, h);
    const d = g.getImageData(0, 0, w, h), a = d.data, P = pal && PAL[pal].map(rgb);
    for (let i = 0; i < a.length; i += 4) {
      if (a[i + 3] < 100) { a[i + 3] = 0; continue; } a[i + 3] = 255;
      if (P) { let b = 1e9, bi = 0; for (let k = 0; k < P.length; k++) { const q = P[k], dd = (a[i] - q[0]) ** 2 + (a[i + 1] - q[1]) ** 2 + (a[i + 2] - q[2]) ** 2; if (dd < b) { b = dd; bi = k; } } a[i] = P[bi][0]; a[i + 1] = P[bi][1]; a[i + 2] = P[bi][2]; }
    }
    g.putImageData(d, 0, 0); return (cache[key] = c);
  }
  const poly = (g, pts, col) => { g.fillStyle = col; g.beginPath(); pts.forEach((p, i) => i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])); g.closePath(); g.fill(); };
  const sr = seed => () => (seed = (seed * 16807) % 2147483647) / 2147483647;

  /* --- blue emotional crystal (Crystal Tears) --- */
  const crystal = () => mk('crystal', 20, 30, g => {
    poly(g, [[10, 0], [18, 9], [14, 26], [10, 30], [6, 26], [2, 9]], '#2f8fe8'); poly(g, [[10, 0], [18, 9], [14, 26], [10, 30]], '#6cc4ff');
    poly(g, [[10, 0], [13, 9], [11, 26], [10, 30]], '#b6ecff'); poly(g, [[5, 9], [7, 9], [8, 18], [6, 20]], '#ffffff');
  }, 'crystal');
  /* --- violet blueprint gate with golden structural lines (Persuasive Blueprint) --- */
  const blueprint = f => mk('bp' + f, 44, 56, g => {
    g.fillStyle = '#4a2da8'; g.fillRect(4, 14, 36, 40); g.beginPath(); g.arc(22, 16, 18, Math.PI, 0); g.fill();
    g.strokeStyle = '#b79cff'; g.lineWidth = 1; for (let i = 0; i < 4; i++) { g.beginPath(); g.moveTo(4 + i * 9, 10); g.lineTo(4 + i * 9, 54); g.stroke(); } for (let j = 0; j < 4; j++) { g.beginPath(); g.moveTo(4, 20 + j * 10); g.lineTo(40, 20 + j * 10); g.stroke(); }
    g.fillStyle = '#241450'; g.fillRect(14, 26, 16, 28); g.beginPath(); g.arc(22, 28, 8, Math.PI, 0); g.fill();
    g.strokeStyle = '#f2c14e'; g.lineWidth = 2; g.strokeRect(4, 14, 36, 40); g.beginPath(); g.arc(22, 16, 18, Math.PI, 0); g.stroke(); g.beginPath(); g.moveTo(22, 0); g.lineTo(22, 12); g.stroke();
    g.strokeStyle = '#ffe9a0'; g.lineWidth = 1; g.beginPath(); g.arc(22, 36, 5 + (f % 3), 0, 6.3); g.stroke();
    g.fillStyle = '#ffffff'; g.fillRect(8 + (f * 11) % 26, 16 + (f * 7) % 30, 2, 2);
  }, 'violet');
  /* --- golden academic approval seal --- */
  const seal = () => mk('seal', 40, 40, g => {
    g.fillStyle = '#c8921c'; g.beginPath(); g.arc(20, 20, 19, 0, 6.3); g.fill(); g.fillStyle = '#f2c14e'; g.beginPath(); g.arc(20, 20, 16, 0, 6.3); g.fill();
    g.fillStyle = '#c8921c'; g.beginPath(); g.arc(20, 20, 12, 0, 6.3); g.fill(); g.fillStyle = '#ffe9a0'; g.beginPath(); g.arc(20, 20, 10, 0, 6.3); g.fill();
    g.strokeStyle = '#8a5a10'; g.lineWidth = 3; g.beginPath(); g.moveTo(13, 21); g.lineTo(18, 26); g.lineTo(28, 14); g.stroke();
    for (let i = 0; i < 12; i++) { const a = i / 12 * 6.28; g.fillStyle = '#fff7d6'; g.fillRect(20 + Math.cos(a) * 17.5 - 1, 20 + Math.sin(a) * 17.5 - 1, 2, 2); }
  }, 'gold');
  /* --- solar sphere (Solar Surge) --- */
  const sun = f => mk('sun' + f, 36, 36, g => {
    for (let i = 0; i < 12; i++) { const a = i / 12 * 6.28 + f * 0.13, L = i % 2 ? 14 : 17; g.strokeStyle = i % 2 ? '#ff8f1c' : '#ffbf2e'; g.lineWidth = 2; g.beginPath(); g.moveTo(18 + Math.cos(a) * 9, 18 + Math.sin(a) * 9); g.lineTo(18 + Math.cos(a) * L, 18 + Math.sin(a) * L); g.stroke(); }
    g.fillStyle = '#ee5a16'; g.beginPath(); g.arc(18, 18, 10, 0, 6.3); g.fill(); g.fillStyle = '#ffbf2e'; g.beginPath(); g.arc(18, 18, 8, 0, 6.3); g.fill();
    g.fillStyle = '#ffe36a'; g.beginPath(); g.arc(17, 17, 5, 0, 6.3); g.fill(); g.fillStyle = '#fff7cf'; g.beginPath(); g.arc(16, 16, 2.5, 0, 6.3); g.fill();
  }, 'fire');
  /* --- crescent fire wave from the kicking foot (Phoenix Recovery) --- */
  const firewave = f => mk('fw' + f, 44, 64, g => {
    const r = sr(7 + f * 13);
    for (const [col, k] of [['#b52a14', 1], ['#ee5a16', 0.82], ['#ffbf2e', 0.6], ['#fff0a0', 0.38]]) {
      g.fillStyle = col; g.beginPath(); g.moveTo(8, 2); for (let i = 0; i <= 10; i++) { const t = i / 10, a = -1.15 + t * 2.3; g.lineTo(8 + Math.cos(a) * 30 * k + (i % 2 ? 4 * r() : 0), 32 + Math.sin(a) * 30 * k); }
      for (let i = 10; i >= 0; i--) { const t = i / 10, a = -1.15 + t * 2.3; g.lineTo(8 + Math.cos(a) * (18 * k) , 32 + Math.sin(a) * (24 * k)); } g.closePath(); g.fill();
    }
  }, 'fire');
  /* --- the phoenix (Rise of the Phoenix): wings, neck, crest, flaming tail; 3 flicker frames, faces right --- */
  const phoenix = f => mk('ph' + f, 128, 84, g => {
    const r = sr(31 + f * 17), fl = () => (r() - 0.5) * 5;
    const layer = (col, k, dy) => {
      g.fillStyle = col;
      // tail: three long flame streamers
      for (let t = 0; t < 3; t++) { const y0 = 52 + t * 4 - 4; g.beginPath(); g.moveTo(52, y0); g.quadraticCurveTo(26 + fl(), y0 + 10 * (t - 1) + dy, 2 + fl(), y0 + 16 * (t - 1) + 8); g.quadraticCurveTo(30, y0 + 4 + 10 * (t - 1), 56, y0 + 8 * k); g.fill(); }
      // far wing + near wing (up-swept, feathered)
      for (const [wx, wy, sc] of [[50, 40, 0.9], [60, 44, 1.05]]) {
        g.beginPath(); g.moveTo(wx + 8, wy + 6); for (let i = 0; i < 6; i++) { const a = -2.4 + i * 0.32; g.lineTo(wx + Math.cos(a) * 52 * sc * k + fl(), wy + Math.sin(a) * 46 * sc * k); g.lineTo(wx + Math.cos(a + 0.16) * 32 * sc + 4, wy + Math.sin(a + 0.16) * 28 * sc); }
        g.lineTo(wx + 24, wy + 12); g.closePath(); g.fill();
      }
      // body, neck, head, beak, crest
      g.beginPath(); g.ellipse(70, 52, 24 * k, 13 * k, -0.2, 0, 6.3); g.fill(); g.beginPath(); g.moveTo(84, 46); g.quadraticCurveTo(100, 40, 100, 26); g.lineTo(108, 24); g.lineTo(104, 33); g.quadraticCurveTo(100, 50, 84, 58); g.fill();
      g.beginPath(); g.arc(104, 24, 8 * k, 0, 6.3); g.fill(); poly(g, [[110, 22], [124, 27], [110, 31]], col);
      poly(g, [[98, 18], [92 + fl(), 6], [102, 14], [100, 2 + fl()], [106, 14]], col);
    };
    layer('#b52a14', 1.0, 0); layer('#ee5a16', 0.86, -1); layer('#ffbf2e', 0.66, -2); layer('#fff0a0', 0.4, -3);
    g.fillStyle = '#ffffff'; g.fillRect(104, 21, 3, 3); g.fillStyle = '#1b0a04'; g.fillRect(105, 22, 2, 2);
  }, 'fire');
  /* --- the luminous architectural masterpiece (The Final Jury): steps, colonnade, pediment, dome, side towers --- */
  const cathedral = () => mk('cath', 120, 92, g => {
    const V = '#4a2da8', V2 = '#7a58e6', L = '#b79cff', G = '#f2c14e', Gl = '#ffe9a0', D = '#241450';
    g.fillStyle = D; g.fillRect(6, 84, 108, 8); g.fillStyle = V; g.fillRect(12, 78, 96, 6); g.fillStyle = V2; g.fillRect(18, 72, 84, 6);            // stepped base
    for (const [x, w, h] of [[10, 16, 46], [94, 16, 46]]) { g.fillStyle = V; g.fillRect(x, 72 - h, w, h); g.fillStyle = L; g.fillRect(x + 3, 72 - h + 6, 3, 8); g.fillRect(x + 10, 72 - h + 6, 3, 8); poly(g, [[x - 2, 72 - h], [x + w / 2, 72 - h - 14], [x + w + 2, 72 - h]], G); }   // towers + gold spires
    g.fillStyle = V; g.fillRect(28, 36, 64, 36);                                                                                                       // hall
    for (let i = 0; i < 6; i++) { g.fillStyle = L; g.fillRect(31 + i * 11, 38, 6, 33); g.fillStyle = Gl; g.fillRect(33 + i * 11, 38, 2, 33); }          // columns
    g.fillStyle = G; g.fillRect(26, 32, 68, 6); poly(g, [[24, 32], [60, 8], [96, 32]], V2); poly(g, [[34, 31], [60, 14], [86, 31]], D); poly(g, [[44, 30], [60, 19], [76, 30]], L);   // entablature + pediment
    g.fillStyle = Gl; g.beginPath(); g.arc(60, 24, 4, 0, 6.3); g.fill();
    g.fillStyle = V2; g.beginPath(); g.arc(60, 12, 14, Math.PI, 0); g.fill(); g.fillStyle = G; g.fillRect(46, 11, 28, 2); g.fillStyle = Gl; g.fillRect(58, -2, 4, 10); poly(g, [[56, 0], [60, -8], [64, 0]], G);   // dome + lantern
    g.fillStyle = '#ffffff'; g.fillRect(48, 56, 24, 16); g.fillStyle = Gl; g.fillRect(52, 56, 16, 16); g.fillStyle = D; g.fillRect(58, 56, 4, 16);        // glowing doorway
  }, 'violet');
  const api0 = {};
  PAL.teal = ['#0a3a44', '#127a86', '#2fc4c0', '#8ff0e8', '#e6fffb', '#ffffff', '#2f8fe8'];
  PAL.ink = ['#1a0b22', '#3d1850', '#6e2a86', '#a45cc0', '#f2c14e', '#ffe9a0', '#1f8a5a', '#43d68c', '#f1e4c4'];
  PAL.steel = ['#2a0a14', '#6e1226', '#b3203f', '#e8456b', '#6a7380', '#aab4c2', '#e6edf5', '#ffffff'];
  PAL.circ = ['#0a1230', '#16276b', '#2fd8ff', '#8fecff', '#8a5cff', '#c7b0ff', '#aab4c2', '#ffffff'];
  /* narrow geometric arrow (Blueprint Precision) */
  const geo = f => mk('geo' + f, 52, 18, g => {
    poly(g, [[0, 9], [14, 2], [40, 2], [52, 9], [40, 16], [14, 16]], '#4a2da8'); poly(g, [[8, 9], [16, 5], [38, 5], [46, 9], [38, 13], [16, 13]], '#b79cff'); poly(g, [[16, 8], [40, 8], [40, 10], [16, 10]], '#ffffff');
    g.fillStyle = '#c9d4e6'; for (let i = 0; i < 4; i++) g.fillRect(14 + i * 8 + (f % 2) * 2, 3, 2, 12);
  }, 'violet');
  /* folded translucent architectural planes (Open Design) */
  const planes = f => mk('pl' + f, 60, 64, g => {
    for (let i = 0; i < 3; i++) { const x = 6 + i * 16 + (f % 2) * 2; poly(g, [[x, 8 + i * 4], [x + 22, 0 + i * 4], [x + 22, 52 - i * 4], [x, 60 - i * 4]], i === 1 ? '#8ff0e8' : '#2fc4c0'); g.strokeStyle = '#e6fffb'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(x, 8 + i * 4); g.lineTo(x + 22, i * 4); g.lineTo(x + 22, 52 - i * 4); g.lineTo(x, 60 - i * 4); g.closePath(); g.stroke(); g.fillStyle = '#ffffff'; g.fillRect(x + 5, 14 + i * 4, 2, 30); }
  }, 'teal');
  /* ink line that has hardened into an architectural block (Living Sketch) */
  const inkbolt = f => mk('ib' + f, 56, 40, g => {
    g.fillStyle = '#1a0b22'; g.beginPath(); g.moveTo(0, 20); g.quadraticCurveTo(10, 8 + f % 3 * 2, 24, 20); g.quadraticCurveTo(10, 32, 0, 20); g.fill();
    g.fillStyle = '#6e2a86'; g.fillRect(22, 6, 30, 28); poly(g, [[22, 6], [30, 0], [56, 0], [52, 6]], '#a45cc0'); poly(g, [[52, 6], [56, 0], [56, 28], [52, 34]], '#3d1850');
    g.strokeStyle = '#f2c14e'; g.lineWidth = 1.5; g.strokeRect(22, 6, 30, 28); g.beginPath(); g.moveTo(37, 6); g.lineTo(37, 34); g.moveTo(22, 20); g.lineTo(52, 20); g.stroke(); g.fillStyle = '#43d68c'; g.fillRect(28, 10, 3, 3); g.fillRect(42, 24, 3, 3);
  }, 'ink');
  /* dense burgundy/steel structural formation (Structural Pressure) */
  const press = f => mk('pr' + f, 60, 64, g => {
    g.fillStyle = '#6e1226'; g.fillRect(6, 6, 48, 52); g.fillStyle = '#aab4c2'; for (let i = 0; i < 3; i++) g.fillRect(10 + i * 15, 2, 5, 60);
    for (let j = 0; j < 4; j++) { g.fillStyle = '#6a7380'; g.fillRect(6, 10 + j * 13, 48, 3); } g.strokeStyle = '#e8456b'; g.lineWidth = 2; g.beginPath(); g.moveTo(6, 6); g.lineTo(54, 58); g.moveTo(54, 6); g.lineTo(6, 58); g.stroke();
    g.fillStyle = '#e6edf5'; g.fillRect(24 + (f % 3) * 4, 28, 4, 4); g.strokeStyle = '#e8456b'; g.strokeRect(6, 6, 48, 52);
  }, 'steel');
  /* ground sigil (Ink Impression) / sensor field (Automation Field) */
  const sigil = () => mk('sigil', 64, 20, g => { g.strokeStyle = '#a45cc0'; g.lineWidth = 3; g.beginPath(); g.ellipse(32, 10, 29, 8, 0, 0, 6.3); g.stroke(); g.strokeStyle = '#f2c14e'; g.lineWidth = 2; g.beginPath(); g.ellipse(32, 10, 20, 5, 0, 0, 6.3); g.stroke(); g.fillStyle = '#ffe9a0'; for (let i = 0; i < 6; i++) { const a = i / 6 * 6.28; g.fillRect(32 + Math.cos(a) * 24 - 1, 10 + Math.sin(a) * 6.5 - 1, 3, 3); } g.fillStyle = '#43d68c'; g.fillRect(30, 8, 4, 4); }, 'ink');
  const field = () => mk('field', 64, 20, g => { g.strokeStyle = '#2fd8ff'; g.lineWidth = 3; g.beginPath(); g.ellipse(32, 10, 29, 8, 0, 0, 6.3); g.stroke(); g.strokeStyle = '#8a5cff'; g.lineWidth = 2; g.beginPath(); g.ellipse(32, 10, 18, 5, 0, 0, 6.3); g.stroke(); g.fillStyle = '#ffffff'; for (let i = 0; i < 4; i++) { const a = i / 4 * 6.28 + 0.7; g.fillRect(32 + Math.cos(a) * 29 - 2, 10 + Math.sin(a) * 8 - 2, 4, 4); } g.fillStyle = '#8fecff'; g.fillRect(30, 8, 4, 4); }, 'circ');
  /* campus doorway of light (Campus Shortcut) */
  const door = () => mk('door', 44, 78, g => { g.fillStyle = '#127a86'; g.fillRect(4, 14, 36, 64); g.beginPath(); g.arc(22, 16, 18, Math.PI, 0); g.fill(); g.fillStyle = '#8ff0e8'; g.fillRect(9, 20, 26, 58); g.beginPath(); g.arc(22, 22, 13, Math.PI, 0); g.fill(); g.fillStyle = '#e6fffb'; g.fillRect(15, 30, 14, 48); g.beginPath(); g.arc(22, 30, 7, Math.PI, 0); g.fill(); g.strokeStyle = '#ffffff'; g.lineWidth = 2; g.strokeRect(4, 14, 36, 64); }, 'teal');
  /* ultimate set pieces: all drawn with the same stepped-base language as the cathedral */
  const stage = (key, w, h, fn, pal) => () => mk(key, w, h, fn, pal);
  const pavilion = stage('pav', 124, 84, g => {    // The Perfect Presentation: slide screen + glass pavilion under a folded roof
    g.fillStyle = '#241450'; g.fillRect(4, 78, 116, 6); g.fillStyle = '#4a2da8'; g.fillRect(10, 72, 104, 6);
    for (const x of [14, 38, 62, 86, 108]) { g.fillStyle = '#c9d4e6'; g.fillRect(x, 28, 4, 44); }
    g.fillStyle = '#9fd8ff'; g.fillRect(18, 32, 20, 38); g.fillRect(42, 32, 20, 38); g.fillRect(66, 32, 20, 38); g.fillRect(90, 32, 16, 38); g.fillStyle = '#ffffff'; g.fillRect(20, 34, 3, 34); g.fillRect(68, 34, 3, 34);
    poly(g, [[0, 28], [30, 8], [62, 22], [94, 4], [124, 28]], '#7a58e6'); poly(g, [[6, 28], [30, 14], [62, 26], [94, 10], [118, 28]], '#b79cff'); g.fillStyle = '#e6dcff'; g.fillRect(0, 26, 124, 3);
    g.fillStyle = '#ffffff'; g.fillRect(48, 40, 28, 18); g.fillStyle = '#2f8fe8'; g.fillRect(50, 42, 24, 14); g.fillStyle = '#e6dcff'; g.fillRect(53, 45, 12, 2); g.fillRect(53, 49, 18, 2);
  }, 'violet');
  const masterkey = stage('mk', 120, 96, g => {   // Master Key: a giant arched campus portal with a key emblem
    g.fillStyle = '#0a3a44'; g.fillRect(6, 90, 108, 6); g.fillStyle = '#127a86'; g.fillRect(14, 84, 92, 6);
    g.fillStyle = '#127a86'; g.fillRect(14, 30, 92, 54); g.beginPath(); g.arc(60, 32, 46, Math.PI, 0); g.fill();
    g.fillStyle = '#2fc4c0'; g.fillRect(24, 34, 72, 50); g.beginPath(); g.arc(60, 36, 36, Math.PI, 0); g.fill();
    g.fillStyle = '#e6fffb'; g.fillRect(36, 40, 48, 44); g.beginPath(); g.arc(60, 42, 24, Math.PI, 0); g.fill(); g.fillStyle = '#8ff0e8'; g.fillRect(52, 34, 16, 50);
    g.strokeStyle = '#ffffff'; g.lineWidth = 3; g.beginPath(); g.arc(60, 10, 7, 0, 6.3); g.stroke(); g.fillStyle = '#ffffff'; g.fillRect(58, 17, 4, 18); g.fillRect(58, 26, 9, 3); g.fillRect(58, 32, 7, 3);
    for (const x of [6, 108]) { g.fillStyle = '#0a3a44'; g.fillRect(x, 36, 8, 54); g.fillStyle = '#8ff0e8'; g.fillRect(x + 2, 40, 3, 46); }
  }, 'teal');
  const library = stage('lib', 124, 90, g => {    // The Living Library: bookcases of floating books under a gold arch
    g.fillStyle = '#1a0b22'; g.fillRect(4, 84, 116, 6); g.fillStyle = '#3d1850'; g.fillRect(10, 20, 104, 64);
    g.fillStyle = '#6e2a86'; g.fillRect(14, 24, 96, 58); const cols = ['#a45cc0', '#f2c14e', '#43d68c', '#f1e4c4', '#6e2a86', '#ffe9a0'];
    for (let r = 0; r < 4; r++) { g.fillStyle = '#1a0b22'; g.fillRect(14, 36 + r * 14, 96, 2); for (let i = 0; i < 12; i++) { g.fillStyle = cols[(i * 3 + r * 5) % 6]; g.fillRect(16 + i * 8, 26 + r * 14 + (i % 3), 6, 10 - (i % 3)); } }
    g.fillStyle = '#f2c14e'; g.beginPath(); g.arc(62, 22, 52, Math.PI, 0); g.lineWidth = 4; g.strokeStyle = '#f2c14e'; g.stroke(); g.fillStyle = '#ffe9a0'; g.fillRect(58, 0, 8, 8);
    g.fillStyle = '#f1e4c4'; poly(g, [[44, 66], [62, 60], [80, 66], [80, 80], [62, 74], [44, 80]], '#f1e4c4'); g.fillStyle = '#f2c14e'; g.fillRect(61, 60, 2, 14);
  }, 'ink');
  const deadline = stage('dl', 120, 100, g => {  // Final Deadline: crimson-and-steel frame with a locked-in clock
    g.fillStyle = '#2a0a14'; g.fillRect(4, 94, 112, 6); g.fillStyle = '#6a7380'; g.fillRect(10, 88, 100, 6);
    for (const x of [12, 92]) { g.fillStyle = '#aab4c2'; g.fillRect(x, 14, 16, 74); g.fillStyle = '#e6edf5'; g.fillRect(x + 2, 14, 3, 74); g.fillStyle = '#b3203f'; g.fillRect(x, 40, 16, 4); g.fillRect(x, 64, 16, 4); }
    g.fillStyle = '#6a7380'; g.fillRect(8, 8, 104, 10); g.fillStyle = '#b3203f'; g.fillRect(8, 8, 104, 3); g.fillStyle = '#6e1226'; g.fillRect(30, 22, 60, 62);
    g.fillStyle = '#e6edf5'; g.beginPath(); g.arc(60, 46, 22, 0, 6.3); g.fill(); g.fillStyle = '#2a0a14'; g.beginPath(); g.arc(60, 46, 19, 0, 6.3); g.fill(); g.strokeStyle = '#e8456b'; g.lineWidth = 3; g.beginPath(); g.moveTo(60, 46); g.lineTo(60, 32); g.moveTo(60, 46); g.lineTo(72, 52); g.stroke();
    g.strokeStyle = '#aab4c2'; g.lineWidth = 3; g.beginPath(); g.moveTo(34, 24); g.lineTo(86, 84); g.moveTo(86, 24); g.lineTo(34, 84); g.stroke();
  }, 'steel');
  const override = stage('ov', 124, 90, g => {    // Silent System Override: sensor mast, servo arms and a circuit grid
    g.fillStyle = '#0a1230'; g.fillRect(4, 84, 116, 6); g.fillStyle = '#16276b'; g.fillRect(10, 78, 104, 6);
    g.strokeStyle = '#2fd8ff'; g.lineWidth = 2; for (let i = 0; i < 5; i++) { g.beginPath(); g.moveTo(14 + i * 24, 78); g.lineTo(14 + i * 24, 40 + (i % 2) * 14); g.lineTo(38 + i * 12, 30); g.stroke(); }
    for (const [x, y, r] of [[22, 30, 12], [62, 18, 16], [102, 30, 12]]) { g.fillStyle = '#16276b'; g.beginPath(); g.arc(x, y, r, 0, 6.3); g.fill(); g.strokeStyle = '#8a5cff'; g.lineWidth = 3; g.beginPath(); g.arc(x, y, r - 2, 0, 6.3); g.stroke(); g.fillStyle = '#8fecff'; g.beginPath(); g.arc(x, y, r / 3, 0, 6.3); g.fill(); for (let k = 0; k < 8; k++) { const a = k / 8 * 6.28; g.fillStyle = '#aab4c2'; g.fillRect(x + Math.cos(a) * (r + 2) - 2, y + Math.sin(a) * (r + 2) - 2, 4, 4); } }
    g.fillStyle = '#2fd8ff'; g.fillRect(58, 34, 8, 44); g.fillStyle = '#ffffff'; g.fillRect(60, 36, 3, 40); g.fillStyle = '#8a5cff'; g.fillRect(36, 56, 52, 6);
  }, 'circ');
  Object.assign(api0, { geo, planes, inkbolt, press, sigil, field, door, pavilion, masterkey, library, deadline, override });
  const api = Object.assign({ crystal, blueprint, seal, sun, firewave, phoenix, cathedral, PAL }, api0);
  /* pixel-quantised arc: blocks snapped to a sz-pixel grid, so wave fronts read as real pixel art */
  api.arc = (ctx, cx, cy, r, a0, a1, col, sz = 4, gap = 0) => { ctx.fillStyle = col; const n = Math.max(6, Math.ceil(Math.abs(a1 - a0) * r / sz)); for (let i = 0; i <= n; i++) { if (gap && i % gap === gap - 1) continue; const a = a0 + (a1 - a0) * i / n; ctx.fillRect(Math.round((cx + Math.cos(a) * r) / sz) * sz, Math.round((cy + Math.sin(a) * r) / sz) * sz, sz, sz); } };
  api.shard = (ctx, x, y, s, col, rot) => { ctx.save(); ctx.translate(x, y); ctx.rotate(rot || 0); ctx.fillStyle = col; ctx.beginPath(); ctx.moveTo(0, -s); ctx.lineTo(s * 0.5, 0); ctx.lineTo(0, s * 1.4); ctx.lineTo(-s * 0.5, 0); ctx.closePath(); ctx.fill(); ctx.restore(); };
  api.draw = (ctx, c, x, y, s, flip, a) => { ctx.save(); ctx.imageSmoothingEnabled = false; if (a != null) ctx.globalAlpha = a; ctx.translate(x, y); if (flip) ctx.scale(-1, 1); ctx.drawImage(c, -c.width * s / 2, -c.height * s / 2, c.width * s, c.height * s); ctx.restore(); };
  return api;
})();

/* =====================================================================
   UI: screens, menus, overlays, main loop
   ===================================================================== */
const cv = $('#cv'), ctx = cv.getContext('2d');
ctx.imageSmoothingEnabled = false;
function fit() {
  const s = Math.min(innerWidth / W, innerHeight / H), st = $('#stage');
  st.style.transform = `scale(${s})`; st.style.left = (innerWidth - W * s) / 2 + 'px'; st.style.top = (innerHeight - H * s) / 2 + 'px';
}
addEventListener('resize', fit);
function toggleFS() {
  try {
    if (!document.fullscreenElement && !document.webkitFullscreenElement) { const el = document.documentElement; const r = (el.requestFullscreen || el.webkitRequestFullscreen).call(el); if (r && r.catch) r.catch(() => UI.toast('FULLSCREEN', 'Not allowed in this view')); }
    else (document.exitFullscreen || document.webkitExitFullscreen).call(document);
  } catch (e) { UI.toast('FULLSCREEN', 'Not supported here'); }
}
function drawSpriteIn(c, id, fi, mirror, alt, scaleK = 0.82) {
  const x = c.getContext('2d'), def = CHAR_BY[id], r = def.frames[fi], im = alt ? A.alt[id] : A.atlas[id];
  const sc = c.height * scaleK / SPR_H;
  x.save(); x.imageSmoothingEnabled = true; x.translate(c.width / 2, c.height - 6); x.scale(mirror ? -sc : sc, sc);
  x.drawImage(im, r[0], r[1], r[2], r[3], -r[4], -r[5], r[2], r[3]); x.restore();
}
function drawCover(c, im) {
  const x = c.getContext('2d'), s = Math.max(c.width / im.width, c.height / im.height);
  x.imageSmoothingEnabled = true; x.drawImage(im, (c.width - im.width * s) / 2, 0, im.width * s, im.height * s);
}
const PREVIEW_SEQ = [0, 1, 2, 3, 0, 1, 2, 3, 4, 5, 6, 7, 4, 5, 6, 7, 8, 9, 10, 10, 11, 0, 1, 12, 13, 12, 13, 14, 14, 15];

/* ---------------- generic keyboard navigation ---------------- */
const NAV = {
  items: [], i: 0,
  set(items, i = 0) { this.items = items.filter(b => b && b.style.display !== 'none'); this.i = i; this.hl(); this.items.forEach((b, k) => { b.onmouseenter = () => { if (this.items.includes(b) && this.i !== this.items.indexOf(b)) { this.i = this.items.indexOf(b); this.hl(); SFX.hover(); } }; }); },
  hl() { this.items.forEach((b, k) => b.classList.toggle('sel', k === this.i)); },
  move(d) { if (!this.items.length) return; this.i = (this.i + d + this.items.length) % this.items.length; this.hl(); SFX.hover(); },
  ok() { const b = this.items[this.i]; if (b) b.click(); }
};

/* ---------------- Squad tournament: 2-8 players, knockout bracket, humans and CPUs ---------------- */
const TOUR = {
  t: null, cur: null, setup: null,
  esc(v) { return String(v).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); },
  fresh() { return { n: 4, rows: Array.from({ length: 8 }, (_, i) => ({ name: 'PLAYER ' + (i + 1), ci: -1, cpu: false })) }; },
  render() { if (this.t) this.bracket(); else this.form(); },
  form() {
    const su = this.setup || (this.setup = this.fresh()), P = $('#tourPanel');
    const opts = sel => '<option value="-1">RANDOM</option>' + CHARS.map((c, i) => `<option value="${i}" ${i === sel ? 'selected' : ''}>${this.esc(c.name)}</option>`).join('');
    P.innerHTML = `<button class="sbtn close nav">CLOSE [ESC]</button><h2>SQUAD TOURNAMENT</h2>
      <p>Knockout bracket for the whole squad. Each player keeps one fighter for the whole tournament. Tick CPU for missing players (CPU vs CPU matches are decided instantly).</p>
      <div class="cfrow"><b>PLAYERS</b><select id="tnN">${[2, 3, 4, 5, 6, 7, 8].map(n => `<option ${n === su.n ? 'selected' : ''}>${n}</option>`).join('')}</select><button class="sbtn" id="tnRnd">ALL RANDOM FIGHTERS</button></div>
      ${su.rows.slice(0, su.n).map((r, i) => `<div class="cfrow"><b>#${i + 1}</b><input type="text" maxlength="14" data-tn="${i}" value="${this.esc(r.name)}"><select data-tc="${i}">${opts(r.ci)}</select><label><input type="checkbox" data-tu="${i}" ${r.cpu ? 'checked' : ''}> CPU</label></div>`).join('')}
      <div id="tnMsg" style="color:#ffdf40;font-size:22px;min-height:26px"></div>
      <div class="cfrow"><button class="sbtn nav" id="tnGo">START TOURNAMENT</button></div>`;
    P.querySelector('.close').onclick = () => UI.close();
    $('#tnN').onchange = e => { su.n = +e.target.value; this.form(); };
    $('#tnRnd').onclick = () => { su.rows.forEach(r => r.ci = -1); SFX.click(); this.form(); };
    P.querySelectorAll('[data-tn]').forEach(el => el.oninput = () => su.rows[+el.dataset.tn].name = el.value);
    P.querySelectorAll('[data-tc]').forEach(el => el.onchange = () => su.rows[+el.dataset.tc].ci = +el.value);
    P.querySelectorAll('[data-tu]').forEach(el => el.onchange = () => su.rows[+el.dataset.tu].cpu = el.checked);
    $('#tnGo').onclick = () => this.start();
    NAV.set([...P.querySelectorAll('.sbtn.nav')]);
  },
  start() {
    const su = this.setup, rows = su.rows.slice(0, su.n);
    if (rows.every(r => r.cpu)) { $('#tnMsg').textContent = 'At least one player must be human.'; SFX.deny(); return; }
    const players = rows.map((r, i) => ({ name: (r.name.trim() || 'PLAYER ' + (i + 1)).toUpperCase().slice(0, 14), ci: r.ci >= 0 ? r.ci : rint(0, CHARS.length - 1), cpu: r.cpu }));
    const order = players.map((_, i) => i).sort(() => Math.random() - 0.5);
    let size = 2; while (size < players.length) size *= 2;
    const first = []; for (let i = 0; i < size / 2; i++) first.push({ a: order[i], b: order[size - 1 - i] != null && size - 1 - i < order.length ? order[size - 1 - i] : null, w: null });
    this.t = { players, rounds: [first], champ: null }; SFX.ready(); this.advance(); this.bracket();
  },
  advance() {
    const T = this.t;
    for (;;) {
      const R = T.rounds[T.rounds.length - 1];
      for (const m of R) {
        if (m.w != null) continue;
        if (m.b == null) { m.w = m.a; m.bye = true; }
        else if (T.players[m.a].cpu && T.players[m.b].cpu) { m.w = Math.random() < 0.5 ? m.a : m.b; m.sim = true; }
      }
      if (R.some(m => m.w == null)) return;
      if (R.length === 1) { T.champ = R[0].w; return; }
      const nx = []; for (let i = 0; i < R.length; i += 2) nx.push({ a: R[i].w, b: R[i + 1].w, w: null });
      T.rounds.push(nx);
    }
  },
  nextMatch() { const T = this.t; if (!T || T.champ != null) return null; return T.rounds[T.rounds.length - 1].find(m => m.w == null) || null; },
  roundName(ri) { const n = this.t.rounds.length, left = this.t.rounds[ri].length; return left === 1 ? 'FINAL' : left === 2 ? 'SEMI-FINALS' : left === 4 ? 'QUARTER-FINALS' : 'ROUND ' + (ri + 1); },
  bracket() {
    const T = this.t, P = $('#tourPanel'), nm = this.nextMatch(), pl = T.players;
    const box = (pi, m) => { if (pi == null) return '<div class="tslot bye">BYE</div>'; const p = pl[pi], c = CHARS[p.ci], won = m.w === pi, lost = m.w != null && m.w !== pi; return `<div class="tslot ${won ? 'won' : ''} ${lost ? 'lost' : ''}"><canvas width="34" height="34" data-tp="${c.id}"></canvas><span><b>${this.esc(p.name)}</b>${p.cpu ? ' <i>CPU</i>' : ''}<br><small style="color:${c.col}">${this.esc(c.name)}</small></span></div>`; };
    const cols = T.rounds.map((R, ri) => `<div class="tcol"><div class="thd">${this.roundName(ri)}</div>${R.map(m => `<div class="tmatch ${m === nm ? 'next' : ''}">${box(m.a, m)}${box(m.b, m)}${m.sim ? '<div class="tnote">CPU vs CPU: decided instantly</div>' : ''}</div>`).join('')}</div>`).join('');
    let head = '';
    if (T.champ != null) {
      const p = pl[T.champ], c = CHARS[p.ci], im = A.full[c.id];
      head = `<div class="tchamp"><img src="${im && im.src ? im.src : ''}"><div><div class="tcl">CHAMPION</div><div class="tcn">${this.esc(p.name)}</div><div style="color:${c.col};font-size:24px">with ${this.esc(c.name)}</div></div></div>`;
      if (!T.cheered) { T.cheered = true; SFX.victory(); }
    }
    const btn = nm ? `<button class="sbtn nav" id="tnPlay">PLAY: ${this.esc(pl[nm.a].name)} VS ${this.esc(pl[nm.b].name)}</button>` : `<button class="sbtn nav" id="tnNew">NEW TOURNAMENT</button>`;
    P.innerHTML = `<button class="sbtn close nav">CLOSE [ESC]</button><h2>SQUAD TOURNAMENT</h2>${head}<div class="tbr">${cols}</div>
      <div class="cfrow" style="margin-top:12px">${btn}<button class="sbtn nav" id="tnQuit">${T.champ != null ? 'BACK TO MENU' : 'ABANDON'}</button></div>`;
    P.querySelector('.close').onclick = () => UI.close();
    P.querySelectorAll('canvas[data-tp]').forEach(cv => { try { drawCover(cv, A.portrait[cv.dataset.tp]); } catch (e) { } });
    if (nm) $('#tnPlay').onclick = () => this.play(nm); else $('#tnNew').onclick = () => { this.t = null; SFX.click(); this.form(); };
    $('#tnQuit').onclick = () => { if (T.champ == null) { const b = $('#tnQuit'); if (!b.dataset.armed) { b.dataset.armed = 1; b.textContent = 'SURE? PRESS AGAIN'; return; } } this.t = null; this.cur = null; UI.close(); };
    NAV.set([...P.querySelectorAll('.sbtn.nav')].reverse().sort((x, y) => (y.id === 'tnPlay' || y.id === 'tnNew') - (x.id === 'tnPlay' || x.id === 'tnNew')));
  },
  play(m) {
    const pl = this.t.players; let a = m.a, b = m.b;
    if (pl[a].cpu && !pl[b].cpu) [a, b] = [b, a];
    this.cur = { m, slots: [a, b], tags: [pl[a].name, pl[b].cpu ? 'CPU' : pl[b].name] };
    G.mode = pl[b].cpu ? 'cpu' : '2p'; G.pick = [pl[a].ci, pl[b].ci]; G.arena = rint(0, ARENAS.length - 1);
    UI.closeAll(); SFX.ready(); G.toVS();
  },
  record(B) {
    const c = this.cur; if (!c) return false; this.cur = null;
    const w = B.wins[0] >= 2 ? 0 : 1; c.m.w = c.slots[w]; this.advance();
    const btns = $('#resBtns'); if (btns) {
      const T = this.t; btns.innerHTML = `<button class="mbtn" data-act="tour">${T.champ != null ? 'SEE THE CHAMPION' : 'BACK TO THE BRACKET'}</button>`;
      const b = btns.firstChild; b.onclick = () => { SFX.click(); G.toMenu(); UI.open('ov-tour'); }; NAV.set([b]);
    }
    return true;
  }
};
/* ---------------- Story mode: "The Rival University Invasion" ----------------
   Cutscenes (scene art or an arena behind talking full-body portraits) -> fight -> post-fight scene -> campus map.
   Voice lines: assets/voices/<code>.mp3, played only when the code is listed in window.STORY_VOICES. */
const STORY_FIGHTERS = [
  { id: 'st_zaid', name: 'ZAID', title: 'THE NEW GUY', bio: 'Falcon University spy. Spent one week pretending to be a new student.', col: '#ff3b4e', col2: '#c9c9d4', stat: 'rusher', moves: [{ t: 'dash', name: 'VANISH' }, { t: 'stun', name: 'STICKY TRAP' }, { t: 'fan', name: 'DECOY' }], ult: { art: 'gadgets', name: 'COVER BLOWN' }, intro: 'Hi! I am the new student.', win: 'NOBODY NOTICED ME... AS USUAL.' },
  { id: 'st_rima', name: 'RIMA', girl: true, title: 'CODE BLUE', bio: 'Falcon medical student, bronze rank. Cold, precise, carries a syringe her own size.', col: '#ff4d6d', col2: '#ffffff', stat: 'balanced', moves: [{ t: 'bolt', name: 'INJECTION' }, { t: 'stun', name: 'BANDAGE WRAP' }, { t: 'blast', name: 'STETHO SHOCK' }], ult: { art: 'stars', name: 'EMERGENCY ROOM' }, intro: 'Open wide. Small sting.', win: 'PATIENT STATUS: OUT OF SERVICE.' },
  { id: 'st_khaled', name: 'KHALED', title: 'THE WALL', bio: 'Falcon team captain, silver rank. Loud, huge, proud.', col: '#ff2a2a', col2: '#c0c0c0', stat: 'tank', moves: [{ t: 'slow', name: 'FOUL!' }, { t: 'orb', name: 'FIRE SHOT' }, { t: 'dash', name: 'SHOULDER CHARGE' }], ult: { art: 'bricks', name: 'RED CARD' }, intro: 'This pitch is mine!', win: 'I AM THE WALL!' },
  { id: 'st_omar', name: 'OMAR', title: 'OBJECTION', bio: 'Falcon law student, gold rank, the dean\'s right hand.', col: '#e8b53a', col2: '#b0122a', stat: 'zoner', moves: [{ t: 'stun', name: 'OBJECTION!' }, { t: 'slam', name: 'ORDER IN COURT' }, { t: 'fan', name: 'CASE FILES' }], ult: { art: 'chess', name: 'GUILTY!' }, intro: 'OBJECTION!', win: 'COURT IS ADJOURNED.' },
  { id: 'st_dean', name: 'DEAN SAQR', title: 'THE FALCON DEAN', bio: 'Dean of Falcon University. Expelled from this campus years ago.', col: '#d4a52c', col2: '#8a0f1f', stat: 'balanced', hp: 130, moves: [{ t: 'orb', name: 'SUMMON' }, { t: 'buff', name: "DEAN'S ORDER" }, { t: 'fan', name: 'REJECTION LETTERS' }], ult: { art: 'symbols', name: 'EXPELLED!' }, intro: 'Your campus... is mine now.', win: 'EXPELLED. PERMANENTLY.' },
  { id: 'st_dean2', name: 'DEAN SAQR', title: 'THE BLACK ROBE', bio: 'The dean, unleashed.', col: '#ff2440', col2: '#ffcf3a', stat: 'glass', hp: 130, moves: [{ t: 'dash', name: 'FALCON DIVE' }, { t: 'slam', name: 'DARK SEMESTER' }, { t: 'orb', name: 'FINAL WARNING' }], ult: { art: 'stars', name: 'PERMANENT EXPULSION' }, intro: 'Enough games!', win: 'EXPELLED. PERMANENTLY.' }
];
/* who is who: speaker key -> fighter id + Arabic display name */
const ST_WHO = {
  mohamed: ['mohamed_ahmed', 'محمد أحمد'], azazy: ['azazy', 'عزازي'], yazan: ['yazan', 'يزن'], obaid: ['obaid', 'عبيد'], doctor: ['kind_overclocker', 'الدكتور'],
  dean: ['st_dean', 'العميد صقر'], dean2: ['st_dean2', 'العميد صقر'], zaid: ['st_zaid', 'زيد'], rima: ['st_rima', 'ريما'], khaled: ['st_khaled', 'خالد'], omar: ['st_omar', 'عمر'],
  champion: ['st_champ', 'بطل الصقر'], friend: [null, null], traitor: [null, null], narrator: [null, 'الراوي']
};
const ST_HEROES = ['mohamed', 'azazy', 'yazan', 'obaid', 'doctor'];
const ST_ZONES = {
  gate: [0.267, 0.9, 'MAIN GATE'], lab: [0.428, 0.68, 'COMPUTER LAB'], cafe: [0.222, 0.59, 'CAFETERIA'], studio: [0.283, 0.425, 'ARCHITECTS STUDIO'],
  field: [0.889, 0.237, 'FOOTBALL PITCH'], eng: [0.589, 0.72, 'ENGINEERING'], tree: [0.387, 0.573, 'THE SACRED TREE'], hall: [0.55, 0.39, 'GRAND HALL'], roof: [0.55, 0.27, 'ROOFTOP']
};
/* ===== STORY SCRIPT v3: a 9-episode series, every character in their own dialect =====
   Syrian: Mohamed, Yazan, the friend (Ramy), the traitor (Agdda7), Zaid, Rima, the narrator
   Egyptian: the doctor, Obaid, Azazy, Khaled, Omar, the champion (Obaid's mirror)
   Dean Saqr: a mix of Syrian and Egyptian
   line  = [voiceCode, who, text, shot, extra]
     shot  = "camera expression flags"
       camera: W wide · T two-shot · M medium · C close-up · O over-the-shoulder
       expression: n neutral · a angry · p smug · s smile · o shocked · d sad
       flags: z slow push-in · Z fast push-in · s shake (+impact hit) · l low angle · t dutch tilt
     extra = { scene, mus } optional: background scene key, music cue from here on
   video = ['@clip', narrationCode?, narrationText?]   narration is spoken over the clip */
const ST_MOUTH = { n: [0, 1, 2], d: [0, 1, 2], o: [1, 1, 2], a: [4, 4, 2], p: [5, 1, 2], s: [5, 1, 2] };
const STORY_CH = [
  { zone: 'gate', ep: 0, title: 'THE INVASION', atitle: 'الغزو', sub: 'وصلت باصات جامعة الصقر', scene: 'scene_buses', mus: 'epic',
    pre: [
      ['@v04_falcon_flags', 'n0_01', 'هليوبوليس... كان يوم عادي. آخر يوم عادي.'],
      ['@v01_buses_arrive', 'n0_02', 'سبع باصات سودا، وعليها شعار الصقر.'],
      ['@v02_dean_rises'],
      ['e0_01', 'dean', 'صباح الخير يا هليوبوليس! أنا العميد صقر، عميد جامعة الصقر.', 'C p l', { mus: 'villain' }],
      ['e0_02', 'dean', 'من النهارده، جامعتكن صارت إلنا. سبع أماكن... وسبع أبطال.', 'M p z'],
      ['e0_03', 'dean', 'إربحوا السبعة، ومنمشي. بس لو خسرتوا واحد... جامعتكن هتبقى موقف لباصاتنا.', 'C s s'],
      ['@v03_students_shock'],
      ['e0_04', 'mohamed', 'لحظة لحظة! ما حدا قلّي إنّو في ضيوف اليوم... أهلا وسهلا يا شباب!', 'M s', { mus: 'comic' }],
      ['e0_05', 'yazan', 'محمد، هدول مو ضيوف، هدول احتلال! هلّق ببعتلكن ملخّص.', 'T n'],
      ['e0_06', 'azazy', 'ملخّص إيه بس يا يزن؟ الواي فاي وقع، وكل الشاشات عليها صقر!', 'O p'],
      ['e0_07', 'obaid', 'بالمنطق كده... محدّش بيدخل جامعة بسبع أتوبيسات، إلا لو معاه الخريطة بتاعتها.', 'M n', { mus: 'tension' }],
      ['e0_08', 'doctor', 'صقر... إنت ما اتغيّرتش خالص.', 'M o z'],
      ['e0_09', 'dean', 'الدكتور! لسّاتك هون؟ تمام أوي. هتتفرّج على جامعتك وهي عم توقع... حجر حجر.', 'C p', { mus: 'villain' }],
      ['e0_10', 'doctor', 'يا ولاد، أول حاجة لازم نعرف دخلوا إزّاي. عزازي، روح على المعمل حالاً.', 'C a', { mus: 'hero' }],
      ['e0_11', 'azazy', 'دقيقتين... وأكون جوّه السيستم.', 'M p z']],
    cliff: ['n0_03', 'وهيك بلّشت الحرب... على جامعتنا.'] },

  { zone: 'lab', ep: 1, title: 'CHAPTER 1 · THE NEW GUY', atitle: 'الطالب الجديد', sub: 'عزازي ضد زيد', arena: 'computer_lab', hero: 'azazy', opp: 'zaid', mus: 'tension',
    recap: ['n1_01', 'بالحلقة الماضية: العميد صقر احتلّ جامعتنا... وطلع بيعرف الدكتور.'],
    pre: [
      ['@v05_lab_hacked'],
      ['e1_01', 'azazy', 'الشاشات بتفتح لوحدها... في حد جوّه السيستم، وبيضحك عليّا كمان!', 'M n'],
      ['@v06_zaid_reveal'],
      ['e1_02', 'zaid', 'أستاذ عزازي! أنا زيد، الطالب الجديد. ما تذكّرتني؟ بقعد بآخر صف.', 'C s', { mus: 'comic' }],
      ['e1_03', 'azazy', 'طالب جديد بقالك أسبوع، ومعاك صلاحيات أدمن؟ ده مش باج يا زيد... ده جاسوس.', 'O p z', { mus: 'tension' }],
      ['e1_04', 'zaid', 'كشفتني؟ عادي. كنت عم بيع ملفاتكن للعميد بالكيلو.', 'C p'],
      ['e1_05', 'azazy', 'ملفاتي أنا؟! خلاص... هنعمل ريستارت. ليك إنت.', 'C a s', { mus: 'hero' }]],
    post: [
      ['e1_06', 'zaid', 'خلص خلص! أنا مجرّد ناقل... ما بعرف شي!', 'M o s', { mus: 'tension' }],
      ['e1_07', 'azazy', 'الخريطة اللي معاكم... مين اللي إدّاهالكم؟', 'C a'],
      ['e1_08', 'zaid', 'حدا منكن... حدا بيقعد معكن كل يوم.', 'C o'],
      ['@v07_zaid_vanish'],
      ['e1_09', 'azazy', 'حد مننا؟... لازم الدكتور يعرف دلوقتي.', 'M a z']],
    cliff: ['n1_02', 'في خاين بيناتنا... ولسّا في ستّ أماكن.'] },

  { zone: 'cafe', ep: 2, title: 'CHAPTER 2 · CODE BLUE', atitle: 'كود أزرق', sub: 'محمد أحمد ضد ريما', arena: 'cafeteria', hero: 'mohamed', opp: 'rima', mus: 'comic',
    recap: ['n2_01', 'بالحلقة الماضية: الجاسوس هرب، وترك وراه سؤال... مين الخاين؟'],
    pre: [
      ['@v08_cafe_closed'],
      ['e2_01', 'mohamed', 'صباح الخير يا شباب الكافيتريا! ...ليش ما حدا عم يردّ السلام؟', 'M s'],
      ['@v09_rima_enters'],
      ['e2_02', 'rima', 'الكافيتريا مسكّرة بأمر العميد. التشخيص: جوع حاد عند كل الطلاب.', 'C n l', { mus: 'tension' }],
      ['e2_03', 'mohamed', 'إنتي ما بتعرفيني؟ أنا محمد أحمد! كل الجامعة بتسلّم عليّ!', 'T o', { mus: 'comic' }],
      ['e2_04', 'rima', 'ما عندي وقت للمشاهير. عندي إبرة على قياسك.', 'C s'],
      ['e2_05', 'mohamed', 'طيب... بس قبل الإبرة، فيني سلّم عليكي؟', 'M s'],
      ['e2_06', 'rima', 'لأ.', 'C n', { mus: 'hero' }]],
    post: [
      ['e2_07', 'rima', 'الحالة... حرجة. لازم إنسحب.', 'M a', { mus: 'tension' }],
      ['@v10_dean_letter'],
      ['e2_08', 'mohamed', 'ريما، وقعت منك ورقة... هاد خطّ إيد العميد!', 'C o'],
      ['e2_09', 'mohamed', 'مكتوب: الكود مع الشارة الفضية... والمفتاح الأخير مع صاحبكن.', 'C o z'],
      ['e2_10', 'rima', 'أنا رتبتي برونزية بس. استنّى لتشوف الفضّي... والدهبي.', 'O p']],
    cliff: ['n2_02', 'صاحبكن؟... مين قصدو؟'] },

  { zone: 'studio', ep: 3, title: 'CHAPTER 3 · A FRIEND?', atitle: 'صاحب؟', sub: 'يزن ضد [الصاحب]', arena: 'architects', hero: 'yazan', opp: 'friend', mus: 'sad',
    recap: ['n3_01', 'بالحلقة الماضية: رسالة العميد قالت... المفتاح الأخير مع صاحبكن.'],
    pre: [
      ['@v11_studio_friend'],
      ['e3_01', 'yazan', '[الصاحب]؟! قلّي إنّك جاي تنقذ المرسم.', 'C o s'],
      ['e3_02', 'friend', 'آسف يا يزن. العميد وعدني إنّو مشروعي ياخد أعلى علامة.', 'M n'],
      ['e3_03', 'yazan', 'علامة؟! أنا كل أسبوع ببعتلك الملخّص... وهيك بتردّها؟', 'C d z'],
      ['e3_04', 'friend', 'إنت ما بتعرف شو يعني تسهر شهر على مشروع، وغيرك ياخد العلامة!', 'C a', { mus: 'tension' }],
      ['e3_05', 'yazan', 'بعرف. بس بعرف كمان إنّو الصحاب ما بينباعوا بعلامة.', 'C a z', { mus: 'hero' }]],
    post: [
      ['e3_06', 'friend', 'معك حق... ضحك عليّ.', 'M d', { mus: 'sad' }],
      ['e3_07', 'friend', 'بس مو أنا يلّي بعت الخريطة. شفت [الخاين] بالكراج، عم يحكي مع زيد.', 'C n', { mus: 'tension' }],
      ['e3_08', 'yazan', '[الخاين]؟... مستحيل! هاد صاحب محمد من أول يوم.', 'C o Zs'],
      ['e3_09', 'yazan', 'ما رح قول لمحمد... مو قبل ما اتأكّد.', 'C d z', { mus: 'sad' }]],
    cliff: ['n3_02', 'أصعب سرّ... هو يلّي بتخاف تقولو لصاحبك.'] },

  { zone: 'field', ep: 4, title: 'CHAPTER 4 · THE WALL', atitle: 'الجدار', sub: 'عبيد ضد خالد', arena: 'st_field', hero: 'obaid', opp: 'khaled', mus: 'hero',
    recap: ['n4_01', 'بالحلقة الماضية: يزن عرف اسم الخاين... وقرّر يسكت.'],
    pre: [
      ['@v12_khaled_kick'], ['@v13_obaid_ready'],
      ['e4_01', 'khaled', 'الملعب ده بقى بتاعنا! مين عنده الجرأة يلعب؟!', 'C a s'],
      ['e4_02', 'obaid', 'كل حركة ليها رد. وحركاتك... مكشوفة من هنا.', 'M n'],
      ['e4_03', 'khaled', 'إنت معيد! الملعب مش مدرّج محاضرات يا أستاذ!', 'T s', { mus: 'comic' }],
      ['e4_04', 'obaid', 'صح. في المدرّج بشرح... وهنا بطبّق.', 'C p z', { mus: 'hero' }]],
    post: [
      ['e4_05', 'khaled', 'مستحيل! أنا الحيطة! والحيطة عمرها ما تقع!', 'M o s'],
      ['@v14_silver_badge'],
      ['e4_06', 'obaid', 'الشارة الفضية... وراها أربع أرقام. ده كود بوابة القاعة الكبرى.', 'C p z', { mus: 'tension' }],
      ['@v15_balcony'],
      ['e4_07', 'dean', 'برافو عليك يا معيد. أربعة من سبعة... بس الطريق لسّا طويل.', 'C p l', { scene: 'scene_balcony', mus: 'villain' }],
      ['e4_08', 'dean', 'إسألوا الدكتور بتاعكن ليش أنا هون. هو عارف كل حاجة.', 'C s z', { scene: 'scene_balcony' }]],
    cliff: ['n4_02', 'شو يلّي عم يخبّيه الدكتور؟'] },

  { zone: 'eng', ep: 5, title: 'CHAPTER 5 · OBJECTION!', atitle: 'اعتراض!', sub: 'الدكتور ضد عمر', arena: 'engineering', hero: 'doctor', opp: 'omar', mus: 'tension',
    recap: ['n5_01', 'بالحلقة الماضية: العميد قال إنّو الدكتور بيعرف السبب... والدكتور ساكت.'],
    pre: [
      ['@v16_objection'],
      ['e5_01', 'omar', 'اعتراض! ممنوع حد يدخل مبنى الهندسة بعد الساعة خمسة!', 'C a t'],
      ['e5_02', 'doctor', 'اتفضّل اقعد يا ابني. النهارده عندنا امتحان عملي... ومفيش إعادة.', 'M s', { mus: 'comic' }],
      ['e5_03', 'omar', 'إنت تعرف مين العميد صقر؟ كان طالب هنا... واترفد!', 'C p', { mus: 'tension' }],
      ['e5_04', 'doctor', 'عارف. كنت معاه في نفس الدفعة... وعلى نفس الدكّة.', 'C n z', { mus: 'hero' }]],
    post: [
      ['e5_05', 'omar', 'الحكم... ضدّي أنا؟', 'M o t'],
      ['@v17_flashback'],
      ['e5_06', 'doctor', 'صقر كان أذكى واحد في الدفعة. بس في مشروع التخرّج... غشّ. وأنا اللي كشفته.', 'C d', { mus: 'sad' }],
      ['@v18_dean_expelled'],
      ['e5_07', 'doctor', 'اترفد تحت المطر، ولحد النهارده ما سامحنيش. هو مش جاي ياخد الجامعة... جاي ياخدني أنا.', 'C a z']],
    cliff: ['n5_02', 'الحقيقة طلعت... بس الجرح لسّا مفتوح.'] },

  { zone: 'tree', ep: 6, title: 'CHAPTER 6 · THE TRAITOR', atitle: 'الخاين', sub: 'محمد أحمد ضد [الخاين]', arena: 'sacred_tree', hero: 'mohamed', opp: 'traitor', mus: 'sad',
    recap: ['n6_01', 'بالحلقة الماضية: عرفنا سرّ العميد. هلّق... إجا دور الخاين.'],
    pre: [
      ['@v19_tree_traitor'],
      ['e6_01', 'mohamed', '[الخاين]... يزن قلّي. ما صدّقتو. قلّي إنّو كذب.', 'C d'],
      ['e6_02', 'traitor', 'ما كذب. العميد وعدني بمنحة. هون ما حدا شايفني... الكل شايفينك إنت.', 'M a', { mus: 'tension' }],
      ['e6_03', 'mohamed', 'كل الجامعة بتسلّم عليّ... بس إنت كنت أول واحد سلّم عليه كل يوم.', 'C d z', { mus: 'sad' }],
      ['e6_04', 'traitor', 'وهاد هو الموضوع! دايماً إنت! اليوم بدّي أثبت إنّي أحسن منك!', 'C a s', { mus: 'hero' }]],
    post: [
      ['e6_05', 'traitor', 'أنا آسف يا محمد... خود هالكرت، بيفتح القاعة الكبرى.', 'M d', { mus: 'sad' }],
      ['@v20_keycard'],
      ['e6_06', 'mohamed', 'مو مهم الكرت... المهم إنّك رجعت معنا.', 'C s']],
    cliff: ['n6_02', 'صاحب رجع... وصار معنا الكود والكرت.'] },

  { zone: 'hall', ep: 7, title: 'CHAPTER 7 · THE MIRROR', atitle: 'المراية', sub: 'عبيد ضد بطل الصقر', arena: 'abu_al_eish', hero: 'obaid', opp: 'champion', mus: 'tension',
    recap: ['n7_01', 'بالحلقة الماضية: الخاين رجع، والكرت صار معنا. والقاعة الكبرى ناطرتنا.'],
    pre: [
      ['@v21_hall_doors'],
      ['e7_01', 'obaid', 'القاعة فاضية... بس في حد واقف على المسرح.', 'M n'],
      ['@v22_mirror_champion'],
      ['e7_02', 'champion', 'كل حركة ليها رد... وأنا الرد على كل حركاتك.', 'C p', { mus: 'villain' }],
      ['e7_03', 'obaid', 'نسخة منّي؟ بالمنطق... لو إنت عارف حركاتي، فأنا عارف أخطائي.', 'O p z'],
      ['e7_04', 'champion', 'أنا معنديش أخطاء.', 'C a'],
      ['e7_05', 'obaid', 'ودي أول غلطة.', 'C p Z', { mus: 'hero' }]],
    post: [
      ['e7_06', 'obaid', 'خلصت. الطريق للسطح مفتوح.', 'M n', { mus: 'tension' }],
      ['e7_07', 'doctor', 'يا ولاد... المرة دي أنا طالع معاكم. دي معركتي قبل ما تكون معركتكم.', 'M a z', { mus: 'hero' }]],
    cliff: ['n7_02', 'وصلنا للنهاية... فوق، على السطح.'] },

  { zone: 'roof', ep: 8, title: 'FINAL · THE FALCON DEAN', atitle: 'العباية السودا', sub: 'الكل ضد العميد صقر', arena: 'st_roof', hero: null, opp: 'dean', boss: true, mus: 'villain',
    recap: ['n8_01', 'الحلقة الأخيرة.'],
    pre: [
      ['@v23_squad_rooftop'], ['@v24_dean_rooftop'],
      ['e8_01', 'dean', 'وصلتوا أخيراً... وجبتوا الدكتور معاكن. حلو أوي.', 'C p l'],
      ['e8_02', 'doctor', 'كفاية يا صقر. الولاد ملهمش دعوة باللي حصل بينّا من عشرين سنة.', 'M a'],
      ['e8_03', 'dean', 'إنت السبب إنّي اترفدت! والنهارده رح تتفرّج على طلابك وهمّ بيخسروا!', 'C a s'],
      ['e8_04', 'yazan', 'ببعتلك ملخّص يا عميد: سبعة من سبعة... وإنت التامن.', 'T p', { mus: 'hero' }],
      ['e8_05', 'mohamed', 'وقبل ما نبلّش... مرحبا يا عميد! هاد آخر سلام رح تسمعو منّي.', 'M s'],
      ['e8_06', 'dean', 'كل حركات طلابي صارت معايا. يلّا تعالوا!', 'C s z', { mus: 'epic' }]],
    mid: [
      ['e8_07', 'dean2', 'خلص اللعب! جه وقت... العباية السودا!', 'C a s'],
      ['@v25_transformation'],
      ['e8_08', 'mohamed', 'يا شباب! كلنا مع بعض!', 'C a Z'],
      ['e8_09', 'azazy', 'جاهز... سيستم أوفررايد!', 'C a Z'],
      ['e8_10', 'obaid', 'الإجابة الأخيرة... بتاعتنا!', 'C a Zs']],
    post: [
      ['e8_11', 'dean', '...خلص. أنا خسرت. ممكن... أرجع أدرس هون؟ ماجستير يعني؟', 'M d', { scene: 'scene_ending', mus: 'victory' }],
      ['e8_12', 'doctor', 'أهلاً بيك يا صقر. بس المرة دي... من غير غش.', 'M s', { scene: 'scene_ending' }],
      ['@v26_ending'],
      ['e8_13', 'khaled', 'السنة الجاية راجعين!!', 'C a', { scene: 'scene_ending' }],
      ['e8_14', 'mohamed', 'استنّوا! خلّوني سلّم عليكن قبل ما تمشوا!', 'M s', { scene: 'scene_ending' }],
      ['e8_15', 'yazan', 'بعتلكن الملخّص عالجروب... والحلقة الجاية؟ امتحانات.', 'C s', { scene: 'scene_ending' }]],
    cliff: ['n8_02', 'هليوبوليس رجعت... لحتّى السنة الجاية.'] }
];
/* dark crimson palette for the Falcon champion (mirror of a hero) */
function darkSwap(im) {
  const c = mkCanvas(im.width, im.height), x = c.getContext('2d'); x.drawImage(im, 0, 0);
  let d; try { d = x.getImageData(0, 0, c.width, c.height); } catch (e) { return c; }
  const p = d.data;
  for (let i = 0; i < p.length; i += 4) {
    if (p[i + 3] < 8) continue;
    const r = p[i], g = p[i + 1], b = p[i + 2], mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 510, s = mx === mn ? 0 : (mx - mn) / 255;
    const h = mx === mn ? 0 : mx === r ? ((g - b) / (mx - mn) + 6) % 6 * 60 : mx === g ? ((b - r) / (mx - mn) + 2) * 60 : ((r - g) / (mx - mn) + 4) * 60;
    if (h >= 4 && h <= 33 && s > 0.12 && l > 0.2 && l < 0.85) continue; // skin
    const v = Math.pow(l, 1.25);
    if (s < 0.18) { p[i] = 30 + v * 120; p[i + 1] = 10 + v * 30; p[i + 2] = 16 + v * 36; }   // whites/greys -> black-crimson cloth
    else { p[i] = 70 + v * 185; p[i + 1] = 6 + v * 50; p[i + 2] = 18 + v * 40; }             // colours -> crimson glow
  }
  x.putImageData(d, 0, 0); return c;
}
/* ---------------- Story score: a small cinematic orchestra (pads, string ostinato, taiko, brass, piano, bells, a lead theme) through hall reverb ----------------
   One cue per mood; cues crossfade. Patterns are 16 steps per bar; prog = scale degrees per bar; mel = lead line over 2 bars ('.' rest, digits = scale degree, letters a-c = degree 10-12). */
const SCORE_CUES = {
  map:     { bpm: 84,  root: 57, sc: 'dorian', prog: [0, 3, 6, 4], pad: 0.8, drone: 0.5, pluck: 'x..x..x...x..x..', bell: 'x...............', mel: '4.......3...2...........0.......', melEvery: 4 },
  calm:    { bpm: 82,  root: 62, sc: 'major', prog: [0, 4, 5, 3], pad: 0.8, pluck: 'x..x..x.x..x..x.', bell: '........x.......' },
  comic:   { bpm: 120, root: 60, sc: 'major', prog: [0, 3, 4, 4], pad: 0.25, pizz: 'x.x..x.xx.x..x.x', bass: 'x...x...x...x...', tick: '..x...x...x...x.', mel: '4.5.4.2.0...........2.4.5...7...', melEvery: 2, lead: 'pluck' },
  tension: { bpm: 92,  root: 57, sc: 'minor', prog: [0, 0, 5, 6], pad: 0.7, drone: 1, ost: 'x.x.x.x.x.x.x.x.', taiko: 'x...........x...', heart: 1 },
  villain: { bpm: 78,  root: 50, sc: 'harm', prog: [0, 5, 4, 4], pad: 0.8, drone: 1, brass: 'x.....x.........', taiko: 'x.....x...x.....', mel: '0...0.1.0.......6...5...4.......', melEvery: 2, lead: 'brass' },
  sad:     { bpm: 64,  root: 57, sc: 'minor', prog: [0, 5, 2, 6], pad: 0.6, piano: 'x...x...x...x...', mel: '4.......3...2...1.......0.......', melEvery: 2 },
  hero:    { bpm: 112, root: 55, sc: 'mixo', prog: [0, 6, 3, 4], pad: 0.6, ost: 'xxxxxxxxxxxxxxxx', taiko: 'x...x...x.x.x...', brass: 'x...............', mel: '0...2...4.......5...4...2...4...', melEvery: 2 },
  epic:    { bpm: 126, root: 52, sc: 'harm', prog: [0, 5, 3, 4], pad: 0.7, drone: 1, ost: 'xxxxxxxxxxxxxxxx', taiko: 'x..xx...x..xx.x.', brass: 'x.......x.......', bell: 'x.......', mel: '0...4...7.......6...4...5...4...', melEvery: 2, lead: 'brass' },
  victory: { bpm: 92,  root: 60, sc: 'major', prog: [0, 5, 3, 4], pad: 0.7, pluck: 'x.x.x.x.x.x.x.x.', bell: 'x.......x.......', taiko: 'x...............', mel: '0...2...4...7...9.......7.......', melEvery: 2 }
};
const SCORE = {
  cur: null, name: null,
  ensure() {
    if (this.bus) return true; const c = AU.ctx; if (!c || !AU.mus) return false;
    this.bus = c.createGain(); this.bus.gain.value = 1.1;
    const dry = c.createGain(), wet = c.createGain(), cv = c.createConvolver(); dry.gain.value = 0.75; wet.gain.value = 0.42;
    const len = Math.floor(c.sampleRate * 2.8), ir = c.createBuffer(2, len, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) { const d = ir.getChannelData(ch); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3.4); }
    cv.buffer = ir; this.bus.connect(dry); this.bus.connect(cv); cv.connect(wet); dry.connect(AU.mus); wet.connect(AU.mus);
    return true;
  },
  play(name) {
    if (this.name === name && this.cur) return;
    MUS.stop(); this.name = name; if (!this.ensure()) return;
    this.fadeOut(1.4); const C = SCORE_CUES[name]; if (!C) return;
    const c = AU.ctx, now = c.currentTime, g = c.createGain(); g.gain.setValueAtTime(0.0001, now); g.gain.exponentialRampToValueAtTime(1, now + 1.4); g.connect(this.bus);
    const I = { C, g, step: 0, next: now + 0.08 }; I.timer = setInterval(() => this.tick(I), 25); this.cur = I;
  },
  fadeOut(sec) { const I = this.cur; if (!I) return; this.cur = null; clearInterval(I.timer); const t = AU.ctx.currentTime; I.g.gain.cancelScheduledValues(t); I.g.gain.setValueAtTime(Math.max(0.0001, I.g.gain.value), t); I.g.gain.exponentialRampToValueAtTime(0.0001, t + sec); setTimeout(() => { try { I.g.disconnect(); } catch (e) { } }, sec * 1000 + 3500); },
  stop(sec = 0.8) { this.name = null; if (AU.ctx) this.fadeOut(sec); },
  tick(I) { const c = AU.ctx, spb = 60 / I.C.bpm / 4; while (I.next < c.currentTime + 0.15) { this.beat(I, I.step, I.next, spb); I.step++; I.next += spb; } },
  beat(I, step, t, spb) {
    const C = I.C, pos = step % 16, bar = Math.floor(step / 16), deg = C.prog[bar % C.prog.length], sc = SCALES[C.sc], g = I.g, on = (p, n = pos) => p && p[n % p.length] === 'x';
    const dm = (d, oct = 0) => C.root + sc[((d % 7) + 7) % 7] + 12 * (Math.floor(d / 7) + oct);
    const chord = [dm(deg), dm(deg + 2), dm(deg + 4)].map(NOTE);
    if (pos === 0) { if (C.pad) this.pad(chord, t, spb * 16, C.pad, g); if (C.drone) this.drone(NOTE(dm(0, -2)), t, spb * 16, C.drone, g); }
    if (on(C.ost)) this.ost(NOTE(pos % 4 === 2 ? dm(deg + 4, -1) : dm(deg, -1)), t, spb, g);
    if (on(C.taiko)) this.taiko(t, pos === 0 ? 1 : 0.7, g);
    if (on(C.brass)) this.brass(chord, t, spb * 5, g);
    if (on(C.pluck)) this.pluck(NOTE(dm(deg + [0, 2, 4, 7, 4, 2][step % 6], 1)), t, 0.7, g);
    if (on(C.pizz)) this.pluck(NOTE(dm(deg + [0, 4, 2, 4][(pos >> 1) % 4], 0)), t, 0.16, g);
    if (on(C.piano)) { this.piano(NOTE(dm(deg + [0, 4, 2, 7][(pos >> 2) % 4], 0)), t, g); if (pos === 0) this.piano(NOTE(dm(deg, -1)), t, g, 0.7); }
    if (on(C.bell)) this.bell(NOTE(dm(deg + 4, 2)), t, g);
    if (on(C.bass)) AU.tone(NOTE(dm(deg, -2)), spb * 1.5, 'triangle', 0.2, 0, t, g);
    if (on(C.tick)) AU.noise(0.03, 0.05, 'highpass', 6000, 0, t, g);
    if (C.heart && pos % 8 === 0) { AU.tone(55, 0.12, 'sine', 0.35, 0, t, g); AU.tone(50, 0.14, 'sine', 0.28, 0, t + 0.2, g); }
    if (C.mel && Math.floor(bar / 2) % (C.melEvery || 2) === (C.melEvery || 2) - 1) {
      const ch = C.mel[(step % 32)]; if (ch && ch !== '.') {
        const d = /[a-c]/.test(ch) ? 10 + ch.charCodeAt(0) - 97 : +ch; let n = 1; while (C.mel[(step + n) % 32] === '.' && n < 8) n++;
        const f = NOTE(dm(d, C.lead === 'brass' ? 0 : 1)); if (C.lead === 'brass') this.brass([f], t, spb * n, g, 0.6); else if (C.lead === 'pluck') this.pluck(f, t, 0.3, g); else this.lead(f, t, spb * n, g);
      }
    }
  },
  /* instruments: every voice is a few oscillators with an envelope, routed into the cue's gain */
  env(c, g, t, a, hold, rel, v) { const e = c.createGain(); e.gain.setValueAtTime(0.0001, t); e.gain.exponentialRampToValueAtTime(v, t + a); e.gain.setValueAtTime(v, t + a + hold); e.gain.exponentialRampToValueAtTime(0.0001, t + a + hold + rel); e.connect(g); return e; },
  osc(c, type, f, t, end, dest, det = 0) { const o = c.createOscillator(); o.type = type; o.frequency.setValueAtTime(f, t); o.detune.value = det; o.connect(dest); o.start(t); o.stop(end); return o; },
  pad(fs, t, dur, lvl, g) {
    const c = AU.ctx, lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 900; lp.Q.value = 0.4;
    const e = this.env(c, g, t, Math.min(1.2, dur * 0.4), Math.max(0, dur - 1.2), 1.4, 0.022 * lvl); lp.connect(e);
    for (const f of fs) { this.osc(c, 'sawtooth', f, t, t + dur + 1.6, lp, -8); this.osc(c, 'sawtooth', f, t, t + dur + 1.6, lp, 8); }
  },
  drone(f, t, dur, lvl, g) { const c = AU.ctx, e = this.env(c, g, t, 0.6, Math.max(0, dur - 0.6), 1, 0.05 * lvl); this.osc(c, 'sine', f, t, t + dur + 1.1, e); this.osc(c, 'triangle', f * 2, t, t + dur + 1.1, e, 4); },
  ost(f, t, spb, g) { const c = AU.ctx, lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1700; const e = this.env(c, g, t, 0.006, spb * 0.4, spb * 0.6, 0.05); lp.connect(e); this.osc(c, 'sawtooth', f, t, t + spb * 1.2, lp); this.osc(c, 'sawtooth', f, t, t + spb * 1.2, lp, 10); },
  taiko(t, v, g) { const c = AU.ctx, e = this.env(c, g, t, 0.004, 0.02, 0.7, 0.5 * v), o = this.osc(c, 'sine', 95, t, t + 0.8, e); o.frequency.exponentialRampToValueAtTime(42, t + 0.45); AU.noise(0.22, 0.25 * v, 'lowpass', 500, 120, t, g); },
  brass(fs, t, dur, g, lvl = 1) {
    const c = AU.ctx, lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = 2; lp.frequency.setValueAtTime(350, t); lp.frequency.exponentialRampToValueAtTime(2200, t + 0.12); lp.frequency.exponentialRampToValueAtTime(900, t + Math.min(dur, 0.6));
    const e = this.env(c, g, t, 0.05, Math.max(0, dur * 0.6), 0.5, 0.03 * lvl); lp.connect(e); for (const f of fs) { this.osc(c, 'sawtooth', f / 2, t, t + dur + 0.6, lp, -6); this.osc(c, 'sawtooth', f / 2, t, t + dur + 0.6, lp, 6); }
  },
  pluck(f, t, dec, g) { const c = AU.ctx, e = this.env(c, g, t, 0.003, 0, dec, 0.06); this.osc(c, 'triangle', f, t, t + dec + 0.05, e); this.osc(c, 'sine', f * 2, t, t + dec * 0.5, e); },
  piano(f, t, g, v = 1) { const c = AU.ctx, e = this.env(c, g, t, 0.004, 0.05, 1.8, 0.07 * v); this.osc(c, 'triangle', f, t, t + 2, e); this.osc(c, 'sine', f * 2, t, t + 1, e); this.osc(c, 'sine', f * 3.01, t, t + 0.4, e); },
  bell(f, t, g) { const c = AU.ctx, e = this.env(c, g, t, 0.003, 0, 2.2, 0.03); this.osc(c, 'sine', f, t, t + 2.3, e); this.osc(c, 'sine', f * 2.76, t, t + 1.2, e); },
  lead(f, t, dur, g) {
    const c = AU.ctx, lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 2600; const e = this.env(c, g, t, 0.08, Math.max(0, dur - 0.1), 0.45, 0.045); lp.connect(e);
    const lfo = c.createOscillator(), dep = c.createGain(); lfo.frequency.value = 5.2; dep.gain.value = 9; lfo.connect(dep); lfo.start(t); lfo.stop(t + dur + 0.6);
    for (const [ty, det] of [['triangle', 0], ['sawtooth', 5]]) { const o = this.osc(c, ty, f, t, t + dur + 0.6, lp, det); dep.connect(o.detune); }
  },
  /* one-shot stingers */
  hit() { if (!this.ensure()) return; const c = AU.ctx, t = c.currentTime, g = this.bus; this.taiko(t, 1.3, g); this.brass([NOTE(50), NOTE(57), NOTE(62)], t, 0.5, g, 1.4); AU.noise(1.2, 0.18, 'highpass', 3000, 0, t, g); },
  sting(down) {
    if (!this.ensure()) return; const c = AU.ctx, t = c.currentTime, g = this.bus;
    if (down) { this.brass([NOTE(45), NOTE(52), NOTE(57)], t, 1.4, g, 1.2); this.taiko(t, 1, g); this.bell(NOTE(81), t + 0.1, g); return; }
    AU.noise(1.3, 0.12, 'bandpass', 300, 5000, t, g, 2); this.taiko(t + 1.2, 1.4, g); this.brass([NOTE(52), NOTE(59), NOTE(64)], t + 1.2, 1.2, g, 1.3);
  }
};
const canvasImg = cv => new Promise(res => { const i = new Image(); i.onload = () => res(i); i.onerror = () => res(cv); i.src = cv.toDataURL('image/webp', 0.9); });
/* ===== 2.5D backgrounds: a WebGL pass moves each pixel by its depth (Depth Anything map, near = white),
   so the camera drifts and pushes into the painting like a real set. Falls back to the flat image without WebGL. ===== */
const DEPTH = {
  maps: new WeakMap(), gl: null, cv: null, prog: null, tex: new WeakMap(), u: {},
  async load(im, src) { if (!im || im.width <= 64) return; const d = await loadImg(src, 'depth ' + src); if (d.width > 64) this.maps.set(im, d); },
  has(im) { return !!im && this.maps.has(im) && this.ready(); },
  ready() {
    if (this.gl !== null) return !!this.gl;
    const cv = document.createElement('canvas'), gl = cv.getContext('webgl', { premultipliedAlpha: false, preserveDrawingBuffer: true });
    if (!gl) { this.gl = false; return false; }
    const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return s; };
    const p = gl.createProgram();
    gl.attachShader(p, sh(gl.VERTEX_SHADER, 'attribute vec2 a;varying vec2 uv;void main(){uv=vec2(a.x*.5+.5,.5-a.y*.5);gl_Position=vec4(a,0.,1.);}'));
    gl.attachShader(p, sh(gl.FRAGMENT_SHADER, `precision highp float;varying vec2 uv;uniform sampler2D img,dep;uniform vec2 off,ctr;uniform float dolly,focus;
      vec2 src(vec2 s){float d=texture2D(dep,s).r-focus;return ctr+(uv-off*d-ctr)/(1.+dolly*d);}
      void main(){vec2 s=uv;for(int i=0;i<7;i++)s=src(s);gl_FragColor=texture2D(img,clamp(s,.001,.999));}`));
    gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) { this.gl = false; return false; }
    gl.useProgram(p); const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(p, 'a'); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    for (const k of ['img', 'dep', 'off', 'ctr', 'dolly', 'focus']) this.u[k] = gl.getUniformLocation(p, k);
    gl.uniform1i(this.u.img, 0); gl.uniform1i(this.u.dep, 1);
    this.gl = gl; this.cv = cv; this.prog = p; return true;
  },
  texOf(im) {
    let t = this.tex.get(im); if (t) return t; const gl = this.gl; t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, im); this.tex.set(im, t); return t;
  },
  /* cam: { x, y } sideways look in uv units (≈ ±0.02), dolly: push toward the near layers, focus: the depth that stays put */
  render(im, cam) {
    const gl = this.gl, cv = this.cv, w = Math.min(im.width, 1600), h = Math.round(im.height * w / im.width);
    if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; } gl.viewport(0, 0, w, h);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.texOf(im));
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, this.texOf(this.maps.get(im)));
    gl.uniform2f(this.u.off, cam.x, cam.y); gl.uniform2f(this.u.ctr, 0.5, 0.55); gl.uniform1f(this.u.dolly, cam.dolly || 0); gl.uniform1f(this.u.focus, cam.focus == null ? 0.35 : cam.focus);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); return cv;
  }
};

const STORY = {
  scenes: {}, faces: {}, env: {}, videos: new Set(), cur: null, ph: 'map', t: 0,
  save: (() => { const s = store.get('story', { ch: 0, best: 0, done: false, cast: {} }); s.cast = s.cast || {}; if (!s.cast.friend) s.cast.friend = 'ramy'; if (!s.cast.traitor) s.cast.traitor = 'agdda7'; return s; })(),
  AR: { ramy: 'رامي', agdda7: 'أجدح' },
  persist() { store.set('story', this.save); },
  defOf(k) { if (k === 'friend' || k === 'traitor') return CHAR_BY[this.save.cast[k]] || null; return CHAR_BY[ST_WHO[k][0]] || null; },
  nameOf(k) { if (k === 'friend' || k === 'traitor') { const d = this.defOf(k); return d ? (this.AR[d.id] || S.names[d.id] || d.short || d.name) : '???'; } return ST_WHO[k][1]; },
  fill(t) { return t.replace(/\[الصاحب\]/g, this.nameOf('friend')).replace(/\[الخاين\]/g, this.nameOf('traitor')); },
  async load() {
    const SA = window.STORY_ASSETS || {};
    const scr = $('#s-story'); if (scr) scr.onclick = () => this.ok();
    for (const sp of STORY_FIGHTERS) {
      if (CHAR_BY[sp.id] || !SA[sp.id]) continue;
      const def = CF.makeDef(sp); def.custom = false; def.story = true; if (sp.hp) def.hp = sp.hp;
      if (sp.id === 'st_dean' || sp.id === 'st_dean2') { def.pow = 1.08; def.defm = 0.9; def.arch = 'BOSS'; }
      CHAR_BY[def.id] = def; KITS[def.id] = CF.makeKit(sp); HUDC[def.id] = [sp.col, '#10102a'];
      await loadCharArt(def, SA[sp.id]);
    }
    const ob = CHAR_BY.obaid;
    if (ob && A.atlas.obaid && !CHAR_BY.st_champ) {
      const def = Object.assign({}, ob, { id: 'st_champ', name: 'FALCON CHAMPION', short: 'CHAMPION', title: 'FALCON CHAMPION', col: '#ff2d48', col2: '#ffcf3a', story: true, hp: 108, intro: 'I am the answer to all your moves.', win: 'FALCON WINS.' });
      CHAR_BY.st_champ = def; KITS.st_champ = KITS.obaid; HUDC.st_champ = ['#ff2d48', '#14040a'];
      const at = darkSwap(A.atlas.obaid);
      A.atlas.st_champ = at; A.white.st_champ = silhouette(at, '#ffffff'); A.glow.st_champ = silhouette(at, def.col); A.alt.st_champ = at; A.glowAlt.st_champ = silhouette(at, '#ff8a3a');
      A.full.st_champ = A.fullAlt.st_champ = await canvasImg(darkSwap(A.full.obaid)); A.portrait.st_champ = A.portraitAlt.st_champ = await canvasImg(darkSwap(A.portrait.obaid));
      if (A.logo.obaid) A.logo.st_champ = A.logo.obaid;
    }
    for (const k of ['scene_buses', 'scene_balcony', 'scene_ending', 'scene_map']) this.scenes[k] = await loadImg('assets/img/story/' + k + '.webp', k);
    for (const k of window.STORY_DEPTH || []) if (this.scenes[k]) await DEPTH.load(this.scenes[k], 'assets/img/story/depth/' + k + '.png');
    for (const id of (window.STORY_FACES || [])) { const im = await loadImg('assets/img/story/faces/' + id + '.webp', 'face ' + id); if (im.width > 64) this.faces[id] = im; }
    this.videos = new Set(window.STORY_VIDEOS || []);
    if (this.faces.obaid && CHAR_BY.st_champ && !this.faces.st_champ) this.faces.st_champ = darkSwap(this.faces.obaid);   // the mirror champion's face
    const extra = [
      { id: 'st_field', name: 'THE FOOTBALL PITCH', desc: 'Artificial turf, a net fence and Falcon flags everywhere.', song: 'b1', fx: ['dust', 'wind'], src: 'assets/img/story/arena_field.webp' },
      { id: 'st_roof', name: 'THE ROOFTOP', desc: 'Night, wind, a helicopter and the whole campus below.', song: 'b3', fx: ['wind'], src: 'assets/img/story/arena_rooftop.webp' }];
    for (const a of extra) { if (ARENAS.some(x => x.id === a.id)) continue; const im = await loadImg(a.src, a.name); A.arenas.push(im); { const k = a.src.split('/').pop().replace('.webp', ''); if ((window.STORY_DEPTH || []).includes(k)) await DEPTH.load(im, 'assets/img/story/depth/' + k + '.png'); } ARENAS.push({ ...ARENA_FALLBACK, ...a, layers: [], src: undefined, story: true }); }
    if (this.save.done) for (const id of ['st_zaid', 'st_rima', 'st_khaled', 'st_omar', 'st_dean']) { const d = CHAR_BY[id]; if (d && !ROSTER.includes(d)) { ROSTER.push(d); d.idx = ROSTER.length - 1; if (id === 'st_rima') FEMALE_IDS.add(id); } }
  },
  ready() { return !!(CHAR_BY.st_dean && CHAR_BY.st_zaid); },
  castOk() { const c = this.save.cast; return !!(CHAR_BY[c.friend] && CHAR_BY[c.traitor] && c.friend !== c.traitor); },
  esc(s) { return String(s).replace(/[&<>"]/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[m]); },
  /* ----- menu overlay ----- */
  render() {
    const P = $('#storyPanel'), sv = this.save, heroIds = ST_HEROES.map(k => ST_WHO[k][0]);
    const pool = ROSTER.filter(c => !heroIds.includes(c.id) && !c.story);
    const opt = sel => '<option value="">— CHOOSE —</option>' + pool.map(c => `<option value="${c.id}" ${c.id === sel ? 'selected' : ''}>${this.esc(c.name)}</option>`).join('');
    const chs = STORY_CH.map((c, i) => `<button class="sbtn nav stch ${i === sv.ch ? 'cur' : ''}" data-ch="${i}" ${i > sv.best ? 'disabled' : ''}>${i + 1}. ${c.title}${i <= sv.best && i < sv.ch ? ' ✔' : ''}</button>`).join('');
    P.innerHTML = `<button class="sbtn close nav">CLOSE [ESC]</button><h2>STORY MODE</h2>
      <p class="stsub" dir="rtl">غزو الجامعة المنافسة: جامعة الصقر احتلت جامعتنا. حرروها مكان مكان لحد ما توصلوا للعميد.</p>
      <div class="stcast"><label>THE FRIEND (CHAPTER 3)<select id="stFriend">${opt(sv.cast.friend)}</select></label><label>THE TRAITOR (CHAPTER 6)<select id="stTraitor">${opt(sv.cast.traitor)}</select></label></div>
      <div class="stchs">${chs}</div><p id="stMsg" class="stmsg"></p>
      <div class="cfrow"><button class="sbtn nav" id="stGo">${sv.ch > 0 && !sv.done ? 'CONTINUE: ' + STORY_CH[sv.ch].title : sv.done ? 'PLAY AGAIN FROM THE START' : 'START THE STORY'}</button></div>`;
    P.querySelector('.close').onclick = () => UI.close();
    $('#stFriend').onchange = e => { sv.cast.friend = e.target.value || null; this.persist(); };
    $('#stTraitor').onchange = e => { sv.cast.traitor = e.target.value || null; this.persist(); };
    P.querySelectorAll('[data-ch]').forEach(b => b.onclick = () => this.begin(+b.dataset.ch));
    $('#stGo').onclick = () => this.begin(sv.done ? 0 : sv.ch);
  },
  begin(i) {
    if (!this.ready()) { $('#stMsg').textContent = 'Story art is missing.'; SFX.deny(); return; }
    if (!this.castOk()) { $('#stMsg').textContent = 'Choose two different fighters for THE FRIEND and THE TRAITOR first.'; SFX.deny(); return; }
    if (this.save.done && i === 0) { this.save.done = false; }
    this.save.ch = i; this.persist(); UI.closeAll(); SFX.ready(); AU.init();
    this.toMap(i, false);
  },
  /* ----- screens ----- */
  toMap(i, freed) { this.idx = i; this.ph = 'map'; this.t = 0; this.freed = freed; this.xf = null; G.B = null; G.show('story'); SCORE.play('map'); },
  ch() { return STORY_CH[this.idx]; },
  bgOf(c) { return c.scene ? { scene: c.scene } : { arena: c.arena }; },
  /* episode title card: number, name and the narrator's "previously on", then the episode starts */
  openChapter() {
    const c = this.ch(); this.snap(20); this.ph = 'card'; this.t = 0; this.card = { c, after: 0 };
    SCORE.play(c.mus || 'tension'); SCORE.sting();
    this.cardVoice = c.recap ? this.playVoice(c.recap[0]) : false;
  },
  afterCard() {
    const c = this.ch(); this.stopVoice(); this.snap(20);
    if (!c.opp) { this.startTalk(c.pre, () => this.toCliff(), this.bgOf(c)); return; }
    if (!c.hero) { this.snap(14); this.ph = 'pick'; this.t = 0; this.pickI = this.pickI || 0; return; }
    this.startTalk(c.pre, () => this.fight(), this.bgOf(c));
  },
  /* "to be continued": the last shot freezes and greys out while the narrator teases the next episode */
  toCliff() {
    const c = this.ch(); this.stopVoice(); this.stopVideo(); this.duck(1);
    this.frozen = this.grab(); this.ph = 'cliff'; this.t = 0; this.cliffAfter = 0;
    this.cliffVoice = c.cliff ? this.playVoice(c.cliff[0]) : false; SCORE.sting(true);
  },
  startTalk(lines, then, bg) {
    this.lines = lines; this.li = -1; this.then = then; this.bg = bg; this.ph = 'talk'; this.t = 0; this.shown = [null, null]; this.line = null;
    const c = this.ch(); if (c && c.mus) SCORE.play(c.mus);
    this.next();
  },
  next() {
    const prev = this.line; this.li++; this.stopVoice(); this.stopVideo();
    if (this.li >= this.lines.length) { const f = this.then; this.then = null; this.duck(1); f && f(); return; }
    const it = this.lines[this.li];
    if (it[0][0] === '@') {   // video shot, with optional narration over it; a missing clip is skipped
      const v = it[0].slice(1);
      if (!this.videos.has(v)) { this.next(); return; }
      if (this.ph === 'talk' && prev) this.snap(prev.video ? 10 : 16); SFX.whoosh();
      this.line = { video: v, t: 0, kb: this.li % 2, narr: it[1] ? { code: it[1], txt: this.say(it[2]) } : null };
      this.playVideo(v, () => { if (this.line && this.line.video === v) this.next(); });
      return;
    }
    const [code, who, raw, shot, ex] = it, x = ex || {}, sh = (shot || 'M n').split(' ');
    if (prev && prev.video) this.snap(14);
    if (x.mus) SCORE.play(x.mus);
    this.line = { code, who, txt: this.say(raw), scene: x.scene, k: 0, t: 0, side: this.sideOf(who), cam: sh[0], expr: sh[1] || 'n', fl: sh[2] || '', m: {}, seed: Math.random() * 6.28 };
    this.shown[this.line.side] = who;
    if (this.line.fl.includes('s')) SCORE.hit();
    this.playVoice(code);
  },
  /* text as shown on screen: names filled in, delivery tags such as [angry] removed */
  say(t) { return this.fill(t || '').replace(/\[[a-z ]+\]\s*/gi, '').trim(); },
  sideOf(who) { return ST_HEROES.includes(who) ? 0 : 1; },
  partner(side) { const s = this.shown[1 - side]; if (s) return s; const c = this.ch(); return side === 0 ? (c.opp || 'dean') : (c.hero || this.heroKey()); },
  playVoice(code) {
    const V = window.STORY_VOICES; if (!V || !V.includes(code) || S.mute) return false;
    try { this.au = new Audio('assets/voices/' + code + '.mp3'); this.au.volume = Math.min(1, (S.sfx == null ? 1 : S.sfx) * 1.15); this.au.play().catch(() => { }); this.envFor(code); return true; } catch (e) { return false; }
  },
  stopVoice() { if (this.au) { try { this.au.pause(); } catch (e) { } this.au = null; } },
  voiceDone() { const a = this.au; return !a || a.ended || !!a.error; },
  /* loudness envelope of a voice file (60 values per second) that drives the mouth */
  envFor(code) {
    if (this.env[code] !== undefined || !AU.ctx) return; this.env[code] = null;
    fetch('assets/voices/' + code + '.mp3').then(r => r.arrayBuffer()).then(b => AU.ctx.decodeAudioData(b)).then(buf => {
      const d = buf.getChannelData(0), step = Math.max(1, Math.floor(buf.sampleRate / 60)), n = Math.ceil(d.length / step), e = new Float32Array(n); let mx = 1e-6;
      for (let i = 0; i < n; i++) { let s = 0; const a = i * step, b2 = Math.min(d.length, a + step); for (let j = a; j < b2; j++) s += d[j] * d[j]; e[i] = Math.sqrt(s / Math.max(1, b2 - a)); if (e[i] > mx) mx = e[i]; }
      for (let i = 0; i < n; i++) e[i] = Math.min(1, e[i] / (mx * 0.7));
      this.env[code] = e;
    }).catch(() => { });
  },
  voiceOn() { return !!(this.au && !this.au.paused && !this.au.ended); },
  /* how open the mouth should be right now (0..1): real voice loudness, or a fake flap while the text types */
  amp(code, txt, k, t) {
    if (this.au) {
      if (this.au.ended || this.au.paused) return 0;
      const e = this.env[code]; if (e) return e[Math.floor(this.au.currentTime * 60)] || 0;
      return 0.25 + 0.75 * Math.abs(Math.sin(t * 0.45) * Math.sin(t * 0.17 + 1));
    }
    if (k >= txt.length) return 0;
    const ch = txt[Math.floor(k)] || ' '; if (' .،!؟?…'.includes(ch)) return 0.04;
    return 0.3 + 0.7 * Math.abs(Math.sin(t * 0.8 + k * 1.7));
  },
  /* pick a face-sheet cell: mouth shape from loudness, expression at rest, random blinks */
  mouthCell(m, a, expr) {
    const set = ST_MOUTH[expr] || ST_MOUTH.n, want = a < 0.14 ? 0 : a < 0.45 ? 1 : 2;
    if (m.hold > 0) m.hold--; else if (want !== m.cur) { m.cur = want; m.hold = 3; }
    if (m.cur) return set[m.cur];
    if (set[0] === 0) { if (m.bl == null) m.bl = 80 + Math.random() * 120; m.bl--; if (m.bl < 0) { if (m.bl < -7) m.bl = 110 + Math.random() * 200; else return 3; } }
    return set[0];
  },
  faceOf(who) { const d = this.defOf(who); return d && this.faces[d.id] || null; },
  drawFace(im, cell, cx, cy, size, alpha = 1, filter) {
    const cw = im.width / 3, chh = im.height / 2; ctx.save(); ctx.globalAlpha = alpha; if (filter) ctx.filter = filter;
    ctx.drawImage(im, (cell % 3) * cw, Math.floor(cell / 3) * chh, cw, chh, cx - size / 2, cy - size / 2, size, size); ctx.restore();
  },
  /* full-body art: x = centre, base = feet line; enemies are mirrored to face left */
  drawBody(who, x, base, h, filter, alpha = 1) {
    const d = this.defOf(who), art = d && A.full[d.id]; if (!art || !art.width) return;
    const s = h / art.height, w = art.width * s; ctx.save(); ctx.globalAlpha = alpha; if (filter) ctx.filter = filter;
    if (this.sideOf(who) === 1) { ctx.translate(x + w / 2, base - h); ctx.scale(-1, 1); ctx.drawImage(art, 0, 0, w, h); } else ctx.drawImage(art, x - w / 2, base - h, w, h);
    ctx.restore();
  },
  /* ----- transitions: the outgoing frame dissolves over the new shot ----- */
  grab() { const cv = mkCanvas(W, H); cv.getContext('2d').drawImage(ctx.canvas, 0, 0, W, H); return cv; },
  snap(dur) { this.xf = { cv: this.grab(), t: 0, dur }; },
  /* ----- video shots ----- */
  playVideo(code, done) {
    const v = this.vid || (this.vid = document.createElement('video'));
    v.preload = 'auto'; v.playsInline = true; v.muted = !!S.mute; v.volume = Math.min(1, (S.sfx == null ? 1 : S.sfx) * 0.55);
    const fin = () => { if (this.vidDone !== fin) return; this.vidDone = null; done(); };
    this.vidDone = fin; v.onended = fin; v.onerror = fin; this.vidStall = 0;
    v.src = 'assets/videos/' + code + '.mp4'; const p = v.play(); if (p && p.catch) p.catch(() => { if (v.error) fin(); });
  },
  stopVideo() { this.vidDone = null; if (this.vid) { try { this.vid.pause(); } catch (e) { } } },
  /* kb: 0 slow push-in, 1 slow drift; fades: dip in/out of black (used inside fights, where there is no dissolve) */
  paintVideo(t, kb = 0, fades = true) {
    const v = this.vid; ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H);
    if (v && v.readyState >= 2 && v.videoWidth) {
      const p = v.duration ? v.currentTime / v.duration : 0, z = kb ? 1.06 : 1 + 0.06 * p, dx = kb ? (p - 0.5) * 40 : 0;
      const s = Math.max(W / v.videoWidth, H / v.videoHeight) * z, w = v.videoWidth * s, h = v.videoHeight * s; ctx.drawImage(v, (W - w) / 2 + dx, (H - h) / 2, w, h); this.vidStall = 0;
    } else if (++this.vidStall > 240 && this.vidDone) this.vidDone();   // a clip that never starts is skipped
    ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, 44); ctx.fillRect(0, H - 44, W, 44);
    if (fades) { let a = t < 10 ? 1 - t / 10 : 0; if (v && v.duration && v.duration - v.currentTime < 0.35) a = Math.max(a, 1 - (v.duration - v.currentTime) / 0.35); if (a > 0) { ctx.fillStyle = `rgba(0,0,0,${a})`; ctx.fillRect(0, 0, W, H); } }
  },
  duck(k) { if (!AU.ctx || !AU.mus) return; const g = AU.mus.gain, want = S.music * 0.45 * k; g.value += (want - g.value) * (k === 1 ? 1 : 0.12); },
  /* narrator subtitle: gold italic, centred, no name tag */
  narrSub(txt, a = 1) {
    if (!txt || a <= 0) return; ctx.save(); ctx.globalAlpha = a; ctx.direction = 'rtl'; ctx.textAlign = 'center'; ctx.lineJoin = 'round';
    ctx.font = 'italic 32px "Segoe UI", Tahoma, sans-serif'; const lines = this.wrap(txt, W - 300).slice(0, 2);
    lines.forEach((ln, i) => { const y = H - 92 + i * 42 - (lines.length - 1) * 21; ctx.lineWidth = 6; ctx.strokeStyle = 'rgba(0,0,0,0.9)'; ctx.strokeText(ln, W / 2, y); ctx.fillStyle = '#ffe9a8'; ctx.fillText(ln, W / 2, y); });
    ctx.restore();
  },
  heroKey() { const c = this.ch(); return c.hero || ST_HEROES[this.pickI || 0]; },
  fight() {
    const c = this.ch(), d1 = this.defOf(this.heroKey()), d2 = this.defOf(c.opp); let ai = ARENAS.findIndex(a => a.id === c.arena); if (ai < 0) ai = 0;
    this.stopVoice(); this.stopVideo(); SCORE.stop(0.4); this.duck(1); this.cur = { idx: this.idx }; this.xf = null;
    G.mode = 'cpu'; G.arena = ai;
    G.cfg = { d1, d2, arena: ai, mode: 'cpu', tags: null, story: { boss: !!c.boss, mid: c.mid || null } };
    G.B = new Battle(G.cfg); G.show('fight');
  },
  record(B) {
    const c = this.cur; if (!c) return false; this.cur = null;
    const won = B.wins[0] >= 2, btns = $('#resBtns'); if (!btns) return true;
    if (won) {
      btns.innerHTML = `<button class="mbtn">CONTINUE THE STORY</button>`;
      btns.firstChild.onclick = () => { SFX.click(); this.idx = c.idx; G.B = null; G.show('story'); const ch = this.ch(); this.startTalk(ch.post || [], () => this.toCliff(), this.bgOf(ch)); };
    } else {
      btns.innerHTML = `<button class="mbtn">TRY AGAIN</button><button class="mbtn">STORY MENU</button>`;
      btns.children[0].onclick = () => { SFX.click(); this.cur = { idx: c.idx }; G.rematch(); };
      btns.children[1].onclick = () => { SFX.click(); G.toMenu(); UI.open('ov-story'); };
    }
    NAV.set([...btns.children]); return true;
  },
  finishChapter() {
    const n = this.idx + 1; this.stopVoice();
    if (n >= STORY_CH.length) {
      this.save.done = true; this.save.ch = 0; this.save.best = STORY_CH.length - 1; this.persist(); this.snap(30); this.ph = 'end'; this.t = 0; SCORE.play('victory'); SFX.victory();
      for (const id of ['st_zaid', 'st_rima', 'st_khaled', 'st_omar', 'st_dean']) { const d = CHAR_BY[id]; if (d && !ROSTER.includes(d)) { ROSTER.push(d); d.idx = ROSTER.length - 1; if (id === 'st_rima') FEMALE_IDS.add(id); } }
      return;
    }
    this.save.ch = n; this.save.best = Math.max(this.save.best, n); this.persist();
    this.toMap(n, this.idx); this.snap(24);
  },
  quit() { this.stopVoice(); this.stopVideo(); SCORE.stop(0.6); this.duck(1); G.toMenu(); UI.open('ov-story'); },
  key(ok, back, left, right) {
    if (back) {
      if (this.ph === 'talk') { this.lines = this.lines.slice(0, this.li + 1); this.li = this.lines.length - 1; this.next(); }
      else if (this.ph === 'card') this.afterCard(); else if (this.ph === 'cliff') this.finishChapter(); else this.quit();
      return;
    }
    if (this.ph === 'pick') { if (left || right) { this.pickI = (this.pickI + (right ? 1 : 4)) % 5; SFX.hover(); } else if (ok) { SFX.ready(); const c = this.ch(); this.startTalk(c.pre, () => this.fight(), this.bgOf(c)); } return; }
    if (ok) this.ok();
  },
  ok() {
    if (this.ph === 'map') { if (this.t > 20) { SFX.select(); this.openChapter(); } }
    else if (this.ph === 'card') { if (this.t > 25) this.afterCard(); }
    else if (this.ph === 'cliff') { if (this.t > 30) this.finishChapter(); }
    else if (this.ph === 'talk') { const L = this.line; if (!L) return; if (L.video) { if (L.t > 12) this.next(); return; } if (L.k < L.txt.length && !this.voiceOn()) L.k = L.txt.length; else { SFX.click(); this.next(); } }
    else if (this.ph === 'pick') this.key(true);
    else if (this.ph === 'end' && this.t > 90) { SCORE.stop(1); G.toMenu(); UI.open('ov-story'); }
  },
  /* ----- drawing ----- */
  cover(im, z = 1, dx = 0) { if (!im) return; const s = Math.max(W / im.width, H / im.height) * z, w = im.width * s, h = im.height * s; ctx.drawImage(im, (W - w) / 2 + dx, (H - h) / 2, w, h); },
  draw() {
    this.t++; ctx.imageSmoothingEnabled = true; ctx.fillStyle = '#05030b'; ctx.fillRect(0, 0, W, H);
    const ph = this.ph;
    if (ph === 'map') this.drawMap(); else if (ph === 'card') this.drawCard(); else if (ph === 'talk') this.drawTalk(); else if (ph === 'cliff') this.drawCliff(); else if (ph === 'pick') this.drawPick(); else if (ph === 'end') this.drawEnd();
    const X = this.xf; if (X && this.ph === ph) { ctx.save(); ctx.globalAlpha = Math.max(0, 1 - X.t / X.dur); ctx.drawImage(X.cv, 0, 0, W, H); ctx.restore(); if (++X.t >= X.dur) this.xf = null; }
  },
  epName(c) { return c.ep === 0 ? 'المقدمة' : c.boss ? 'الحلقة الأخيرة' : 'الحلقة ' + String(c.ep).replace(/\d/g, d => '٠١٢٣٤٥٦٧٨٩'[d]); },
  drawCard() {
    const c = this.card.c, t = this.t, k = Math.min(1, t / 26), e = q => 1 - Math.pow(1 - Math.min(1, Math.max(0, q)), 3);
    const im = c.scene ? this.scenes[c.scene] : A.arenas[Math.max(0, ARENAS.findIndex(a => a.id === c.arena))];
    ctx.save(); ctx.filter = 'blur(4px) brightness(0.42) saturate(0.85)'; this.cover(im, 1.14 + t / 2600, -t * 0.12); ctx.restore();
    const gl = ctx.createRadialGradient(W / 2, H / 2 - 20, 40, W / 2, H / 2, W * 0.6); gl.addColorStop(0, 'rgba(160,20,40,0.35)'); gl.addColorStop(1, 'rgba(0,0,0,0.75)'); ctx.fillStyle = gl; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, 56 * k); ctx.fillRect(0, H - 56 * k, W, 56 * k);
    ctx.save(); ctx.textAlign = 'center'; ctx.direction = 'rtl'; ctx.lineJoin = 'round';
    ctx.globalAlpha = e(t / 24); ctx.font = '24px VT323, monospace'; ctx.fillStyle = '#ff5a6e'; ctx.direction = 'ltr'; ctx.fillText('FALCON UNIVERSITY INVASION', W / 2, 150); ctx.direction = 'rtl';
    ctx.font = 'bold 40px "Segoe UI", Tahoma, sans-serif'; ctx.fillStyle = '#ffcf3a'; ctx.fillText(this.epName(c), W / 2, 230 - (1 - e(t / 30)) * 30);
    const lw = 520 * e((t - 10) / 30); ctx.fillStyle = '#ffcf3a'; ctx.fillRect(W / 2 - lw / 2, 256, lw, 3);
    ctx.globalAlpha = e((t - 14) / 26); ctx.font = 'bold 104px "Segoe UI", Tahoma, sans-serif'; ctx.shadowColor = '#ff2440'; ctx.shadowBlur = 30; ctx.fillStyle = '#fff';
    ctx.fillText(this.fill(c.atitle || c.title), W / 2, 380 + (1 - e((t - 14) / 26)) * 24); ctx.shadowBlur = 0;
    ctx.font = '30px VT323, monospace'; ctx.direction = 'ltr'; ctx.fillStyle = '#bfe3ff'; ctx.fillText(c.title.replace(/^.*· /, ''), W / 2, 432);
    ctx.direction = 'rtl'; ctx.font = '26px "Segoe UI", Tahoma, sans-serif'; ctx.fillStyle = '#ffcf3a'; ctx.fillText(this.fill(c.sub), W / 2, 478);
    ctx.restore();
    if (c.recap) this.narrSub(this.say(c.recap[1]), e((t - 30) / 20));
    ctx.textAlign = 'right'; ctx.font = '20px VT323, monospace'; ctx.fillStyle = 'rgba(255,255,255,0.45)'; ctx.fillText('ENTER: SKIP', W - 24, H - 20);
    const ready = this.cardVoice ? this.voiceDone() : t > 200; if (ready) this.card.after++;
    if (this.card.after > (this.cardVoice ? 50 : 1) || t > 720) this.afterCard();
  },
  drawCliff() {
    const t = this.t, g = Math.min(1, t / 40), e = q => 1 - Math.pow(1 - Math.min(1, Math.max(0, q)), 3), c = this.ch();
    ctx.save(); ctx.filter = `grayscale(${g}) brightness(${1 - g * 0.5}) contrast(1.1)`; const z = 1 + t / 2400; ctx.drawImage(this.frozen, -(W * (z - 1)) / 2, -(H * (z - 1)) / 2, W * z, H * z); ctx.restore();
    ctx.fillStyle = `rgba(80,0,12,${g * 0.25})`; ctx.fillRect(0, 0, W, H);
    ctx.save(); ctx.globalAlpha = e((t - 18) / 24); ctx.textAlign = 'center'; ctx.direction = 'rtl'; ctx.font = 'bold 88px "Segoe UI", Tahoma, sans-serif'; ctx.shadowColor = '#000'; ctx.shadowBlur = 24;
    ctx.fillStyle = '#ffcf3a'; ctx.fillText(c.boss ? 'النهاية' : 'يتبع...', W / 2 + (1 - e((t - 18) / 24)) * 60, H / 2 - 10); ctx.restore();
    if (c.cliff) this.narrSub(this.say(c.cliff[1]), e((t - 26) / 18));
    const ready = this.cliffVoice ? this.voiceDone() : t > 200; if (ready) this.cliffAfter++;
    if (this.cliffAfter > (this.cliffVoice ? 70 : 1) || t > 720) this.finishChapter();
  },
  emblem(x, y, s, a = 1) {
    ctx.save(); ctx.globalAlpha = a; ctx.translate(x, y); ctx.scale(s, s);
    ctx.beginPath(); ctx.moveTo(0, -20); ctx.lineTo(17, -13); ctx.lineTo(15, 6); ctx.quadraticCurveTo(10, 16, 0, 22); ctx.quadraticCurveTo(-10, 16, -15, 6); ctx.lineTo(-17, -13); ctx.closePath();
    ctx.fillStyle = '#8a0f1f'; ctx.fill(); ctx.lineWidth = 3; ctx.strokeStyle = '#140308'; ctx.stroke(); ctx.lineWidth = 1.2; ctx.strokeStyle = '#ffcf3a'; ctx.stroke();
    ctx.fillStyle = '#ffcf3a'; ctx.beginPath(); ctx.moveTo(-9, 2); ctx.lineTo(0, -10); ctx.lineTo(9, 2); ctx.lineTo(4, 0); ctx.lineTo(3, 9); ctx.lineTo(0, 5); ctx.lineTo(-3, 9); ctx.lineTo(-4, 0); ctx.closePath(); ctx.fill();
    ctx.restore();
  },
  drawMap() {
    const t = this.t, im = this.scenes.scene_map; this.cover(im, 1.02 + Math.sin(t / 200) * 0.01);
    ctx.fillStyle = 'rgba(6,4,20,0.28)'; ctx.fillRect(0, 0, W, H);
    const cur = this.ch(), zx = (k) => [ST_ZONES[k][0] * W, ST_ZONES[k][1] * H];
    STORY_CH.forEach((c, i) => {
      if (c.zone === 'gate') {
        if (i !== this.idx) return; const [x, y] = zx('gate'), r = 30 + (t % 50) * 0.9;
        ctx.strokeStyle = `rgba(255,207,58,${1 - (t % 50) / 50})`; ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.stroke();
        this.emblem(x, y + Math.sin(t / 8) * 3, 1.5); ctx.font = '22px VT323, monospace'; ctx.textAlign = 'center'; ctx.lineWidth = 4; ctx.strokeStyle = '#000'; ctx.strokeText('MAIN GATE', x, y + 44); ctx.fillStyle = '#ffcf3a'; ctx.fillText('MAIN GATE', x, y + 44);
        return;
      }
      const [x, y] = zx(c.zone), done = i < this.idx, now = i === this.idx, justFreed = this.freed === i && t < 70;
      if (done) {
        const k = justFreed ? Math.min(1, t / 40) : 1;
        if (justFreed) { this.emblem(x, y, 1.4 * (1 + t / 30), 1 - k); }
        ctx.globalAlpha = k; ctx.fillStyle = '#1e7bff'; ctx.beginPath(); ctx.arc(x, y, 18, 0, 7); ctx.fill(); ctx.strokeStyle = '#bfe3ff'; ctx.lineWidth = 3; ctx.stroke();
        ctx.strokeStyle = '#fff'; ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(x - 8, y); ctx.lineTo(x - 2, y + 7); ctx.lineTo(x + 9, y - 7); ctx.stroke(); ctx.globalAlpha = 1;
      } else {
        if (now) { const r = 30 + (t % 50) * 0.9; ctx.strokeStyle = `rgba(255,207,58,${1 - (t % 50) / 50})`; ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.stroke(); }
        ctx.fillStyle = 'rgba(200,10,30,0.25)'; ctx.beginPath(); ctx.arc(x, y, 44, 0, 7); ctx.fill();
        this.emblem(x, y + (now ? Math.sin(t / 8) * 3 : 0), now ? 1.5 : 1.15);
      }
      if (now || done) { ctx.font = '22px VT323, "Segoe UI", monospace'; ctx.textAlign = 'center'; ctx.lineWidth = 4; ctx.strokeStyle = '#000'; const lab = ST_ZONES[c.zone][2]; ctx.strokeText(lab, x, y + 44); ctx.fillStyle = now ? '#ffcf3a' : '#bfe3ff'; ctx.fillText(lab, x, y + 44); }
    });
    // header
    const g = ctx.createLinearGradient(0, 0, 0, 120); g.addColorStop(0, 'rgba(5,3,12,0.92)'); g.addColorStop(1, 'rgba(5,3,12,0)'); ctx.fillStyle = g; ctx.fillRect(0, 0, W, 130);
    const freedN = Math.max(0, this.idx - 1), total = STORY_CH.length - 2;
    ctx.textAlign = 'left'; ctx.font = '22px VT323, monospace'; ctx.fillStyle = '#ff5a6e'; ctx.fillText('FALCON UNIVERSITY INVASION', 28, 36);
    ctx.font = '40px VT323, monospace'; ctx.fillStyle = '#fff'; ctx.fillText(cur.title, 28, 74);
    ctx.font = '26px "Segoe UI", Tahoma, sans-serif'; ctx.fillStyle = '#ffcf3a'; ctx.textAlign = 'right'; ctx.direction = 'rtl'; ctx.fillText(this.fill(cur.sub), W - 28, 70); ctx.direction = 'ltr';
    ctx.textAlign = 'right'; ctx.font = '22px VT323, monospace'; ctx.fillStyle = '#bfe3ff'; ctx.fillText('CAMPUS FREED: ' + Math.min(freedN, total) + ' / ' + total, W - 28, 36);
    // footer
    const fw = 520; ctx.fillStyle = 'rgba(5,3,12,0.85)'; ctx.fillRect(W - fw - 20, H - 96, fw, 40); ctx.textAlign = 'center'; ctx.font = '24px VT323, monospace'; ctx.fillStyle = t % 60 < 40 ? '#fff' : '#aaa';
    ctx.fillText('ENTER / CLICK: GO   ·   ESC: STORY MENU', W - 20 - fw / 2, H - 69);
    if (t < 20) { ctx.fillStyle = `rgba(0,0,0,${1 - t / 20})`; ctx.fillRect(0, 0, W, H); }
  },
  bgImg(line) {
    const sc = (line && line.scene) || (this.bg && this.bg.scene); if (sc) return this.scenes[sc];
    const i = ARENAS.findIndex(a => a.id === (this.bg && this.bg.arena)); return A.arenas[i < 0 ? 0 : i];
  },
  wrap(txt, maxW) { const words = txt.split(' '), out = []; let cur = ''; for (const w of words) { const t = cur ? cur + ' ' + w : w; if (ctx.measureText(t).width > maxW && cur) { out.push(cur); cur = w; } else cur = t; } if (cur) out.push(cur); return out; },
  /* one dialogue shot, directed like a TV series: camera framing, push-ins, shake, lip-sync, blinks */
  drawTalk() {
    const L = this.line; if (!L) return; L.t++;
    if (L.video) {
      const N = L.narr; if (N && !N.on && L.t > 20) { N.on = true; N.voiced = this.playVoice(N.code); }
      this.duck(N && N.on && this.voiceOn() ? 0.32 : 0.6); this.paintVideo(L.t, L.kb, false);
      if (N && N.on) this.narrSub(N.txt, Math.min(1, (L.t - 20) / 14) * (N.voiced && this.voiceDone() ? Math.max(0, 1 - (N.end = (N.end || 0) + 1) / 30) : 1));
      ctx.textAlign = 'right'; ctx.font = '20px VT323, monospace'; ctx.fillStyle = 'rgba(255,255,255,0.45)'; ctx.fillText('ENTER: SKIP   ESC: SKIP SCENE', W - 20, H - 16); return;
    }
    // text follows the voice when there is one, otherwise it types
    const au = this.au;
    if (au && au.duration && isFinite(au.duration)) { L.k = Math.min(L.txt.length, L.txt.length * Math.min(1, au.currentTime / au.duration * 1.15)); if (au.ended) { L.k = L.txt.length; L.after = (L.after || 0) + 1; if (L.after > 50) { this.next(); return; } } }
    else if (L.k < L.txt.length) L.k = Math.min(L.txt.length, L.k + 1.4);
    this.duck(this.voiceOn() ? 0.4 : 0.85);
    const t = L.t, side = L.side, dir = side === 0 ? 1 : -1, who = L.who, par = this.partner(side), cam = L.cam, fl = L.fl;
    const a = this.amp(L.code, L.txt, L.k, t), cell = this.mouthCell(L.m, a, L.expr), face = this.faceOf(who);
    const ease = q => 1 - Math.pow(1 - Math.min(1, Math.max(0, q)), 3);
    let z = 1 + 0.035 * (1 - ease(t / 22));                                     // every cut settles in
    if (fl.includes('Z')) z += 0.16 * ease(t / 28); else if (fl.includes('z')) z += 0.07 * Math.min(1, t / 420);
    const sh = fl.includes('s') && t < 26 ? (26 - t) / 26 * 12 : 0, breathe = Math.sin(t / 38) * 0.006;
    const low = fl.includes('l'), sx = side === 0 ? W * 0.33 : W * 0.67;
    ctx.save(); ctx.translate(W / 2 + rnd(-sh, sh), H / 2 + rnd(-sh, sh)); if (fl.includes('t')) ctx.rotate(-0.06 * dir); ctx.scale(z, z); ctx.translate(-W / 2, -H / 2);
    // background: tighter shots zoom in, pan toward the speaker and lose focus
    const BG = { W: [1.04, 0, 0], T: [1.1, 0, 1], M: [1.22, 1, 2], O: [1.25, 1, 3], C: [1.45, 1, 5] }[cam] || [1.1, 0, 1];
    const im = this.bgImg(L); ctx.save(); if (BG[2]) ctx.filter = `blur(${BG[2]}px)`;
    let bgSrc = im;
    if (DEPTH.has(im)) {   // 2.5D: every cut arcs in from the other side, then the camera keeps breathing and slowly pushes into the set
      const k = { W: 1.25, T: 1, M: 0.8, O: 0.8, C: 0.6 }[cam] || 1, arc = 1 - ease(t / 75), sd = L.seed || 0;
      const push = 0.07 * Math.min(1, t / 360) + (fl.includes('Z') ? 0.24 * ease(t / 28) : fl.includes('z') ? 0.14 * Math.min(1, t / 420) : 0);
      bgSrc = DEPTH.render(im, { x: k * (0.016 * Math.sin(t / 150 + sd) + dir * 0.04 * arc), y: k * (0.007 * Math.sin(t / 205 + sd * 2) + 0.012 * arc), dolly: push + 0.05 * arc, focus: 0.3 });
    }
    this.cover(bgSrc, BG[0] + (low ? 0.06 : 0), -dir * BG[1] * 70); ctx.restore();
    const sceneMode = !!(L.scene || (this.bg && this.bg.scene)); ctx.fillStyle = `rgba(4,2,12,${(sceneMode ? 0.12 : 0.3) + (cam === 'C' ? 0.15 : 0)})`; ctx.fillRect(0, 0, W, H);
    const bob = a * 5;
    if (cam === 'W' || cam === 'T') {
      const big = cam === 'T', h = big ? 640 : 440, base = big ? H + 150 : H - 30, gap = big ? 0.2 : 0.27;
      for (const [k, s] of [[par, 1 - side], [who, side]]) {
        const x = W / 2 + (s === 0 ? -1 : 1) * W * gap, act = k === who;
        this.drawBody(k, x, base - (act ? bob : 0), h * (act ? 1 + breathe : 1), act ? null : 'brightness(0.55)');
      }
    } else {
      if (cam === 'O') this.drawBody(par, side === 0 ? W * 0.98 : W * 0.02, H + 900, 1500, 'blur(6px) brightness(0.45)');
      const sz = cam === 'C' ? (low ? 900 : 830) : cam === 'O' ? 640 : 700, x = cam === 'O' ? (side === 0 ? W * 0.36 : W * 0.64) : sx;
      if (face) {
        const cy = cam === 'C' ? H * 0.56 - (low ? 0 : 20) : H - sz / 2 + 40;
        this.drawFace(face, cell, x, cy - bob * 0.6, sz * (1 + breathe));
      } else {
        const h = cam === 'C' ? 1900 : cam === 'O' ? 1050 : 1150, base = cam === 'C' ? 40 + h * 0.98 : H + h * 0.42;
        this.drawBody(who, x, base - bob, h * (1 + breathe));
      }
      if (cam === 'M' && !face) this.drawBody(par, side === 0 ? W * 1.04 : -W * 0.04, H + 700, 1250, 'blur(5px) brightness(0.28)');
    }
    ctx.restore();
    // vignette + cinema bars
    const vg = ctx.createRadialGradient(W / 2, H / 2, H * 0.35, W / 2, H / 2, H * 0.95); vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,0.55)'); ctx.fillStyle = vg; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, 44); ctx.fillRect(0, H - 44, W, 44);
    // subtitles
    const d = this.defOf(who), col = d ? d.col : '#ffcf3a', sg = ctx.createLinearGradient(0, H - 230, 0, H - 44); sg.addColorStop(0, 'rgba(0,0,0,0)'); sg.addColorStop(1, 'rgba(0,0,0,0.85)'); ctx.fillStyle = sg; ctx.fillRect(0, H - 230, W, 186);
    ctx.direction = 'rtl'; ctx.textAlign = 'center'; ctx.lineJoin = 'round';
    ctx.font = 'bold 26px "Segoe UI", Tahoma, sans-serif'; const nm = this.nameOf(who); ctx.lineWidth = 5; ctx.strokeStyle = '#000'; ctx.strokeText(nm, W / 2, H - 150); ctx.fillStyle = col; ctx.fillText(nm, W / 2, H - 150);
    ctx.font = '34px "Segoe UI", Tahoma, sans-serif'; const lines = this.wrap(L.txt.slice(0, Math.floor(L.k)), W - 260).slice(0, 2);
    lines.forEach((ln, i) => { const y = H - 104 + i * 44 - (lines.length - 1) * 22; ctx.lineWidth = 6; ctx.strokeText(ln, W / 2, y); ctx.fillStyle = '#fff'; ctx.fillText(ln, W / 2, y); });
    ctx.direction = 'ltr';
    ctx.textAlign = 'right'; ctx.font = '20px VT323, monospace'; ctx.fillStyle = 'rgba(255,255,255,0.45)'; ctx.fillText('ENTER: NEXT   ESC: SKIP SCENE', W - 70, H - 16);
    if (L.k >= L.txt.length && this.t % 40 < 26) { ctx.fillStyle = col; ctx.beginPath(); const ax = W - 40, ay = H - 22; ctx.moveTo(ax - 9, ay - 6); ctx.lineTo(ax + 9, ay - 6); ctx.lineTo(ax, ay + 5); ctx.fill(); }
    ctx.textAlign = 'right'; ctx.fillStyle = 'rgba(255,255,255,0.4)'; ctx.fillText((this.li + 1) + ' / ' + this.lines.length, W - 16, 28);
    if (t < 6) { ctx.fillStyle = `rgba(0,0,0,${(this.li === 0 ? 1 : 0.5) * (1 - t / 6)})`; ctx.fillRect(0, 0, W, H); }
  },
  drawPick() {
    const t = this.t; this.cover(A.arenas[Math.max(0, ARENAS.findIndex(a => a.id === 'st_roof'))], 1.05); ctx.fillStyle = 'rgba(4,2,12,0.6)'; ctx.fillRect(0, 0, W, H);
    ctx.textAlign = 'center'; ctx.font = '48px VT323, monospace'; ctx.fillStyle = '#ffcf3a'; ctx.fillText('WHO FACES THE DEAN?', W / 2, 80);
    ctx.font = '28px "Segoe UI", Tahoma, sans-serif'; ctx.direction = 'rtl'; ctx.fillStyle = '#fff'; ctx.fillText('اختار مين بيطلع للعميد... والباقي بيساعدوه', W / 2, 124); ctx.direction = 'ltr';
    ST_HEROES.forEach((k, i) => {
      const d = this.defOf(k), art = d && A.full[d.id]; const cx = W / 2 + (i - 2) * 230, sel = i === this.pickI, h = sel ? 400 : 330;
      if (art && art.width) { const s = h / art.height, w = art.width * s; ctx.save(); if (!sel) ctx.filter = 'brightness(0.5)'; ctx.drawImage(art, cx - w / 2, 590 - h, w, h); ctx.restore(); }
      ctx.font = 'bold 28px "Segoe UI", Tahoma, sans-serif'; ctx.fillStyle = sel ? (d ? d.col : '#fff') : '#888'; ctx.fillText(this.nameOf(k), cx, 630);
      if (sel) { ctx.strokeStyle = '#ffcf3a'; ctx.lineWidth = 3; ctx.strokeRect(cx - 105, 170, 210, 480); }
    });
    ctx.font = '24px VT323, monospace'; ctx.fillStyle = t % 60 < 40 ? '#fff' : '#aaa'; ctx.fillText('LEFT / RIGHT: CHOOSE   ·   ENTER: FIGHT', W / 2, H - 24);
  },
  drawEnd() {
    const t = this.t; this.cover(this.scenes.scene_ending, 1.04 + t / 6000); ctx.fillStyle = `rgba(0,0,0,${Math.min(0.55, t / 120)})`; ctx.fillRect(0, 0, W, H);
    ctx.textAlign = 'center'; ctx.globalAlpha = Math.min(1, t / 60);
    ctx.font = '84px VT323, monospace'; ctx.fillStyle = '#ffcf3a'; ctx.fillText('CAMPUS LIBERATED!', W / 2, H / 2 - 40);
    ctx.font = '36px "Segoe UI", Tahoma, sans-serif'; ctx.direction = 'rtl'; ctx.fillStyle = '#fff'; ctx.fillText('الجامعة رجعتلنا... لحد السنة الجاية', W / 2, H / 2 + 20); ctx.direction = 'ltr';
    ctx.font = '26px VT323, monospace'; ctx.fillStyle = '#bfe3ff'; ctx.fillText('NEW FIGHTERS UNLOCKED: ZAID · RIMA · KHALED · OMAR · DEAN SAQR', W / 2, H / 2 + 76);
    if (t > 90) { ctx.fillStyle = t % 60 < 40 ? '#fff' : '#999'; ctx.fillText('PRESS ENTER', W / 2, H - 40); }
    ctx.globalAlpha = 1;
  }
};
/* ---------------- Game controller ---------------- */
const G = {
  screen: 'load', B: null, mode: '2p', pick: [0, 0], arena: 0, t: 0,
  show(id) { document.querySelectorAll('.screen').forEach(s => s.classList.toggle('on', s.id === 's-' + id)); this.screen = id; this.t = 0; },
  toMenu() {
    AU.init(); this.B = null; cpuSlot = -1; this.show('menu'); $('#mainList').classList.remove('hidden'); $('#playList').classList.add('hidden');
    NAV.set([...$('#mainList').children]); MUS.play('menu'); UI.closeAll(); MENU.swap(true);
  },
  toSelect(mode) { TOUR.cur = null; STORY.cur = null; if (mode) this.mode = mode; this.B = null; cpuSlot = -1; this.show('select'); SEL.init(this.mode); MUS.play('select'); },
  toStage() { this.show('stage'); STG.init(); },
  toVS() { this.show('vs'); VS.init(); },
  startFight() {
    const d1 = CHARS[this.pick[0]], d2 = CHARS[this.pick[1]];
    this.cfg = { d1, d2, arena: this.arena, mode: this.mode, tags: TOUR.cur ? TOUR.cur.tags : null };
    this.B = new Battle(this.cfg); this.show('fight');
  },
  rematch() { this.B = new Battle(this.cfg); this.show('fight'); },
  pause() {
    if (!this.B || this.B.paused) return;
    this.B.paused = true; UI.open('ov-pause'); SFX.back();
  },
  resume() { if (!this.B) return; this.B.paused = false; CT.forEach(c => c.clear()); UI.closeAll(); },
  results(B) {
    this.show('results'); RES.init(B); MUS.play('results'); TOUR.record(B); STORY.record(B);
  },
  update() {
    this.t++;
    if (this.screen === 'fight' && this.B) this.B.update();
    if (this.screen === 'vs') VS.update();
    MENU.update();
  },
  render() {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    const tk = Math.min(3, this.ticks || 0); this.ticks = 0;
    if (this.screen === 'story') { for (let i = 0; i < tk; i++) STORY.draw(); return; }   // story timers run at 60 ticks/s on any screen refresh rate
    switch (this.screen) {
      case 'fight': if (this.B) this.B.render(ctx); break;
      case 'menu': MENU.render(); break;
      case 'select': case 'stage': BG.render(this.screen === 'stage' ? (STG.i < ARENAS.length ? STG.i : -1) : -1); if (this.screen === 'select') SEL.draw(); break;
      case 'vs': VS.render(); break;
      case 'results': RES.render(); break;
      case 'story': STORY.draw(); break;
      default: ctx.fillStyle = '#05030b'; ctx.fillRect(0, 0, W, H);
    }
  }
};

/* ---------------- Main menu ---------------- */
const MENU = {
  t: 0, bg: 0, emb: Array.from({ length: 60 }, () => ({ x: rnd(0, W), y: rnd(0, H), v: rnd(0.3, 1.4), s: rint(2, 5) })), pair: [0, 1], kon: [], clicks: 0,
  swap(now) {
    const ids = [...CHARS.keys()].sort(() => Math.random() - 0.5); this.pair = [ids[0], ids[1]];
    const l = $('#menuL'), r = $('#menuR');
    const set = () => { l.src = A.full[CHARS[this.pair[0]].id].src || ''; r.src = A.full[CHARS[this.pair[1]].id].src || ''; l.classList.remove('out'); r.classList.remove('out'); };
    if (now) { set(); return; }
    l.classList.add('out'); r.classList.add('out'); setTimeout(set, 450);
  },
  update() { if (G.screen !== 'menu') return; this.t++; if (this.t % 330 === 0) this.swap(); for (const e of this.emb) { e.y -= e.v; if (e.y < -5) { e.y = H + 5; e.x = rnd(0, W); } } },
  render() {
    const t = this.t, n = Math.floor(t / 420) % ARENAS.length, k = (t % 420) / 420, z = 1.08 + k * 0.06;
    ctx.imageSmoothingEnabled = true;
    ctx.save(); ctx.translate(W / 2, H / 2); ctx.scale(z, z); ctx.drawImage(A.arenas[n], -W / 2 - k * 30, -H / 2, W, H); ctx.restore();
    if (k > 0.9) { ctx.globalAlpha = (k - 0.9) * 10; ctx.save(); ctx.translate(W / 2, H / 2); ctx.scale(1.08, 1.08); ctx.drawImage(A.arenas[(n + 1) % ARENAS.length], -W / 2, -H / 2, W, H); ctx.restore(); ctx.globalAlpha = 1; }
    const g = ctx.createLinearGradient(0, 0, 0, H); g.addColorStop(0, 'rgba(10,4,30,0.55)'); g.addColorStop(0.5, 'rgba(10,4,30,0.35)'); g.addColorStop(1, 'rgba(10,4,30,0.9)'); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    for (const e of this.emb) { ctx.fillStyle = e.s > 3 ? '#ffcf3a' : '#ff7a1a'; ctx.globalAlpha = 0.6; ctx.fillRect(e.x, e.y, e.s, e.s); } ctx.globalAlpha = 1;
  },
  key(e) {
    const K = ['ArrowUp', 'ArrowUp', 'ArrowDown', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ArrowLeft', 'ArrowRight', 'KeyB', 'KeyA'];
    this.kon.push(e.code); this.kon = this.kon.slice(-10);
    if (this.kon.join() === K.join()) { S.turboUnlocked = true; S.turbo = true; saveS(); ACHS.unlock('konami'); UI.toast('SECRET SYLLABUS', 'CAFFEINE OVERDOSE MODE ON (+30% speed)'); SFX.select(); }
  }
};
const BG = {
  render(arena) {
    if (arena >= 0) { ctx.imageSmoothingEnabled = true; ctx.drawImage(A.arenas[arena], 0, 0, W, H); ctx.fillStyle = 'rgba(8,4,24,0.82)'; ctx.fillRect(0, 0, W, H); }
    else { const g = ctx.createLinearGradient(0, 0, W, H); g.addColorStop(0, '#120a2e'); g.addColorStop(1, '#2a0a24'); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H); }
    const t = G.t; ctx.fillStyle = 'rgba(255,255,255,0.035)';
    for (let i = -10; i < 30; i++) { const x = i * 80 + (t * 0.8) % 80; ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x + 40, 0); ctx.lineTo(x + 40 - 300, H); ctx.lineTo(x - 300, H); ctx.fill(); }
  }
};

/* ---------------- Character select ---------------- */
const FEMALE_IDS = new Set(['bayan', 'dima', 'dima_cousin', 'haneen', 'layan', 'maha', 'maryam', 'mawadda', 'rand', 'rawan', 'sama', 'sara', 'sidra', 'sondos', 'lina', 'maryam_ahmad', 'maryam_radwan', 'hadeel', 'asmaa']);
const SEL = {
  built: false, COLS: 8,
  build() {
    const grid = $('#grid'); grid.innerHTML = '';
    const N = CHARS.length; this.N = N + 1; // + random slot
    CHARS.forEach((c, i) => {
      const d = document.createElement('div'); d.className = 'card'; d.dataset.i = i; d.style.setProperty('--cc', c.col); d.style.animationDelay = (i * 18) + 'ms';
      d.innerHTML = `<canvas width="84" height="84"></canvas><div class="tag t1">1P</div><div class="tag t2">2P</div>
        <div class="cn" data-nm="${c.id}">${cardName(c)}</div><div class="ctl">${c.title.replace('THE ', '')}</div>${ASSETS && ASSETS[c.id] ? '' : '<div class="noart">NO ART</div>'}`;
      d.onclick = () => { const p = this.mouseP(); if (p < 0) return; this.cur[p] = i; this.confirm(p); };
      d.onmouseenter = () => { const p = this.mouseP(); if (p < 0 || this.cur[p] === i) return; this.cur[p] = i; SFX.hover(); this.refresh(); };
      grid.appendChild(d);
    });
    const r = document.createElement('div'); r.className = 'card rnd'; r.dataset.i = N; r.style.setProperty('--cc', '#ffcf3a'); r.style.animationDelay = (N * 18) + 'ms';
    r.innerHTML = `<div class="q">?</div><div class="tag t1">1P</div><div class="tag t2">2P</div><div class="cn">RANDOM</div><div class="ctl">ANY STUDENT</div>`;
    r.onclick = () => { const p = this.mouseP(); if (p < 0) return; this.cur[p] = N; this.confirm(p); };
    r.onmouseenter = () => { const p = this.mouseP(); if (p < 0) return; this.cur[p] = N; SFX.hover(); this.refresh(); };
    grid.appendChild(r);
    // two separate lists, BOYS then GIRLS (RANDOM sits at the end of the girls list); everything fits on one screen, no scrollbar.
    { const GAP = 6, GRID_W = 612, AVAIL_H = 564, HDR = 20, cardEls = [...grid.querySelectorAll('.card:not(.rnd)')];
      const boys = [], girls = []; CHARS.forEach((c, i) => (FEMALE_IDS.has(c.id) ? girls : boys).push(i)); girls.push(N);
      let cols = 8, rb = 0, rg = 0;
      for (; cols < 14; cols++) { rb = Math.ceil(boys.length / cols); rg = Math.ceil(girls.length / cols); if ((rb + rg) * 92 + (rb + rg + 1) * GAP + 2 * HDR + 8 <= AVAIL_H) break; }
      rb = Math.ceil(boys.length / cols); rg = Math.ceil(girls.length / cols);
      const cw = Math.floor((GRID_W - (cols - 1) * GAP) / cols), rowsTot = rb + rg, ch = Math.min(112, Math.floor((AVAIL_H - 8 - 2 * HDR - (rowsTot + 1) * GAP) / rowsTot));
      this.COLS = cols; this.rows = []; grid.classList.toggle('compact', cw < 64);
      grid.style.gridTemplateColumns = `repeat(${cols}, ${cw}px)`; grid.style.setProperty('--ch', ch + 'px'); grid.style.setProperty('--cs', Math.min(66, cw - 6) + 'px');
      grid.style.gridTemplateRows = `${HDR}px repeat(${rb}, ${ch}px) ${HDR}px repeat(${rg}, ${ch}px)`;
      let gr = 1;
      const section = (list, label, hc) => {
        const h = document.createElement('div'); h.className = 'ghdr'; h.style.gridRow = gr++; h.style.setProperty('--hc', hc); h.textContent = label; grid.appendChild(h);
        for (let s = 0; s < list.length; s += cols) {
          const row = list.slice(s, s + cols); this.rows.push(row);
          row.forEach((idx, k) => { const el = idx === N ? r : cardEls[idx]; el.style.gridRow = gr; el.style.gridColumn = k + 1; });
          gr++;
        }
      };
      section(boys, 'BOYS', '#3fa9ff'); section(girls, 'GIRLS', '#ff7ac8'); }
    for (const s of ['L', 'R']) { const el = $('#side' + s); el.innerHTML = `<canvas width="282" height="168"></canvas><div class="who"></div><div class="info"></div><div class="ready">READY!</div>`; el.onclick = () => { const p = s === 'L' ? 0 : 1; if (this.ready[p]) { this.ready[p] = false; this.going = false; SFX.back(); this.refresh(); } }; }
    this.built = true;
  },
  init(mode) {
    if (!this.built) this.build();
    document.querySelectorAll('#grid .card').forEach(d => { d.classList.remove('in'); void d.offsetWidth; d.classList.add('in'); });
    document.querySelectorAll('#grid .cn[data-nm]').forEach(n => n.textContent = cardName(CHAR_BY[n.dataset.nm]));
    const N = CHARS.length;
    this.mode = mode; this.cur = [Math.min(G.pick[0] || 0, N - 1), G.pick[1] != null ? Math.min(G.pick[1], N - 1) : 1]; if (this.cur[0] === this.cur[1]) this.cur[1] = (this.cur[0] + 1) % N;
    this.ready = [false, false]; this.t = 0; this.going = false; this.cardState = [];
    $('#selSub').textContent = mode === 'cpu' ? 'PLAYER 1 vs CPU — pick your fighter, then pick your rival' : mode === 'training' ? 'TRAINING — pick your fighter, then pick a training dummy' : 'LOCAL VERSUS — both players choose at the same time';
    const k1 = S.keys.p1, k2 = S.keys.p2;
    $('#selFoot').dataset.kb = ''; $('#selFoot').innerHTML = mode !== '2p'
      ? `P1: <b>${keyName(k1.left)}/${keyName(k1.right)}/${keyName(k1.up)}/${keyName(k1.block)}</b> move · <b>${keyName(k1.light)}</b> or ENTER confirm · <b>${keyName(k1.heavy)}</b>/ESC back · or use the mouse`
      : `P1: <b>${keyName(k1.left)}/${keyName(k1.right)}/${keyName(k1.up)}/${keyName(k1.block)}</b> + <b>${keyName(k1.light)}</b> ok · <b>${keyName(k1.heavy)}</b> back &nbsp;|&nbsp; P2: <b>ARROWS</b> + <b>${keyName(k2.light)}</b> ok · <b>${keyName(k2.heavy)}</b> back · Same fighter twice = mirror match`;
    this.footer(); this.refresh();
  },
  footer() { const el = $('#selFoot'); if (!el) return; if (!el.dataset.kb) el.dataset.kb = el.innerHTML; const kb = el.dataset.kb, pd = PAD.footer(); el.innerHTML = pd ? pd + '<br>' + kb : kb; },
  mouseP() { return !this.ready[0] ? 0 : !this.ready[1] ? 1 : -1; },
  activeKb(p) { if (this.mode === 'cpu' || this.mode === 'training') return p === 0 || p === -1 ? this.mouseP() : -1; return p; },
  charAt(i) { return CHARS[Math.min(i, CHARS.length - 1)]; },
  refresh() {
    document.querySelectorAll('#grid .card').forEach((d, i) => { d.classList.toggle('h1', this.cur[0] === i); d.classList.toggle('h2', this.cur[1] === i); });
    [0, 1].forEach(p => {
      const el = $(p ? '#sideR' : '#sideL'), rnd_ = this.cur[p] >= CHARS.length, c = this.charAt(this.cur[p]), alt = p === 1 && this.cur[0] === this.cur[1] && !rnd_;
      el.classList.toggle('rd', this.ready[p]); el.style.setProperty('--cc', rnd_ ? '#ffcf3a' : c.col);
      el.querySelector('.who').textContent = p ? (this.mode === 'cpu' ? 'CPU' : this.mode === 'training' ? 'DUMMY' : 'PLAYER 2') : 'PLAYER 1';
      if (rnd_) { el.querySelector('.info').innerHTML = `<div class="nm" style="color:#ffcf3a">RANDOM</div><div class="bio">The registrar assigns you a fighter. Good luck.</div>`; return; }
      const bar = (lab, v, col) => `<div class="bar"><span>${lab}</span><div><i style="width:${v * 20}%;background:${col}"></i></div></div>`;
      const sp = k => `<div class="mv2"><b>${{ s1: keyName(S.keys[p ? 'p2' : 'p1'].sp1), s2: keyName(S.keys[p ? 'p2' : 'p1'].sp2), s3: keyName(S.keys[p ? 'p2' : 'p1'].sp3) }[k]} · ${c[k].name}</b> ${c[k].desc}</div>`;
      el.querySelector('.info').innerHTML = `<div class="nm" style="color:${alt ? '#5fffe0' : c.col}">${nameOf(c)}${alt ? ' 2.0' : ''}</div><div class="tl">${c.title}</div><div class="ar">${c.arch}</div>
        <div class="bio">${c.bio}</div>
        <div class="bars">${bar('ATK', c.rate.atk, '#ff5a5a')}${bar('SPD', c.rate.spd, '#45cfff')}${bar('DEF', c.rate.def, '#3dff7a')}${bar('SPC', c.rate.spc, '#c070ff')}${bar('RNG', c.rate.rng, '#ffcf3a')}</div>
        ${sp('s1')}${sp('s2')}${sp('s3')}
        <div class="mv2"><b style="color:#ff9ad5">ULT · ${c.ult.name}</b></div>
        <div class="mv2" style="color:#8f8">+ ${c.strengths.join(' · ')}</div><div class="mv2" style="color:#f88">− ${c.weaknesses.join(' · ')}</div>`;
    });
  },
  draw() {
    this.t++;
    const t = Math.floor(this.t / 8);
    [0, 1].forEach(p => {
      const c = $(p ? '#sideR canvas' : '#sideL canvas'), x = c.getContext('2d'); x.clearRect(0, 0, c.width, c.height);
      const rnd_ = this.cur[p] >= CHARS.length, ch = rnd_ ? CHARS[Math.floor(this.t / 6) % CHARS.length] : this.charAt(this.cur[p]);
      const g = x.createRadialGradient(141, 150, 10, 141, 130, 150); g.addColorStop(0, ch.col + '88'); g.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = g; x.fillRect(0, 0, c.width, c.height);
      const fi = this.ready[p] ? 12 + (t % 2) : PREVIEW_SEQ[t % PREVIEW_SEQ.length];
      if (rnd_) x.globalAlpha = 0.5;
      drawSpriteIn(c, ch.id, rnd_ ? 0 : fi, p === 1, p === 1 && this.cur[0] === this.cur[1] && !rnd_, 0.88);
      x.globalAlpha = 1;
    });
    document.querySelectorAll('#grid .card').forEach((d, i) => {
      if (i >= CHARS.length) return;
      const c = d.querySelector('canvas'), hov = this.cur[0] === i || this.cur[1] === i, key = hov ? 'a' + (t % 4) : 'p';
      if (this.cardState[i] === key) return; this.cardState[i] = key;
      const x = c.getContext('2d'); x.clearRect(0, 0, c.width, c.height);
      if (hov) { x.fillStyle = CHARS[i].col + '44'; x.fillRect(0, 0, c.width, c.height); drawSpriteIn(c, CHARS[i].id, t % 4, false, false, 0.95); }
      else drawCover(c, A.portrait[CHARS[i].id]);
    });
  },
  move(p, dx, dy) {
    if (p < 0 || this.ready[p]) return;
    const R = this.rows; let r = R.findIndex(row => row.includes(this.cur[p])); if (r < 0) r = 0;
    let c = Math.max(0, R[r].indexOf(this.cur[p]));
    if (dx) c = (c + dx + R[r].length) % R[r].length;
    if (dy) { r = (r + dy + R.length) % R.length; c = Math.min(c, R[r].length - 1); }
    this.cur[p] = R[r][c]; SFX.hover(); this.refresh();
  },
  confirm(p) {
    if (p < 0) return;
    if (this.ready[p]) return;
    if (this.cur[p] >= CHARS.length) { this.cur[p] = Math.floor(Math.random() * CHARS.length); }
    this.ready[p] = true; SFX.ready(); AU.say(nameOf(CHARS[this.cur[p]]));
    if (this.mode !== '2p' && p === 0 && this.cur[1] === this.cur[0]) this.cur[1] = (this.cur[0] + 3) % CHARS.length;
    this.refresh();
    if (this.ready[0] && this.ready[1] && !this.going) { this.going = true; G.pick = [...this.cur]; setTimeout(() => { if (G.screen === 'select') G.toStage(); }, 650); }
  },
  back(p) {
    if (p < 0) p = 1;
    if (this.mode !== '2p' && !this.ready[0]) { SFX.back(); G.toMenu(); return; }
    if (this.mode !== '2p' && this.ready[0] && !this.ready[1]) { this.ready[0] = false; SFX.back(); this.refresh(); return; }
    if (this.ready[p]) { this.ready[p] = false; this.going = false; SFX.back(); this.refresh(); return; }
    if (!this.ready[0] && !this.ready[1]) { SFX.back(); G.toMenu(); }
  },
  key(m, code) {
    const handle = (p, a) => {
      if (a === 'left') this.move(p, -1, 0); else if (a === 'right') this.move(p, 1, 0);
      else if (a === 'up') this.move(p, 0, -1); else if (a === 'block') this.move(p, 0, 1);
      else if (a === 'light' || a === 'sp1') this.confirm(p); else if (a === 'heavy') this.back(p);
      else if (a === 'sp2' && code && code.startsWith('Pad')) this.back(p);
    };
    if (m.length) for (const [p, a] of m) handle(this.activeKb(p), a);
    else if (code === 'Enter' || code === 'Space') this.confirm(this.mouseP());
    else if (code === 'Escape' || code === 'Backspace') this.back(this.mode !== '2p' ? 0 : this.ready[1] ? 1 : 0);
  }
};

/* ---------------- Arena select ---------------- */
const THUMBS = {};
function arenaThumb(i) { if (THUMBS[i]) return THUMBS[i]; const im = A.arenas[i], c = mkCanvas(340, 192); c.getContext('2d').drawImage(im, 0, 0, 340, 192); try { return THUMBS[i] = c.toDataURL('image/jpeg', 0.8); } catch (e) { return im.src || ''; } }
const STG = {
  built: false, i: 0,
  build() {
    const row = $('#stRow'); row.innerHTML = '';
    ARENAS.forEach((a, i) => { const d = document.createElement('div'); d.className = 'st'; d.style.backgroundImage = `url(${arenaThumb(i)})`; d.innerHTML = `<span>${a.name}</span>`; d.onmouseenter = () => this.set(i); d.onclick = () => { this.set(i); this.go(); }; row.appendChild(d); });
    const r = document.createElement('div'); r.className = 'st rand'; r.textContent = '?'; r.onmouseenter = () => this.set(ARENAS.length); r.onclick = () => { this.set(ARENAS.length); this.go(); }; row.appendChild(r);
    this.built = true;
  },
  init() { if (!this.built) this.build(); this.set(G.arena || 0, true); this.going = false; },
  set(i, quiet) {
    if (this.i !== i && !quiet) SFX.hover(); this.i = i;
    [...$('#stRow').children].forEach((d, k) => d.classList.toggle('sel', k === i));
    const N = ARENAS.length, a = i < N ? ARENAS[i] : { name: 'RANDOM ARENA', desc: 'Let the registrar decide.' };
    $('#stPrev').style.background = i < N ? '' : '#1b1233'; $('#stPrev').style.backgroundImage = i < N ? `url(${arenaThumb(i)})` : 'none';
    $('#stName').textContent = a.name; $('#stDesc').textContent = a.desc;
  },
  go() { if (this.going) return; this.going = true; G.arena = this.i < ARENAS.length ? this.i : rint(0, ARENAS.length - 1); SFX.ready(); setTimeout(() => G.toVS(), 300); },
  key(m, code) {
    const acts = m.map(x => x[1]);
    if (acts.includes('left') || code === 'ArrowLeft') this.set((this.i + ARENAS.length) % (ARENAS.length + 1));
    else if (acts.includes('right') || code === 'ArrowRight') this.set((this.i + 1) % (ARENAS.length + 1));
    else if (acts.includes('light') || code === 'Enter' || code === 'Space') this.go();
    else if (acts.includes('heavy') || code === 'Escape') { SFX.back(); G.toSelect(); }
  }
};

/* ---------------- VS splash ---------------- */
const VS = {
  init() {
    const a = CHARS[G.pick[0]], b = CHARS[G.pick[1]], mirror = a === b, it = interactionFor(a.id, b.id);
    const el = $('#s-vs');
    el.innerHTML = `<div class="half l"></div><div class="half r"></div>
      <img id="vsL" src="${A.full[a.id].src}"><img id="vsR" src="${mirror ? A.fullAlt[b.id].toDataURL() : A.full[b.id].src}">
      <div class="nmL">${nameOf(a)}</div><div class="nmR">${nameOf(b)}${mirror ? ' 2.0' : ''}</div>
      <div class="qL">${a.title}<br>"${it ? (it.first === 0 ? it.lines[0] : it.lines[1]) : a.intro}"</div><div class="qR">${b.title}<br>"${it ? (it.first === 0 ? it.lines[1] : it.lines[0]) : b.intro}"</div>
      <div class="vs">VS</div><div class="ar">${TOUR.cur ? TOUR.esc(TOUR.cur.tags[0]) + ' VS ' + TOUR.esc(TOUR.cur.tags[1]) + ' · TOURNAMENT · ' : ''}${ARENAS[G.arena].name} · BEST OF 3 · 60 SECOND ROUNDS</div>`;
    this.t = 0; SFX.ultStart(); setTimeout(() => SFX.boom(), 400); AU.say(nameOf(a) + ' versus ' + nameOf(b));
  },
  update() { this.t++; if (this.t === 200) G.startFight(); },
  render() {
    ctx.fillStyle = '#05030b'; ctx.fillRect(0, 0, W, H);
    for (let i = 0; i < 40; i++) { const a = i / 40 * 6.28 + this.t * 0.01; ctx.strokeStyle = i % 2 ? 'rgba(255,207,58,0.15)' : 'rgba(255,255,255,0.06)'; ctx.lineWidth = 20; ctx.beginPath(); ctx.moveTo(W / 2, H / 2); ctx.lineTo(W / 2 + Math.cos(a) * 1000, H / 2 + Math.sin(a) * 1000); ctx.stroke(); }
  }
};

/* ---------------- Results / transcript ---------------- */
function gpa(f, o, B) {
  const acc = Math.min(1, f.stats.attacks ? f.stats.hits / f.stats.attacks : 0), dr = f.stats.dmg / Math.max(1, f.stats.dmg + o.stats.dmg);
  const sc = 0.25 * Math.min(1, acc * 1.4) + 0.4 * dr + 0.15 * Math.min(1, f.stats.maxCombo / 8) + 0.2 * (B.wins[f.slot] / 2);
  return sc >= 0.85 ? 'A+' : sc >= 0.75 ? 'A' : sc >= 0.65 ? 'B+' : sc >= 0.55 ? 'B' : sc >= 0.45 ? 'C+' : sc >= 0.35 ? 'C' : sc >= 0.25 ? 'D' : 'F';
}
const RES = {
  conf: [],
  init(B) {
    const w = B.wins[0] >= 2 ? 0 : 1, Wf = B.P[w], Lf = B.P[1 - w];
    this.conf = Array.from({ length: 120 }, () => ({ x: rnd(0, W), y: rnd(-H, 0), v: rnd(1, 3), c: pick(['#ffcf3a', '#ff6ad5', '#45cfff', '#3dff7a', '#fff']), r: rnd(0, 6) }));
    this.arena = B.arena;
    if (B.isHuman(w)) { ACHS.unlock('first_win'); ACHS.winWith(Wf.def.id); if (B.mode === 'cpu' && S.diff === 'hard') ACHS.unlock('cpu_hard'); }
    (B.isHuman(w) ? SFX.victory : SFX.defeat)();
    const row = (lab, a, b) => `<tr><td>${lab}</td><td>${a}</td><td>${b}</td></tr>`;
    const P = B.P, st = P.map(f => f.stats), g = [gpa(P[0], P[1], B), gpa(P[1], P[0], B)];
    const im = Wf.alt ? A.fullAlt[Wf.def.id].toDataURL() : A.full[Wf.def.id].src;
    $('#s-results').innerHTML = `<img class="wimg" src="${im}">
      <div class="wt">${Wf.name}<br>WINS THE MATCH! &nbsp;<span style="color:#fff">${B.wins[0]} - ${B.wins[1]}</span></div>
      <div class="wq">"${Wf.def.win}"</div>
      <table><tr><th>OFFICIAL TRANSCRIPT</th><th style="color:${P[0].col}">${P[0].name}</th><th style="color:${P[1].col}">${P[1].name}</th></tr>
      ${row('Rounds won', B.wins[0], B.wins[1])}${row('Successful hits', st[0].hits, st[1].hits)}${row('Damage dealt', Math.round(st[0].dmg), Math.round(st[1].dmg))}
      ${row('Best combo', st[0].maxCombo, st[1].maxCombo)}${row('Special attacks used', st[0].specials, st[1].specials)}${row('Ultimates used', st[0].ults, st[1].ults)}
      ${row('Perfect blocks', st[0].parries, st[1].parries)}
      <tr><td>FINAL GPA</td><td class="gpa" style="color:${g[0][0] === 'A' ? '#3dff7a' : g[0] === 'F' ? '#ff5050' : '#ffcf3a'}">${g[0]}</td><td class="gpa" style="color:${g[1][0] === 'A' ? '#3dff7a' : g[1] === 'F' ? '#ff5050' : '#ffcf3a'}">${g[1]}</td></tr></table>
      <div id="resBtns"><button class="mbtn" data-act="rematch">REMATCH</button><button class="mbtn" data-act="chars">CHANGE CHARACTERS</button><button class="mbtn" data-act="menu">MAIN MENU</button></div>`;
    const btns = [...$('#resBtns').children];
    btns.forEach(b => b.onclick = () => { SFX.click(); const a = b.dataset.act; if (a === 'rematch') G.rematch(); else if (a === 'chars') G.toSelect(); else G.toMenu(); });
    NAV.set(btns);
  },
  render() {
    ctx.imageSmoothingEnabled = true; ctx.drawImage(A.arenas[this.arena], 0, 0, W, H); ctx.fillStyle = 'rgba(8,4,24,0.7)'; ctx.fillRect(0, 0, W, H);
    for (const c of this.conf) { c.y += c.v; c.r += 0.1; if (c.y > H) { c.y = -10; c.x = rnd(0, W); } ctx.fillStyle = c.c; ctx.fillRect(c.x + Math.sin(c.r) * 6, c.y, 6, 4 + Math.abs(Math.sin(c.r)) * 4); }
  }
};

/* ---------------- Overlays: how-to, settings, credits, yearbook ---------------- */
const UI = {
  ready: false, stack: [],
  toast(a, b) { const d = document.createElement('div'); d.className = 'toast'; d.innerHTML = `<div class="a">${a}</div><div class="b">${b}</div>`; $('#toasts').appendChild(d); SFX.pickup(); setTimeout(() => d.remove(), 3800); },
  open(id) {
    const prev = this.stack[this.stack.length - 1]; if (prev) $('#' + prev).classList.remove('on');
    this.stack.push(id); $('#' + id).classList.add('on');
    if (id === 'ov-howto') HOW.render(this.howTab || 'basics'); if (id === 'ov-settings') SET.render(); if (id === 'ov-credits') CRED.render(); if (id === 'ov-yearbook') YB.render(); if (id === 'ov-art') ART.render(); if (id === 'ov-create') CF.render(); if (id === 'ov-tour') TOUR.render(); if (id === 'ov-story') STORY.render(); if (id === 'ov-lab') LAB.open();
    this.navFor(id);
  },
  navFor(id) {
    if (id === 'ov-pause') NAV.set([...$('#pausePanel').querySelectorAll('.mbtn')]);
    else if (id === 'ov-story') { const b = [...$('#storyPanel').querySelectorAll('.sbtn.nav:not([disabled])')], p = $('#stGo'); NAV.set([p, ...b.filter(x => x !== p)]); }
    else if (id === 'ov-tour') { const b = [...$('#tourPanel').querySelectorAll('.sbtn.nav')]; const p = b.find(x => x.id === 'tnPlay' || x.id === 'tnNew' || x.id === 'tnGo'); NAV.set(p ? [p, ...b.filter(x => x !== p)] : b); }
    else NAV.set([...$('#' + id).querySelectorAll('.sbtn.close')]);
  },
  close() {
    const id = this.stack.pop(); if (!id) return; $('#' + id).classList.remove('on'); SFX.back();
    const prev = this.stack[this.stack.length - 1];
    if (prev) { $('#' + prev).classList.add('on'); this.navFor(prev); }
    else if (G.screen === 'menu') NAV.set([...($('#mainList').classList.contains('hidden') ? $('#playList') : $('#mainList')).children]);
    else if (G.screen === 'fight' && G.B && G.B.paused && id === 'ov-pause') G.resume();
    else if (G.screen === 'results') NAV.set([...$('#resBtns').children]);
  },
  closeAll() { while (this.stack.length) { const id = this.stack.pop(); $('#' + id).classList.remove('on'); } },
  key(e, m) {
    const code = e.code, acts = new Set(m.map(x => x[1]));
    const up = acts.has('up') || code === 'ArrowUp', down = acts.has('block') || code === 'ArrowDown', left = acts.has('left') || code === 'ArrowLeft', right = acts.has('right') || code === 'ArrowRight';
    const ok = acts.has('light') || code === 'Enter' || code === 'Space', back = acts.has('heavy') || code === 'Escape' || code === 'Backspace';
    if (this.stack.length) {
      const top = this.stack[this.stack.length - 1];
      if (code === 'Escape' || (back && top !== 'ov-settings')) { if (top === 'ov-pause') G.resume(); else this.close(); return; }
      if (up) NAV.move(-1); else if (down) NAV.move(1); else if (ok) NAV.ok();
      return;
    }
    switch (G.screen) {
      case 'load': if (this.ready) G.toMenu(); break;
      case 'menu': MENU.key(e); if (up) NAV.move(-1); else if (down) NAV.move(1); else if (ok) NAV.ok(); else if (back && !$('#playList').classList.contains('hidden')) MENUACT.back(); break;
      case 'select': SEL.key(m, code); break;
      case 'stage': STG.key(m, code); break;
      case 'vs': if (ok || back) G.startFight(); break;
      case 'story': STORY.key(ok, back, left || up, right || down); break;
      case 'fight':
        if (code === 'Escape' || code === 'KeyP') G.pause();
        else if (G.B && (acts.has('light') || acts.has('heavy') || acts.has('sp1') || acts.has('sp2') || code === 'Enter')) G.B.confirm();
        break;
      case 'results': if (left || up) NAV.move(-1); else if (right || down) NAV.move(1); else if (ok) NAV.ok(); break;
    }
  }
};
/* two-step exit: first press asks, second press quits (avoids closing the game by accident during a demo) */
function doExit(btn) {
  const CAPAPP = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.App;
  if (!window.desktop && !CAPAPP) return;
  if (btn.dataset.armed) { if (window.desktop) window.desktop.quit(); else CAPAPP.exitApp(); return; }
  const lab = btn.textContent; btn.dataset.armed = '1'; btn.textContent = 'PRESS AGAIN TO EXIT';
  setTimeout(() => { delete btn.dataset.armed; btn.textContent = lab; }, 3000);
}
/* ===== in-game updates =====
   PC (installer build): electron-updater finds the new GitHub release, downloads only the changed blocks, restarts.
   Android: the newest release's APK is opened for download; Android then asks to install it over the old one (saves stay). */
const UPD = {
  state: 'idle', ver: null, url: null, btn: null,
  cur() { return String(window.GAME_VERSION || '0.0.0'); },
  newer(a, b) { const A = a.split('.').map(n => parseInt(n) || 0), B = b.split('.').map(n => parseInt(n) || 0); for (let i = 0; i < 3; i++) if ((A[i] || 0) !== (B[i] || 0)) return (A[i] || 0) > (B[i] || 0); return false; },
  async init() {
    const v = document.createElement('div'); v.id = 'verTag'; v.textContent = 'v' + this.cur(); $('#s-menu').appendChild(v);
    if (window.desktop && window.desktop.update) { window.desktop.update.on(m => this.msg(m)); window.desktop.update.check(); return; }
    if (window.GAME_WEB && 'serviceWorker' in navigator && (location.protocol === 'https:' || /^(localhost|127\.0\.0\.1)$/.test(location.hostname))) {   // browser / iPhone: files live offline, updates swap in by themselves
      try { navigator.storage && navigator.storage.persist && navigator.storage.persist(); } catch (e) { }
      const had = !!navigator.serviceWorker.controller;
      navigator.serviceWorker.register('sw.js').catch(() => { });
      navigator.serviceWorker.addEventListener('controllerchange', () => { if (had) this.webReload = true; });
      setInterval(() => { if (this.webReload && (G.screen === 'menu' || G.screen === 'load') && !(UI.stack && UI.stack.length)) location.reload(); }, 1500);
      return;
    }
    if (!window.Capacitor || !window.GAME_RELEASES) return;
    try {
      const r = await fetch('https://api.github.com/repos/' + window.GAME_RELEASES + '/releases/latest', { headers: { Accept: 'application/vnd.github+json' }, cache: 'no-store' });
      if (!r.ok) return;
      const j = await r.json(), nv = String(j.tag_name || '').replace(/^v/i, ''), apk = (j.assets || []).find(a => /\.apk$/i.test(a.name));
      if (apk && this.newer(nv, this.cur())) { this.url = apk.browser_download_url; this.state = 'available'; this.show(nv); }
    } catch (e) { }
  },
  msg(m) {
    if (m.state === 'available') { this.state = 'available'; this.show(m.version); }
    else if (!this.btn) return;
    else if (m.state === 'progress') this.label('DOWNLOADING ' + m.percent + '%');
    else if (m.state === 'ready') { this.state = 'ready'; this.label('RESTART TO UPDATE'); UI.toast('UPDATE READY', 'PRESS THE BUTTON TO RESTART'); }
    else if (m.state === 'error' && this.state === 'downloading') { this.state = 'available'; this.label('UPDATE FAILED - TRY AGAIN'); }
  },
  label(t) { if (this.btn) this.btn.textContent = t; },
  show(v) {
    this.ver = v;
    if (!this.btn) {
      const b = this.btn = document.createElement('button'); b.className = 'mbtn upd'; b.dataset.act = 'update';
      b.onclick = () => MENUACT.run('update');
      $('#mainList').insertBefore(b, $('#mainList').firstChild);
      if (G.screen === 'menu' && !$('#mainList').classList.contains('hidden')) NAV.set([...$('#mainList').children]);
    }
    this.label('NEW UPDATE v' + v + ' - UPDATE NOW');
    UI.toast('UPDATE AVAILABLE', 'VERSION ' + v);
  },
  press() {
    if (window.desktop && window.desktop.update) {
      if (this.state === 'ready') { this.label('RESTARTING...'); window.desktop.update.install(); }
      else if (this.state === 'available') { this.state = 'downloading'; this.label('DOWNLOADING...'); window.desktop.update.download(); }
      return;
    }
    if (!this.url) return;
    const B = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.Browser;
    if (B) B.open({ url: this.url }); else window.open(this.url, '_blank');
    UI.toast('DOWNLOADING UPDATE', 'OPEN THE DOWNLOADED FILE TO INSTALL');
  }
};
const MENUACT = {
  run(a) {
    SFX.click();
    if (a === 'update') return UPD.press();
    if (a === 'exit') return doExit($('#mainList [data-act=exit]'));
    if (a === 'play') { $('#mainList').classList.add('hidden'); $('#playList').classList.remove('hidden'); NAV.set([...$('#playList').children]); }
    else if (a === 'back') this.back();
    else if (a === '2p' || a === 'cpu' || a === 'training') G.toSelect(a);
    else UI.open('ov-' + a);
  },
  back() { $('#playList').classList.add('hidden'); $('#mainList').classList.remove('hidden'); NAV.set([...$('#mainList').children]); SFX.back(); }
};
const HOW = {
  render(tab) {
    UI.howTab = tab; const k1 = S.keys.p1, k2 = S.keys.p2, K = c => `<span class="kbd">${keyName(c)}</span>`;
    const tabs = ['basics', 'advanced', 'controls', 'fighters', 'rules'];
    let body = '';
    if (tab === 'basics') body = `<h3>THE GOAL</h3><p>Two students. One campus. Drain your rival's health to zero to win a round — first to 2 rounds wins the match.</p>
      <h3>ATTACKS</h3><ul><li><b>Light</b> — fast jab. Press again on hit to chain (2–4 hits depending on the fighter).</li><li><b>Heavy</b> — slow, big damage, big knockback. Light → Heavy links on hit.</li><li><b>Specials</b> — every fighter has three, each on its own key (SP1 / SP2 / SP3). Each has a cooldown shown in the HUD; some also cost energy.</li><li><b>Ultimate</b> — needs a full energy bar. Cinematic, real damage. Energy fills by hitting, getting hit and blocking.</li></ul>
      <h3>DEFENSE</h3><ul><li><b>Hold Block</b> to take only chip damage. Guard meter drains — empty it and you get <b>GUARD BREAK</b>-stunned.</li><li><b>PERFECT BLOCK</b>: press Block right before a hit lands. No damage, attacker staggers, +12 energy.</li><li>Double-tap left/right to <b>dash</b> (backdash has brief invincibility).</li></ul>
      <h3>ARENAS</h3><p>Pick one of the campus arenas, or leave it to chance. Leaves, light and screens move in the background; nothing in the scenery affects combat. More arenas can be added in Settings → ART.</p>`;
    if (tab === 'controls') body = `<table class="ct"><tr><th>ACTION</th><th>PLAYER 1</th><th>PLAYER 2</th></tr>${ACTIONS.map(a => `<tr><td>${ACTION_LABEL[a]}</td><td>${K(k1[a])}</td><td>${K(k2[a])}</td></tr>`).join('')}
      <tr><td>Dash</td><td>double-tap ${K(k1.left)} / ${K(k1.right)}</td><td>double-tap ${K(k2.left)} / ${K(k2.right)}</td></tr>
      <tr><td>Throw (close)</td><td>${K(k1.block)}+${K(k1.heavy)}</td><td>${K(k2.block)}+${K(k2.heavy)}</td></tr>
      <tr><td>Run</td><td>double-tap + hold ${K(k1.right)}</td><td>double-tap + hold ${K(k2.left)}</td></tr>
      <tr><td>Pause</td><td colspan="2">${K('Escape')} or ${K('KeyP')}</td></tr></table><p style="margin-top:10px">Controls can be remapped in Settings.</p>
      <h3>PS5 CONTROLLER (DUALSENSE) — BUTTONS ONLY</h3>
      <p>Connect one or two controllers (USB or Bluetooth) and press any button: the first becomes <b>Player 1</b>, the second <b>Player 2</b>. Press <b>CREATE</b> in a menu to swap sides. Analog sticks are not used.</p>
      <table class="ct"><tr><th>ACTION</th><th>BUTTON</th></tr>
      <tr><td>Move / Dash / Run</td><td>D-PAD or LEFT STICK LEFT / RIGHT (double-tap = dash, double-tap + hold = run)</td></tr>
      <tr><td>Jump</td><td>D-PAD or STICK UP</td></tr><tr><td>Block</td><td>D-PAD / STICK DOWN or L1</td></tr>
      <tr><td>Light Attack</td><td>${PAD.GLYPH.square} SQUARE</td></tr><tr><td>Heavy Attack</td><td>${PAD.GLYPH.triangle} TRIANGLE</td></tr>
      <tr><td>Special 1</td><td>${PAD.GLYPH.cross} CROSS</td></tr><tr><td>Special 2</td><td>${PAD.GLYPH.circle} CIRCLE</td></tr><tr><td>Special 3</td><td>R1</td></tr>
      <tr><td>Ultimate</td><td>R2 or L2</td></tr><tr><td>Throw (close)</td><td>hold DOWN (or L1) + ${PAD.GLYPH.triangle}</td></tr>
      <tr><td>Pause</td><td>OPTIONS or TOUCHPAD</td></tr>
      <tr><td>Menus</td><td>D-PAD navigate · ${PAD.GLYPH.cross} confirm · ${PAD.GLYPH.circle} back</td></tr></table>`;
    if (tab === 'fighters') body = CHARS.map(c => `<div class="mv"><b style="color:${c.col}">${nameOf(c)}</b> <span style="color:#aaa;font-size:20px">— ${c.title} · ${c.arch}</span><p style="color:#bbb;font-size:20px">${c.bio}</p>
      <p><b style="color:#9fe8ff">SP1 ${c.s1.name}</b>: ${c.s1.desc}<br><b style="color:#9fe8ff">SP2 ${c.s2.name}</b>: ${c.s2.desc}<br><b style="color:#9fe8ff">SP3 ${c.s3.name}</b>: ${c.s3.desc}<br><b style="color:#ff9ad5">ULT ${c.ult.name}</b>: ${c.ult.desc}</p>
      <p style="color:#8f8">+ ${c.strengths.join(' · ')}</p><p style="color:#f88">− ${c.weaknesses.join(' · ')}</p></div>`).join('');
    if (tab === 'advanced') body = `<h3>MOVEMENT</h3><ul><li><b>Run</b>: double-tap forward and keep holding. Jumping from a run goes much further.</li><li><b>Backdash</b>: double-tap back — brief invincibility.</li><li><b>Tech roll</b>: when knocked down, hold left/right to roll away (invincible), or press Up to stand up fast.</li><li><b>Air recovery</b>: after a light juggle you automatically flip out of the air. Heavy launches and knockdowns can't be escaped.</li></ul>
      <h3>OFFENSE</h3><ul><li><b>Throw</b>: hold Block + press Heavy up close. Unblockable — the answer to someone who blocks all day. Hold back to toss them behind you (great for wall pressure).</li><li><b>Counter hit</b>: hit someone while their attack is still starting up for +20% damage and extra stun.</li><li><b>Wall splat</b>: knock someone hard into the edge of the arena and they stick to the wall — free follow-up.</li><li><b>Ground bounce</b>: throws and some air specials bounce the opponent off the floor so you can keep the combo going.</li><li><b>Matchups</b>: specific pairs of students have their own pre-fight banter. Try Makki vs Mohamed, Ramy vs Yazan, Som3a vs Azazy...</li></ul>`;
    if (tab === 'rules') body = `<ul><li>Best of 3 rounds, 60 seconds each.</li><li>Time out: the higher health % wins the round.</li><li>Exactly equal health: <b>SUDDEN DEATH</b> — 15 seconds, first clean hit wins. If nobody lands one, the Dean flips the official coin.</li><li>Double K.O.: whoever dealt more damage that round takes it.</li><li>Ultimates spend the whole bar on activation. A missed ultimate is still spent.</li><li>Rush ultimates (Mohamed, Agdaa7, Yazan) can be blocked for heavy chip. Beam, tornado and football can be blocked too.</li><li><b>Campus Earthquake</b> is unblockable — jump the waves. <b>Dimension Rift</b> is unblockable — run out of the circle.</li><li>Combos scale damage down and hitstun decays, so no infinites. After 15 hits the victim is knocked down.</li><li>Getting up after a knockdown gives a moment of invincibility.</li></ul>`;
    $('#howPanel').innerHTML = `<button class="sbtn close">CLOSE [ESC]</button><h2>HOW TO PLAY</h2><div class="tabs">${tabs.map(t => `<button class="sbtn ${t === tab ? 'on' : ''}" data-tab="${t}">${t.toUpperCase()}</button>`).join('')}</div>${body}`;
    $('#howPanel .close').onclick = () => UI.close();
    $('#howPanel').querySelectorAll('[data-tab]').forEach(b => b.onclick = () => { SFX.click(); HOW.render(b.dataset.tab); });
  }
};
const REMAP = {
  active: false, p: null, a: null,
  start(p, a) { this.active = true; this.p = p; this.a = a; SET.render(); },
  capture(e) {
    e.preventDefault();
    if (e.code !== 'Escape') {
      const km = S.keys[this.p];
      for (const pp of ['p1', 'p2']) for (const aa of ACTIONS) if (S.keys[pp][aa] === e.code) S.keys[pp][aa] = km[this.a];
      km[this.a] = e.code; saveS(); SFX.select();
    }
    this.active = false; SET.render();
  }
};
const SET = {
  render() {
    const tog = (k, lab) => `<div class="row"><label>${lab}</label><button class="sbtn ${S[k] ? 'on' : ''}" data-tog="${k}">${S[k] ? 'ON' : 'OFF'}</button></div>`;
    const rng = (k, lab) => `<div class="row"><label>${lab}</label><input type="range" min="0" max="1" step="0.05" value="${S[k]}" data-rng="${k}"><span>${Math.round(S[k] * 100)}%</span></div>`;
    const keys = p => ACTIONS.map(a => `<div class="row" style="font-size:21px;margin:3px 0"><label style="min-width:150px">${ACTION_LABEL[a]}</label><button class="sbtn" data-map="${p}:${a}">${REMAP.active && REMAP.p === p && REMAP.a === a ? 'PRESS KEY...' : keyName(S.keys[p][a])}</button></div>`).join('');
    $('#setPanel').innerHTML = `<button class="sbtn close">CLOSE [ESC]</button><h2>SETTINGS</h2>
      <div class="grid2"><div><h3>AUDIO</h3>${tog('mute', 'Mute all')}${rng('music', 'Music volume')}${rng('sfx', 'Effects volume')}</div>
      <div><h3>GAMEPLAY</h3><div class="row"><label>CPU difficulty</label>${['easy', 'normal', 'hard'].map(d => `<button class="sbtn ${S.diff === d ? 'on' : ''}" data-diff="${d}">${d.toUpperCase()}</button>`).join('')}</div>
      ${tog('shake', 'Screen shake')}${tog('rumble', 'Controller vibration')}${tog('crt', 'CRT filter')}${S.turboUnlocked ? tog('turbo', 'Caffeine overdose') : ''}</div></div>
      <h3>FIGHTER ART</h3><p style="font-size:20px">Replace or add character artwork (portrait, full body, sprite sheet) for any fighter. <button class="sbtn" data-art="1">OPEN FIGHTER ART</button></p>
      <h3>ANIMATION LAB</h3><p style="font-size:20px">Developer tool: preview every animation, step frames, view hitboxes. (Also F2.) <button class="sbtn" data-lab="1">OPEN ANIMATION LAB</button></p>
      <h3>FIGHTER NAMES</h3><div class="grid4">${CHARS.map(c => `<div><div style="font-size:18px;color:${c.col}">${c.name}</div><input type="text" maxlength="12" data-nm="${c.id}" value="${S.names[c.id] || ''}" placeholder="${c.name}"></div>`).join('')}</div>
      <h3>CONTROLS <button class="sbtn" data-reset="1" style="margin-left:14px">RESET DEFAULTS</button></h3>
      <div class="grid2"><div><div style="color:#3fa9ff;font-size:22px">PLAYER 1</div>${keys('p1')}</div><div><div style="color:#ff4d5e;font-size:22px">PLAYER 2</div>${keys('p2')}</div></div>`;
    const P = $('#setPanel');
    P.querySelector('.close').onclick = () => UI.close();
    P.querySelectorAll('[data-tog]').forEach(b => b.onclick = () => { const k = b.dataset.tog; S[k] = !S[k]; saveS(); AU.apply(); applyVisual(); SFX.click(); SET.render(); });
    P.querySelectorAll('[data-rng]').forEach(r => r.oninput = () => { S[r.dataset.rng] = +r.value; r.nextElementSibling.textContent = Math.round(r.value * 100) + '%'; saveS(); AU.apply(); });
    P.querySelectorAll('[data-rng]').forEach(r => r.onchange = () => SFX.click());
    P.querySelectorAll('[data-diff]').forEach(b => b.onclick = () => { S.diff = b.dataset.diff; saveS(); SFX.click(); SET.render(); });
    P.querySelectorAll('[data-nm]').forEach(i => i.oninput = () => { const v = i.value.replace(/[^\w\s\-.]/g, '').toUpperCase().trim(); if (v) S.names[i.dataset.nm] = v; else delete S.names[i.dataset.nm]; saveS(); });
    P.querySelectorAll('[data-map]').forEach(b => b.onclick = () => { const [p, a] = b.dataset.map.split(':'); REMAP.start(p, a); });
    P.querySelector('[data-art]').onclick = () => { SFX.click(); UI.open('ov-art'); }; P.querySelector('[data-lab]').onclick = () => { SFX.click(); UI.open('ov-lab'); };
    P.querySelector('[data-reset]').onclick = () => { S.keys = JSON.parse(JSON.stringify(DEFAULT_KEYS)); saveS(); SFX.click(); SET.render(); };
    NAV.set([P.querySelector('.close')]);
  }
};
const CRED = {
  render() {
    $('#credPanel').innerHTML = `<button class="sbtn close">CLOSE [ESC]</button><h2>CREDITS</h2>
      <h3>THE CAST</h3><p>${CHARS.map(c => `<span style="color:${c.col}">${nameOf(c)}</span> — ${c.major}`).join('<br>')}</p>
      <h3>ART</h3><p>Fighter sprites, portraits and the campus arenas: the original pixel art supplied for this game.</p>
      <h3>GAME, CODE, MUSIC & SOUND</h3><p>Built from scratch with HTML5 Canvas and the Web Audio API. Every song and sound effect is synthesized live in your browser. Fonts: Press Start 2P & VT323 (Google Fonts).</p>
      <h3>SPECIAL THANKS</h3><p>Coffee. The library's 24-hour wing. Whoever keeps leaving textbooks in the courtyard.</p>
      <p style="margin-top:16px;color:#888">Psst... the title screen remembers an old code. And the logo doesn't like being clicked too much.</p>`;
    $('#credPanel .close').onclick = () => UI.close();
  }
};
const YB = {
  render() {
    const n = Object.keys(ACHS.got).length;
    $('#ybPanel').innerHTML = `<button class="sbtn close">CLOSE [ESC]</button><h2>YEARBOOK</h2><p>${n} / ${ACH.length} achievements · Match wins with: ${CHARS.filter(c => ACHS.wins[c.id]).map(c => nameOf(c)).join(', ') || 'nobody yet'}</p>
      <div class="grid2">${ACH.map(a => `<div class="ach ${ACHS.got[a.id] ? 'got' : ''}"><div class="ic">${ACHS.got[a.id] ? '★' : '?'}</div><div><div class="nm">${a.name}</div><div style="font-size:20px;color:#bbb">${a.desc}</div></div></div>`).join('')}</div>`;
    $('#ybPanel .close').onclick = () => UI.close();
  }
};
/* ---------------- Fighter art importer ---------------- */
const ART = {
  render() {
    const rows = CHARS.map(c => `<div class="arow"><canvas width="44" height="44" data-pid="${c.id}"></canvas>
      <div class="anm"><b style="color:${c.col}">${c.name}</b><br><span>${CUSTOM_ART[c.id] ? 'CUSTOM ART' : c.missing ? 'MISSING ART' : 'BUILT-IN ART'} · id: ${c.id}</span></div>
      ${['full', 'sheet', 'portrait'].map(k => `<label class="sbtn">${{ full: 'FULL BODY', sheet: 'SPRITE SHEET', portrait: 'PORTRAIT' }[k]}<input type="file" accept="image/*" data-id="${c.id}" data-k="${k}"></label>`).join('')}
      <button class="sbtn" data-reset="${c.id}" ${CUSTOM_ART[c.id] ? '' : 'disabled style="opacity:.4"'}>RESET</button></div>`).join('');
    $('#artPanel').innerHTML = `<button class="sbtn close">CLOSE [ESC]</button><h2>FIGHTER ART</h2>
      <p>Assign PNGs to any fighter without rebuilding the game. <b>Sprite sheet</b>: 16 frames in a 4×4 grid (rows: idle, walk, punch, energy attack), transparent background. It is sliced, aligned at the feet and scaled automatically. Art is saved in this browser.</p>
      <div id="artMsg" style="color:#ffdf40;font-size:22px;min-height:26px"></div>
      <div class="artrow" style="margin:8px 0 14px"><b>ARENAS</b> (${ARENAS.length}) — import any 16:9 PNG/JPG as a new arena (ambient dust added automatically). <label class="sbtn">ADD ARENA<input type="file" accept="image/*" id="arenaAdd"></label>
      ${ARENAS.map((a, i) => a.custom ? `<button class="sbtn" data-delarena="${i}">REMOVE ${a.name}</button>` : '').join('')}</div>${rows}`;
    $('#arenaAdd').onchange = e => this.addArena(e.target.files[0]);
    $('#artPanel').querySelectorAll('[data-delarena]').forEach(b => b.onclick = () => this.delArena(+b.dataset.delarena));
    $('#artPanel .close').onclick = () => UI.close();
    $('#artPanel').querySelectorAll('canvas[data-pid]').forEach(cv => { try { drawCover(cv, A.portrait[cv.dataset.pid]); } catch (e) { } });
    $('#artPanel').querySelectorAll('input[data-id]').forEach(inp => inp.onchange = () => this.upload(inp.dataset.id, inp.dataset.k, inp.files[0]));
    $('#artPanel').querySelectorAll('[data-reset]').forEach(b => b.onclick = async () => { const c = CHAR_BY[b.dataset.reset]; await ARTDB.del(c.id); delete CUSTOM_ART[c.id]; if (window.ASSETS && ASSETS[c.id]) { await loadCharArt(c, ASSETS[c.id]); c.missing = false; } SEL.cardState = []; SFX.back(); this.render(); });
  },
  async addArena(file) {
    if (!file) return; const msg = $('#artMsg'); msg.textContent = 'Processing ' + file.name + '...';
    try {
      const url = await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(file); });
      const im = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('not an image')); i.src = url; });
      const c = mkCanvas(1600, 900); c.getContext('2d').drawImage(im, 0, 0, 1600, 900); const src = c.toDataURL('image/jpeg', 0.88);
      const all = await ARTDB.all(), list = Array.isArray(all.__arenas) ? all.__arenas : [];
      const name = file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').toUpperCase().slice(0, 28);
      list.push({ id: 'custom_' + Date.now(), name, desc: 'Imported arena.', song: 'b' + (list.length % 4), fx: ['dust'], src });
      await ARTDB.put('__arenas', list); await this.reloadArenas(); msg.textContent = 'Added arena: ' + name;
    } catch (e) { msg.textContent = 'Could not add arena: ' + e.message; }
  },
  async delArena(i) {
    const a = ARENAS[i]; if (!a || !a.custom) return; const all = await ARTDB.all(), list = (all.__arenas || []).filter(x => x.id !== a.id);
    await ARTDB.put('__arenas', list); await this.reloadArenas();
  },
  async reloadArenas() { await loadArenas(() => { }); for (const k in THUMBS) delete THUMBS[k]; STG.built = false; this.render(); },
  async upload(id, kind, file) {
    if (!file) return; const c = CHAR_BY[id], msg = $('#artMsg'); msg.textContent = 'Processing ' + file.name + '...';
    try {
      const url = await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(file); });
      const im = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('not an image')); i.src = url; });
      const all = await ARTDB.all(); const base = all[id] || (window.ASSETS && ASSETS[id]) || {};
      const rec = { atlas: base.atlas, frames: base.frames, full: base.full, portrait: base.portrait, hm: base.hm || c.hm || 1 };
      if (kind === 'sheet') Object.assign(rec, sliceSheetJS(im, rec.hm));
      if (kind === 'full') { const fc = cropScaled(im, 420, 540); rec.full = fc.toDataURL('image/webp', 0.86); if (!rec.atlas) Object.assign(rec, staticFrames(cropScaled(im, 600, 900), rec.hm)); }
      if (kind === 'portrait') rec.portrait = cropScaled(im, 240, 240).toDataURL('image/webp', 0.86);
      if (!rec.full) rec.full = rec.portrait || url; if (!rec.portrait) rec.portrait = rec.full;
      if (!rec.atlas) Object.assign(rec, staticFrames(cropScaled(im, 600, 900), rec.hm));
      await ARTDB.put(id, rec); await loadCharArt(c, rec); c.missing = false; CUSTOM_ART[id] = true; SEL.cardState = [];
      SFX.ready(); this.render(); $('#artMsg').textContent = 'Saved ' + { full: 'full body', sheet: 'sprite sheet', portrait: 'portrait' }[kind] + ' for ' + c.name + '.';
    } catch (e) { msg.textContent = 'Could not use that file: ' + e.message; SFX.deny(); }
  }
};
/* ---------------- Create-a-fighter wizard (user-made fighters, saved in IndexedDB) ---------------- */
function fileToImg(file) {
  return new Promise((res, rej) => { const r = new FileReader(); r.onerror = rej; r.onload = () => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('not an image')); i.src = r.result; }; r.readAsDataURL(file); });
}
/* flat-colour background removal (green/magenta screens or plain backdrops); skipped when the picture already has transparency */
function removeBgJS(im) {
  const w = im.width, h = im.height, c = mkCanvas(w, h), x = c.getContext('2d'); x.drawImage(im, 0, 0);
  const d = x.getImageData(0, 0, w, h), p = d.data; let clear = 0, n = 0;
  for (let i = 3; i < p.length; i += 4 * 37) { n++; if (p[i] < 128) clear++; }
  if (clear > n * 0.05) return c;
  const R = [], G = [], Bl = [], step = Math.max(3, (Math.min(w, h) / 120) | 0);
  const smp = (px, py) => { const i = (py * w + px) * 4; R.push(p[i]); G.push(p[i + 1]); Bl.push(p[i + 2]); };
  for (let i = 0; i < w; i += step) { smp(i, 0); smp(i, h - 1); } for (let j = 0; j < h; j += step) { smp(0, j); smp(w - 1, j); }
  const med = a => a.sort((q, r) => q - r)[a.length >> 1], br = med(R), bg = med(G), bb = med(Bl);
  const chroma = Math.max(br, bg, bb) - Math.min(br, bg, bb) > 110, T = chroma ? 78 : 52, T2 = T * 1.7;
  const dist = i => Math.hypot(p[i] - br, p[i + 1] - bg, p[i + 2] - bb);
  const gone = new Uint8Array(w * h);
  if (chroma) { for (let k = 0; k < w * h; k++) if (dist(k * 4) < T) gone[k] = 1; }
  else {
    const st = []; const push = k => { if (!gone[k] && dist(k * 4) < T) { gone[k] = 1; st.push(k); } };
    for (let i = 0; i < w; i++) { push(i); push((h - 1) * w + i); } for (let j = 0; j < h; j++) { push(j * w); push(j * w + w - 1); }
    while (st.length) { const k = st.pop(), qx = k % w, qy = (k / w) | 0; if (qx > 0) push(k - 1); if (qx < w - 1) push(k + 1); if (qy > 0) push(k - w); if (qy < h - 1) push(k + w); }
  }
  for (let k = 0; k < w * h; k++) {
    if (gone[k]) { p[k * 4 + 3] = 0; continue; }
    const qx = k % w, qy = (k / w) | 0;
    if ((qx > 0 && gone[k - 1]) || (qx < w - 1 && gone[k + 1]) || (qy > 0 && gone[k - w]) || (qy < h - 1 && gone[k + w])) {
      const dd = dist(k * 4); if (dd < T2) p[k * 4 + 3] = Math.round(255 * Math.max(0, (dd - T) / (T2 - T)));
    }
  }
  x.putImageData(d, 0, 0); return c;
}
/* ---------------- Google Gemini / Nano Banana client (key stays in this app's local storage) ---------------- */
const GEM = {
  BASE: 'https://generativelanguage.googleapis.com/v1beta',
  get key() { try { return localStorage.getItem('cc_gemkey') || ''; } catch (e) { return ''; } },
  setKey(v) { try { localStorage.setItem('cc_gemkey', v); } catch (e) { } },
  get imgModel() { return localStorage.getItem('cc_gemimg') || 'gemini-nano-banana-3'; },
  get txtModel() { return localStorage.getItem('cc_gemtxt') || 'gemini-3.8-flash'; },
  async post(url, body, extra) {
    const headers = Object.assign({ 'Content-Type': 'application/json', 'x-goog-api-key': this.key.replace(/[^\x21-\x7e]/g, '') }, extra || {}), step = url.replace(this.BASE, '');
    let status, text;
    try {
      if (window.desktop && window.desktop.http) { const r = await window.desktop.http(url, headers, JSON.stringify(body)); status = r.status; text = r.text; if (!status) throw new Error(text); }
      else { const r = await fetch(url, { method: 'POST', headers, body: JSON.stringify(body) }); status = r.status; text = await r.text(); }
    } catch (e) { throw Object.assign(new Error('Could not reach Google at ' + step + ' (' + e.message + '). Check the internet / VPN / firewall.'), { fatal: true }); }
    let j = {}; try { j = JSON.parse(text); if (Array.isArray(j)) j = j[0] || {}; } catch (e) { }
    if (status < 200 || status >= 300) { const m = (j.error && j.error.message) || ('HTTP ' + status + ' ' + text.slice(0, 160)); throw Object.assign(new Error(m + ' [' + step + ']'), { status, fatal: [401, 403].includes(status) || /api key not valid|api key expired|permission denied/i.test(m), quota: status === 429 || /quota|rate limit|billing|free tier/i.test(m) }); }
    return j;
  },  walk(o, f) { if (!o || typeof o !== 'object') return; f(o); for (const k in o) this.walk(o[k], f); },
  findImg(j) { let out = null; this.walk(j, o => { if (out) return; if (o.inlineData && o.inlineData.data) out = o.inlineData.data; else if (o.inline_data && o.inline_data.data) out = o.inline_data.data; else if (typeof o.data === 'string' && o.data.length > 2000 && (o.type === 'image' || /^image\//.test(o.mime_type || o.mimeType || ''))) out = o.data; }); return out; },
  findText(j) { let best = ''; this.walk(j, o => { if (typeof o.text === 'string' && o.text.length > best.length && (!o.type || o.type === 'text')) best = o.text; }); return best; },
  async image(prompt, imgs, ratio, size) {
    const models = [this.imgModel, 'gemini-nano-banana-2.1', 'gemini-3.1-flash-lite-image', 'gemini-3.1-flash-image', 'gemini-2.5-flash-image'].filter((m, i, a) => a.indexOf(m) === i); let last;
    for (const model of models) {
      try {
        try {
          const input = [{ type: 'text', text: prompt }, ...imgs.map(i => ({ type: 'image', mime_type: i.mime, data: i.data }))];
          const j = await this.post(this.BASE + '/interactions', { model, input, response_format: { type: 'image', mime_type: 'image/png', aspect_ratio: ratio, image_size: size } }, { 'Api-Revision': '2026-05-20' });
          const d = this.findImg(j); if (d) return d; throw new Error('No picture in the answer');
        } catch (e) {
          if (e.fatal || e.quota) throw e;
          const parts = [{ text: prompt }, ...imgs.map(i => ({ inlineData: { mimeType: i.mime, data: i.data } }))];
          const j = await this.post(this.BASE + '/models/' + model + ':generateContent', { contents: [{ role: 'user', parts }], generationConfig: { responseModalities: ['IMAGE'], imageConfig: { aspectRatio: ratio, imageSize: size } } });
          const d = this.findImg(j); if (d) return d; throw new Error('Google returned no picture (maybe blocked by a safety filter): ' + this.findText(j).slice(0, 120));
        }
      } catch (e) { last = e; if (e.fatal) throw e; }
    }
    if (last && last.quota) throw Object.assign(new Error('Google only allows image generation on a paid plan (all image models refused the free tier).'), { quota: true });
    throw last || new Error('Image generation failed');
  },
  async json(prompt) {
    const models = [this.txtModel, 'gemini-3.6-flash', 'gemini-3.5-flash-lite'].filter((m, i, a) => a.indexOf(m) === i); let last;
    for (const model of models) {
      try {
        let txt = '';
        try { txt = this.findText(await this.post(this.BASE + '/interactions', { model, input: prompt }, { 'Api-Revision': '2026-05-20' })); }
        catch (e) { if (e.fatal) throw e; }
        if (!txt) txt = this.findText(await this.post(this.BASE + '/models/' + model + ':generateContent', { contents: [{ role: 'user', parts: [{ text: prompt }] }], generationConfig: { responseMimeType: 'application/json' } }));
        const a = txt.indexOf('{'), b = txt.lastIndexOf('}'); if (a < 0 || b < a) throw new Error('The AI answer was not understood');
        return JSON.parse(txt.slice(a, b + 1));
      } catch (e) { last = e; if (e.fatal) throw e; }
    }
    throw last || new Error('Text generation failed');
  },
  b64img(b64) { return new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('Google returned a bad picture')); i.src = 'data:image/png;base64,' + b64; }); }
};
const CF = {
  STATS: {
    balanced: { label: 'Balanced', arch: 'ALL-ROUNDER', hp: 100, pow: 1.0, defm: 1.0, walk: 4.4, chain: 3, reach: 1.0, rate: { atk: 3, spd: 3, def: 3, spc: 3, rng: 3 } },
    rusher: { label: 'Rusher (fast, close range)', arch: 'RUSHDOWN', hp: 94, pow: 1.05, defm: 1.04, walk: 5.0, chain: 4, reach: 0.95, rate: { atk: 4, spd: 5, def: 2, spc: 3, rng: 2 } },
    tank: { label: 'Tank (tough, slow)', arch: 'BRUISER', hp: 112, pow: 1.0, defm: 0.88, walk: 3.8, chain: 3, reach: 1.05, rate: { atk: 4, spd: 2, def: 5, spc: 3, rng: 2 } },
    zoner: { label: 'Zoner (keeps distance)', arch: 'ZONER', hp: 96, pow: 0.95, defm: 1.0, walk: 4.2, chain: 2, reach: 1.0, rate: { atk: 2, spd: 3, def: 3, spc: 5, rng: 5 } },
    glass: { label: 'Glass cannon (hits hard, fragile)', arch: 'GLASS CANNON', hp: 88, pow: 1.12, defm: 1.12, walk: 4.8, chain: 3, reach: 1.0, rate: { atk: 5, spd: 4, def: 1, spc: 4, rng: 3 } }
  },
  ARTS: {
    stars: 'a rain of glowing stars', symbols: 'floating golden math and science symbols', gadgets: 'colorful gadgets and devices', tools: 'rulers, triangles and compasses',
    chess: 'giant chess pieces', bricks: 'bricks and concrete blocks', aplus: 'giant glowing A+ grades', meatball: 'giant meatballs and noodles'
  },
  MOVES: {
    bolt: { label: 'Fast bolt', kind: 'far', desc: 'A fast bolt of energy flies straight ahead.', pose: 'throwing a fast streak of energy straight forward from {his} hand',
      mk: (F, c, n) => PROJ({ cd: 150, look: 'bolt', col: c, speed: 16, dmg: 6, hs: 14, kb: 3, w: 64, h: 24, life: 45, startup: 9, anim: { s: [F], a: F, r: F }, sfx: 'zap', chargeFx: true }) },
    orb: { label: 'Big slow orb', kind: 'far', desc: 'A large energy orb that hits hard but travels slowly.', pose: 'pushing a large glowing energy orb forward with both hands',
      mk: (F, c, n) => PROJ({ cd: 300, col: c, speed: 9, dmg: 11, hs: 18, kb: 7, w: 70, h: 70, life: 90, startup: 14, anim: { s: [F], a: F, r: F }, sfx: 'special', chargeFx: true }) },
    fan: { label: 'Triple shot', kind: 'far', desc: 'Throws three projectiles in a spread.', pose: 'flicking a fan of three glowing projectiles forward at once',
      mk: (F, c, n) => PROJ({ cd: 200, col: c, n: 3, spread: 0.18, speed: 11, dmg: 4, w: 34, h: 30, hs: 12, kb: 3, life: 90, startup: 10, anim: { s: [F], a: F, r: F }, sfx: 'whoosh' }) },
    stun: { label: 'Stun shot', kind: 'far', desc: 'A slow projectile that stuns the target for a moment.', pose: 'sending out a slow glowing symbol that will stun the opponent',
      mk: (F, c, n) => PROJ({ cd: 240, look: 'orb', col: c, speed: 9, dmg: 5, w: 44, h: 44, hs: 14, kb: 3, life: 150, startup: 12, anim: { s: [F], a: F, r: F }, p: { stunAfter: 32, stunTxt: n + '!' }, sfx: 'chime' }) },
    slow: { label: 'Slowing wave', kind: 'far', desc: 'A wide wave that slows the opponent down.', pose: 'releasing a wide pressure wave forward with an open palm',
      mk: (F, c, n) => PROJ({ cd: 280, look: 'pressure', col: c, speed: 12, dmg: 7, w: 84, h: 100, dy: -112, sfx: 'psy', chargeFx: true, hs: 14, kb: 8, gd: 10, life: 26, startup: 14, anim: { s: [F], a: F, r: F }, p: { slowP: 1 } }) },
    blast: { label: 'Shockwave around the fighter', kind: 'close', desc: 'A burst of energy all around the fighter that knocks opponents away.', pose: 'releasing a burst of energy in every direction, arms spread wide',
      mk: (F, c, n) => ({ type: 'custom', cd: 300, startup: 12, active: 1, recovery: 18, anim: { s: [F], a: F, r: F },
        update(f, B, t) { if (t === 0) B.fx.callout(f, n + '!', c); if (t === 12) { SFX.force(); B.shake = Math.max(B.shake, 6); B.fx.ring(f.x, f.y - 110, c, 190); B.fx.flare(f.x, f.y - 110, c, 120, 8); B.aoe(f, f.x, GROUND, 190, 230, { dmg: 9, hs: 20, kb: 11, lift: -8, knock: true, gd: 16, col: c, sfx: 'heavy', hitstop: 7, shake: 5 }); } } }) },
    slam: { label: 'Ground slam', kind: 'close', desc: 'Smashes the ground in front, launching the opponent.', pose: 'slamming a fist or object into the ground in front, debris flying up',
      mk: (F, c, n) => ({ type: 'custom', cd: 320, startup: 14, active: 1, recovery: 18, anim: { s: [F], a: F, r: F },
        update(f, B, t) { if (t === 0) B.fx.callout(f, n + '!', c); if (t === 14) { SFX.boom(); B.shake = Math.max(B.shake, 8); B.fx.dust(f.x + f.face * 90, GROUND, 14); B.fx.ring(f.x + f.face * 90, GROUND - 30, c, 150); B.fx.flare(f.x + f.face * 90, GROUND - 60, c, 150, 10); B.aoe(f, f.x + f.face * 95, GROUND, 170, 170, { dmg: 11, hs: 22, kb: 11, lift: -8, knock: true, gd: 16, col: c, sfx: 'heavy', hitstop: 8, shake: 7 }); } } }) },
    dash: { label: 'Rush attack', kind: 'close', desc: 'Charges forward with a powerful body attack.', pose: 'a powerful forward charging lunge with a motion streak behind',
      mk: (F, c, n) => DASH({ cd: 160 }) },
    buff: { label: 'Power-up', kind: 'self', desc: 'Boosts speed and damage for a few seconds.', pose: 'powering up, fists clenched, a bright aura around the body',
      mk: (F, c, n) => BUFF({ cd: 520, startup: 14, recovery: 12, buffs: { speedUp: [240, 1.2], dmgUp: [240, 1.15] }, call: n + '!', col: c, sfx: 'chime', anim: { s: [F], a: F, r: F } }) }
  },
  st: null,
  fresh() { return { name: '', girl: false, title: '', bio: '', col: '#4aa8ff', col2: '#ffd23a', stat: 'balanced', moves: [{ t: 'bolt', name: '' }, { t: 'blast', name: '' }, { t: 'buff', name: '' }], ult: { art: 'stars', name: '' }, intro: '', win: '', look: '', full: null, sheet: null, desc: '', photo: null, fullRaw: null }; },
  mkId(name) { return 'cf_' + (name.toLowerCase().replace(/[^a-z0-9]+/g, '') || 'x') + '_' + Date.now().toString(36).slice(-4); },
  makeDef(sp) {
    const P = this.STATS[sp.stat] || this.STATS.balanced, M = sp.moves.map(m => this.MOVES[m.t]), nm = sp.name.toUpperCase();
    const ult = sp.ult.name.toUpperCase();
    const first = k => { const i = M.findIndex(m => m.kind === k); return i < 0 ? null : 's' + (i + 1); };
    const def = {
      id: sp.id, name: nm, short: nm.slice(0, 10), title: (sp.title || 'NEW CHALLENGER').toUpperCase(), arch: P.arch, bio: sp.bio || (nm + ' joins the campus showdown.'),
      col: sp.col, col2: sp.col2, rate: P.rate, hp: P.hp, pow: P.pow, defm: P.defm, walk: P.walk, jump: -16.5, chain: P.chain, fs: 0, fr: 0, reach: P.reach, dash: { spd: 12, t: 12 }, ultF: 15,
      ult: { name: ult, desc: 'A storm of ' + this.ARTS[sp.ult.art] + ' crashes down on the opponent.', type: 'strikes', art: sp.ult.art, n: 5, every: 12, dmg: 4, fin: 11, total: 31, banner: ult },
      strengths: [M[0].label, M[1].label, M[2].label], weaknesses: ['Custom fighter: untested balance'],
      intro: sp.intro || 'Let\'s go!', win: sp.win || 'Good game!', emote: { txt: '*strikes a pose*', f: 3 }, winStyle: 'cheer',
      ai: { far: first('far') || 's1', mid: first('far') || 's2', close: first('close') || 's3', ultR: 900 }, custom: true
    };
    ['s1', 's2', 's3'].forEach((k, i) => { def[k] = { name: sp.moves[i].name.toUpperCase(), desc: M[i].desc }; });
    return def;
  },
  makeKit(sp) { return () => { const o = {}; ['s1', 's2', 's3'].forEach((k, i) => { o[k] = this.MOVES[sp.moves[i].t].mk(12 + i, sp.col, sp.moves[i].name.toUpperCase()); }); return o; }; },
  prompts(st) {
    const he = st.girl ? 'she' : 'he', his = st.girl ? 'her' : 'his', her = st.girl ? 'her' : 'him', nm = st.name || 'NAME';
    const sub = s => s.replace(/\{his\}/g, his);
    const ref = `I am uploading a reference photo of a real person. Keep ${his} face, skin tone, hair and look recognizable.`;
    const char = `${ref}\n\nCreate a full-body character illustration of "${nm}", a fighting-game character for a 2D pixel-art fighting game set on a university campus (Street Fighter / King of Fighters style pixel art, chunky outlines, rich shading, detailed clothing).\n\nPersonality and look: ${st.look || '(describe the personality and outfit here)'}\n\nSide view facing right, idle pose, full body visible head to shoes, centered, solid flat pure green (#00FF00) background with no shadow, no ground, no text, no watermark. Main colours: ${st.col} and ${st.col2}. Size: tall portrait, about 420x540 px.`;
    const mv = st.moves.map(m => sub(this.MOVES[m.t].pose));
    const sheet = `I am uploading (1) a reference photo of a real person and (2) the finished full-body character art of "${nm}". Keep the exact same character design, outfit, colours and pixel-art style in every frame.\n\nCreate ONE pixel-art sprite sheet: a 4x4 grid of 16 equal-size cells, solid flat pure green (#00FF00) background in every cell, no gridlines, no text, no watermark. Every pose is side view facing right, feet on the same baseline in every cell, the body the same size in every cell (effects may extend beyond the body). Leave clear empty space between cells. Output about 2048x2048.\n\nCharacter: "${nm}". ${st.look || ''}\n\nRow 1 (frames 1-4): IDLE loop. ${he[0].toUpperCase() + he.slice(1)} stands ready, breathing gently, small natural movements that fit the personality.\nRow 2 (frames 5-8): Frame 5: walk step A. Frame 6: walk step B. Frame 7: mid-air jump/dash pose leaning forward. Frame 8: falling pose with clothes swinging up.\nRow 3 (frames 9-12): Frame 9: light punch, a quick jab. Frame 10: heavy attack wind-up, body twisted back. Frame 11: heavy attack strike at full extension with a hit streak. Frame 12: low crouched guard/landing stance, arms up blocking.\nRow 4 (frames 13-16): Frame 13 (special 1, "${st.moves[0].name || 'MOVE 1'}"): ${mv[0]}. Frame 14 (special 2, "${st.moves[1].name || 'MOVE 2'}"): ${mv[1]}. Frame 15 (special 3, "${st.moves[2].name || 'MOVE 3'}"): ${mv[2]}. Frame 16 (ULTIMATE, "${st.ult.name || 'ULTIMATE'}"): a dramatic ultimate pose with ${this.ARTS[st.ult.art]} swirling around ${her} in a glowing ${st.col} aura.\n\nPixel art, same line weight and shading as the character art.`;
    return { char, sheet };
  },
  html(st) {
    const opt = (o, sel) => Object.entries(o).map(([k, v]) => `<option value="${k}" ${k === sel ? 'selected' : ''}>${v.label || v}</option>`).join('');
    const mvs = st.moves.map((m, i) => `<div class="cfrow"><b>SPECIAL ${i + 1}</b><select data-mt="${i}">${opt(this.MOVES, m.t)}</select><input type="text" maxlength="22" placeholder="Move name (English)" data-mn="${i}" value="${m.name}"></div>`).join('');
    return `<button class="sbtn close">CLOSE [ESC]</button><h2>CREATE FIGHTER</h2>
    <p>Make your own fighter in 4 steps. Everything is saved on this computer. Use English letters for names (the game font has no Arabic).</p>
    <div id="cfMsg" style="color:#ffdf40;font-size:22px;min-height:26px"></div>
    <h3>QUICK CREATE · AI DOES EVERYTHING</h3>
    <div class="cfrow"><b>API KEY</b><input type="password" id="cfKey" placeholder="Google AI Studio key (saved on this PC only)" value="${GEM.key}" style="flex:1"></div>
    <div class="cfrow"><label class="sbtn cfup">PERSON'S PHOTO<input type="file" accept="image/*" id="cfPhoto"></label><span id="cfPhotoOk" style="color:#7dff9a">${st.photo ? 'Photo ready' : 'No photo yet'}</span></div>
    <div class="cfrow"><b>NAME</b><input type="text" maxlength="14" id="cfName" placeholder="e.g. NOUR" value="${st.name}"><label><input type="checkbox" id="cfGirl" ${st.girl ? 'checked' : ''}> Girl (goes in the GIRLS list)</label></div>
    <div class="cfrow"><b>PERSONALITY</b><textarea id="cfDesc" rows="3" maxlength="600" placeholder="Describe the person in your own words (any language): personality, how they move, what they like, funny habits...">${st.desc}</textarea></div>
    <div class="cfrow"><button class="sbtn" id="cfPlan">DETAILS ONLY (FREE)</button><button class="sbtn" id="cfGen">GENERATE FIGHTER (PAID IMAGES)</button><button class="sbtn" id="cfRegF">REDO FULL BODY</button><button class="sbtn" id="cfRegS">REDO SPRITE SHEET</button></div>
    <p style="font-size:18px;color:#aaa">The photo is sent to Google to draw the fighter. Drawing the pictures needs a paid Google plan (about 7 cents per fighter); DETAILS ONLY is free and gives you the prompts to use in Flow. The key is only stored on this computer.</p>
    <h3>1 · DETAILS (filled by the AI, you can edit)</h3>
    <div class="cfrow"><b>TITLE</b><input type="text" maxlength="30" id="cfTitle" placeholder="THE FAST LEARNER" value="${st.title}"></div>
    <div class="cfrow"><b>BIO</b><input type="text" maxlength="160" id="cfBio" placeholder="One or two sentences about the person" value="${st.bio}" style="flex:1"></div>
    <div class="cfrow"><b>ENTRY LINE</b><input type="text" maxlength="50" id="cfIntro" placeholder="Let's go!" value="${st.intro}"><b>WIN LINE</b><input type="text" maxlength="50" id="cfWin" placeholder="Good game!" value="${st.win}"></div>
    <div class="cfrow"><b>COLORS</b><input type="color" id="cfCol" value="${st.col}"><input type="color" id="cfCol2" value="${st.col2}"></div>
    <h3>2 · HOW DO THEY FIGHT?</h3>
    <div class="cfrow"><b>STYLE</b><select id="cfStat">${opt(this.STATS, st.stat)}</select></div>
    ${mvs}
    <div class="cfrow"><b>ULTIMATE</b><select id="cfUArt">${Object.entries(this.ARTS).map(([k, v]) => `<option value="${k}" ${k === st.ult.art ? 'selected' : ''}>${v}</option>`).join('')}</select><input type="text" maxlength="24" id="cfUName" placeholder="Ultimate name" value="${st.ult.name}"></div>
    <h3>3 · MAKE THE ART (Flow / Gemini)</h3>
    <div class="cfrow"><button class="sbtn" data-open="https://labs.google/fx/tools/flow">OPEN FLOW</button><button class="sbtn" data-open="https://gemini.google.com/app">OPEN GEMINI</button></div>
    <p style="font-size:20px;color:#7dff9a">Easy way: prompt A is copied for you. In Flow add the photo + paste the prompt, then right-click the result → Copy image → come back and press <b>Ctrl+V</b> here. The game then copies prompt B for you; repeat. You can also drag a picture onto this window.</p>
    <div class="cfrow"><b>LOOK</b><input type="text" maxlength="260" id="cfLook" placeholder="Outfit, personality, props: e.g. calm, glasses, carries a big book" value="${st.look}" style="flex:1"></div>
    <p>Prompt A: upload the person's photo, get the full-body picture. Prompt B: upload the photo AND that full-body picture, get the 4x4 sprite sheet.</p>
    <div class="cfrow"><b>PROMPT A</b><button class="sbtn" data-copy="char">COPY</button></div><textarea id="cfPA" readonly rows="5"></textarea>
    <div class="cfrow"><b>PROMPT B</b><button class="sbtn" data-copy="sheet">COPY</button></div><textarea id="cfPB" readonly rows="7"></textarea>
    <h3>4 · PICTURES & SAVE</h3>
    <div id="cfSteps" style="font-size:22px;margin:4px 0"></div>
    <div class="cfrow"><label class="sbtn cfup">FULL BODY PICTURE<input type="file" accept="image/*" id="cfFull"></label><label class="sbtn cfup">SPRITE SHEET (4x4)<input type="file" accept="image/*" id="cfSheet"></label></div>
    <div class="cfrow" id="cfPrev"></div>
    <div class="cfrow"><button class="sbtn" id="cfSave">SAVE FIGHTER</button></div>
    <h3>YOUR FIGHTERS</h3><div id="cfList"></div>`;
  },
  async render() {
    if (!this.st) this.st = this.fresh(); const st = this.st, P = $('#createPanel');
    P.innerHTML = this.html(st); P.querySelector('.close').onclick = () => UI.close();
    const $$ = s => P.querySelector(s), bind = (sel, fn, ev = 'input') => $$(sel).addEventListener(ev, e => { fn(e.target); this.upd(); });
    bind('#cfName', e => st.name = e.value); bind('#cfGirl', e => st.girl = e.checked, 'change'); bind('#cfTitle', e => st.title = e.value); bind('#cfBio', e => st.bio = e.value);
    bind('#cfIntro', e => st.intro = e.value); bind('#cfWin', e => st.win = e.value); bind('#cfCol', e => st.col = e.value); bind('#cfCol2', e => st.col2 = e.value);
    bind('#cfStat', e => st.stat = e.value, 'change'); bind('#cfUArt', e => st.ult.art = e.value, 'change'); bind('#cfUName', e => st.ult.name = e.value); bind('#cfLook', e => st.look = e.value);
    P.querySelectorAll('[data-mt]').forEach(el => el.addEventListener('change', () => { st.moves[+el.dataset.mt].t = el.value; this.upd(); }));
    P.querySelectorAll('[data-mn]').forEach(el => el.addEventListener('input', () => { st.moves[+el.dataset.mn].name = el.value; this.upd(); }));
    P.querySelectorAll('[data-copy]').forEach(b => b.onclick = () => { const t = this.prompts(st)[b.dataset.copy]; try { navigator.clipboard.writeText(t); } catch (e) { const ta = $(b.dataset.copy === 'char' ? '#cfPA' : '#cfPB'); ta.select(); document.execCommand('copy'); } SFX.click(); $('#cfMsg').textContent = 'Prompt copied.'; });
    $$('#cfFull').onchange = e => this.loadFull(e.target.files[0]); $$('#cfSheet').onchange = e => this.loadSheet(e.target.files[0]);
    $$('#cfSave').onclick = () => this.save();
    $$('#cfKey').addEventListener('input', e => GEM.setKey(e.target.value.trim())); bind('#cfDesc', e => st.desc = e.value);
    $$('#cfPhoto').onchange = e => this.loadPhoto(e.target.files[0]);
    $$('#cfGen').onclick = () => this.quick(); $$('#cfPlan').onclick = () => this.quick(true); $$('#cfRegF').onclick = () => this.redo('full'); $$('#cfRegS').onclick = () => this.redo('sheet');
    P.querySelectorAll('[data-open]').forEach(b => b.onclick = () => { SFX.click(); if (window.desktop && window.desktop.open) window.desktop.open(b.dataset.open); else window.open(b.dataset.open); });
    if (!this.hooked) { this.hooked = true;
      document.addEventListener('paste', e => { if (!UI.stack.includes('ov-create')) return; const it = [...(e.clipboardData ? e.clipboardData.items : [])].find(x => x.type.startsWith('image/')); if (it) { e.preventDefault(); this.take(it.getAsFile()); } });
      addEventListener('dragover', e => { if (UI.stack.includes('ov-create')) e.preventDefault(); });
      addEventListener('drop', e => { if (!UI.stack.includes('ov-create')) return; e.preventDefault(); [...(e.dataTransfer ? e.dataTransfer.files : [])].filter(f => f.type.startsWith('image/')).forEach(f => this.take(f)); });
    }
    if (this.msg) $('#cfMsg').textContent = this.msg;
    this.upd(); this.list();
  },
  async copyText(t) { try { await navigator.clipboard.writeText(t); return true; } catch (e) { return false; } },
  async take(file) {
    if (!file) return; const st = this.st;
    try {
      const im = await fileToImg(file), isSheet = im.width / im.height >= 0.85;
      if (isSheet) { st.sheet = removeBgJS(im); this.say('Sprite sheet received. If everything looks right, press SAVE FIGHTER.'); }
      else { st.full = cropScaled(removeBgJS(im), 600, 900); const ok = await this.copyText(this.prompts(st).sheet); this.say('Full-body picture received.' + (ok ? ' Prompt B is copied: in Flow upload the photo AND this picture, paste prompt B, then copy the result and press Ctrl+V here.' : ' Now use PROMPT B below.')); }
      SFX.ready(); this.prev();
    } catch (e) { this.say('Could not use that picture: ' + e.message); SFX.deny(); }
  },
  steps() { const st = this.st, el = $('#cfSteps'); if (!el) return; const c = (ok, t) => '<span style="color:' + (ok ? '#7dff9a' : '#ffcf3a') + '">' + (ok ? '✔ ' : '○ ') + t + '</span>'; el.innerHTML = [c(!!st.title, 'details'), c(!!st.full, 'full body'), c(!!st.sheet, 'sprite sheet'), c(!!(st.full && st.sheet), 'ready to save')].join('  ·  '); },
  say(t) { this.msg = t; const m = $('#cfMsg'); if (m) m.textContent = t; },
  async loadPhoto(file) {
    if (!file) return; try {
      const im = await fileToImg(file), s = Math.min(1, 1024 / Math.max(im.width, im.height)), c = mkCanvas(Math.round(im.width * s), Math.round(im.height * s));
      const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(im, 0, 0, c.width, c.height);
      this.st.photo = c.toDataURL('image/jpeg', 0.9).split(',')[1]; $('#cfPhotoOk').textContent = 'Photo ready (' + file.name + ')';
    } catch (e) { this.say('Could not read that photo: ' + e.message); }
  },
  async quick(planOnly) {
    const st = this.st; if (this.busy) return;
    if (!GEM.key) return this.say('Paste your Google API key first.');
    if (!st.photo) return this.say('Upload the person\'s photo first.');
    if (!st.name.trim() || !st.desc.trim()) return this.say('Write a name and a description first.');
    this.busy = true;
    try {
      this.say('1/3 Reading the personality...');
      const j = await GEM.json(this.planPrompt(st));
      this.apply(j); this.render();
      if (planOnly) { const ok = await this.copyText(this.prompts(st).char); this.say('Details filled in.' + (ok ? ' Prompt A is copied: open Flow, add the photo, paste, generate the full-body picture, copy it and press Ctrl+V here.' : ' Use PROMPT A below in Flow, then paste the result here with Ctrl+V.')); this.busy = false; return; }
      try { await this.redo('full', true); await this.redo('sheet', true); }
      catch (e) { this.say(e.quota ? 'Details are ready, but Google gives image generation only on a paid plan. Free route: copy PROMPT A and PROMPT B below into Flow / the Gemini app, then upload the two pictures and press SAVE FIGHTER.' : 'Details are ready but the pictures failed: ' + e.message); this.busy = false; return; }
      this.say('Done! Check the pictures below, redo any that look wrong, then press SAVE FIGHTER.');
    } catch (e) { this.say('Stopped: ' + e.message); SFX.deny(); }
    this.busy = false;
  },
  async redo(which, inFlow) {
    const st = this.st; if (this.busy && !inFlow) return; if (!GEM.key) return this.say('Paste your Google API key first.');
    if (!st.photo) return this.say('Upload the person\'s photo first.'); const wasBusy = this.busy; this.busy = true;
    try {
      const P = this.prompts(st);
      if (which === 'full') {
        this.say('2/3 Drawing the full-body character...');
        const b = await GEM.image(P.char, [{ mime: 'image/jpeg', data: st.photo }], '3:4', '1K'); st.fullRaw = b;
        st.full = cropScaled(removeBgJS(await GEM.b64img(b)), 600, 900);
      } else {
        if (!st.fullRaw) throw new Error('Make the full-body picture first.');
        this.say('3/3 Drawing the 16-frame sprite sheet (this takes a minute)...');
        const b = await GEM.image(P.sheet, [{ mime: 'image/jpeg', data: st.photo }, { mime: 'image/png', data: st.fullRaw }], '1:1', '2K');
        st.sheet = removeBgJS(await GEM.b64img(b));
      }
      this.prev(); if (!inFlow) this.say('Done. Check the picture, then SAVE FIGHTER.');
    } catch (e) { this.say('Stopped: ' + e.message); SFX.deny(); if (inFlow) throw e; }
    this.busy = wasBusy;
  },
  planPrompt(st) {
    const mv = Object.entries(this.MOVES).map(([k, m]) => `"${k}" = ${m.label}: ${m.desc}`).join('\n'), stt = Object.entries(this.STATS).map(([k, s]) => `"${k}" = ${s.label}`).join('\n'), art = Object.entries(this.ARTS).map(([k, v]) => `"${k}" = ${v}`).join('\n');
    return `You design a character for a comic 2D fighting game set on a university campus. The player describes a real friend. Fighter name: ${st.name}. Gender: ${st.girl ? 'female' : 'male'}. Description (may be in Arabic): ${st.desc}\n\nChoose moves that express the personality. Reply with ONLY a JSON object with these keys:\n"name_en": the fighter name written in English/Latin letters, uppercase, max 14 chars (same as given if already Latin)\n"title": short nickname in English, uppercase, max 28 chars (e.g. "THE QUIET SECRET KEEPER")\n"bio": 1-2 friendly sentences in English, max 150 chars, never insulting\n"intro": fighter's entry line in English, max 45 chars\n"win": victory line in English, max 45 chars\n"look": English visual description for an artist: outfit, accessories, props, pose attitude, expression, 1-2 sentences, no real-person details\n"stat": one of\n${stt}\n"col": main color hex like "#4aa8ff" fitting the personality; "col2": secondary hex\n"moves": array of exactly 3 objects {"t": one of the move ids below, "name": English move name, uppercase, max 20 chars, funny and tied to the personality}\n"ult": {"art": one of the ultimate art ids below, "name": ultimate name in English uppercase max 22 chars}\n\nMove ids:\n${mv}\n\nUltimate art ids:\n${art}\n\nUse 3 different move ids when possible. Output JSON only, no markdown.`;
  },
  apply(j) {
    const st = this.st; if (j.name_en && /[^\x00-\x7f]/.test(st.name)) st.name = String(j.name_en).replace(/[^A-Za-z0-9 ]/g, '').toUpperCase().slice(0, 14) || st.name;
    const hex = (v, d) => /^#[0-9a-fA-F]{6}$/.test(v || '') ? v : d, cut = (v, n) => String(v || '').slice(0, n);
    st.title = cut(j.title, 30).toUpperCase(); st.bio = cut(j.bio, 160); st.intro = cut(j.intro, 50); st.win = cut(j.win, 50); st.look = cut(j.look, 260);
    if (this.STATS[j.stat]) st.stat = j.stat; st.col = hex(j.col, st.col); st.col2 = hex(j.col2, st.col2);
    if (Array.isArray(j.moves)) st.moves = [0, 1, 2].map(i => { const m = j.moves[i] || {}; return { t: this.MOVES[m.t] ? m.t : st.moves[i].t, name: cut(m.name, 22).toUpperCase() || ('MOVE ' + (i + 1)) }; });
    if (j.ult) st.ult = { art: this.ARTS[j.ult.art] ? j.ult.art : st.ult.art, name: cut(j.ult.name, 24).toUpperCase() || 'ULTIMATE' };
  },
  upd() { const st = this.st; if (!st || !$('#cfPA')) return; const p = this.prompts(st); $('#cfPA').value = p.char; $('#cfPB').value = p.sheet; this.prev(); },
  prev() {
    const st = this.st, el = $('#cfPrev'); if (!el) return; this.steps(); el.innerHTML = '';
    const add = (cv, cap) => { const d = document.createElement('div'); d.className = 'cfthumb'; cv.style.maxHeight = '170px'; cv.style.maxWidth = '260px'; d.appendChild(cv); d.appendChild(Object.assign(document.createElement('div'), { textContent: cap })); el.appendChild(d); };
    if (st.full) { const c = mkCanvas(st.full.width, st.full.height); c.getContext('2d').drawImage(st.full, 0, 0); add(c, 'FULL BODY OK'); }
    if (st.sheet) { const c = mkCanvas(st.sheet.width, st.sheet.height); c.getContext('2d').drawImage(st.sheet, 0, 0); add(c, 'SHEET OK (' + st.sheet.width + 'x' + st.sheet.height + ')'); }
  },
  async loadFull(file) { if (!file) return; try { this.st.full = cropScaled(removeBgJS(await fileToImg(file)), 600, 900); this.prev(); $('#cfMsg').textContent = 'Full body loaded.'; } catch (e) { $('#cfMsg').textContent = 'Could not use that picture: ' + e.message; } },
  async loadSheet(file) { if (!file) return; try { this.st.sheet = removeBgJS(await fileToImg(file)); this.prev(); $('#cfMsg').textContent = 'Sheet loaded.'; } catch (e) { $('#cfMsg').textContent = 'Could not use that picture: ' + e.message; } },
  async save() {
    const st = this.st, msg = $('#cfMsg'); const err = t => { msg.textContent = t; SFX.deny(); };
    if (!st.name.trim()) return err('Give the fighter a name first.');
    if (!st.full || !st.sheet) return err('Upload both the full-body picture and the sprite sheet.');
    if (st.moves.some(m => !m.name.trim()) || !st.ult.name.trim()) return err('Name all three specials and the ultimate.');
    try {
      const hm = 0.9, id = this.mkId(st.name), rec = Object.assign({ hm }, sliceSheetJS(st.sheet, hm));
      const full = st.full, fc = cropScaled(full, 420, 540); rec.full = fc.toDataURL('image/webp', 0.86);
      const side = full.height * 0.4, pc = mkCanvas(240, 240), px = pc.getContext('2d'); px.fillStyle = '#1a1233'; px.fillRect(0, 0, 240, 240); px.drawImage(full, (full.width - side) / 2, 0, side, side, 0, 0, 240, 240);
      rec.portrait = pc.toDataURL('image/webp', 0.86);
      const all = await ARTDB.all(), list = Array.isArray(all.__fighters) ? all.__fighters : [];
      const sp = { id, name: st.name.trim(), girl: st.girl, title: st.title, bio: st.bio, col: st.col, col2: st.col2, stat: st.stat, moves: st.moves.map(m => ({ t: m.t, name: m.name.trim() })), ult: { art: st.ult.art, name: st.ult.name.trim() }, intro: st.intro, win: st.win };
      await ARTDB.put(id, rec); list.push(sp); await ARTDB.put('__fighters', list);
      this.st = null; msg.textContent = 'Saved ' + sp.name + '! Restarting to load the new fighter...'; SFX.ready(); setTimeout(() => location.reload(), 900);
    } catch (e) { err('Could not save: ' + e.message); }
  },
  list() {
    const L = $('#cfList'); if (!L) return; const mine = CHARS.filter(c => c.custom);
    L.innerHTML = mine.length ? mine.map(c => `<div class="arow"><canvas width="44" height="44" data-cp="${c.id}"></canvas><div class="anm"><b style="color:${c.col}">${c.name}</b><br><span>${c.title}</span></div><button class="sbtn" data-del="${c.id}">DELETE</button></div>`).join('') : '<p>No custom fighters yet.</p>';
    L.querySelectorAll('canvas[data-cp]').forEach(cv => { try { drawCover(cv, A.portrait[cv.dataset.cp]); } catch (e) { } });
    L.querySelectorAll('[data-del]').forEach(b => b.onclick = async () => {
      if (!b.dataset.armed) { b.dataset.armed = '1'; b.textContent = 'SURE?'; setTimeout(() => { delete b.dataset.armed; b.textContent = 'DELETE'; }, 3000); return; }
      const all = await ARTDB.all(); await ARTDB.put('__fighters', (all.__fighters || []).filter(s => s.id !== b.dataset.del)); await ARTDB.del(b.dataset.del); location.reload();
    });
  }
};
function registerCustomFighters(custom) {
  const list = Array.isArray(custom.__fighters) ? custom.__fighters : [];
  for (const sp of list) {
    if (CHAR_BY[sp.id]) continue;
    try { const def = CF.makeDef(sp); ROSTER.push(def); def.idx = ROSTER.length - 1; CHAR_BY[def.id] = def; KITS[def.id] = CF.makeKit(sp); HUDC[def.id] = [sp.col, '#10102a']; if (sp.girl) FEMALE_IDS.add(sp.id); }
    catch (e) { console.error('custom fighter failed', sp && sp.id, e); }
  }
}
function applyVisual() { $('#crt').classList.toggle('on', !!S.crt); $('#muteBtn').textContent = S.mute ? 'SOUND: OFF' : 'SOUND: ON'; }

/* ---------------- Input wiring ---------------- */
addEventListener('keydown', e => {
  AU.init();
  if ((e.ctrlKey || e.metaKey) && UI.stack.includes('ov-create')) return;
  if (REMAP.active) { REMAP.capture(e); return; }
  const tag = document.activeElement && document.activeElement.tagName;
  if ((tag === 'INPUT' && ['text', 'color', 'password'].includes(document.activeElement.type)) || tag === 'TEXTAREA' || tag === 'SELECT') { if (e.code === 'Escape' || e.code === 'Enter') document.activeElement.blur(); return; }
  const m = mapKey(e.code);
  if (m.length || ['Space', 'Tab', 'Enter', 'Escape', 'Backspace'].includes(e.code) || e.code.startsWith('Arrow')) e.preventDefault();
  for (const [p, a] of m) { if (p === cpuSlot && G.screen === 'fight') continue; CT[p].held[a] = true; if (!e.repeat) CT[p].press(a); }
  if (!e.repeat) UI.key(e, m);
}, { passive: false });
addEventListener('keyup', e => { for (const [p, a] of mapKey(e.code)) CT[p].held[a] = false; });
addEventListener('blur', () => CT.forEach(c => c.held = {}));
addEventListener('pointerdown', () => AU.init());
document.addEventListener('visibilitychange', () => { if (document.hidden && G.screen === 'fight') G.pause(); });

/* ---------------- Boot ---------------- */
let lastT = performance.now(), acc = 0;
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.1, (now - lastT) / 1000); lastT = now;
  acc += dt * (S.turbo && G.screen === 'fight' ? 1.3 : 1);
  const step = 1 / 60; let n = 0;
  PAD.poll();
  while (acc >= step && n < 5) { try { G.update(); } catch (err) { console.error(err); } acc -= step; n++; }
  if (n >= 5) acc = 0;
  G.ticks = (G.ticks || 0) + n;
  try { G.render(); } catch (err) { console.error(err); }
}
async function boot() {
  fit(); applyVisual();
  for (const k of ['coffee', 'book', 'pizza']) PIXC[k] = pixSprite(k, 4);
  $('#s-load').onclick = () => { if (UI.ready) G.toMenu(); };
  await loadAssets(p => { $('#loadfill').style.width = (p * 100).toFixed(0) + '%'; });
  try { await Promise.race([document.fonts.ready, new Promise(r => setTimeout(r, 2500))]); } catch (e) { }
  $('#loadmsg').innerHTML = '<span class="blink">' + (TOUCH.on ? 'TAP THE SCREEN TO START' : 'PRESS ANY KEY OR CONTROLLER BUTTON TO START') + '</span>';
  if (ASSET_ISSUES.length) $('#loadwarn').textContent = 'Could not load: ' + ASSET_ISSUES.join(', ') + ' — fallback graphics in use for those.';
  UI.ready = true;
  if (KEYS_MIGRATED) setTimeout(() => UI.toast('CONTROLS UPDATED', 'NEW KEYS FOR SPECIAL 1 / 2 / 3'), 800);
  const CAPAPP = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.App;
  if (window.desktop || CAPAPP) {   // desktop app / Android app: EXIT buttons (the browser build has none, the tab can simply be closed)
    for (const [list, label] of [[$('#mainList'), 'EXIT GAME'], [$('#pausePanel'), 'EXIT GAME']]) {
      const b = document.createElement('button'); b.className = 'mbtn'; b.dataset.act = 'exit'; b.textContent = label; list.appendChild(b);
    }
  }
  document.querySelectorAll('#mainList .mbtn, #playList .mbtn').forEach(b => b.onclick = () => MENUACT.run(b.dataset.act));
  UPD.init();
  if (TOUCH.on) {   // phone / tablet: 2 players on one screen is not playable with touch buttons
    const two = $('#playList [data-act="2p"]');
    if (two) setInterval(() => { const pads = PAD.list().some(g => g !== TOUCH.gp); two.style.display = pads ? '' : 'none'; }, 1000), two.style.display = 'none';
  }
  // Android app: the phone's back button works like ESC (pause in a fight, back in menus)
  try { const CA = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.App; if (CA) CA.addListener('backButton', () => PAD.esc()); } catch (e) { }
  document.querySelectorAll('#pausePanel .mbtn').forEach(b => b.onclick = () => {
    SFX.click(); const a = b.dataset.act;
    if (a === 'resume') G.resume(); else if (a === 'restart') { UI.closeAll(); G.rematch(); } else if (a === 'moves') { UI.howTab = 'fighters'; UI.open('ov-howto'); }
    else if (a === 'settings') UI.open('ov-settings'); else if (a === 'fullscreen') toggleFS(); else if (a === 'quit') G.toMenu(); else if (a === 'exit') doExit(b);
  });
  $('#muteBtn').onclick = () => { S.mute = !S.mute; saveS(); AU.apply(); applyVisual(); SFX.click(); };
  $('#fsBtn').onclick = () => { SFX.click(); toggleFS(); };
  $('#title').onclick = () => { if (++MENU.clicks % 5 === 0) { S.crt = !S.crt; saveS(); applyVisual(); UI.toast('RETRO MODE', S.crt ? 'CRT FILTER ON' : 'CRT FILTER OFF'); } else SFX.coin(); };
  window.__CC = { G, CT, CHARS, S, A, UI, LAB, PAD, TICKf: () => TICK };
}
PAD.init(); TOUCH.init();
requestAnimationFrame(frame);
boot();

/* =====================================================================
   ANIMATION LAB (development tool): Settings → ANIMATION LAB, or press F2.
   Previews every clip of every fighter with slow-motion, frame stepping, hit/hurt boxes,
   rig cut lines, anchors, foot-slide ground markers and missing-frame detection.
   ===================================================================== */
const LAB = {
  id: 'mohamed_ahmed', anim: 'idle', tick: 0, speed: 1, paused: false, acc: 0, opt: { flip: false, box: true, anchor: true, ground: true }, f: null, raf: 0, last: 0, scroll: 0,
  CLIPS: ['idle', 'gesture', 'walk', 'walkback', 'run', 'decel', 'jump', 'dash', 'dashback', 'block', 'hitL', 'hitH', 'stun', 'knockdown', 'getup', 'ultimate', 'victory'],
  stub() { const f = this.f; return { P: [f, f], arena: 0, frameT: 0, fx: new Proxy({}, { get: () => () => { } }), lock: false }; },
  moveKeys() { const M = this.f.M, ks = ['light', 'lightFin', 'heavy', 'airLight', 'airHeavy', 's1', 's2', 's3']; return ks.filter(k => M[k]); },
  open() {
    this.mk(); $('#ov-lab').classList.add('on'); this.last = performance.now(); cancelAnimationFrame(this.raf); this.raf = requestAnimationFrame(t => this.loop(t));
  },
  close() { cancelAnimationFrame(this.raf); },
  mk() {
    const def = CHAR_BY[this.id]; this.f = new Fighter(def, 0, false); this.f.B = this.stub(); this.f.M = buildMoves(def);
    if (!this.CLIPS.includes(this.anim) && !this.moveKeys().includes(this.anim)) this.anim = 'idle';
    this.tick = 0; this.render();
  },
  render() {
    const mk = this.moveKeys();
    $('#labPanel').innerHTML = `<button class="sbtn close">CLOSE [ESC]</button><h2>ANIMATION LAB <small style="font-size:14px;opacity:.6">(dev tool · F2)</small></h2>
    <div style="display:flex;gap:14px"><div style="width:230px;font-size:15px">
      <select id="labF" style="width:100%;font:inherit;padding:4px;background:#111;color:#fff">${CHARS.map(c => `<option value="${c.id}" ${c.id === this.id ? 'selected' : ''}>${c.name}</option>`).join('')}</select>
      <div style="margin:6px 0 2px;opacity:.7">CLIPS</div>${this.CLIPS.map(c => `<button class="sbtn ${c === this.anim ? 'on' : ''}" data-an="${c}" style="margin:1px">${c}</button>`).join('')}
      <div style="margin:6px 0 2px;opacity:.7">MOVES (startup/active/recovery)</div>${mk.map(c => `<button class="sbtn ${c === this.anim ? 'on' : ''}" data-an="${c}" style="margin:1px">${c}</button>`).join('')}
      <div style="margin:8px 0 2px;opacity:.7">SPEED</div>${[0.1, 0.25, 0.5, 1].map(s => `<button class="sbtn ${s === this.speed ? 'on' : ''}" data-sp="${s}">${s}x</button>`).join('')}
      <div style="margin-top:6px"><button class="sbtn" id="labP">${this.paused ? 'PLAY' : 'PAUSE'}</button><button class="sbtn" id="labB">◀ TICK</button><button class="sbtn" id="labN">TICK ▶</button></div>
      <div style="margin-top:6px">${[['flip', 'face LEFT (mirror)'], ['box', 'hit/hurt boxes'], ['anchor', 'anchor/feet'], ['ground', 'ground markers']].map(([k, l]) => `<label style="display:block"><input type="checkbox" data-op="${k}" ${this.opt[k] ? 'checked' : ''}> ${l}</label>`).join('')}</div>
    </div><div><canvas id="labC" width="760" height="520" style="background:#15131f;image-rendering:pixelated"></canvas><pre id="labI" style="font-size:14px;line-height:1.35;margin:4px 0 0;white-space:pre-wrap"></pre></div></div>`;
    const P = $('#labPanel');
    P.querySelector('#labF').onchange = e => { this.id = e.target.value; this.mk(); };
    P.querySelectorAll('[data-an]').forEach(b => b.onclick = () => { this.anim = b.dataset.an; this.tick = 0; this.render(); });
    P.querySelectorAll('[data-sp]').forEach(b => b.onclick = () => { this.speed = +b.dataset.sp; this.render(); });
    P.querySelectorAll('[data-op]').forEach(b => b.onchange = () => { this.opt[b.dataset.op] = b.checked; });
    P.querySelector('#labP').onclick = () => { this.paused = !this.paused; this.render(); };
    P.querySelector('#labB').onclick = () => { this.paused = true; this.tick = Math.max(0, this.tick - 1); };
    P.querySelector('#labN').onclick = () => { this.paused = true; this.tick++; };
    P.querySelector('.close').onclick = () => UI.close();
  },
  /* deterministic simulation: clip state is a pure function of the tick number, so frame stepping works both ways */
  sim(name, tick) {
    const f = this.f, d = f.def, m = f._m || (f._m = mot(d.id)); f.reset(); f.B = this.stub(); f.x = 0; f.y = GROUND; f.face = this.opt.flip ? -1 : 1; f._m = m; f.wph = 0; this.scroll = 0;
    const sp = f.speed(); let vy = 0, y = GROUND, jst = 0;
    for (let i = 0; i <= tick; i++) {
      f.anim = i; f.st = i; f.vx = 0;
      if (f.landLag > 0) f.landLag--; if (f.squash > 0) f.squash--;
      switch (name) {
        case 'idle': f.state = 'idle'; break;
        case 'gesture': { const L = m.gHold + 26, cyc = L + 60, k = i % cyc; f.state = 'idle'; f.emoteT = k < 60 ? 0 : L - (k - 60); f.gestKey = m.gest[Math.floor(i / cyc) % m.gest.length]; break; }
        case 'walk': f.state = 'walk'; f.walkDir = f.face; f.vx = sp * f.face; break;
        case 'walkback': f.state = 'walk'; f.walkDir = -f.face; f.vx = -sp * 0.78 * f.face; break;
        case 'run': f.state = 'run'; f.vx = sp * 1.7 * f.face; break;
        case 'decel': { const k = i % 120; if (k < 60) { f.state = 'walk'; f.walkDir = f.face; f.vx = sp * f.face; } else { f.state = 'idle'; f.vx = sp * f.face * Math.pow(0.6, k - 59); } break; }
        case 'jump': {
          const k = i % 80;
          if (k === 0) { jst = 0; y = GROUND; vy = 0; f.state = 'jumpsquat'; }
          if (k < 3) { f.state = 'jumpsquat'; f.st = k; y = GROUND; }
          else if (y < GROUND || k === 3) { if (k === 3) vy = d.jump; f.state = 'jump'; f.st = k - 3; vy += GRAV; y += vy; f.vy = vy; f.vx = sp * 0.5; if (y >= GROUND) { y = GROUND; f.state = 'idle'; f.landLag = 4; f.squash = 6; vy = 0; } }
          else { f.state = 'idle'; }
          f.y = y; if (y < GROUND) f.vy = vy; break;
        }
        case 'dash': case 'dashback': { const k = i % 44; f.state = k < 14 ? 'dash' : 'idle'; f.st = k; f.dashDir = (name === 'dash' ? 1 : -1) * f.face; f.vx = k < 14 ? f.dashDir * d.dash.spd * (1 - k / 28) : 0; break; }
        case 'block': { const k = i % 60; f.state = k < 34 ? 'block' : 'idle'; f.st = k; if (k === 34) f.relT = 6; break; }
        case 'hitL': case 'hitH': { const k = i % 50; f.state = k < 24 ? 'hit' : 'idle'; f.st = k; f.hitHeavy = name === 'hitH'; break; }
        case 'stun': f.state = 'stun'; break;
        case 'knockdown': { const k = i % 90; f.state = k < 60 ? 'down' : 'getup'; f.st = k < 60 ? k : k - 60; if (k >= 60 && k > 77) f.state = 'idle'; break; }
        case 'getup': { const k = i % 40; f.state = k < 18 ? 'getup' : 'idle'; f.st = k; break; }
        case 'ultimate': {   // plays the ultimate sheet's phases (release-type) or the portal timeline (Mohamed); damage is not simulated here
          const u = d.ult, tot = u.stages ? u.stages[4] + 30 : 150, k = i % tot; f.state = 'ult';
          if (u.stages) { const st = ultFrame(u, k); f.ultD = { t: k, ph: st.name, ci: st.ci, k: st.k }; } else f.ultD = { t: k, ph: 'open' };
          break;
        }
        case 'victory': f.state = 'win'; break;
        default: { // a move
          const mv = f.M[name]; if (!mv) break; const tot = mv.startup + mv.active + mv.recovery, k = i % (tot + 28);
          if (k < tot) { f.state = 'attack'; f.move = mv; f.mt = k; f.st = k; f.mData = {}; if (mv.air) f.y = y = GROUND - 70; } else { f.state = 'idle'; f.move = null; }
        }
      }
      if (name !== 'jump') f.y = (f.move && f.move.air && f.state === 'attack') ? GROUND - 70 : GROUND;
      animTick(f); this.scroll += f.vx;
    }
  },
  info() {
    const f = this.f, P = (() => { try { return f.pose(); } catch (e) { return { f: 0, err: e.message }; } })(), mv = f.state === 'attack' ? f.move : null;
    const fr = f.def.frames, miss = []; for (let i = 0; i < 16; i++) if (!fr[i] || !fr[i][2] || !fr[i][3]) miss.push(i);
    const fb = A.atlas[f.def.id] ? '' : '  NO ATLAS!'; const synth = f.def.id === 'yazan' && !CUSTOM_ART.yazan ? '  (legacy: no sheet)' : '';
    let ph = ''; if (mv) { const t = f.mt; ph = t < mv.startup ? 'STARTUP' : t < mv.startup + mv.active ? 'ACTIVE (hitbox live)' : 'RECOVERY'; }
    return `state=${f.state}  tick=${this.tick}  st=${f.st}  vx=${f.vx.toFixed(2)}  walkPhase=${(f.wph || 0).toFixed(2)}\nframe=${P.f}${P.clip ? '  clip=' + P.clip + ' #' + (P.ci + 1) + '/' + f.def.clips[P.clip].length : ''} (single unsplit keyframe)  body offset dx=${P.dx || 0} dy=${P.dy || 0}${P.rot ? '  rot=' + P.rot.toFixed(2) : ''}\n` +
      (mv ? `move=${this.anim} ${ph}  mt=${f.mt}  startup/active/recovery=${mv.startup}/${mv.active}/${mv.recovery}  dmg=${mv.dmg ?? '-'}  box=${JSON.stringify(mv.box || null)}\n` : '') +
      `missing frames: ${miss.length ? miss.join(',') : 'none'}${fb}${synth}${P.err ? '  POSE ERROR ' + P.err : ''}`;
  },
  draw() {
    const c = $('#labC'); if (!c) return; const x = c.getContext('2d'), f = this.f, Z = 1.55; x.imageSmoothingEnabled = false;
    x.clearRect(0, 0, c.width, c.height); x.fillStyle = '#15131f'; x.fillRect(0, 0, c.width, c.height);
    const gy = 470; x.fillStyle = '#26223a'; x.fillRect(0, gy, c.width, c.height - gy);
    if (this.opt.ground) { x.fillStyle = '#4a4468'; for (let i = -2; i < 40; i++) { const px = ((i * 60 - this.scroll) % 2400 + 2400) % 2400; x.fillRect(380 + (px - 1200) * Z, gy, 3, 16); } }
    x.strokeStyle = '#4a4468'; x.beginPath(); x.moveTo(0, gy + .5); x.lineTo(c.width, gy + .5); x.stroke();
    x.save(); x.translate(380, gy - GROUND * Z); x.scale(Z, Z);
    try { f.drawBody(x, f.B); } catch (e) { x.restore(); x.fillStyle = '#f55'; x.fillText('draw error: ' + e.message, 10, 20); return; }
    const P = f.pose();
    if (this.opt.anchor) { x.strokeStyle = '#0f8'; x.lineWidth = 0.7; x.beginPath(); x.moveTo(-60, f.y); x.lineTo(60, f.y); x.moveTo(0, f.y - 12); x.lineTo(0, f.y + 12); x.stroke(); }
    if (this.opt.box) {
      const h = f.hurt(); x.lineWidth = 1; x.strokeStyle = '#4ad8ff'; x.strokeRect(h.x, h.y, h.w, h.h);
      if (f.state === 'attack' && f.move && f.move.box) { const r = f.hitRect(), live = f.mt >= f.move.startup && f.mt < f.move.startup + f.move.active; x.strokeStyle = live ? '#ff3b3b' : 'rgba(255,170,60,.45)'; x.lineWidth = live ? 2 : 1; x.strokeRect(r.x, r.y, r.w, r.h); if (live) { x.fillStyle = 'rgba(255,60,60,.25)'; x.fillRect(r.x, r.y, r.w, r.h); } }
    }
    x.restore();
    $('#labI').textContent = this.info();
  },
  loop(now) {
    if (!$('#ov-lab').classList.contains('on')) return;
    const dt = Math.min(100, now - this.last); this.last = now;
    if (!this.paused) { this.acc += dt * this.speed; while (this.acc >= 1000 / 60) { this.acc -= 1000 / 60; this.tick++; } }
    try { this.sim(this.anim, this.tick); this.draw(); } catch (e) { const i = $('#labI'); if (i) i.textContent = 'LAB ERROR: ' + e.message; }
    this.raf = requestAnimationFrame(t => this.loop(t));
  }
};
addEventListener('keydown', e => { if (e.code === 'F2' && window.G && G.screen && UI.ready) { e.preventDefault(); if (!$('#ov-lab').classList.contains('on')) UI.open('ov-lab'); } });
