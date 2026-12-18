/**
 * Synthesised UI sounds (WebAudio oscillators + gain envelopes; no audio files,
 * no services). `soundSpec` is the pure description of each sound per pack
 * (unit-tested); `playSound` renders it. Packs: 'off' (default, silent),
 * 'minimal' (soft sine/triangle tones, 25-350 ms) and 'classic' (richer:
 * harmonic, detuned partner, a short feedback-delay "room", and a synthesised
 * cash register for 'ka-ching').
 *
 * Nothing here ever throws: a missing AudioContext or speech engine just means
 * silence.
 */
import { getUiPrefs, type SoundPack } from './prefs';

export type SoundName =
  | 'click'
  | 'success-bank'
  | 'success-broker'
  | 'error'
  | 'your-turn'
  | 'all-done'
  | 'ka-ching'
  | 'celebrate';

export const SOUND_NAMES: readonly SoundName[] = [
  'click', 'success-bank', 'success-broker', 'error', 'your-turn', 'all-done', 'ka-ching', 'celebrate',
];

/** Labels for a settings panel's test buttons. */
export const SOUND_LABELS: Record<SoundName, string> = {
  click: 'Click',
  'success-bank': 'Bank balance fetched',
  'success-broker': 'Broker figures fetched',
  error: 'Login failed',
  'your-turn': 'Your turn (OTP / CAPTCHA)',
  'all-done': 'Bulk refresh done',
  'ka-ching': 'IPO bid filed',
  celebrate: 'Celebration',
};

export type Waveform = 'sine' | 'triangle' | 'square' | 'sawtooth';

/** An extra sine at freq × ratio, peak gain × `gain`, lasting duration × `decay`. */
export interface TonePartial { ratio: number; gain: number; decay?: number }

export interface ToneSpec {
  /** Oscillator frequency in Hz; for noise, the filter frequency. */
  freq: number;
  type: Waveform | 'noise';
  /** Seconds from the start of the sound. */
  start: number;
  /** Seconds from the tone's start until its envelope has died away. */
  duration: number;
  /** Peak gain before the volume setting (minimal pack ≤ 0.12). */
  gain: number;
  /** Attack time in seconds (default 0.006); the rest is an exponential decay. */
  attack?: number;
  /** Detune in cents. */
  detune?: number;
  /** Exponential pitch glide to this frequency over the tone. */
  glideTo?: number;
  partials?: TonePartial[];
  /** Noise colouring (type 'noise' only). */
  noise?: { filter: 'bandpass' | 'highpass' | 'lowpass'; q?: number };
  /** Send level (0..1) into the short feedback-delay room. */
  room?: number;
}

// ── sound design ────────────────────────────────────────────────────────────

const N = {
  C4: 261.63, E4: 329.63, C5: 523.25, E5: 659.25, G5: 783.99, A5: 880.0,
  C6: 1046.5, E6: 1318.51, G6: 1567.98, B6: 1975.53, C7: 2093.0, E7: 2637.02,
  G7: 3135.96, D8: 4698.64,
} as const;

/** Notes one after another: `step` apart, the last one rings `last` seconds. */
function arpeggio(
  freqs: number[],
  o: { at?: number; step: number; dur: number; last: number; gain: number | number[]; type: Waveform; attack?: number },
): ToneSpec[] {
  return freqs.map((freq, i) => ({
    type: o.type,
    freq,
    start: (o.at ?? 0) + i * o.step,
    duration: i === freqs.length - 1 ? o.last : o.dur,
    gain: Array.isArray(o.gain) ? o.gain[Math.min(i, o.gain.length - 1)] : o.gain,
    attack: o.attack ?? 0.006,
  }));
}

/**
 * Classic voicing of a plain tone: longer ring, a soft octave harmonic, a
 * slightly detuned partner (gentle chorus) and some room. The levels are split
 * so the pair peaks about where the minimal tone does.
 */
function richer(t: ToneSpec, o: { ring?: number; harmonic?: number; partner?: number; detune?: number; room?: number } = {}): ToneSpec[] {
  const duration = t.duration * (o.ring ?? 1.7);
  const room = o.room ?? 0.3;
  return [
    { ...t, duration, gain: t.gain * 0.72, room, partials: [{ ratio: 2, gain: o.harmonic ?? 0.22, decay: 0.55 }] },
    { ...t, duration: duration * 0.9, gain: t.gain * (o.partner ?? 0.34), detune: o.detune ?? 7, room },
  ];
}

