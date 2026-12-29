// The festival cards are built once a day. In the visitor's browser the day counts follow their own
// today, and each logo shows once it has loaded: until then, or if its site refuses, the initials do.
import { daysBetween, daysLeft, localToday, urgency } from './rules';

export function freshen(root: ParentNode) {
  const today = localToday();
  for (const li of root.querySelectorAll<HTMLElement>('[data-closes]')) {
    const n = daysBetween(today, li.dataset.closes!), left = li.querySelector('.left');
    li.className = urgency(n);
    if (left) left.textContent = n < 0 ? '' : daysLeft(n);
  }
  for (const img of root.querySelectorAll<HTMLImageElement>('.logo img.wait')) {
    const shown = () => { if (img.naturalWidth > 1) { smooth(img); img.classList.remove('wait'); } };
    if (img.complete) shown(); else img.addEventListener('load', shown);
  }
}

/** Some festivals' only icon is 16 to 64 pixels wide, and turns to blocks at a card's size. This softens the
 *  blocks away, then sharpens what is left, as it is drawn. The picture itself is never read, copied or kept
 *  (ADR 0007), nor could it be: it is another site's. */
function smooth(img: HTMLImageElement) {
  const n = Math.max(img.naturalWidth, img.naturalHeight), box = img.clientWidth;
  if (n > 64 || !box || /\.svg($|\?)/.test(img.src)) return;
  const id = `smooth-${n}`, px = box / n; // one of its pixels, as drawn
  if (!document.getElementById(id)) document.body.insertAdjacentHTML('beforeend', `<svg class="hide" aria-hidden="true">
    <filter id="${id}" x="0" y="0" width="1" height="1" color-interpolation-filters="sRGB">
      <feGaussianBlur in="SourceGraphic" stdDeviation="${px * 0.5}" result="soft" /><feGaussianBlur in="SourceGraphic" stdDeviation="${px * 1.1}" result="softer" />
      <feComposite in="soft" in2="softer" operator="arithmetic" k2="2.5" k3="-1.5" />
    </filter></svg>`);
  img.style.filter = `url(#${id})`;
  img.style.scale = String(1 + 1.2 / n); // its outermost edge fades, so that falls outside the tile
}
