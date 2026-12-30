import { ringOut, startSinging } from '../audio.ts';
import { seal } from '../core/capsule.ts';
import { Listener } from '../core/listener.ts';
import { BASE, sing } from '../core/song.ts';
import { COLORS, bell, h, list } from './dom.ts';
import { Sheet } from './sheet.ts';

const RATE = 8000;
const TABLE = { x: 0.5, y: 0.4, r: 0.37 }; // in units of stage width
const HEIGHT = 1.02;
const METRES = 2.2; // stage width in the pretend room

interface Phone { x: number; y: number; since: number | null; stop?: () => void; loop: Float32Array; ear: Listener; el: HTMLButtonElement }

/**
 * Four pretend phones on one screen. Only the air is simulated: each phone gets its own mix
 * (its own speaker at full level, the others fading with distance, plus noise) and runs the same
 * decoder and the same decryption as a real one.
 */
export async function table(): Promise<{ el: HTMLElement; stop: () => void }> {
  const names = ['Nani', 'Asha', 'Kabir', 'Dev'];
  const note = 'Remember the power cut on the 31st? Nani lit every diya in the house and we played antakshari till two. Same terrace next year. Nobody is allowed to be busy.';
  const encore = 'All four of you. Good. The tickets to Goa are in the blue biscuit tin, under the sewing things. We leave on the 2nd.';
  const invites = await seal({ text: note }, 'New Year on the terrace', names, 3, encore);
  const spots = [[0.27, 0.27], [0.73, 0.27], [0.3, 0.57], [0.82, 0.89]];
  const sheet = new Sheet(4);
  let noise = 0.01, clock = 0, opened = false, finished = false;

  const phones: Phone[] = invites.map((inv, v) => ({
    x: spots[v][0], y: spots[v][1], since: null, loop: sing(v, inv.share, RATE),
    ear: new Listener(inv, RATE, () => refresh()),
    el: h('button', { class: 'phone', type: 'button', style: { '--c': COLORS[v] } }, bell(v), h('span', { class: 'who' }, names[v]), h('span', { class: 'heard' })),
  }));
  const seats = h('div', { class: 'slots' }, ...names.slice(0, 3).map(() => h('i')));
  const parcel = h('div', { class: 'parcel' }, seats, h('span', {}, 'Any 3 of 4'));
  const stage = h('div', { class: 'stage' },
    h('div', { class: 'felt' }), parcel, h('span', { class: 'away' }, 'Somewhere else'), ...phones.map((p) => p.el));
  const status = h('p', { class: 'status', 'aria-live': 'polite' });
  const all = h('button', { class: 'btn main', type: 'button', onclick: () => toggleAll() }, 'Let them sing');
  const slider = h('input', { type: 'range', min: 0, max: 100, value: 20, 'aria-label': 'Room noise', oninput: () => { noise = 0.25 * (Number(slider.value) / 100) ** 2; } });
  const result = h('div', { class: 'result' });
  const el = h('section', { class: 'demo', 'aria-label': 'Try it on this screen' }, stage,
    h('div', { class: 'side' }, status, h('div', { class: 'row' }, all, h('label', { class: 'noise' }, 'Room noise', slider)),
      result, sheet.el, h('p', { class: 'fine' }, 'What the first phone on the table hears. The air between these phones is simulated; the melodies, decoding and encryption are the real thing.')));

  const present = (p: Phone) => Math.hypot(p.x - TABLE.x, p.y - TABLE.y) < TABLE.r;
  const host = () => phones.find(present) ?? phones[0];

  function toggle(p: Phone, on = p.since === null) {
    if (on === (p.since !== null)) return;
    p.stop?.();
    p.stop = on ? startSinging(phones.indexOf(p), p.ear.inv.share, present(p) ? 0.12 : 0.015) : undefined;
    p.since = on ? clock : null;
    refresh();
  }
  function toggleAll() {
    if (finished) return void reset();
    const here = phones.filter(present);
    const on = here.some((p) => p.since === null);
    here.forEach((p) => toggle(p, on));
  }
  function reset() {
    el.dispatchEvent(new CustomEvent('again', { bubbles: true }));
  }

  function refresh() {
    phones.forEach((p, v) => {
      p.el.style.left = `${p.x * 100}%`;
      p.el.style.top = `${(p.y / HEIGHT) * 100}%`;
      p.el.classList.toggle('singing', p.since !== null);
      p.el.classList.toggle('gone', !present(p));
      p.el.setAttribute('aria-pressed', String(p.since !== null));
      p.el.setAttribute('aria-label', `${names[v]}, ${present(p) ? 'at the table' : 'somewhere else'}, ${p.since !== null ? 'singing' : 'quiet'}, holds ${p.ear.shares.size} of 3 notes`);
      p.el.querySelector('.heard')!.replaceChildren(...[...p.ear.shares.keys()].sort().map((s) => h('i', { style: { '--c': COLORS[s] } })));
    });
    const best = phones.reduce((a, b) => (b.ear.shares.size > a.ear.shares.size ? b : a));
    const have = best.ear.shares.size > 1 ? [...best.ear.shares.keys()] : [];
    [...seats.children].forEach((s, i) => (s as HTMLElement).style.setProperty('--c', have[i] === undefined ? 'transparent' : COLORS[have[i]]));
    const here = phones.filter(present), singing = here.filter((p) => p.since !== null).length;
    all.textContent = finished ? 'Seal it again' : here.length && here.every((p) => p.since !== null) ? 'Hush' : 'Let them sing';
    all.toggleAttribute('disabled', !finished && here.length === 0);
    if (!opened) {
      status.textContent = here.length < 3
        ? `Only ${here.length} at the table. It takes 3, so this will stay shut however long they sing.`
        : singing === 0 ? 'Three people, three phones, one table. Dev couldn’t make it. Drag a bell away to send someone home.'
        : singing < 3 ? `${singing} singing. It needs 3.` : 'Every phone is picking the others’ melodies out of the chord.';
    }
    const winner = phones.find((p) => p.ear.memory);
    if (winner && !opened) {
      opened = true;
      el.classList.add('open');
      ringOut([...winner.ear.shares.keys()].sort().map((v) => BASE[v]));
      result.replaceChildren(h('article', { class: 'letter' }, h('h3', {}, winner.ear.inv.header.title), h('p', {}, winner.ear.memory!.text)));
    }
    const full = phones.find((p) => p.ear.encore);
    if (full && !finished) {
      finished = true;
      ringOut(BASE.slice(0, 4));
      result.append(h('article', { class: 'letter encore' }, h('h3', {}, 'Encore'), h('p', {}, full.ear.encore!)));
      phones.forEach((p) => toggle(p, false));
      refresh();
      return;
    }
    if (finished) status.textContent = 'Everyone made it.';
    else if (opened) {
      const missing = names.filter((_, v) => !best.ear.shares.has(v));
      const away = phones.filter((p) => !present(p)).map((p) => names[phones.indexOf(p)]);
      status.textContent = away.length ? `It’s open. But there’s an encore, and it needs all four. Drag ${list(away)} to the table.`
        : here.some((p) => p.since === null) ? 'Everyone’s here. Let them all sing for the encore.'
        : `Everyone’s here. Listening for ${list(missing)}.`;
    }
  }

  phones.forEach((p, v) => {
    p.ear.ear.onHop = (now) => { if (p === host()) sheet.add(now); };
    let from: { x: number; y: number; px: number; py: number } | null = null, moved = false;
    p.el.addEventListener('pointerdown', (e) => {
      from = { x: e.clientX, y: e.clientY, px: p.x, py: p.y };
      moved = false;
      p.el.setPointerCapture(e.pointerId);
    });
    p.el.addEventListener('pointermove', (e) => {
      if (!from) return;
      const w = stage.clientWidth;
      if (Math.hypot(e.clientX - from.x, e.clientY - from.y) > 6) moved = true;
      if (moved) place(p, from.px + (e.clientX - from.x) / w, from.py + (e.clientY - from.y) / w);
    });
    const drop = () => { from = null; };
    p.el.addEventListener('pointerup', drop);
    p.el.addEventListener('pointercancel', drop);
    p.el.addEventListener('click', () => { if (!moved && !finished) toggle(phones[v]); moved = false; });
    p.el.addEventListener('keydown', (e) => {
      const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
      if (!d) return;
      e.preventDefault();
      place(p, p.x + d[0] * 0.05, p.y + d[1] * 0.05);
    });
  });
  function place(p: Phone, x: number, y: number) {
    const was = present(p);
    p.x = Math.min(0.92, Math.max(0.08, x));
    p.y = Math.min(HEIGHT - 0.1, Math.max(0.09, y));
    if (was !== present(p)) {
      if (p.since !== null) toggle(p, false);
      // Once the memory is open, a latecomer joins the song that is already going.
      else if (opened && !finished && !was && phones.some((q) => q !== p && q.since !== null)) toggle(p, true);
    }
    refresh();
  }

  let last = performance.now();
  const timer = setInterval(() => {
    const t = performance.now();
    const n = Math.round(Math.min(0.25, (t - last) / 1000) * RATE);
    last = t;
    if (finished || !el.isConnected || !phones.some((p) => p.since !== null)) return;
    for (const me of phones) {
      const mix = new Float32Array(n);
      for (const p of phones) {
        if (p.since === null) continue;
        const d = Math.hypot(p.x - me.x, p.y - me.y) * METRES;
        const gain = p === me ? 1 : present(p) === present(me) && present(me) ? Math.min(1, 0.03 / Math.max(d, 0.03)) : 0;
        if (!gain) continue;
        const begin = clock - p.since - Math.round((d / 343) * RATE);
        for (let i = 0; i < n; i++) if (begin + i >= 0) mix[i] += gain * p.loop[(begin + i) % p.loop.length];
      }
      for (let i = 0; i < n; i++) mix[i] += noise * Math.sqrt(-2 * Math.log(1 - Math.random())) * Math.cos(2 * Math.PI * Math.random());
      me.ear.ear.push(mix);
    }
    clock += n;
  }, 50);

  refresh();
  return { el, stop: () => { clearInterval(timer); sheet.stop(); phones.forEach((p) => p.stop?.()); } };
}
