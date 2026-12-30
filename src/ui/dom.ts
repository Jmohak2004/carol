type Kid = Node | string | false | undefined | null;
type Props = Record<string, unknown>;

/** Build an element. Strings always become text nodes, so names and titles cannot inject markup. */
export function h<K extends keyof HTMLElementTagNameMap>(tag: K, props: Props = {}, ...kids: Kid[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v as EventListener);
    else if (k === 'style') for (const [p, x] of Object.entries(v as object)) el.style.setProperty(p, String(x));
    else el.setAttribute(k, v === true ? '' : String(v));
  }
  for (const c of kids) if (c || c === '') el.append(c);
  return el;
}

export const COLORS = ['#ef4444', '#f58a1f', '#ffc933', '#35c9b4', '#a98bf0', '#f586b5'];

export function bell(voice: number): SVGSVGElement {
  const t = document.createElement('template');
  t.innerHTML = `<svg class="bell" viewBox="0 0 100 130" aria-hidden="true"><path class="handle" d="M50 4c-11 0-17 8-17 18v14h12V24c0-5 2-8 5-8s5 3 5 8v12h12V22C67 12 61 4 50 4z"/><circle class="clapper" cx="50" cy="114" r="11"/><path fill="${COLORS[voice]}" d="M50 34c-20 0-28 14-30 34-1 14-5 22-12 30-3 4-1 10 4 10h76c5 0 7-6 4-10-7-8-11-16-12-30-2-20-10-34-30-34z"/><text x="50" y="86" text-anchor="middle">${'CDEGAB'[voice]}</text></svg>`;
  return t.content.firstElementChild as SVGSVGElement;
}

export const list = (names: string[]) => new Intl.ListFormat('en', { type: 'conjunction' }).format(names);
