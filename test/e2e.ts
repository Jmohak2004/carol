// Drives the built app in Chrome. The "microphone" is a WAV of the other phones singing,
// so the browser's real capture path, worklet, decoder and WebCrypto are all exercised.
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { chromium, type Page } from 'playwright';
import { pack, seal, toText } from '../src/core/capsule.ts';
import { sing } from '../src/core/song.ts';

const PORT = 4391, URL_ = `http://localhost:${PORT}/`;
mkdirSync('.e2e', { recursive: true });
const server = spawn('node_modules/.bin/vite', ['preview', '--port', String(PORT), '--strictPort'], { stdio: 'ignore' });
let failed = false;
const ok = (name: string, pass: boolean, extra = '') => { console.log(`${pass ? 'PASS' : 'FAIL'}  ${name} ${extra}`); if (!pass) failed = true; };

function wav(path: string, x: Float32Array, rate: number) {
  const b = Buffer.alloc(44 + x.length * 2);
  b.write('RIFF', 0); b.writeUInt32LE(36 + x.length * 2, 4); b.write('WAVEfmt ', 8);
  b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(rate, 24);
  b.writeUInt32LE(rate * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(x.length * 2, 40);
  x.forEach((v, i) => b.writeInt16LE(Math.round(Math.max(-1, Math.min(1, v)) * 32767), 44 + i * 2));
  writeFileSync(path, b);
}
function watch(page: Page, name: string) {
  page.on('pageerror', (e) => ok(`${name}: no page errors`, false, e.message));
  page.on('console', (m) => { if (m.type() === 'error') ok(`${name}: no console errors`, false, m.text()); });
}

async function realMic(label: string, singers: number[], expectOpen: boolean) {
  const inv = await seal({ text: 'We made it.' }, 'Terrace', ['Nani', 'Asha', 'Kabir', 'Dev'], 3, 'Goa!');
  const rate = 48000, loops = singers.map((v) => sing(v, inv[v].share, rate));
  const mix = new Float32Array(loops[0].length * 4);
  loops.forEach((l, j) => { for (let i = 0; i < mix.length; i++) mix[i] += 0.08 * l[(i + (j + 1) * 70001) % l.length]; });
  for (let i = 0; i < mix.length; i++) mix[i] += 0.02 * (Math.random() * 2 - 1);
  const path = `.e2e/${label}.wav`;
  wav(path, mix, rate);
  const browser = await chromium.launch({ channel: 'chrome', args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-audio-capture=${process.cwd()}/${path}`, '--mute-audio'] });
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  watch(page, label);
  await page.goto(`${URL_}#c=${toText(pack(inv[0]))}`);
  await page.getByRole('button', { name: 'Sing', exact: true }).click();
  await page.getByRole('button', { name: 'Listen', exact: true }).click();
  const t = Date.now();
  const opened = await page.locator('.letter').first().waitFor({ timeout: expectOpen ? 30000 : 20000 }).then(() => true, () => false);
  ok(`${label}: mic hears ${singers.length}, ${expectOpen ? 'opens' : 'stays shut'}`, opened === expectOpen, opened ? `(${((Date.now() - t) / 1000).toFixed(1)} s)` : await page.locator('.status').innerText());
  if (opened) ok(`${label}: right memory`, (await page.locator('.letter p').first().innerText()) === 'We made it.');
  if (expectOpen) {
    const all = singers.length === 3;
    const got = await page.locator('.encore').waitFor({ timeout: all ? 15000 : 10000 }).then(() => true, () => false);
    ok(`${label}: encore ${all ? 'opens' : 'stays shut'}`, got === all, all ? '' : await page.locator('.status').innerText());
  }
  await page.screenshot({ path: `.e2e/${label}.png`, fullPage: true });
  await browser.close();
}

async function demo(width: number, height: number) {
  const name = `demo-${width}`;
  const browser = await chromium.launch({ channel: 'chrome', args: ['--mute-audio'] });
  const page = await browser.newPage({ viewport: { width, height } });
  watch(page, name);
  await page.goto(URL_);
  await page.getByRole('button', { name: 'Let them sing' }).waitFor();
  await page.screenshot({ path: `.e2e/${name}-home.png`, fullPage: true });
  ok(`${name}: no sideways scroll`, await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  // Send Kabir home: two at the table must not open it.
  const kabir = page.getByRole('button', { name: /^Kabir/ });
  for (let i = 0; i < 6; i++) await kabir.press('ArrowDown');
  await page.getByRole('button', { name: 'Let them sing' }).click();
  await page.waitForTimeout(12000);
  ok(`${name}: two stay shut`, await page.locator('.letter').count() === 0, await page.locator('.status').innerText());
  for (let i = 0; i < 6; i++) await kabir.press('ArrowUp');
  await kabir.click();
  await page.waitForTimeout(3500);
  await page.screenshot({ path: `.e2e/${name}-singing.png`, fullPage: true });
  ok(`${name}: opens when the third returns`, await page.locator('.letter').waitFor({ timeout: 30000 }).then(() => true, () => false));
  await page.screenshot({ path: `.e2e/${name}-open.png`, fullPage: true });
  await page.waitForTimeout(9000);
  ok(`${name}: three don't get the encore`, await page.locator('.encore').count() === 0, await page.locator('.status').innerText());
  const dev = page.getByRole('button', { name: /^Dev/ });
  for (let i = 0; i < 6; i++) await dev.press('ArrowUp');
  await dev.press('ArrowLeft');
  ok(`${name}: the fourth brings the encore`, await page.locator('.encore').waitFor({ timeout: 30000 }).then(() => true, () => false));
  await page.screenshot({ path: `.e2e/${name}-encore.png`, fullPage: true });
  await page.getByRole('button', { name: 'Seal it again' }).click();
  await page.getByRole('button', { name: 'Let them sing' }).waitFor();
  ok(`${name}: seals again`, await page.locator('.letter').count() === 0);
  await browser.close();
}

async function sealing() {
  const browser = await chromium.launch({ channel: 'chrome', args: ['--mute-audio'] });
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, acceptDownloads: true });
  const page = await ctx.newPage();
  watch(page, 'seal');
  await page.goto(`${URL_}#new`);
  await page.getByRole('button', { name: 'Seal it' }).click();
  ok('seal: asks for a title', (await page.getByRole('alert').innerText()).includes('title'));
  const fill = async () => {
    await page.getByLabel('Title').fill('<b>Terrace</b>');
    await page.getByLabel('The memory').fill('Same time next year');
    for (const [i, n] of ['Me', 'Asha', 'Kabir'].entries()) await page.getByLabel('Name', { exact: true }).nth(i).fill(n);
  };
  await fill();
  await page.getByRole('button', { name: 'Fewer' }).click();
  await page.getByLabel('An encore').fill('Goa!');
  await page.screenshot({ path: '.e2e/seal-form.png', fullPage: true });
  await page.getByRole('button', { name: 'Seal it' }).click();
  await page.getByRole('button', { name: 'Show code' }).first().click();
  await page.getByRole('button', { name: 'Keep here' }).first().click();
  await page.screenshot({ path: '.e2e/seal-hand.png', fullPage: true });
  await page.goto(URL_);
  await page.locator('.hold').click();
  ok('seal: kept bell reopens, title is plain text', (await page.locator('h1').innerText()) === '<b>Terrace</b>');
  // With a photo it becomes a file, and the file opens.
  await page.goto(`${URL_}#new`);
  await fill();
  const png = await page.screenshot();
  await page.locator('#photo').setInputFiles({ name: 'a.png', mimeType: 'image/png', buffer: png });
  await page.locator('.preview img').waitFor();
  await page.getByRole('button', { name: 'Seal it' }).click();
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Send' }).nth(1).click()]);
  await dl.saveAs('.e2e/asha.carol');
  await page.goto(URL_);
  await page.locator('#file').setInputFiles('.e2e/asha.carol');
  ok('seal: photo capsule opens from file', await page.getByText('Asha, you hold the D bell').waitFor({ timeout: 5000 }).then(() => true, () => false));
  await page.goto(`${URL_}#c=AQIDBA`);
  ok('seal: broken link explained', await page.getByText('not a complete Carol invite').waitFor({ timeout: 5000 }).then(() => true, () => false));
  await browser.close();
}

try {
  for (let i = 0; i < 50; i++) { if (await fetch(URL_).then((r) => r.ok, () => false)) break; await new Promise((r) => setTimeout(r, 200)); }
  const runs = await Promise.allSettled([realMic('mic-three', [1, 2], true), realMic('mic-two', [1], false), realMic('mic-four', [1, 2, 3], true), demo(1280, 900), demo(390, 844), sealing()]);
  for (const r of runs) if (r.status === 'rejected') ok('run finished', false, String(r.reason));
} finally { server.kill(); }
process.exit(failed ? 1 : 0);
