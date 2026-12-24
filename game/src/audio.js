// Lantern Vale sound: everything is synthesized with WebAudio — plucked
// pentatonic music, soft footsteps, water, chimes for pickups and a bell for
// quest beats. Nothing starts until the first key press or click, and N mutes.

let ctx = null, master = null, muted = false, musicTimer = 0, step = 0;
const SCALE = [262, 294, 330, 392, 440, 523, 587, 659]; // C major pentatonic-ish
const MELODY = [0, 2, 4, 2, 5, 4, 2, 1, 0, 2, 4, 7, 5, 4, 2, -1];

export function ensureAudio() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
  try {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    master = ctx.createGain();
    master.gain.value = 0.5;
    master.connect(ctx.destination);
    // Gentle water/wind bed: filtered noise, very quiet.
    const len = ctx.sampleRate * 2;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) { last = last * 0.98 + (Math.random() * 2 - 1) * 0.02; data[i] = last * 3; }
    const src = ctx.createBufferSource();
    src.buffer = buf; src.loop = true;
    const filt = ctx.createBiquadFilter();
    filt.type = 'lowpass'; filt.frequency.value = 420;
    const g = ctx.createGain(); g.gain.value = 0.05;
    src.connect(filt).connect(g).connect(master);
    src.start();
  } catch { ctx = null; }
}

function tone(freq, dur, type = 'sine', vol = 0.16, slide = 0) {
  if (!ctx || muted) return;
  const t = ctx.currentTime;
  const osc = ctx.createOscillator(), g = ctx.createGain();
  osc.type = type; osc.frequency.setValueAtTime(freq, t);
  if (slide) osc.frequency.exponentialRampToValueAtTime(Math.max(40, freq + slide), t + dur);
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  osc.connect(g).connect(master);
  osc.start(t); osc.stop(t + dur + 0.02);
}

export const sfx = {
  step(boat) { tone(boat ? 180 : 95 + Math.random() * 30, 0.09, 'triangle', 0.035, -30); },
  pickup() { tone(880, 0.18, 'sine', 0.14); setTimeout(() => tone(1318, 0.28, 'sine', 0.12), 70); },
  talk() { tone(520 + Math.random() * 160, 0.09, 'square', 0.03); },
  quest() { [523, 659, 784].forEach((f, i) => setTimeout(() => tone(f, 0.5, 'triangle', 0.14), i * 130)); },
  flame() { tone(196, 0.7, 'triangle', 0.16, 120); setTimeout(() => tone(784, 0.6, 'sine', 0.1), 120); },
  bell() { tone(659, 1.6, 'sine', 0.18); tone(988, 1.2, 'sine', 0.07); tone(1318, 0.8, 'sine', 0.04); },
  splash() { tone(300, 0.22, 'sine', 0.06, -180); },
  bump() { tone(120, 0.08, 'square', 0.04); },
};

export function updateMusic(dt, night) {
  if (!ctx || muted) return;
  musicTimer -= dt;
  if (musicTimer > 0) return;
  musicTimer = night ? 0.62 : 0.46;
  const note = MELODY[step++ % MELODY.length];
  if (note >= 0) tone(SCALE[note] * (night ? 0.5 : 1), 0.55, 'triangle', 0.055);
  if (step % 8 === 0) tone(SCALE[0] / 2, 1.4, 'sine', 0.05); // soft root drone
}

export function toggleMute() {
  muted = !muted;
  if (master) master.gain.value = muted ? 0 : 0.5;
  return muted;
}
export const isMuted = () => muted;
