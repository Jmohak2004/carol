import { markOf, unseal, unsealEncore, type Invite, type Memory } from './capsule.ts';
import { Ear } from './ear.ts';

/** One phone's view of a capsule: the shares it knows, and the ear that finds more. */
export class Listener {
  readonly shares = new Map<number, Uint8Array>();
  readonly ear: Ear;
  memory?: Memory;
  encore?: string;
  readonly inv: Invite;
  private readonly onChange: () => void;

  constructor(inv: Invite, rate: number, onChange: () => void) {
    this.inv = inv;
    this.onChange = onChange;
    const h = inv.header;
    this.shares.set(inv.voice, inv.share);
    this.ear = new Ear(rate, h.names.length, (v, s) => markOf(h.id, v, s) === h.marks[v], (v, s) => void this.add(v, s));
    this.ear.found.add(inv.voice);
  }

  private async add(voice: number, share: Uint8Array) {
    this.shares.set(voice, share);
    if (!this.memory && this.shares.size >= this.inv.header.k) this.memory = await unseal(this.inv, new Map(this.shares));
    if (this.inv.header.encore && !this.encore && this.shares.size === this.inv.header.names.length) this.encore = await unsealEncore(this.inv, new Map(this.shares));
    this.onChange();
  }
}
