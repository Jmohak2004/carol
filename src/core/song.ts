// A share is 96 bits. We sing it as 48 notes, two bits per note, after a six-note opening
// phrase that marks where the loop starts. Every voice has its own small range, and all six
// ranges fit inside one octave, so a loud phone's overtones land above everyone's notes.
export const VOICES = 6;
export const NOTES = ['C', 'D', 'E', 'G', 'A', 'B'];
export const BASE = [1046.5, 1174.66, 1318.51, 1567.98, 1760, 1975.53];
export const STEP = 24; // Hz between a voice's four pitches
export const SHARE_BYTES = 12;
export const OPENING = [0, 3, 3, 0, 3, 0];
export const HOP = 0.02; // seconds
export const HOPS_PER_NOTE = 7;
export const NOTE_LEN = HOP * HOPS_PER_NOTE;
export const DATA_NOTES = SHARE_BYTES * 4;
export const SONG_NOTES = OPENING.length + DATA_NOTES;
export const SONG_HOPS = SONG_NOTES * HOPS_PER_NOTE;
export const SONG_LEN = SONG_NOTES * NOTE_LEN; // 7.56 s

export function notesOf(share: Uint8Array): number[] {
  const out = [...OPENING];
  for (const b of share) out.push(b >> 6, (b >> 4) & 3, (b >> 2) & 3, b & 3);
  return out;
}

export function shareOf(data: ArrayLike<number>): Uint8Array {
  const out = new Uint8Array(SHARE_BYTES);
  for (let i = 0; i < DATA_NOTES; i++) out[i >> 2] |= data[i] << (6 - 2 * (i & 3));
  return out;
}

/** One seamless loop of a voice's melody. */
export function sing(voice: number, share: Uint8Array, rate: number): Float32Array<ArrayBuffer> {
  const len = Math.round(NOTE_LEN * rate);
  const fade = Math.round(0.03 * rate);
  const notes = notesOf(share);
  const out = new Float32Array(len * notes.length);
  notes.forEach((t, i) => {
    const w = (2 * Math.PI * (BASE[voice] + t * STEP)) / rate;
    for (let n = 0; n < len; n++) {
      const edge = Math.min(n, len - 1 - n);
      const env = edge < fade ? 0.5 - 0.5 * Math.cos((Math.PI * edge) / fade) : 1;
      out[i * len + n] = env * Math.sin(w * n);
    }
  });
  return out;
}
