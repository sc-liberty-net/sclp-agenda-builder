// Reordering agenda cards by their ⠿ handle. While you drag, the card follows the pointer
// and the other cards slide aside to open a gap where it will land; the numbers follow.
// Nothing in the page is rearranged until you let go: then the card settles into the gap,
// and the agenda is saved and redrawn once, in its new order.
// A mouse grabs at once. A finger must rest on the handle a moment first, so a stray
// touch never grabs a card.

const SETTLE_MS = 180;
const reducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

export function startDrag(e, from, commit) {
  if (e.button > 0) return;
  // The same handle works for an agenda card and for a bullet point inside one.
  const grip = e.currentTarget, li = grip.closest('li'), list = li.parentElement;
  const cards = [...list.children];
  const startY = e.clientY, startScroll = window.scrollY;
  let started = false, timer = null, lastY = startY, target = from, boxes = [];
  const mine = ev => ev.pointerId === e.pointerId;

  // Where each card sat when the drag began, in page coordinates.
  const measure = () => cards.map(c => { const r = c.getBoundingClientRect(); return { top: r.top + window.scrollY, h: r.height }; });
  const gap = () => (cards.length > 1 ? boxes[1].top - (boxes[0].top + boxes[0].h) : 10);
  // How far the dragged card must travel to sit in slot t.
  const slot = t => (t === from ? 0 : t > from
    ? (boxes[t].top + boxes[t].h) - (boxes[from].top + boxes[from].h)
    : boxes[t].top - boxes[from].top);

  const layout = () => {
    const dy = (lastY + window.scrollY) - (startY + startScroll);
    li.style.transform = `translateY(${dy}px)`;
    const mid = boxes[from].top + boxes[from].h / 2 + dy;
    target = cards.reduce((n, c, k) => (k !== from && boxes[k].top + boxes[k].h / 2 < mid ? n + 1 : n), 0);
    const shift = boxes[from].h + gap();
    cards.forEach((c, k) => {
      if (k === from) return;
      const by = from < target && k > from && k <= target ? -shift
        : target < from && k >= target && k < from ? shift : 0;
      c.style.transform = by ? `translateY(${by}px)` : '';
    });
    const order = cards.filter((c, k) => k !== from);
    order.splice(target, 0, li);
    order.forEach((c, n) => { const el = c.querySelector(':scope > .when-top .num'); if (el) el.textContent = `${n + 1}.`; });
  };

  const onScroll = () => { if (started) layout(); };
  const begin = () => {
    started = true;
    boxes = measure();
    list.classList.add('sorting');
    li.classList.add('dragging');
    // The browser's own scroll anchoring would chase the moving cards, so it is off meanwhile.
    document.documentElement.style.overflowAnchor = 'none';
    window.addEventListener('scroll', onScroll, { passive: true });
    navigator.vibrate?.(15);
  };
  const move = ev => {
    if (!mine(ev)) return;
    if (!started) { if (Math.abs(ev.clientY - startY) > 8) stop(); return; }
    ev.preventDefault();
    // Near the top or bottom edge, scroll the page the way the card is heading.
    if (ev.clientY < 70 && ev.clientY < lastY) window.scrollBy(0, -14);
    else if (ev.clientY > window.innerHeight - 70 && ev.clientY > lastY) window.scrollBy(0, 14);
    lastY = ev.clientY;
    layout();
  };
  const stop = () => {
    clearTimeout(timer);
    document.removeEventListener('pointermove', move);
    document.removeEventListener('pointerup', done);
    document.removeEventListener('pointercancel', cancel);
    window.removeEventListener('scroll', onScroll);
  };
  const tidy = () => {
    list.classList.remove('sorting');
    li.classList.remove('dragging', 'settling');
    cards.forEach(c => { c.style.transform = ''; });
    document.documentElement.style.overflowAnchor = '';
  };
  // Let go: the card glides into its gap, then the new order is saved and drawn.
  const done = ev => {
    if (!mine(ev)) return;
    stop();
    if (!started) return;
    const to = target, wait = reducedMotion() ? 0 : SETTLE_MS;
    li.classList.remove('dragging');
    li.classList.add('settling');
    if (to === from) cards.forEach(c => { c.style.transform = ''; });
    else li.style.transform = `translateY(${slot(to)}px)`;
    setTimeout(() => {
      document.documentElement.style.overflowAnchor = '';
      if (to === from) tidy(); else commit(to);
    }, wait);
  };
  // Interrupted (a call comes in, the browser takes the touch): everything slides back.
  const cancel = ev => {
    if (!mine(ev)) return;
    stop();
    if (!started) return;
    li.classList.remove('dragging');
    li.classList.add('settling');
    cards.forEach((c, k) => { c.style.transform = ''; const el = c.querySelector(':scope > .when-top .num'); if (el) el.textContent = `${k + 1}.`; });
    setTimeout(tidy, reducedMotion() ? 0 : SETTLE_MS);
  };

  document.addEventListener('pointermove', move);
  document.addEventListener('pointerup', done);
  document.addEventListener('pointercancel', cancel);
  if (e.pointerType === 'mouse') { e.preventDefault(); begin(); } else timer = setTimeout(begin, 250);
}

// Where each card sits now, by its handle's key, so a redraw can be animated.
export function snapshot(list) {
  const at = new Map();
  for (const li of list?.children || []) {
    const k = li.querySelector(':scope > .grip')?.dataset.k;
    if (k) at.set(k, li.getBoundingClientRect().top);
  }
  return at;
}

// After a redraw, slide each card from where it was (in `before`) to where it is now.
export function slideFrom(before, list) {
  if (!list || reducedMotion()) return;
  for (const li of list.children) {
    const old = before.get(li.querySelector(':scope > .grip')?.dataset.k);
    if (old === undefined) continue;
    const dy = old - li.getBoundingClientRect().top;
    if (!dy) continue;
    li.style.transition = 'none';
    li.style.transform = `translateY(${dy}px)`;
    li.getBoundingClientRect(); // fix the start position before animating away from it
    li.style.transition = `transform ${SETTLE_MS}ms ease`;
    li.style.transform = '';
    li.addEventListener('transitionend', () => { li.style.transition = ''; }, { once: true });
  }
}