function minimalSpec(name: SoundName): ToneSpec[] {
  switch (name) {
    case 'click':
      return [{ type: 'sine', freq: 1800, start: 0, duration: 0.025, gain: 0.035, attack: 0.002 }];
    case 'success-bank':
      return [{ type: 'sine', freq: N.E6, start: 0, duration: 0.18, gain: 0.1, attack: 0.006 }];
    case 'success-broker':
      return [{ type: 'sine', freq: N.A5, start: 0, duration: 0.2, gain: 0.1, attack: 0.006 }];
    case 'error':
      return [
        { type: 'triangle', freq: N.E4, start: 0, duration: 0.16, gain: 0.11, attack: 0.008 },
        { type: 'triangle', freq: N.C4, start: 0.15, duration: 0.24, gain: 0.11, attack: 0.008 },
      ];
    case 'your-turn':
      // Rising C6-E6-G6, once more after ~0.9 s: gentle, but hard to miss.
      return [0, 0.9].flatMap(at =>
        arpeggio([N.C6, N.E6, N.G6], { at, step: 0.11, dur: 0.16, last: 0.3, gain: 0.11, type: 'sine' }));
    case 'all-done':
      return arpeggio([N.C5, N.E5, N.G5, N.C6], { step: 0.075, dur: 0.14, last: 0.35, gain: 0.1, type: 'triangle' });
    case 'ka-ching':
      return [
        { type: 'sine', freq: N.E7, start: 0, duration: 0.05, gain: 0.07, attack: 0.002 },
        { type: 'sine', freq: N.G7, start: 0.07, duration: 0.09, gain: 0.07, attack: 0.002 },
      ];
    case 'celebrate':
      return arpeggio([N.G6, N.C7, N.E7, N.G7], {
        step: 0.05, dur: 0.12, last: 0.3, gain: [0.07, 0.065, 0.06, 0.055], type: 'sine', attack: 0.004,
      });
    default:
      return [];
  }
}

function classicSpec(name: SoundName): ToneSpec[] {
  switch (name) {
    case 'click':
      // A soft wooden tick: triangle with an inharmonic overtone and a breath of noise. No room.
      return [
        { type: 'triangle', freq: 1400, start: 0, duration: 0.03, gain: 0.04, attack: 0.002, partials: [{ ratio: 2.7, gain: 0.3, decay: 0.5 }] },
        { type: 'noise', freq: 6000, noise: { filter: 'highpass', q: 0.7 }, start: 0, duration: 0.014, gain: 0.015, attack: 0.001 },
      ];
    case 'success-bank':
      return minimalSpec('success-bank').flatMap(t => richer(t));
    case 'success-broker':
      return minimalSpec('success-broker').flatMap(t => richer(t));
    case 'error':
      return minimalSpec('error').flatMap(t => richer(t, { ring: 1.3, harmonic: 0.12, detune: -9, room: 0.2 }));
    case 'your-turn':
      return minimalSpec('your-turn').flatMap(t => richer(t, { ring: 1.5, harmonic: 0.18, detune: 6, room: 0.35 }));
    case 'all-done':
      return [
        ...minimalSpec('all-done').flatMap(t => richer(t, { ring: 1.6, room: 0.35 })),
        // A soft major chord swelling under the last note.
        ...[N.C5, N.E5, N.G5].map(freq => ({
          type: 'sine' as const, freq, start: 0.3, duration: 0.7, gain: 0.035, attack: 0.04, room: 0.35,
        })),
      ];
    case 'ka-ching':
      // Synthesised cash register: lever clack ("ka"), drawer noise ("ch"),
      // an inharmonic bell ("ing") and a shimmering coin-ring tail.
      return [
        { type: 'noise', freq: 1800, noise: { filter: 'bandpass', q: 1.2 }, start: 0, duration: 0.045, gain: 0.07, attack: 0.001 },
        { type: 'triangle', freq: 170, glideTo: 95, start: 0, duration: 0.07, gain: 0.07, attack: 0.002 },
        { type: 'noise', freq: 4500, noise: { filter: 'highpass', q: 0.7 }, start: 0.05, duration: 0.09, gain: 0.05, attack: 0.003 },
        {
          type: 'sine', freq: N.B6, start: 0.07, duration: 0.85, gain: 0.085, attack: 0.002, room: 0.3,
          partials: [
            { ratio: 2.0, gain: 0.55, decay: 0.55 },
            { ratio: 2.76, gain: 0.4, decay: 0.4 },
            { ratio: 5.4, gain: 0.22, decay: 0.22 },
          ],
        },
        { type: 'sine', freq: N.D8, start: 0.12, duration: 1.1, gain: 0.022, attack: 0.012, room: 0.4 },
        { type: 'sine', freq: N.D8, detune: 14, start: 0.12, duration: 1.0, gain: 0.02, attack: 0.012, room: 0.4 },
      ];
    case 'celebrate':
      return [
        ...arpeggio([N.C6, N.E6, N.G6, N.C7, N.E7], {
          step: 0.045, dur: 0.14, last: 0.32, gain: [0.07, 0.066, 0.062, 0.058, 0.054], type: 'sine', attack: 0.004,
        }).flatMap(t => richer(t, { ring: 1.4, harmonic: 0.2, detune: 8, room: 0.4 })),
        ...[N.C5, N.G5].map(freq => ({
          type: 'triangle' as const, freq, start: 0, duration: 0.6, gain: 0.03, attack: 0.05, room: 0.3,
        })),
      ];
    default:
      return [];
  }
}

