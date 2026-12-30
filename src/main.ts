import '@fontsource/bagel-fat-one/latin-400.css';
import '@fontsource-variable/figtree/index.css';
import './style.css';
import { fromText, pack, seal, toText, unpack, type Invite, type Memory } from './core/capsule.ts';
import { Listener } from './core/listener.ts';
import { BASE, NOTES, VOICES } from './core/song.ts';
import { audio, oneRoleOnly, ringOut, startListening, startSinging } from './audio.ts';
import { COLORS, bell, h, list } from './ui/dom.ts';
import { qr } from './ui/qr.ts';
import { Sheet } from './ui/sheet.ts';
import { table } from './ui/table.ts';

const app = document.getElementById('app')!;
const LINK_LIMIT = 6000; // characters; longer capsules travel as a file
const SHELF = 'carol.shelf';
let cleanup = () => {};

// ---- shelf: bells kept on this phone ----------------------------------------
const shelf = (): string[] => {
  try { const x = JSON.parse(localStorage.getItem(SHELF) ?? '[]'); return Array.isArray(x) ? x.filter((s) => typeof s === 'string') : []; } catch { return []; }
};
function keep(text: string): boolean {
  try { localStorage.setItem(SHELF, JSON.stringify([text, ...shelf().filter((x) => x !== text)])); return true; } catch { return false; }
}
function drop(text: string) {
  try { localStorage.setItem(SHELF, JSON.stringify(shelf().filter((x) => x !== text))); } catch { /* storage blocked */ }
}

function show(...kids: (Node | string)[]) {
  app.replaceChildren(h('header', { class: 'top' }, h('a', { href: '#', class: 'logo' }, 'Carol')), h('main', {}, ...kids));
  scrollTo(0, 0);
}

// ---- home -------------------------------------------------------------------
async function home() {
  let demo = await table();
  cleanup = () => demo.stop();
  const holder = h('div', {}, demo.el);
  holder.addEventListener('again', async () => {
    demo.stop();
    demo = await table();
    holder.replaceChildren(demo.el);
  });
  const file = h('input', { type: 'file', class: 'hide', id: 'file', onchange: () => file.files?.[0] && openFile(file.files[0]) });
  const mine = shelf().flatMap((t) => { try { return [{ t, inv: unpack(fromText(t)) }]; } catch { return []; } });
  show(
    h('section', { class: 'hero' },
      h('h1', {}, 'A memory that only opens when you’re all in the room.'),
      h('p', { class: 'lede' }, 'Seal a note or a photo tonight. Everyone gets one bell. Next year, put your phones on the same table and let them sing: together they are the key.'),
      h('div', { class: 'row' }, h('a', { class: 'btn main', href: '#new' }, 'Seal a memory'), h('label', { class: 'btn', for: 'file' }, 'Open a .carol file'), file)),
    mine.length ? h('section', { class: 'shelf' }, h('h2', {}, 'Bells on this phone'), h('ul', {}, ...mine.map(({ t, inv }) => {
      const li = h('li', {}, h('button', { type: 'button', class: 'hold', onclick: () => void openInvite(inv) }, bell(inv.voice), h('span', {}, h('strong', {}, inv.header.title), h('small', {}, list(inv.header.names)))),
        h('button', { type: 'button', class: 'quiet', onclick: () => {
          if (li.dataset.sure) { drop(t); li.remove(); return; }
          li.dataset.sure = '1';
          (li.lastElementChild as HTMLElement).textContent = 'Tap again to remove for good';
        } }, 'Remove'));
      return li;
    }))) : '',
    holder,
    h('section', { class: 'how' },
      h('div', {}, h('h2', {}, 'The key is the chord'), h('p', {}, 'The memory is encrypted on your phone. Its key is split so that each person holds a piece worth nothing alone, and each piece is written as a 48-note melody in its own range. When the phones sing at once, each one picks the others out of the air and rebuilds the key.')),
      h('div', {}, h('h2', {}, 'Nobody in the middle'), h('p', {}, 'There is no account and no server holding your memory. The sealed capsule travels inside the invites you send, so whichever chat app carries them can see the invites. If you send them all through one, that app has every piece.')),
      h('div', {}, h('h2', {}, 'A reason to turn up'), h('p', {}, 'Choose how many bells are enough, so one missed flight doesn’t spoil it. Then add an encore: a second message that stays locked until every one of you is there.'))),
  );
}

async function openFile(f: File) {
  try { await openInvite(unpack(new Uint8Array(await f.arrayBuffer()))); } catch (e) { problem(e); }
}
function problem(e: unknown) {
  cleanup();
  cleanup = () => {};
  show(h('section', { class: 'hero' }, h('h1', {}, 'That didn’t open'), h('p', { class: 'lede' }, (e as Error).message), h('a', { class: 'btn main', href: '#', onclick: () => { if (!location.hash) void route(); } }, 'Back to the start')));
}

