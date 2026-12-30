import { describe, expect, it } from 'vitest';
import { fromText, pack, seal, toText, unpack, unseal, unsealEncore, type Invite } from '../src/core/capsule.ts';
import { Listener } from '../src/core/listener.ts';
import { combine, split } from '../src/core/shamir.ts';
import { SONG_LEN, sing } from '../src/core/song.ts';

const names = ['Nani', 'Asha', 'Kabir', 'Dev', 'Mira', 'Sam'];
const held = (inv: Invite[], who: number[]) => new Map(who.map((v) => [v, inv[v].share]));

describe('secret sharing', () => {
  it('rebuilds from every subset of exactly k, for every n and k we allow', () => {
    for (let n = 2; n <= 6; n++) for (let k = 2; k <= n; k++) {
      const secret = crypto.getRandomValues(new Uint8Array(12));
      const shares = split(secret, n, k);
      for (let mask = 0; mask < 1 << n; mask++) {
        const who = shares.map((_, i) => i).filter((i) => mask & (1 << i));
        if (who.length === k) expect(combine(new Map(who.map((i) => [i, shares[i]])))).toEqual(secret);
        if (who.length === k - 1 && who.length) expect(combine(new Map(who.map((i) => [i, shares[i]])))).not.toEqual(secret);
      }
    }
  });
});

describe('capsule', () => {
  it('survives the link round trip and opens with k voices', async () => {
    const inv = await seal({ text: 'नमस्ते 🎄' }, 'Diwali', names.slice(0, 4), 3);
    const back = unpack(fromText(toText(pack(inv[2]))));
    expect((await unseal(back, held(inv, [0, 2, 3]))).text).toBe('नमस्ते 🎄');
    await expect(unseal(back, held(inv, [0, 2]))).rejects.toThrow();
  });
  it('rejects cut-off links, and headers edited after sealing', async () => {
    const [a, b] = await seal({ text: 'x' }, 'Party', ['A', 'B'], 2);
    const bytes = pack(a);
    expect(() => unpack(bytes.slice(0, 60))).toThrow();
    const i = new TextDecoder('latin1').decode(bytes).indexOf('Party');
    bytes[i] ^= 1;
    await expect(unseal(unpack(bytes), held([a, b], [0, 1]))).rejects.toThrow();
  });
});

// ---- the room -------------------------------------------------------------

let seed = 7;
const rnd = () => ((seed = (seed * 48271) % 2147483647) / 2147483647);
const gauss = () => Math.sqrt(-2 * Math.log(rnd())) * Math.cos(2 * Math.PI * rnd());

interface Room { rate?: number; self?: number; others: number; noise?: number; echo?: boolean; drift?: number; clip?: boolean }

/** What phone `me` records when `who` sing at random moments. Returns seconds until it opened. */
async function gather(inv: Invite[], me: number, who: number[], room: Room, limit = 45) {
  const rate = room.rate ?? 16000;
  const seconds = limit;
  const mix = new Float32Array(seconds * rate);
  for (const v of who) {
    const loop = sing(v, inv[v].share, rate);
    const gain = v === me ? room.self ?? 1 : room.others * (0.6 + 0.8 * rnd());
    const start = rnd() * loop.length;
    const speed = 1 + (room.drift ?? 0) * (v % 2 ? 1 : -1);
    const paths = room.echo && v !== me
      ? [[0, 1], ...Array.from({ length: 12 }, () => { const d = 0.004 + rnd() * 0.15; return [d, 0.7 * Math.exp(-d / 0.06) * (rnd() < 0.5 ? -1 : 1)]; })]
      : [[0, 1]];
    for (const [delay, g] of paths) for (let i = 0; i < mix.length; i++) {
      const p = (((i - delay * rate) * speed + start) % loop.length + loop.length) % loop.length;
      const j = Math.floor(p), f = p - j;
      mix[i] += gain * g * (loop[j] * (1 - f) + loop[(j + 1) % loop.length] * f);
    }
  }
  if (room.noise) for (let i = 0; i < mix.length; i++) mix[i] += room.noise * gauss();
  if (room.clip) for (let i = 0; i < mix.length; i++) mix[i] = Math.max(-0.5, Math.min(0.5, mix[i]));
  const l = new Listener(inv[me], rate, () => {});
  const chunk = Math.round(rate / 20);
  for (let i = 0; i < mix.length; i += chunk) {
    l.ear.push(mix.subarray(i, i + chunk));
    if (l.shares.size >= inv[me].header.k) {
      await expect.poll(() => l.memory?.text, { timeout: 5000 }).toBe('hello'); // decryption is async
      return i / rate;
    }
  }
  return Infinity;
}

