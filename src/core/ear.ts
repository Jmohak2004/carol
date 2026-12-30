import { BASE, DATA_NOTES, HOP, HOPS_PER_NOTE, OPENING, SONG_HOPS, STEP, shareOf } from './song.ts';

const WINDOW = 0.12; // seconds; fits inside one 0.14 s note
const KEEP = 0.65; // how much of the previous pass survives when the song comes round again
const TRY_EVERY = 12; // hops
const N_START = 6; // candidate loop starts to try
const N_WEAK = 8; // least certain notes to second-guess

/**
 * Listens for several voices at once.
 *
 * Each hop it measures four pitches per voice and folds the result onto the song's period, so
 * repeats of the loop reinforce each other and noise averages out. There is no checksum in the
 * song: the capsule carries a fingerprint of every share, so we can also try the runner-up pitch
 * for the shakiest notes and keep whichever version matches.
 */
export class Ear {
  /** 0..1 per voice: how much of its melody is currently clear. */
  readonly clarity: Float32Array;
  /** Latest hop, voices x 4 pitches, 0..1. For drawing. */
  readonly now: Float32Array;
  readonly found = new Set<number>();
  hops = 0;

  private readonly win: number;
  private readonly step: number;
  private readonly cos: Float32Array[] = [];
  private readonly sin: Float32Array[] = [];
  private buf: Float32Array;
  private fill = 0;
  private readonly fold: Float32Array[];
  private readonly voices: number;
  private readonly check: (voice: number, share: Uint8Array) => boolean;
  private readonly onShare: (voice: number, share: Uint8Array) => void;
  onHop?: (now: Float32Array) => void;

  constructor(
    rate: number, voices: number,
    check: (voice: number, share: Uint8Array) => boolean,
    onShare: (voice: number, share: Uint8Array) => void,
  ) {
    this.voices = voices;
    this.check = check;
    this.onShare = onShare;
    this.win = Math.round(WINDOW * rate);
    this.step = Math.round(HOP * rate);
    this.buf = new Float32Array(this.win * 4);
    this.clarity = new Float32Array(voices);
    this.now = new Float32Array(voices * 4);
    this.fold = Array.from({ length: voices }, () => new Float32Array(SONG_HOPS * 4).fill(0.25));
    for (let v = 0; v < voices; v++) for (let t = 0; t < 4; t++) {
      const w = (2 * Math.PI * (BASE[v] + t * STEP)) / rate;
      const c = new Float32Array(this.win), s = new Float32Array(this.win);
      for (let i = 0; i < this.win; i++) {
        const h = 0.5 - 0.5 * Math.cos((2 * Math.PI * (i + 0.5)) / this.win);
        c[i] = h * Math.cos(w * i);
        s[i] = h * Math.sin(w * i);
      }
      this.cos.push(c);
      this.sin.push(s);
    }
  }

  push(samples: Float32Array) {
    for (let off = 0; off < samples.length;) {
      const n = Math.min(samples.length - off, this.buf.length - this.fill);
      this.buf.set(samples.subarray(off, off + n), this.fill);
      this.fill += n;
      off += n;
      let at = 0;
      while (this.fill - at >= this.win) {
        this.hop(at);
        at += this.step;
      }
      if (at) {
        this.buf.copyWithin(0, at, this.fill);
        this.fill -= at;
      }
    }
  }

  private hop(at: number) {
    const e = new Float32Array(this.voices * 4);
    let loudest = 0;
    for (let i = 0; i < e.length; i++) {
      const c = this.cos[i], s = this.sin[i];
      let re = 0, im = 0;
      for (let n = 0; n < this.win; n++) {
        const x = this.buf[at + n];
        re += x * c[n];
        im += x * s[n];
      }
      e[i] = re * re + im * im;
      if (e[i] > loudest) loudest = e[i];
    }
    const p = this.hops % SONG_HOPS;
    for (let v = 0; v < this.voices; v++) {
      const o = v * 4;
      const sum = e[o] + e[o + 1] + e[o + 2] + e[o + 3];
      // Anything 60 dB under the loudest voice is spill from that voice, not a singer.
      const real = sum > loudest * 1e-6 && sum > 1e-9;
      const f = this.fold[v];
      for (let t = 0; t < 4; t++) {
        const q = real ? e[o + t] / sum : 0.25;
        f[p * 4 + t] = f[p * 4 + t] * KEEP + q * (1 - KEEP);
        this.now[o + t] = real ? q * Math.min(1, Math.max(0, 1 + Math.log10(sum / loudest) / 6)) : 0;
      }
    }
    this.hops++;
    this.onHop?.(this.now);
    if (this.hops % TRY_EVERY === 0) for (let v = 0; v < this.voices; v++) if (!this.found.has(v)) this.attempt(v);
  }

  private attempt(v: number) {
    const f = this.fold[v];
    // Fold entries start at 0.25 and lean toward the sung pitch, so compare against the row total.
    const at = (hop: number, t: number) => f[(hop % SONG_HOPS) * 4 + t];
    const score = new Float32Array(SONG_HOPS);
    for (let s = 0; s < SONG_HOPS; s++) {
      for (let i = 0; i < OPENING.length; i++) score[s] += at(s + i * HOPS_PER_NOTE, OPENING[i]);
    }
    const starts: number[] = [];
    for (let c = 0; c < N_START; c++) {
      let best = -1;
      for (let s = 0; s < SONG_HOPS; s++) {
        const near = starts.some((x) => { const d = Math.abs(x - s); return Math.min(d, SONG_HOPS - d) < 3; });
        if (!near && (best < 0 || score[s] > score[best])) best = s;
      }
      starts.push(best);
    }
    this.clarity[v] = 0;
    starts.forEach((s, rank) => {
      if (this.found.has(v)) return;
      const first = new Uint8Array(DATA_NOTES), second = new Uint8Array(DATA_NOTES);
      const gap = new Float32Array(DATA_NOTES);
      let clear = 0;
      for (let i = 0; i < DATA_NOTES; i++) {
        const h = s + (OPENING.length + i) * HOPS_PER_NOTE;
        const order = [0, 1, 2, 3].sort((a, b) => at(h, b) - at(h, a));
        first[i] = order[0];
        second[i] = order[1];
        gap[i] = at(h, order[0]) - at(h, order[1]);
        if (gap[i] > 0.12) clear++;
      }
      if (rank === 0) this.clarity[v] = clear / DATA_NOTES;
      if (score[s] / OPENING.length < 0.33 || clear < DATA_NOTES / 2) return;
      const weak = Array.from(gap.keys()).sort((a, b) => gap[a] - gap[b]).slice(0, N_WEAK);
      const test = (flips: number[]) => {
        const d = first.slice();
        for (const i of flips) d[i] = second[i];
        const share = shareOf(d);
        if (!this.check(v, share)) return false;
        this.found.add(v);
        this.clarity[v] = 1;
        this.onShare(v, share);
        return true;
      };
      if (test([])) return;
      for (let a = 0; a < N_WEAK; a++) {
        if (test([weak[a]])) return;
        for (let b = 0; b < a; b++) {
          if (test([weak[a], weak[b]])) return;
          for (let c = 0; c < b; c++) if (test([weak[a], weak[b], weak[c]])) return;
        }
      }
    });
  }
}
