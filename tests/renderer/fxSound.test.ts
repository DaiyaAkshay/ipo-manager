import { describe, expect, it } from 'vitest';
import {
  pickVoice,
  playSound,
  SOUND_LABELS,
  SOUND_NAMES,
  soundDuration,
  soundSpec,
  speak,
  unlockAudio,
  type ToneSpec,
} from '../../src/renderer/src/fx/sound';

/** Oscillators/noise sources a spec creates: tones plus their partials. */
const voices = (spec: ToneSpec[]) => spec.reduce((n, t) => n + 1 + (t.partials?.length ?? 0), 0);

describe('soundSpec', () => {
  it("is silent for the 'off' pack", () => {
    for (const name of SOUND_NAMES) expect(soundSpec(name, 'off')).toEqual([]);
  });

  it('describes every sound in the minimal and classic packs', () => {
    for (const pack of ['minimal', 'classic'] as const) {
      for (const name of SOUND_NAMES) {
        const spec = soundSpec(name, pack);
        expect(spec.length, `${pack}/${name}`).toBeGreaterThan(0);
        for (const t of spec) {
          expect(Number.isFinite(t.freq) && t.freq > 0, `${pack}/${name} freq`).toBe(true);
          expect(t.start).toBeGreaterThanOrEqual(0);
          expect(t.duration).toBeGreaterThan(0);
          expect(t.gain).toBeGreaterThan(0);
          expect(t.gain).toBeLessThanOrEqual(0.12);
          if (t.attack !== undefined) expect(t.attack).toBeLessThan(t.duration);
        }
      }
    }
    expect(Object.keys(SOUND_LABELS).sort()).toEqual([...SOUND_NAMES].sort());
  });

  it('keeps the minimal pack soft and short', () => {
    for (const name of SOUND_NAMES) {
      for (const t of soundSpec(name, 'minimal')) {
        expect(['sine', 'triangle']).toContain(t.type);
        expect(t.gain).toBeLessThanOrEqual(0.12);
        expect(t.duration).toBeLessThanOrEqual(0.35);
        expect(t.attack ?? 0.006).toBeLessThanOrEqual(0.01);
      }
    }
    const click = soundSpec('click', 'minimal');
    expect(click).toHaveLength(1);
    expect(click[0].duration).toBeLessThanOrEqual(0.03);
    expect(click[0].gain).toBeLessThan(0.05);
  });

  it('gives banks and brokers different pitches', () => {
    for (const pack of ['minimal', 'classic'] as const) {
      const bankFreq = soundSpec('success-bank', pack)[0].freq;
      const brokerFreq = soundSpec('success-broker', pack)[0].freq;
      expect(Math.abs(bankFreq - brokerFreq)).toBeGreaterThan(100);
    }
    expect(soundSpec('success-bank', 'minimal')[0].freq).toBeCloseTo(1318.5, 0); // E6
    expect(soundSpec('success-broker', 'minimal')[0].freq).toBeCloseTo(880, 0); // A5
  });

  it('error falls (two low triangle notes)', () => {
    const [a, b] = soundSpec('error', 'minimal');
    expect(a.type).toBe('triangle');
    expect(b.type).toBe('triangle');
    expect(a.freq).toBeGreaterThan(b.freq);
    expect(b.start).toBeGreaterThan(a.start);
  });

  it('your-turn rises C6-E6-G6 and repeats after ~0.9 s', () => {
    const spec = soundSpec('your-turn', 'minimal');
    expect(spec).toHaveLength(6);
    const firstRun = spec.slice(0, 3);
    const secondRun = spec.slice(3);
    expect(firstRun.map(t => Math.round(t.freq))).toEqual([1047, 1319, 1568]);
    expect(secondRun.map(t => t.freq)).toEqual(firstRun.map(t => t.freq));
    expect(secondRun[0].start - firstRun[0].start).toBeCloseTo(0.9, 5);
  });

  it('classic ka-ching is a richer, synthesised cash register', () => {
    const minimal = soundSpec('ka-ching', 'minimal');
    const classic = soundSpec('ka-ching', 'classic');
    expect(voices(classic)).toBeGreaterThan(voices(minimal));
    expect(classic.some(t => t.type === 'noise')).toBe(true);
    const bell = classic.find(t => (t.partials?.length ?? 0) >= 3)!;
    expect(bell.partials!.map(p => p.ratio)).toEqual([2.0, 2.76, 5.4]);
    expect(soundDuration(classic)).toBeGreaterThan(soundDuration(minimal));
  });

  it('classic versions are richer than minimal ones', () => {
    for (const name of SOUND_NAMES) {
      expect(voices(soundSpec(name, 'classic')), name).toBeGreaterThan(voices(soundSpec(name, 'minimal')));
    }
  });

  it('returns a fresh description each time', () => {
    const a = soundSpec('all-done', 'classic');
    a[0].freq = 1;
    a.length = 0;
    expect(soundSpec('all-done', 'classic')[0].freq).toBeGreaterThan(1);
  });
});

describe('soundDuration', () => {
  it('is the end of the last tone', () => {
    expect(soundDuration([])).toBe(0);
    expect(soundDuration([
      { type: 'sine', freq: 440, start: 0, duration: 0.2, gain: 0.1 },
      { type: 'sine', freq: 440, start: 0.5, duration: 0.1, gain: 0.1 },
    ])).toBeCloseTo(0.6, 10);
  });
});

describe('playback without a browser', () => {
  it('never throws when there is no window / AudioContext / speech engine', () => {
    expect(() => playSound('your-turn')).not.toThrow();
    expect(() => playSound('ka-ching', { force: true, pack: 'classic' })).not.toThrow();
    expect(() => unlockAudio()).not.toThrow();
    expect(() => speak('6 of 7 updated', { force: true })).not.toThrow();
  });
});

describe('pickVoice', () => {
  const v = (lang: string, name = lang, localService = true) => ({ lang, name, localService, default: false });

  it('prefers Indian English, then other English voices', () => {
    expect(pickVoice([v('en-US'), v('hi-IN'), v('en-IN', 'Heera')])?.name).toBe('Heera');
    expect(pickVoice([v('en-US', 'Zira'), v('en-GB', 'Hazel')])?.name).toBe('Hazel');
    expect(pickVoice([v('fr-FR'), v('en-AU', 'Catherine')])?.name).toBe('Catherine');
    expect(pickVoice([v('en_IN', 'Ravi')])?.name).toBe('Ravi');
  });

  it('prefers installed voices and returns null without English', () => {
    expect(pickVoice([v('en-IN', 'online', false), v('en-IN', 'local', true)])?.name).toBe('local');
    expect(pickVoice([v('hi-IN'), v('ta-IN')])).toBeNull();
    expect(pickVoice([])).toBeNull();
  });
});