/** Pure description of a sound in a pack ([] for 'off' or an unknown name). */
export function soundSpec(name: SoundName, pack: SoundPack): ToneSpec[] {
  if (pack === 'minimal') return minimalSpec(name);
  if (pack === 'classic') return classicSpec(name);
  return [];
}

/** Seconds until the last tone (or partial) of a spec has died away. */
export function soundDuration(spec: readonly ToneSpec[]): number {
  let end = 0;
  for (const t of spec) end = Math.max(end, t.start + t.duration);
  return end;
}

// ── rendering ───────────────────────────────────────────────────────────────

let audioCtx: AudioContext | null = null;
let masterGain: GainNode | null = null;
let noiseBuf: AudioBuffer | null = null;
let idleTimer: ReturnType<typeof setTimeout> | null = null;
let busyUntil = 0; // ms timestamp when the last scheduled sound (plus its room tail) ends

/** Leave the audio device closed while quiet: an open output stream keeps Windows from sleeping. */
const IDLE_SUSPEND_MS = 4000;

function ensureContext(): AudioContext | null {
  if (audioCtx && audioCtx.state !== 'closed') return audioCtx;
  audioCtx = null;
  masterGain = null;
  if (typeof window === 'undefined') return null;
  const Ctor: typeof AudioContext | undefined =
    window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (typeof Ctor !== 'function') return null;
  try {
    const ctx = new Ctor({ latencyHint: 'interactive' });
    // A gentle limiter: overlapping notes never clip.
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -10;
    limiter.knee.value = 8;
    limiter.ratio.value = 6;
    limiter.attack.value = 0.002;
    limiter.release.value = 0.2;
    const master = ctx.createGain();
    master.gain.value = 1;
    master.connect(limiter);
    limiter.connect(ctx.destination);
    audioCtx = ctx;
    masterGain = master;
    return ctx;
  } catch {
    return null;
  }
}

function resumeIfNeeded(ctx: AudioContext): void {
  if (ctx.state === 'suspended') ctx.resume().catch(() => undefined);
}

function scheduleIdleSuspend(ctx: AudioContext): void {
  if (idleTimer) clearTimeout(idleTimer);
  const wait = Math.max(0, busyUntil - Date.now()) + IDLE_SUSPEND_MS;
  idleTimer = setTimeout(() => {
    idleTimer = null;
    if (Date.now() < busyUntil) {
      scheduleIdleSuspend(ctx);
      return;
    }
    if (ctx.state === 'running') ctx.suspend().catch(() => undefined);
  }, wait);
}

/**
 * Create (or wake) the AudioContext. Call from a user gesture (click / key) so
 * Chromium's autoplay rules never hold the first sound back. Does nothing while
 * the sound pack is 'off' (no audio device is opened for a silent app).
 */
export function unlockAudio(): void {
  try {
    if (getUiPrefs().soundPack === 'off') return;
    const ctx = ensureContext();
    if (!ctx) return;
    resumeIfNeeded(ctx);
    scheduleIdleSuspend(ctx);
  } catch {
    // ignore
  }
}

/** Unlock audio on the first pointer or key press; returns a remover. */
export function installAudioUnlock(): () => void {
  if (typeof window === 'undefined') return () => undefined;
  const onGesture = () => {
    unlockAudio();
    if (audioCtx) remove();
  };
  const remove = () => {
    window.removeEventListener('pointerdown', onGesture, true);
    window.removeEventListener('keydown', onGesture, true);
  };
  window.addEventListener('pointerdown', onGesture, true);
  window.addEventListener('keydown', onGesture, true);
  return remove;
}

function getNoiseBuffer(ctx: AudioContext): AudioBuffer {
  if (noiseBuf && noiseBuf.sampleRate === ctx.sampleRate) return noiseBuf;
  const length = Math.floor(ctx.sampleRate); // 1 s, looped
  const buf = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1;
  noiseBuf = buf;
  return buf;
}

