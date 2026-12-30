import qrcode from 'qrcode-generator';

export function qr(text: string): SVGSVGElement {
  const q = qrcode(0, 'L');
  q.addData(text);
  q.make();
  const n = q.getModuleCount();
  let d = '';
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (q.isDark(r, c)) d += `M${c + 4} ${r + 4}h1v1h-1z`;
  const t = document.createElement('template');
  t.innerHTML = `<svg viewBox="0 0 ${n + 8} ${n + 8}" role="img" aria-label="Code to scan" shape-rendering="crispEdges"><path fill="#fff" d="M0 0h${n + 8}v${n + 8}H0z"/><path d="${d}"/></svg>`;
  return t.content.firstElementChild as SVGSVGElement;
}
