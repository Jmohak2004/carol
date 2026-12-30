import { sha256 } from '@noble/hashes/sha2.js';
import { combine, split } from './shamir.ts';
import { SHARE_BYTES, VOICES } from './song.ts';

export interface Header {
  id: string; // hex, 8 random bytes
  title: string;
  names: string[]; // one per voice, in note order
  k: number; // how many must be present
  marks: string[]; // per-voice fingerprint, so a heard melody can be recognised as genuine
  masks: string[]; // each voice's Shamir share, locked by that voice's own melody
  encore: boolean; // is there a second message that needs every voice?
}
export interface Memory { text: string; photo?: string }
export interface Invite {
  header: Header;
  headerBytes: Uint8Array;
  voice: number;
  share: Uint8Array; // the random 96 bits this voice sings
  iv: Uint8Array;
  box: Uint8Array;
  encore: Uint8Array; // empty when there is none
}

type Bytes = Uint8Array<ArrayBuffer>;
const enc = new TextEncoder();
const dec = new TextDecoder('utf-8', { fatal: true });
const VERSION = 2;
const unhex = (s: string) => Uint8Array.from(s.match(/../g) ?? [], (x) => parseInt(x, 16));
const hex = (b: Uint8Array) => Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');

function digest(use: string, id: string, voice: number, share: Uint8Array): Uint8Array {
  const p = enc.encode(`carol/${use}/${id}/${voice}/`);
  const m = new Uint8Array(p.length + share.length);
  m.set(p);
  m.set(share, p.length);
  return sha256(m);
}
export const markOf = (id: string, voice: number, share: Uint8Array) => hex(digest('share', id, voice, share).subarray(0, 8));

/**
 * What a voice sings is random and independent of every other voice. Its Shamir share sits in the
 * capsule, masked by a hash of the melody. Singing raw Shamir shares would be simpler, but any k of
 * those determine all the rest, so k people could fake a full house and take the encore.
 */
function mask(id: string, voice: number, share: Uint8Array, value: Uint8Array): Uint8Array {
  const m = digest('mask', id, voice, share);
  return value.map((b, i) => b ^ m[i]);
}
function together(shares: Map<number, Uint8Array>, n: number): Uint8Array {
  const all = new Uint8Array(n * SHARE_BYTES);
  for (let v = 0; v < n; v++) all.set(shares.get(v)!, v * SHARE_BYTES);
  return all;
}

async function keyFrom(secret: Uint8Array, id: string, use: 'capsule' | 'encore') {
  const base = await crypto.subtle.importKey('raw', secret as Bytes, 'HKDF', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'HKDF', hash: 'SHA-256', salt: enc.encode(id), info: enc.encode(`carol/${use}/v2`) },
    base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'],
  );
}

export async function seal(memory: Memory, title: string, names: string[], k: number, last = ''): Promise<Invite[]> {
  if (names.length < 2 || names.length > VOICES) throw new Error(`A carol needs 2 to ${VOICES} people`);
  const id = hex(crypto.getRandomValues(new Uint8Array(8)));
  const secret = crypto.getRandomValues(new Uint8Array(SHARE_BYTES));
  const shares = names.map(() => crypto.getRandomValues(new Uint8Array(SHARE_BYTES)));
  const masks = split(secret, names.length, k).map((s, v) => hex(mask(id, v, shares[v], s)));
  const header: Header = { id, title, names, k, marks: shares.map((s, v) => markOf(id, v, s)), masks, encore: !!last };
  const headerBytes = enc.encode(JSON.stringify(header));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const lock = async (from: Uint8Array, use: 'capsule' | 'encore', text: string) => new Uint8Array(await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv, additionalData: headerBytes }, await keyFrom(from, id, use), enc.encode(text),
  )); // one iv is safe here: the two boxes never share a key
  const box = await lock(secret, 'capsule', JSON.stringify(memory));
  const everyone = together(new Map(shares.map((s, v) => [v, s])), names.length);
  const encore = last ? await lock(everyone, 'encore', last) : new Uint8Array(0);
  secret.fill(0);
  return shares.map((share, voice) => ({ header, headerBytes, voice, share, iv, box, encore }));
}