describe('encore', () => {
  it('needs every voice, even when fewer open the memory', async () => {
    const inv = await seal({ text: 'x' }, 't', names.slice(0, 4), 3, 'all of us');
    const back = unpack(fromText(toText(pack(inv[1]))));
    expect((await unseal(back, held(inv, [0, 1, 2]))).text).toBe('x');
    await expect(unsealEncore(back, held(inv, [0, 1, 2]))).rejects.toThrow();
    expect(await unsealEncore(back, held(inv, [0, 1, 2, 3]))).toBe('all of us');
  });
  it('cannot be reached by working out the missing voice from the ones present', async () => {
    const inv = await seal({ text: 'x' }, 't', names.slice(0, 4), 3, 'all of us');
    const three = held(inv, [0, 1, 2]);
    // Every byte of the absent melody that three people could derive or guess at from the header.
    for (const guess of [combine(three), Uint8Array.from(inv[0].header.masks[3].match(/../g)!, (h) => parseInt(h, 16))]) {
      await expect(unsealEncore(inv[0], new Map([...three, [3, guess]]))).rejects.toThrow();
    }
  });
  it('notices when the encore has been cut out of the capsule', async () => {
    const [a] = await seal({ text: 'x' }, 't', names.slice(0, 3), 2, 'all of us');
    const bytes = pack(a);
    expect(() => unpack(bytes.slice(0, bytes.length - a.encore.length))).toThrow();
  });
});

describe('singing in a room', () => {
  const party = () => seal({ text: 'hello' }, 't', names, 6);
  const all = [0, 1, 2, 3, 4, 5];
  const cases: [string, Room][] = [
    ['a quiet room', { others: 0.1 }],
    ['own speaker 36 dB louder than the others', { others: 0.016, noise: 0.001 }],
    ['noise louder than any voice', { others: 0.03, noise: 0.06 }],
    ['an echoing hall', { others: 0.05, noise: 0.005, echo: true }],
    ['phone clocks 100 ppm apart', { others: 0.05, noise: 0.005, drift: 1e-4 }],
    ['an overdriven microphone', { others: 0.1, noise: 0.005, clip: true }],
    ['a 48 kHz mic', { others: 0.05, noise: 0.005, rate: 48000 }],
    ['a 44.1 kHz mic', { others: 0.05, noise: 0.005, rate: 44100 }],
  ];
  for (const [label, room] of cases) it(`six voices at once: ${label}`, async () => {
    const t = await gather(await party(), 0, all, room);
    console.log(`${label}: opened after ${t.toFixed(1)} s (one song is ${SONG_LEN.toFixed(2)} s)`);
    expect(t).toBeLessThan(45);
  }, 120000);

  it('never opens one voice short, and ignores another capsule\'s singers', async () => {
    const inv = await party();
    expect(await gather(inv, 0, [0, 1, 2, 3, 4], { others: 0.1, noise: 0.01 }, 30)).toBe(Infinity);
    const strangers = await party();
    const mixed = inv.map((x, v) => (v === 5 ? strangers[5] : x));
    expect(await gather(mixed, 0, all, { others: 0.1, noise: 0.01 }, 30)).toBe(Infinity);
  }, 120000);
});
