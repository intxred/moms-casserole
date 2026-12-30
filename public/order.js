import { $, el, api, peso, store } from '/app.js';
const token = location.hash.slice(1) || store.get('mc_order', ''), base = '/api/orders/' + token;
const err = $('#err'), chat = $('#chat'); let quiet = Date.now(), last = 0, timer, busy = false, first = true, missed = 0;
const fail = (m) => { err.textContent = m; err.hidden = !m; };
const STEPS = [['received', 'Order received'], ['confirmed', 'Confirmed'], ['cooking', 'In the oven'], ['on_the_way', 'On the way'], ['delivered', 'Delivered']];
const HEAD = { received: 'We got it!', confirmed: 'Confirmed!', cooking: 'In the oven', on_the_way: 'On the way', delivered: 'Enjoy!', cancelled: 'Cancelled' };
const PAY = { cash: 'Cash on delivery', unpaid: 'GCash / QR, not paid yet', checking: 'Checking your payment', paid: 'Paid. Thank you!' };
function draw(o) {
  $('#sub').textContent = 'Order ' + o.code; $('#h1').textContent = HEAD[o.status];
  const at = STEPS.findIndex((x) => x[0] === o.status), row = (a, b, c = '') => el('div', { class: 'line ' + c }, el('span', {}, a), el('span', {}, b));
  $('#status').replaceChildren(el('h2', { class: 'up' }, 'Order status'), o.status === 'cancelled' ? el('p', {}, 'This order was cancelled.') : el('ol', { class: 'track' }, STEPS.map(([, t], i) => el('li', { class: (i <= at ? 'on' : '') + (i === at ? ' now' : ''), 'aria-current': i === at ? 'step' : null }, t))),
    el('div', { class: 'sum' }, o.items.map((i) => row(`${i.qty} x ${i.name}`, peso(i.qty * i.price))), row('Delivery', o.delivery ? peso(o.delivery) : 'Free'), row('Total', peso(o.total), 'big'), el('p', {}, PAY[o.payStatus])));
  const need = o.payStatus === 'unpaid' && o.status !== 'cancelled'; $('#pay').hidden = !need;
  if (need) { $('#amount').textContent = 'Total: ' + peso(o.total); const q = $('#qr'); q.hidden = !o.hasQr; $('#noqr').hidden = o.hasQr; if (o.hasQr && !q.src) q.src = base + '/qr'; }
}
function addMessages(list) {
  const low = chat.scrollHeight - chat.scrollTop - chat.clientHeight < 80;
  for (const m of list) { if (m.id <= last) continue; last = m.id; chat.append(el('div', { class: 'bub ' + (m.sender === 'customer' ? 'me' : m.sender) }, m.text, el('time', {}, new Date(m.at).toLocaleTimeString('en-PH', { hour: 'numeric', minute: '2-digit' })))); if (!first && document.hidden && m.sender !== 'customer') missed++; }
  if (list.length) quiet = Date.now();
  if (list.length && (low || first)) chat.scrollTop = chat.scrollHeight; first = false;
  document.title = (missed ? `(${missed}) ` : '') + 'My order | Mom’s Casserole';
}
async function load() {
  clearTimeout(timer); if (busy) return; busy = true;
  try { const r = await api(`${base}?after=${last}`); draw(r.order); addMessages(r.messages); $('#body').hidden = false; fail(''); }
  catch (e) { fail(e.message); if (e.code === 404) { $('#h1').textContent = 'Not found'; busy = false; return; } }
  busy = false; // check often while chatting, and less often when nothing is happening
  const idle = Date.now() - quiet; timer = setTimeout(load, document.hidden ? 60000 : idle < 180000 ? 4000 : idle < 1200000 ? 10000 : 30000);
}
document.addEventListener('visibilitychange', () => { if (!document.hidden) { missed = 0; load(); } });
addEventListener('hashchange', () => location.reload());
$('#send').addEventListener('submit', async (e) => {
  e.preventDefault(); quiet = Date.now(); const i = e.target.elements.text, b = $('button', e.target), t = i.value.trim(); if (!t) return;
  b.disabled = true; try { await api(base + '/message', { text: t }); i.value = ''; await load(); chat.scrollTop = chat.scrollHeight; } catch (x) { alertBar(x.message); } b.disabled = false; i.focus();
});
$('#ref').addEventListener('submit', async (e) => {
  e.preventDefault(); const b = $('button', e.target); b.disabled = true;
  try { await api(base + '/ref', { ref: e.target.elements.ref.value }); await load(); scrollTo({ top: 0 }); } catch (x) { alertBar(x.message); } b.disabled = false;
});
function alertBar(m) { const t = el('div', { class: 'toast', role: 'alert' }, m); document.body.append(t); setTimeout(() => t.remove(), 5000); }
if (/^[a-f0-9]{40}$/.test(token)) load(); else { $('#h1').textContent = 'No order yet'; $('#err').after(el('p', { class: 'center text' }, el('a', { class: 'btn', href: '/menu.html' }, 'See the menu'))); }