// ---- seal -------------------------------------------------------------------
async function shrink(f: File): Promise<string> {
  let img: ImageBitmap;
  try { img = await createImageBitmap(f); } catch { throw new Error('That photo could not be read. Try a JPEG or PNG.'); }
  const s = Math.min(1, 1600 / Math.max(img.width, img.height));
  const c = h('canvas', { width: Math.round(img.width * s), height: Math.round(img.height * s) });
  const g = c.getContext('2d')!;
  g.fillStyle = '#fff';
  g.fillRect(0, 0, c.width, c.height);
  g.drawImage(img, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', 0.82);
}

function compose() {
  let photo: string | undefined;
  let k = 0; // 0 means everyone
  const title = h('input', { id: 'title', maxlength: 60, required: true, placeholder: 'New Year on the terrace' });
  const text = h('textarea', { id: 'text', rows: 6, maxlength: 4000, placeholder: 'What should they hear, next time you’re all together?' });
  const last = h('textarea', { id: 'encore', rows: 3, maxlength: 2000, placeholder: 'Something worth everyone turning up for' });
  const lastBox = h('div', { class: 'last' }, h('label', { for: 'encore' }, 'An encore', h('small', {}, 'Optional. Stays locked until every single one of you is there.')), last);
  const people = h('ol', { class: 'people' });
  const add = h('button', { type: 'button', class: 'quiet', onclick: () => { person().focus(); } }, 'Add a person');
  const need = h('output', {});
  const error = h('p', { class: 'error', role: 'alert' });
  const preview = h('div', { class: 'preview' });
  const pick = h('input', { type: 'file', accept: 'image/*', class: 'hide', id: 'photo', onchange: async () => {
    const f = pick.files?.[0];
    if (!f) return;
    try {
      photo = await shrink(f);
      error.textContent = '';
      preview.replaceChildren(h('img', { src: photo, alt: 'Chosen photo' }), h('button', { type: 'button', class: 'quiet', onclick: () => { photo = undefined; pick.value = ''; preview.replaceChildren(); } }, 'Take it out'));
    } catch (e) { error.textContent = (e as Error).message; }
  } });
  const count = () => people.children.length;
  function person() {
    const input = h('input', { maxlength: 24, 'aria-label': 'Name', placeholder: count() ? 'Name' : 'Your name' });
    const li = h('li', {}, h('span', { class: 'spot' }), input, h('button', { type: 'button', class: 'quiet', 'aria-label': 'Remove this person', onclick: () => { li.remove(); sync(); } }, 'Remove'));
    people.append(li);
    sync();
    return input;
  }
  function sync() {
    [...people.children].forEach((li, v) => {
      li.querySelector('.spot')!.replaceChildren(bell(v));
      (li.lastElementChild as HTMLElement).hidden = count() <= 2;
    });
    add.hidden = count() >= VOICES;
    if (k >= count()) k = 0;
    const n = k || count();
    need.textContent = n === count() ? `All ${n} of you` : `Any ${n} of ${count()}`;
    lastBox.hidden = n === count();
    less.disabled = n <= 2;
    more.disabled = n >= count();
  }
  const bump = (d: number) => { k = (k || count()) + d; sync(); };
  const less = h('button', { type: 'button', class: 'step', 'aria-label': 'Fewer', onclick: () => bump(-1) }, '−');
  const more = h('button', { type: 'button', class: 'step', 'aria-label': 'More', onclick: () => bump(1) }, '+');
  person(); person(); person();

  const form = h('form', { class: 'compose', novalidate: true, oninput: () => { error.textContent = ''; }, onsubmit: async (e: Event) => {
    e.preventDefault();
    const names = [...people.querySelectorAll('input')].map((i) => i.value.trim());
    const fail = (m: string, el: HTMLElement) => { error.textContent = m; el.focus(); };
    if (!title.value.trim()) return fail('Give it a title, so people know which bell this is.', title);
    if (!text.value.trim() && !photo) return fail('Add a note or a photo to seal.', text);
    const blank = names.findIndex((x) => !x);
    if (blank >= 0) return fail('Every bell needs a name. Remove the spare ones.', people.querySelectorAll('input')[blank]);
    const memory: Memory = { text: text.value.trim(), ...(photo && { photo }) };
    handOut(await seal(memory, title.value.trim(), names, k || names.length, k && k < names.length ? last.value.trim() : ''));
  } },
  h('h1', {}, 'Seal a memory'),
  h('label', { for: 'title' }, 'Title', h('small', {}, 'Not secret. Shown on every bell.')), title,
  h('label', { for: 'text' }, 'The memory'), text,
  h('div', { class: 'row' }, h('label', { class: 'btn', for: 'photo' }, 'Add a photo'), pick), preview,
  h('h2', {}, 'Who gets a bell?'), people, add,
  h('h2', {}, 'How many must be there?'), h('div', { class: 'row need' }, less, need, more), lastBox,
  error, h('button', { class: 'btn main', type: 'submit' }, 'Seal it'));
  show(form);
}

// ---- hand out ---------------------------------------------------------------
function handOut(invites: Invite[]) {
  const { header } = invites[0];
  const everyone = header.k === header.names.length;
  show(h('section', { class: 'hand' },
    h('h1', {}, 'Sealed. Now hand out the bells.'),
    h('p', { class: 'lede' }, `Send each person only their own. ${everyone ? 'If anyone loses theirs, this can never be opened.' : `Any ${header.k} will open it.`} Leave this page and the bells you haven’t sent are gone.`),
    h('ul', { class: 'bells' }, ...invites.map((inv, v) => {
      const name = header.names[v];
      const bytes = pack(inv);
      const text = toText(bytes);
      const link = `${location.origin}${location.pathname}#c=${text}`;
      const asFile = link.length > LINK_LIMIT;
      const fileName = `${name} - ${header.title}.carol`.replace(/[\\/:*?"<>|]/g, '');
      const file = new File([bytes], fileName, { type: 'application/octet-stream' });
      const said = h('small', { 'aria-live': 'polite' }, asFile ? 'Goes as a file, because it’s too big for a link' : 'Goes as a link');
      const li = h('li', { style: { '--c': COLORS[v] } }, bell(v), h('div', { class: 'grow' }, h('strong', {}, name), said));
      const done = (m: string) => { said.textContent = m; li.classList.add('done'); };
      const share = async () => {
        const msg = `${name}, this is your bell for “${header.title}”. Keep it safe. It only opens when we’re together.`;
        const data: ShareData = asFile ? { files: [file], text: msg } : { url: link, text: msg };
        if (navigator.canShare?.(data)) {
          try { await navigator.share(data); return done('Shared'); } catch (e) { if ((e as Error).name === 'AbortError') return; }
        }
        if (asFile) {
          const url = URL.createObjectURL(file);
          h('a', { href: url, download: fileName }).click();
          setTimeout(() => URL.revokeObjectURL(url), 10000);
          return done('Downloaded. Send them this file.');
        }
        try { await navigator.clipboard.writeText(link); done('Link copied. Paste it to them.'); } catch { said.replaceChildren('Copy this link: ', h('input', { readonly: true, value: link })); }
      };
      const code = link.length < 1800 ? qr(link) : null;
      const box = h('div', { class: 'qr', hidden: true });
      li.append(h('div', { class: 'row' },
        h('button', { type: 'button', class: 'btn', onclick: share }, 'Send'),
        code && h('button', { type: 'button', class: 'btn', onclick: () => { box.hidden = !box.hidden; if (!box.firstChild) box.append(code); } }, 'Show code'),
        h('button', { type: 'button', class: 'btn', onclick: () => done(keep(text) ? 'Kept on this phone' : 'This browser won’t store it. Use Send instead.') }, 'Keep here')), box);
      return li;
    }))));
}

// ---- a bell -----------------------------------------------------------------
async function openInvite(inv: Invite) {
  cleanup();
  const { header } = inv;
  const text = toText(pack(inv));
  const sheet = new Sheet(header.names.length);
  const me = header.names[inv.voice];
  let stopSing: (() => void) | undefined, stopHear: (() => void) | undefined;
  let listener: Listener | undefined, asked = false, opened = false, finished = false;
  let lock: { release(): Promise<void> } | undefined;

  const ring = h('ul', { class: 'choir' }, ...header.names.map((n, v) => h('li', { style: { '--c': COLORS[v] } }, bell(v), h('span', {}, n), h('meter', { min: 0, max: 1, value: 0, 'aria-label': `${n}’s melody heard` }))));
  const status = h('p', { class: 'status', 'aria-live': 'polite' });
  const sing = h('button', { type: 'button', class: 'btn main', onclick: () => setSing(!stopSing) });
  const hear = h('button', { type: 'button', class: 'btn main', onclick: () => void setHear(!stopHear) });
  const result = h('div', { class: 'result' });
  const kept = shelf().includes(text);
  const save = h('button', { type: 'button', class: 'quiet', onclick: () => { save.textContent = keep(text) ? 'Kept on this phone' : 'This browser won’t store it'; } }, kept ? 'Kept on this phone' : 'Keep this bell on this phone');

  function setSing(on: boolean) {
    if (on && oneRoleOnly) void setHear(false);
    stopSing?.();
    stopSing = on ? startSinging(inv.voice, inv.share) : undefined;
    refresh();
  }
  async function setHear(on: boolean) {
    if (asked) return;
    stopHear?.();
    stopHear = undefined;
    if (on) {
      if (oneRoleOnly) setSing(false);
      asked = true;
      try {
        listener ??= make(audio().sampleRate);
        const stop = await startListening((s) => listener!.ear.push(s));
        if (gone) stop(); else stopHear = stop;
      } catch (e) {
        asked = false;
        refresh();
        status.textContent = (e as Error).message;
        return;
      }
      asked = false;
    }
    refresh();
  }
  function make(rate: number) {
    const l = new Listener(inv, rate, refresh);
    let n = 0;
    l.ear.onHop = (now) => { sheet.add(now); if (++n % 12 === 0) meters(); };
    return l;
  }
  function meters() {
    [...ring.children].forEach((li, v) => {
      const got = listener?.shares.has(v) ?? v === inv.voice;
      li.classList.toggle('got', got);
      li.querySelector('meter')!.value = got ? 1 : Math.max(0, (listener!.ear.clarity[v] - 0.3) / 0.7) * 0.95;
    });
  }
  function refresh() {
    if (gone) return;
    sing.textContent = stopSing ? 'Stop singing' : 'Sing';
    hear.textContent = stopHear ? 'Stop listening' : 'Listen';
    sing.setAttribute('aria-pressed', String(!!stopSing));
    hear.setAttribute('aria-pressed', String(!!stopHear));
    ring.children[inv.voice].classList.toggle('singing', !!stopSing);
    if (listener) meters(); else ring.children[inv.voice].classList.add('got');
    const have = listener?.shares.size ?? 1, left = header.k - have;
    if (listener?.memory && !opened) {
      opened = true;
      ringOut([...listener.shares.keys()].sort().map((v) => BASE[v]));
      const m = listener.memory;
      result.replaceChildren(h('article', { class: 'letter' }, h('h3', {}, header.title),
        typeof m.photo === 'string' && m.photo.startsWith('data:image/jpeg;base64,') && h('img', { src: m.photo, alt: '' }), h('p', {}, m.text)));
      document.body.classList.add('open');
    }
    if (listener?.encore && !finished) {
      finished = true;
      ringOut(BASE.slice(0, header.names.length));
      result.append(h('article', { class: 'letter encore' }, h('h3', {}, 'Encore'), h('p', {}, listener.encore)));
    }
    const missing = header.names.filter((_, v) => !listener?.shares.has(v));
    status.textContent = opened && header.encore && !finished
      ? `It’s open. But there’s an encore, and it needs everyone. Still missing ${list(missing)}.`
      : opened
      ? `Open, with ${list([...listener!.shares.keys()].sort().map((v) => header.names[v]))}. ${stopSing ? 'Keep singing until everyone else’s opens too.' : 'It will be sealed again when you leave this page.'}`
      : stopHear ? `Listening. ${left} more ${left === 1 ? 'bell' : 'bells'} to go.`
      : stopSing ? (oneRoleOnly ? 'Singing. Someone else’s phone needs to listen.' : 'Singing. Tap Listen to hear the others too.')
      : oneRoleOnly ? 'When you’re together, one phone taps Listen and the rest tap Sing. An iPhone does one at a time.'
      : 'When you’re together, everyone turns the volume up and taps both.';
    const busy = !!(stopSing || stopHear);
    if (busy && !lock) navigator.wakeLock?.request('screen').then((l) => { if (gone) void l.release(); else lock = l; }, () => {});
    if (!busy) { void lock?.release(); lock = undefined; }
  }
  let gone = false;
  cleanup = () => { gone = true; stopSing?.(); stopHear?.(); sheet.stop(); void lock?.release(); document.body.classList.remove('open'); };
  show(h('section', { class: 'mine' },
    h('h1', {}, header.title),
    h('p', { class: 'lede' }, `${me}, you hold the ${NOTES[inv.voice]} bell. ${header.k === header.names.length ? `It takes all ${header.k} of you to open this.` : `Any ${header.k} of the ${header.names.length} of you can open this.`}`),
    ring, h('div', { class: 'row' }, sing, hear), status, result, sheet.el, save,
    h('p', { class: 'fine' }, 'Keep the original message too. Some browsers clear saved bells after a while.')));
  refresh();
}

// ---- routes -----------------------------------------------------------------
async function route() {
  cleanup();
  cleanup = () => {};
  const at = location.hash;
  try {
    if (at.startsWith('#c=')) await openInvite(unpack(fromText(at.slice(3))));
    else if (at === '#new') compose();
    else await home();
  } catch (e) { problem(e); }
}
addEventListener('hashchange', () => void route());
addEventListener('dragover', (e) => e.preventDefault());
addEventListener('drop', (e) => { e.preventDefault(); const f = e.dataTransfer?.files[0]; if (f?.name.endsWith('.carol')) void openFile(f); });
void route();
