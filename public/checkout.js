import { $, el, shop, cart, peso, api, store, stepper, uuid } from '/app.js';
const form = $('#form'), review = $('#review'), err = $('#err');
let s, total = 0;
const fail = (m) => { err.textContent = m; err.hidden = !m; if (m) err.scrollIntoView({ block: 'center' }); };
const lines = () => s.menu.filter((m) => cart.qty(m.id)).map((m) => ({ ...m, qty: cart.qty(m.id) }));
function drawCart() {
  const box = $('#cart'), L = lines();
  if (!L.length) { box.replaceChildren(el('h2', { class: 'up' }, 'Your order'), el('p', {}, 'Nothing here yet.'), el('a', { class: 'btn y', href: '/menu.html' }, 'Pick a dish')); show(false); form.querySelector('.btn').disabled = true; return; }
  form.querySelector('.btn').disabled = false;
  const sub = L.reduce((a, l) => a + l.price * l.qty, 0); total = sub + s.delivery;
  const row = (a, b, c = '') => el('div', { class: 'line ' + c }, el('span', {}, a), el('span', {}, b));
  box.replaceChildren(el('h2', { class: 'up' }, 'Your order'), ...L.map((l) => el('div', { class: 'line' }, l.img && el('img', { src: l.img, alt: '' }), el('div', { class: 'grow' }, el('b', {}, l.name), stepper(l.id, l.name)), el('strong', {}, peso(l.price * l.qty)))),
    el('div', { class: 'sum' }, row('Food', peso(sub)), row('Delivery', s.delivery ? peso(s.delivery) : 'Free'), row('Total', peso(total), 'big')));
}
function show(r) { form.hidden = r; review.hidden = !r; $('#h1').textContent = r ? 'Check your order' : 'Your details'; $('#sub').textContent = r ? 'One last look' : 'Almost there'; }
const saved = store.get('mc_details', {}) || {};
for (const k of ['name', 'mobile', 'address']) if (saved[k]) form.elements[k].value = saved[k];
form.addEventListener('submit', (e) => {
  e.preventDefault(); fail('');
  const v = Object.fromEntries(new FormData(form)); for (const k in v) v[k] = v[k].trim();
  if (v.name.length < 2) return fail('Please enter your name.');
  if (!/^(\+?63|0)9\d{9}$/.test(v.mobile.replace(/[\s()-]/g, ''))) return fail('Please enter a mobile number like 0917 123 4567.');
  if (v.address.length < 8) return fail('Please enter your full delivery address.');
  if (!v.date || !v.time) return fail('Please pick a date and time.');
  store.set('mc_details', { name: v.name, mobile: v.mobile, address: v.address }); store.set('mc_ref', null);
  $('#to').replaceChildren(`${v.name}, ${v.mobile}`, el('br'), v.address, el('br'), new Date(`${v.date}T${v.time}`).toLocaleString('en-PH', { dateStyle: 'full', timeStyle: 'short' }), v.note ? el('br') : '', v.note ? `Note: ${v.note}` : '');
  show(true); scrollTo({ top: 0 });
});
$('#back').addEventListener('click', () => { fail(''); show(false); });
review.querySelectorAll('[data-pay]').forEach((b) => b.addEventListener('click', async () => {
  const all = review.querySelectorAll('[data-pay]'); all.forEach((x) => { x.disabled = true; }); fail('');
  const v = Object.fromEntries(new FormData(form));
  const key = b.dataset.pay; let ref = store.get('mc_ref'); if (!ref || ref.key !== key) { ref = { key, id: uuid() }; store.set('mc_ref', ref); }
  try {
    const r = await api('/api/orders', { clientRef: ref.id, name: v.name, mobile: v.mobile, address: v.address, note: v.note, deliverAt: `${v.date}T${v.time}`, pay: key, expectedTotal: total, items: lines().map((l) => ({ id: l.id, qty: l.qty })) });
    store.set('mc_order', r.token); cart.clear(); location.href = '/order.html#' + r.token;
  } catch (e) { fail(e.message); all.forEach((x) => { x.disabled = false; }); }
}));
shop().then((x) => {
  s = x; form.elements.date.min = s.now.slice(0, 10);
  // drop dishes that are no longer for sale
  for (const id of Object.keys(cart.all())) if (!s.menu.some((m) => m.id === id && m.available && m.price > 0)) cart.add(id, -50);
  drawCart(); document.addEventListener('cart', drawCart); if (!s.open) fail('We’re closed right now. Please try again later.');
}).catch((e) => fail(e.message));
