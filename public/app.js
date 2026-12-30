// Shared by every page: header, footer, cart and small helpers.
export const $ = (s, r = document) => r.querySelector(s);
export function el(tag, props = {}, ...kids) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) n.addEventListener(k.slice(2), v); else if (k === 'class') n.className = v; else if (k in n && typeof v === 'boolean') n[k] = v; else n.setAttribute(k, v);
  }
  n.append(...kids.flat().filter((x) => x != null && x !== false)); return n;
}
export const peso = (n) => '₱' + Number(n).toLocaleString('en-PH');
export async function api(url, body) {
  let r;
  try { r = await fetch(url, body === undefined ? {} : { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }); }
  catch { throw new Error('No connection. Please check your internet and try again.'); }
  const j = await r.json().catch(() => ({}));
  if (!r.ok) { const e = new Error(j.error || 'Something went wrong. Please try again.'); e.code = r.status; throw e; }
  return j;
}
const mem = {};
export const store = {
  get(k, d) { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return mem[k] ?? d; } },
  set(k, v) { mem[k] = v; try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private mode */ } },
};
export const uuid = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('');
export const cart = {
  all: () => { const c = store.get('mc_cart', {}); return c && typeof c === 'object' ? c : {}; },
  qty: (id) => cart.all()[id] || 0,
  add(id, n) { const c = cart.all(); c[id] = Math.min(50, Math.max(0, (c[id] || 0) + n)); if (!c[id]) delete c[id]; store.set('mc_cart', c); store.set('mc_ref', null); document.dispatchEvent(new Event('cart')); },
  clear() { store.set('mc_cart', {}); store.set('mc_ref', null); document.dispatchEvent(new Event('cart')); },
  count: () => Object.values(cart.all()).reduce((a, b) => a + b, 0),
};
let shopP; export const shop = () => (shopP ||= api('/api/shop'));

export function stepper(id, name) {
  const n = el('span', { 'aria-live': 'polite' });
  const s = el('div', { class: 'step' }, el('button', { type: 'button', 'aria-label': `Remove one ${name}`, onclick: () => cart.add(id, -1) }, '–'), n, el('button', { type: 'button', 'aria-label': `Add one ${name}`, onclick: () => cart.add(id, 1) }, '+'));
  n.textContent = cart.qty(id); return s;
}
export function dishCard(m, open) {
  const slot = el('div');
  const draw = () => {
    const had = slot.contains(document.activeElement);
    const can = open && m.available && m.price > 0;
    slot.replaceChildren(cart.qty(m.id) && can ? stepper(m.id, m.name) : el('button', { class: 'btn', type: 'button', disabled: !can, onclick: () => cart.add(m.id, 1) }, can ? 'Add to order' : !open ? 'Closed' : m.price > 0 ? 'Sold out' : 'Not available'));
    if (had) slot.querySelector('button:last-child')?.focus();
  };
  draw(); document.addEventListener('cart', draw);
  return el('article', { class: 'card' + (m.id === 'combo-box' && m.img.startsWith('/img/') ? ' combo' : '') }, m.img ? el('img', { src: m.img, alt: m.name, loading: 'lazy' }) : el('div', { class: 'nopic' }, 'Photo coming soon'), el('h3', {}, m.name), el('p', {}, m.descr), el('p', { class: 'price' }, m.price > 0 ? peso(m.price) : 'Price coming soon'), slot);
}

// header + footer
const nav = $('nav');
if (nav) {
  const c = el('span', { class: 'count' });
  const last = store.get('mc_order');
  nav.classList.toggle('has-order', typeof last === 'string');
  nav.append(el('a', { class: 'logo', href: '/' }, 'Mom’s Casserole'), el('a', { class: 'menu', href: '/menu.html' }, 'Menu'), el('a', { class: 'opt', href: '/#story' }, 'Our story'), el('a', { class: 'opt', href: '/#faq' }, 'FAQ'),
    typeof last === 'string' && el('a', { href: '/order.html#' + last }, 'My order') || '', el('a', { class: 'btn k', href: '/checkout.html' }, 'Cart ', c));
  const draw = () => { c.textContent = cart.count(); }; draw(); document.addEventListener('cart', draw); addEventListener('storage', () => document.dispatchEvent(new Event('cart')));
}
const foot = $('footer');
if (foot) {
  const row = el('div', { class: 'row' }, el('span', {}, 'Homemade lasagna, baked to order.'), el('a', { href: '/menu.html' }, 'All menu'), el('a', { href: '/privacy.html' }, 'Privacy'));
  foot.append(el('div', { class: 'wrap' }, row, el('div', { class: 'mark', 'aria-hidden': 'true' }, 'Mom’s Casserole'), el('p', { class: 'copy' }, `© ${new Date().getFullYear()} Mom’s Casserole`)), el('div', { class: 'checker' }));
  shop().then((s) => {
    if (s.page) row.append(el('a', { href: `https://www.facebook.com/${s.page}`, rel: 'noopener' }, 'Facebook'), el('a', { href: `https://m.me/${s.page}`, rel: 'noopener', target: '_blank' }, 'Messenger'));
    if (!s.open) document.body.prepend(el('div', { class: 'closed' }, 'We’re closed right now. Please check back soon.'));
  }).catch(() => {});
}