/** Short feedback delay + one early reflection, low-passed: a small "room". */
function createRoom(ctx: AudioContext, dest: AudioNode): { input: GainNode; nodes: AudioNode[] } {
  const input = ctx.createGain();
  const loop = ctx.createDelay(1);
  loop.delayTime.value = 0.113;
  const early = ctx.createDelay(1);
  early.delayTime.value = 0.071;
  const damp = ctx.createBiquadFilter();
  damp.type = 'lowpass';
  damp.frequency.value = 2600;
  const feedback = ctx.createGain();
  feedback.gain.value = 0.3;
  const wet = ctx.createGain();
  wet.gain.value = 0.55;
  input.connect(loop);
  input.connect(early);
  loop.connect(damp);
  early.connect(damp);
  damp.connect(feedback);
  feedback.connect(loop);
  damp.connect(wet);
  wet.connect(dest);
  return { input, nodes: [input, loop, early, damp, feedback, wet] };
}

/** Schedules one tone; returns the context time at which it has fully ended. */
function renderTone(ctx: AudioContext, dest: AudioNode, roomIn: AudioNode | null, tone: ToneSpec, t0: number, nodes: AudioNode[]): number {
  const start = t0 + Math.max(0, tone.start);
  const duration = Math.max(0.01, tone.duration);
  const attack = Math.min(Math.max(tone.attack ?? 0.006, 0.001), duration * 0.5);
  const peak = Math.min(1, Math.max(0.0002, tone.gain));

  const bus = ctx.createGain();
  bus.connect(dest);
  nodes.push(bus);
  if (roomIn && tone.room && tone.room > 0) {
    const send = ctx.createGain();
    send.gain.value = Math.min(1, tone.room);
    bus.connect(send);
    send.connect(roomIn);
    nodes.push(send);
  }

  let end = start + duration;
  const voice = (source: AudioScheduledSourceNode, head: AudioNode, gain: number, length: number) => {
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, start);
    env.gain.linearRampToValueAtTime(Math.max(0.0002, gain), start + attack);
    env.gain.exponentialRampToValueAtTime(0.0001, start + length);
    head.connect(env);
    env.connect(bus);
    nodes.push(source, env);
    if (head !== source) nodes.push(head);
    source.start(start);
    source.stop(start + length + 0.03);
    end = Math.max(end, start + length);
  };

  if (tone.type === 'noise') {
    const src = ctx.createBufferSource();
    src.buffer = getNoiseBuffer(ctx);
    src.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = tone.noise?.filter ?? 'bandpass';
    filter.frequency.value = tone.freq;
    filter.Q.value = tone.noise?.q ?? 1;
    src.connect(filter);
    voice(src, filter, peak, duration);
    return end;
  }

  const osc = ctx.createOscillator();
  osc.type = tone.type;
  osc.frequency.setValueAtTime(tone.freq, start);
  if (tone.glideTo && tone.glideTo > 0) osc.frequency.exponentialRampToValueAtTime(tone.glideTo, start + duration);
  if (tone.detune) osc.detune.value = tone.detune;
  voice(osc, osc, peak, duration);

  for (const p of tone.partials ?? []) {
    if (!(p.ratio > 0) || !(p.gain > 0)) continue;
    const partial = ctx.createOscillator();
    partial.type = 'sine';
    partial.frequency.setValueAtTime(tone.freq * p.ratio, start);
    if (tone.detune) partial.detune.value = tone.detune;
    voice(partial, partial, peak * p.gain, Math.max(attack + 0.01, duration * (p.decay ?? 1)));
  }
  return end;
}

const MIN_GAP_MS: Record<SoundName, number> = {
  click: 45,
  'success-bank': 220,
  'success-broker': 220,
  error: 400,
  'your-turn': 1500,
  'all-done': 900,
  'ka-ching': 700,
  celebrate: 900,
};
const lastPlayed = new Map<SoundName, number>();

/** Several accounts finishing in the same instant should chime once, not pile up. */
function tooSoon(name: SoundName): boolean {
  const now = Date.now();
  const last = lastPlayed.get(name);
  if (last !== undefined && now - last < (MIN_GAP_MS[name] ?? 200)) return true;
  lastPlayed.set(name, now);
  return false;
}

/**
 * Play a sound with the user's pack and volume. Silent when the pack is 'off'
 * unless `force` (a settings test button), which then previews the last pack
 * used, or `opts.pack`. Never throws.
 */