async function unlock(inv: Invite, from: Uint8Array, use: 'capsule' | 'encore', box: Uint8Array): Promise<string> {
  return dec.decode(await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: inv.iv as Bytes, additionalData: inv.headerBytes as Bytes },
    await keyFrom(from, inv.header.id, use), box as Bytes,
  ));
}

export async function unseal(inv: Invite, shares: Map<number, Uint8Array>): Promise<Memory> {
  if (shares.size < inv.header.k) throw new Error('Not enough voices yet');
  const { id, masks } = inv.header;
  const pieces = new Map([...shares].map(([v, s]) => [v, mask(id, v, s, unhex(masks[v]))]));
  return JSON.parse(await unlock(inv, combine(pieces), 'capsule', inv.box));
}

export async function unsealEncore(inv: Invite, shares: Map<number, Uint8Array>): Promise<string> {
  if (!inv.header.encore) throw new Error('No encore in this one');
  if (shares.size < inv.header.names.length) throw new Error('The encore needs everyone');
  return unlock(inv, together(shares, inv.header.names.length), 'encore', inv.encore);
}

// Wire format: version, voice, share, iv, header length (u16), header JSON,
// memory length (u32), memory, encore.
export function pack(inv: Invite): Bytes {
  const h = inv.headerBytes;
  const at = 2 + SHARE_BYTES + 12;
  const out = new Uint8Array(at + 6 + h.length + inv.box.length + inv.encore.length);
  out[0] = VERSION;
  out[1] = inv.voice;
  out.set(inv.share, 2);
  out.set(inv.iv, 2 + SHARE_BYTES);
  new DataView(out.buffer).setUint16(at, h.length);
  out.set(h, at + 2);
  const body = at + 2 + h.length;
  new DataView(out.buffer).setUint32(body, inv.box.length);
  out.set(inv.box, body + 4);
  out.set(inv.encore, body + 4 + inv.box.length);
  return out;
}

export function unpack(b: Uint8Array): Invite {
  const bad = () => new Error('This is not a complete Carol invite. Ask for it to be sent again.');
  const at = 2 + SHARE_BYTES + 12;
  if (b.length < at + 2 || b[0] !== VERSION) throw bad();
  const len = new DataView(b.buffer, b.byteOffset).getUint16(at);
  const body = at + 2 + len;
  if (b.length < body + 4 + 16) throw bad();
  const end = body + 4 + new DataView(b.buffer, b.byteOffset).getUint32(body);
  if (end < body + 20 || b.length < end) throw bad();
  const headerBytes = b.slice(at + 2, body);
  let header: Header;
  try { header = JSON.parse(dec.decode(headerBytes)); } catch { throw bad(); }
  const strings = (a: unknown): a is string[] => Array.isArray(a) && a.every((x) => typeof x === 'string');
  const voice = b[1];
  const share = b.slice(2, 2 + SHARE_BYTES);
  if (!header || typeof header.id !== 'string' || typeof header.title !== 'string'
    || !strings(header.names) || !strings(header.marks) || !strings(header.masks)
    || header.masks.length !== header.names.length || !header.masks.every((m) => /^[0-9a-f]{24}$/.test(m))
    || typeof header.encore !== 'boolean' || header.encore !== b.length >= end + 16
    || header.names.length < 2 || header.names.length > VOICES || header.marks.length !== header.names.length
    || !Number.isInteger(header.k) || header.k < 2 || header.k > header.names.length
    || voice >= header.names.length || markOf(header.id, voice, share) !== header.marks[voice]) throw bad();
  return { header, headerBytes, voice, share, iv: b.slice(2 + SHARE_BYTES, at), box: b.slice(body + 4, end), encore: b.slice(end) };
}

export function toText(b: Uint8Array): string {
  let s = '';
  for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192));
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
export function fromText(t: string): Uint8Array {
  let s: string;
  try { s = atob(t.trim().replace(/-/g, '+').replace(/_/g, '/')); } catch { throw new Error('This link looks cut off. Ask for it to be sent again.'); }
  return Uint8Array.from(s, (c) => c.charCodeAt(0));
}
