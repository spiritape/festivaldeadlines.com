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
    const shown = () => img.classList.toggle('wait', img.naturalWidth < 2);
    if (img.complete) shown(); else img.addEventListener('load', shown);
  }
}