export function playSound(name: SoundName, opts: { force?: boolean; pack?: SoundPack } = {}): void {
  try {
    const prefs = getUiPrefs();
    if (prefs.soundPack === 'off' && !opts.force) return;
    if (opts.pack === 'off') return;
    const pack: SoundPack = opts.pack ?? (prefs.soundPack === 'off' ? prefs.lastSoundPack : prefs.soundPack);
    const volume = Math.min(1, Math.max(0, Number(prefs.volume) || 0));
    if (volume <= 0) return;
    if (!opts.force && tooSoon(name)) return;
    const spec = soundSpec(name, pack);
    if (!spec.length) return;

    const ctx = ensureContext();
    if (!ctx || !masterGain) return;
    resumeIfNeeded(ctx);

    const out = ctx.createGain();
    out.gain.value = volume;
    out.connect(masterGain);
    const nodes: AudioNode[] = [out];
    const room = spec.some(t => (t.room ?? 0) > 0) ? createRoom(ctx, out) : null;
    if (room) nodes.push(...room.nodes);

    const t0 = ctx.currentTime + 0.03;
    let end = t0;
    for (const tone of spec) end = Math.max(end, renderTone(ctx, out, room?.input ?? null, tone, t0, nodes));

    const tailMs = Math.ceil((end - ctx.currentTime + (room ? 1.4 : 0.15)) * 1000);
    busyUntil = Math.max(busyUntil, Date.now() + tailMs);
    setTimeout(() => {
      for (const node of nodes) {
        try { node.disconnect(); } catch { /* already gone */ }
      }
    }, tailMs + 50);
    scheduleIdleSuspend(ctx);
  } catch {
    // Sound is decoration: never let it break a fetch or a click handler.
  }
}

// ── speech ──────────────────────────────────────────────────────────────────

export interface VoiceLike { lang: string; name: string; localService?: boolean; default?: boolean }

/** Prefer an Indian English voice, then British, then any English; installed voices first. */
export function pickVoice<V extends VoiceLike>(voices: readonly V[]): V | null {
  let best: V | null = null;
  let bestScore = 0;
  for (const v of voices ?? []) {
    const lang = String(v?.lang ?? '').replace('_', '-').toLowerCase();
    let score = 0;
    if (lang === 'en-in' || lang.startsWith('en-in-')) score = 300;
    else if (lang === 'en-gb' || lang.startsWith('en-gb-')) score = 200;
    else if (lang === 'en' || lang.startsWith('en-')) score = 100;
    if (!score) continue;
    if (v.localService) score += 10;
    if (v.default) score += 1;
    if (score > bestScore) {
      best = v;
      bestScore = score;
    }
  }
  return best;
}

let currentUtterance: SpeechSynthesisUtterance | null = null; // held so Chromium does not GC it mid-sentence

/**
 * Speak a short summary ("6 of 7 updated"). Only when the "speak summary"
 * setting is on (or `force`), never above the volume setting, and it cuts off
 * anything still being said. Never throws.
 */
export function speak(text: string, opts: { force?: boolean } = {}): void {
  try {
    const prefs = getUiPrefs();
    if (!opts.force && !prefs.speakSummary) return;
    const volume = Math.min(1, Math.max(0, Number(prefs.volume) || 0));
    if (volume <= 0) return;
    const message = String(text ?? '').replace(/\s+/g, ' ').trim().slice(0, 240);
    if (!message) return;
    if (typeof window === 'undefined' || typeof SpeechSynthesisUtterance === 'undefined') return;
    const synth = window.speechSynthesis;
    if (!synth) return;

    const wasBusy = synth.speaking || synth.pending;
    synth.cancel();
    const utterance = new SpeechSynthesisUtterance(message);
    const voice = pickVoice(synth.getVoices());
    if (voice) {
      utterance.voice = voice;
      utterance.lang = voice.lang;
    } else {
      utterance.lang = 'en-IN';
    }
    utterance.rate = 1;
    utterance.pitch = 1;
    utterance.volume = volume;
    utterance.onend = () => { if (currentUtterance === utterance) currentUtterance = null; };
    utterance.onerror = utterance.onend;
    currentUtterance = utterance;
    const go = () => { try { synth.speak(utterance); } catch { /* ignore */ } };
    // Chromium can drop an utterance queued in the same tick as cancel().
    if (wasBusy) setTimeout(go, 60);
    else go();
  } catch {
    // ignore
  }
}

// Voices load asynchronously; asking once early makes the first speak() pick the right one.
try {
  if (typeof window !== 'undefined' && window.speechSynthesis) window.speechSynthesis.getVoices();
} catch {
  // ignore
}
