import { COLORS, h } from './dom.ts';

/** The song sheet: every pitch the decoder hears, drawn as it hears it. */
export class Sheet {
  readonly el: HTMLCanvasElement;
  private readonly voices: number;
  private readonly cols: Float32Array[] = [];
  private dirty = true;
  private readonly max = 380; // hops, about one whole song

  constructor(voices: number) {
    this.voices = voices;
    this.el = h('canvas', { class: 'sheet', role: 'img', 'aria-label': 'Live picture of the notes being heard, one coloured row per person' });
    const tick = () => {
      if (this.el.isConnected || this.cols.length === 0) this.draw();
      if (!this.gone) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }
  private gone = false;
  stop() { this.gone = true; }

  add(now: Float32Array) {
    this.cols.push(now.slice());
    if (this.cols.length > this.max) this.cols.shift();
    this.dirty = true;
  }

  private draw() {
    const { clientWidth: w, clientHeight: ht } = this.el;
    const dpr = Math.min(2, devicePixelRatio || 1);
    if (this.el.width !== Math.round(w * dpr) || this.el.height !== Math.round(ht * dpr)) {
      this.el.width = Math.round(w * dpr);
      this.el.height = Math.round(ht * dpr);
      this.dirty = true;
    }
    if (!this.dirty || !w) return;
    this.dirty = false;
    const g = this.el.getContext('2d')!;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, w, ht);
    const band = ht / this.voices, row = (band - 6) / 4, cw = w / this.max;
    for (let v = 0; v < this.voices; v++) {
      const top = ht - (v + 1) * band + 3;
      g.fillStyle = 'rgba(243,246,238,.07)';
      g.fillRect(0, top, w, band - 6);
      g.fillStyle = COLORS[v];
      this.cols.forEach((c, i) => {
        for (let t = 0; t < 4; t++) {
          const a = (c[v * 4 + t] - 0.3) / 0.6;
          if (a <= 0) continue;
          g.globalAlpha = Math.min(1, a);
          g.fillRect(w - (this.cols.length - i) * cw, top + (3 - t) * row, cw + 0.6, row);
        }
      });
      g.globalAlpha = 1;
    }
  }
}
