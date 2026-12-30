import { sing } from './core/song.ts';

let ctx: AudioContext | undefined;
export function audio(): AudioContext {
  ctx ??= new AudioContext();
  if (ctx.state !== 'running') void ctx.resume();
  return ctx;
}

type SessionType = 'auto' | 'playback' | 'play-and-record';
function session(type: SessionType) {
  // Safari only. 'playback' keeps the loudspeaker on and ignores the mute switch.
  const s = (navigator as unknown as { audioSession?: { type: SessionType } }).audioSession;
  if (s) s.type = type;
}

/** iPhones send sound to the quiet earpiece while the microphone is open, so roles are split there. */
export const oneRoleOnly = /iP(hone|ad|od)/.test(navigator.userAgent)
  || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

export function startSinging(voice: number, share: Uint8Array, volume = 0.8): () => void {
  const c = audio();
  if (oneRoleOnly) session('playback');
  const loop = sing(voice, share, c.sampleRate);
  const buffer = c.createBuffer(1, loop.length, c.sampleRate);
  buffer.copyToChannel(loop, 0);
  const src = c.createBufferSource();
  src.buffer = buffer;
  src.loop = true;
  const gain = c.createGain();
  gain.gain.value = volume;
  src.connect(gain).connect(c.destination);
  src.start();
  return () => {
    gain.gain.setTargetAtTime(0, c.currentTime, 0.03);
    src.stop(c.currentTime + 0.2);
  };
}

const TAP = `registerProcessor('tap', class extends AudioWorkletProcessor {
  constructor() { super(); this.b = new Float32Array(2048); this.n = 0; }
  process(inputs) {
    const x = inputs[0][0];
    if (x) for (let i = 0; i < x.length; i++) {
      this.b[this.n++] = x[i];
      if (this.n === this.b.length) { this.port.postMessage(this.b.slice()); this.n = 0; }
    }
    return true;
  }
});`;
let tapReady: Promise<void> | undefined;

export async function startListening(onSamples: (s: Float32Array) => void): Promise<() => void> {
  if (!navigator.mediaDevices?.getUserMedia) throw new Error('The microphone only works on a secure (https) page.');
  const c = audio();
  if (oneRoleOnly) session('play-and-record');
  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
    });
  } catch (e) {
    const name = (e as DOMException).name;
    throw new Error(name === 'NotAllowedError'
      ? 'Carol needs the microphone to hear the others. Allow it in your browser settings, then tap Listen again.'
      : 'No microphone found. This phone can still sing while another one listens.');
  }
  tapReady ??= c.audioWorklet.addModule(URL.createObjectURL(new Blob([TAP], { type: 'text/javascript' })));
  await tapReady;
  const src = c.createMediaStreamSource(stream);
  const node = new AudioWorkletNode(c, 'tap', { numberOfOutputs: 0 });
  node.port.onmessage = (e) => onSamples(e.data);
  src.connect(node);
  return () => {
    node.port.onmessage = null;
    src.disconnect();
    stream.getTracks().forEach((t) => t.stop());
    if (oneRoleOnly) session('auto');
  };
}

/** The chord that plays when a capsule opens. */
export function ringOut(notes: number[]) {
  const c = audio();
  notes.forEach((f, i) => {
    const t = c.currentTime + 0.05 + i * 0.13;
    for (const [mult, amp, tail] of [[0.5, 0.12, 3], [1, 0.05, 1.8], [1.5, 0.02, 0.9]]) {
      const o = c.createOscillator(), g = c.createGain();
      o.frequency.value = f * mult;
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(amp, t + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, t + tail);
      o.connect(g).connect(c.destination);
      o.start(t);
      o.stop(t + tail);
    }
  });
}
