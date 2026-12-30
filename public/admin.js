import { $, el, api, peso } from '/app.js';
import { showPopup } from '/popup.js';
const app = $('#app'), login = $('#login'); let rev = 0, orders = [], open = null, tab = 'orders', timer, seenMax = null, sound = null;
const toast = (m) => { document.querySelectorAll('.toast').forEach((x) => x.remove()); const t = el('div', { class: 'toast', role: 'status' }, m); document.body.append(t); setTimeout(() => t.remove(), 4000); };
const run = async (f) => { try { return await f(); } catch (e) { if (e.code === 401) start(); else toast(e.message); } };
const ST = [['confirmed', 'Confirm'], ['cooking', 'In the oven'], ['on_the_way', 'On the way'], ['delivered', 'Delivered'], ['cancelled', 'Cancel']];
const NAMES = { received: 'New', confirmed: 'Confirmed', cooking: 'In the oven', on_the_way: 'On the way', delivered: 'Delivered', cancelled: 'Cancelled' };
const PAY = { cash: 'Cash on delivery', unpaid: 'QR, not paid', checking: 'Check payment', paid: 'Paid' };
const note = el('p', { class: 'err', hidden: true }), view = el('div'), tabs = el('div', { class: 'tabs' });
app.append(tabs, el('br'), note, view);
function beep() { if (!sound) return; const o = sound.createOscillator(), g = sound.createGain(); o.connect(g).connect(sound.destination); o.frequency.value = 880; g.gain.value = 0.2; o.start(); o.stop(sound.currentTime + 0.35); }
function drawTabs() { tabs.replaceChildren(...[['orders', 'Orders'], ['menu', 'Menu and photos'], ['popup', 'Pop-up ad'], ['messenger', 'Messenger'], ['settings', 'Shop settings']].map(([k, t]) => el('button', { class: 'btn k', type: 'button', 'aria-pressed': String(tab === k), onclick: () => { if (dirty && !confirm('Leave without saving your changes?')) return; dirty = false; tab = k; drawTabs(); draw(); } }, t)),
  el('button', { class: 'btn y', type: 'button', onclick: () => { sound = new AudioContext(); beep(); toast('Sound is on for new orders.'); } }, 'Turn on sound'), el('button', { class: 'link', type: 'button', onclick: () => run(async () => { await api('/api/admin/logout', {}); start(); }) }, 'Log out')); }
let list, detail;
async function refresh() {
  clearTimeout(timer);
  const r = await run(() => api('/api/admin/orders?rev=' + rev)); if (r?.same) { timer = setTimeout(refresh, document.hidden ? 15000 : 6000); return; } if (r) rev = r.rev; if (!r) { if (!app.hidden) timer = setTimeout(refresh, 8000); return; }
  orders = r.orders; const top = orders[0]?.id || 0; if (seenMax !== null && top > seenMax) { beep(); toast('New order!'); } seenMax = Math.max(top, seenMax || 0);
  const m = r.messenger; note.hidden = !(m.waiting && m.error); note.textContent = `${m.waiting} Messenger ${m.waiting === 1 ? 'alert is' : 'alerts are'} waiting. Send "open" to your page on Messenger. (${m.error})`;
  if (tab === 'orders') { drawList(); if (open) loadChat(); }
  timer = setTimeout(refresh, document.hidden ? 15000 : 6000);
}
function drawList() {
  if (!list) return; const y = list.scrollTop, f = document.activeElement?.dataset?.id;
  list.replaceChildren(...(orders.length ? orders.map((o) => el('button', { class: 'oitem', type: 'button', 'data-id': o.id, 'aria-current': String(o.id === open), onclick: () => { open = o.id; drawList(); drawDetail(); if (innerWidth < 1001) detail.scrollIntoView({ behavior: 'smooth' }); } }, o.unread && el('span', { class: 'new' }, 'New'), el('b', {}, o.code), el('br'), o.name, el('br'), `${peso(o.total)}, ${NAMES[o.status]}, ${PAY[o.payStatus]}`)) : [el('p', {}, 'No orders yet.')]));
  list.scrollTop = y; if (f) list.querySelector(`[data-id="${f}"]`)?.focus();
}
let chat, info, chatKey = '';
function drawDetail() {
  chatKey = ''; if (!open) return detail.replaceChildren(el('div', { class: 'box' }, el('p', {}, 'Tap an order to open it.')));
  info = el('div', { class: 'stack' }); chat = el('div', { class: 'chat', tabindex: '0', 'aria-label': 'Messages' });
  const i = el('input', { placeholder: 'Reply to the customer...', 'aria-label': 'Reply', maxlength: '1000' });
  detail.replaceChildren(el('div', { class: 'box' }, info, chat, el('form', { class: 'send', onsubmit: (e) => { e.preventDefault(); if (i.value.trim()) act({ text: i.value }).then((ok) => { if (ok) i.value = ''; }); } }, i, el('button', { class: 'btn k' }, 'Send'))));
  loadChat();
}
const act = (b) => run(async () => { await api('/api/admin/orders/' + open, b); await refresh(); return true; });
async function loadChat() {
  const o = orders.find((x) => x.id === open); if (!o || !info) return;
  info.replaceChildren(el('h2', {}, `${o.code}: ${o.name}`), el('p', {}, o.mobile, el('br'), o.address, el('br'), 'For: ' + o.deliverAt.replace('T', ' '), o.note && el('br'), o.note && 'Note: ' + o.note), el('p', {}, o.items.map((i) => `${i.qty} x ${i.name}`).join(', '), el('br'), el('strong', {}, `Total ${peso(o.total)}, ${PAY[o.payStatus]}`), o.ref && el('br'), o.ref && 'Reference: ' + o.ref),
    el('div', { class: 'acts' }, o.pay === 'gcash' && o.payStatus !== 'paid' && el('button', { class: 'btn y', type: 'button', onclick: () => act({ paid: true }) }, 'Payment is in my GCash'), ST.map(([k, t]) => el('button', { class: 'btn ' + (k === 'cancelled' ? '' : 'k'), type: 'button', disabled: o.status === k, onclick: () => { if (k !== 'cancelled' || confirm(`Cancel ${o.code}?`)) act({ status: k }); } }, t)),
      el('button', { class: 'link', type: 'button', onclick: () => { if (confirm(`Delete ${o.code} from ${o.name}? The order and its chat will be gone for good.`)) run(async () => { await api(`/api/admin/orders/${o.id}/delete`, {}); open = null; await refresh(); drawDetail(); toast(`${o.code} deleted.`); }); } }, 'Delete order')));
  const id = open, r = await run(() => api('/api/admin/orders/' + id)); if (!r || id !== open) return;
  const key = r.messages.length + ':' + (r.messages.at(-1)?.id || 0); if (key === chatKey) return; chatKey = key;
  chat.replaceChildren(...r.messages.map((m) => el('div', { class: 'bub ' + (m.sender === 'shop' ? 'me' : m.sender) }, m.text))); chat.scrollTop = chat.scrollHeight;
}
async function draw() {
  list = null;
  if (tab === 'orders') { list = el('div', { class: 'olist' }); detail = el('div'); view.replaceChildren(el('div', { class: 'adm' }, list, detail)); drawList(); drawDetail(); return; }
  if (tab === 'menu') return drawMenu();
  if (tab === 'popup') return drawPopup();
  if (tab === 'messenger') return drawMessenger();
  const s = await run(() => api('/api/admin/settings')); if (!s || tab !== 'settings') return;
  const fee = el('input', { type: 'number', min: '0', step: '1', value: String(s.delivery) }), pg = el('input', { value: s.page, placeholder: 'momscasserole' }), on = el('input', { type: 'checkbox', checked: s.open }), file = el('input', { type: 'file', accept: 'image/png,image/jpeg,image/webp' }), prev = el('img', { class: 'qr', alt: 'Your current QR', hidden: !s.hasQr, src: s.hasQr ? '/api/admin/qr?' + Date.now() : null });
  view.replaceChildren(el('div', { class: 'stack' }, el('form', { class: 'box', onsubmit: (e) => { e.preventDefault(); run(async () => { await api('/api/admin/settings', { delivery: Number(fee.value || 0), page: pg.value.trim(), open: on.checked }); toast('Settings saved.'); }); } }, el('h2', { class: 'up' }, 'Shop'), el('label', { class: 'chk' }, on, 'Open for orders'), el('div', { class: 'f2' }, el('label', {}, 'Delivery fee (₱)', fee), el('label', {}, 'Facebook page username', pg)), el('button', { class: 'btn' }, 'Save settings')),
    el('div', { class: 'box' }, el('h2', { class: 'up' }, 'GCash QR'), prev, el('label', {}, 'Upload your QR image', file), el('button', { class: 'btn', type: 'button', onclick: () => run(async () => { const f = file.files[0]; if (!f) return toast('Choose an image first.'); const r = await fetch('/api/admin/qr', { method: 'POST', headers: { 'content-type': f.type || 'image/png' }, body: f }); const j = await r.json(); if (!r.ok) throw new Error(j.error); prev.src = '/api/admin/qr?' + Date.now(); prev.hidden = false; toast('QR saved.'); }) }, 'Save QR')), passwordBox(), backupBox()));
}
// ---------- menu, prices and photos ----------
let dirty = false;
addEventListener('beforeunload', (e) => { if (dirty) e.preventDefault(); });
async function shrink(file, max) { // max 'dish' = always exactly 1080 x 1080, cropped from the middle
  let b; try { b = await createImageBitmap(file); } catch { throw new Error('That photo can’t be opened. Please use a JPG or PNG.'); }
  if (max === 'dish') {
    const side = Math.min(b.width, b.height), c = el('canvas', { width: 1080, height: 1080 }), x = c.getContext('2d');
    x.imageSmoothingQuality = 'high'; x.fillStyle = '#fff'; x.fillRect(0, 0, 1080, 1080);
    x.drawImage(b, (b.width - side) / 2, (b.height - side) / 2, side, side, 0, 0, 1080, 1080); b.close(); shrink.small = side < 1000;
    return new Promise((ok, no) => c.toBlob((o) => (o ? ok(o) : no(new Error('That photo can’t be saved.'))), 'image/jpeg', 0.9));
  }
  const k = Math.min(1, max / Math.max(b.width, b.height)), c = el('canvas', { width: Math.round(b.width * k), height: Math.round(b.height * k) }), x = c.getContext('2d');
  x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(b, 0, 0, c.width, c.height); b.close();
  return new Promise((ok, no) => c.toBlob((o) => (o ? ok(o) : no(new Error('That photo can’t be saved.'))), 'image/jpeg', 0.86));
}
async function sendPhoto(url, file, max = 'dish') {
  const blob = await shrink(file, max);
  let r; try { r = await fetch(url, { method: 'POST', headers: { 'content-type': 'image/jpeg' }, body: blob }); } catch { throw new Error('No connection. Please try again.'); }
  const j = await r.json().catch(() => ({})); if (!r.ok) { const e = new Error(j.error || 'Photo not saved.'); e.code = r.status; throw e; } return j;
}
function photoBox(src, alt, url, max) {
  const wrap = el('div', { class: 'pbox' }), pic = (u) => (u ? el('img', { src: u, alt }) : el('div', { class: 'nopic' }, 'No photo'));
  const inp = el('input', { type: 'file', accept: 'image/*', class: 'sr', onchange: () => run(async () => { const f = inp.files[0]; if (!f) return; txt.textContent = 'Saving...'; try { const j = await sendPhoto(url, f, max); wrap.firstChild.replaceWith(pic(j.img || src + '?' + Date.now())); toast(max === undefined && shrink.small ? 'Photo saved, but it was smaller than 1080 px, so it may look soft.' : 'Photo saved.'); } finally { txt.textContent = 'Change photo'; inp.value = ''; } }) });
  const txt = el('span', {}, src ? 'Change photo' : 'Add photo'); wrap.append(pic(src), el('label', { class: 'btn y' }, txt, inp)); return wrap;
}
async function drawMenu() {
  const s = await run(() => api('/api/shop')); if (!s || tab !== 'menu') return; dirty = false;
  const groups = el('datalist', { id: 'groups' }, [...new Set(s.menu.map((m) => m.section))].map((g) => el('option', { value: g })));
  const field = (t, a) => { const i = el('input', a); return [i, el('label', {}, t, i)]; };
  const box = el('div', { class: 'stack' }), rows = new Map();
  const mark = () => { dirty = true; };
  for (const m of s.menu) {
    const [name, l1] = field('Name', { value: m.name, maxlength: '60', oninput: mark }), [descr, l2] = field('Description', { value: m.descr, maxlength: '120', oninput: mark }), [section, l3] = field('Group', { value: m.section, maxlength: '40', list: 'groups', oninput: mark }), [price, l4] = field('Price (₱)', { type: 'number', min: '0', step: '1', inputmode: 'numeric', value: m.price || '', oninput: mark });
    const sale = el('input', { type: 'checkbox', checked: Boolean(m.available), onchange: () => run(async () => { try { await api(`/api/admin/menu/${m.id}/available`, { available: sale.checked }); toast(`${name.value}: ${sale.checked ? 'available' : 'sold out'}.`); } catch (e) { sale.checked = !sale.checked; throw e; } }) });
    const move = (d) => { const o = d < 0 ? card.previousElementSibling : card.nextElementSibling; if (!o) return; if (d < 0) o.before(card); else o.after(card); mark(); };
    const card = el('div', { class: 'dish', 'data-id': m.id }, photoBox(m.img, m.name, `/api/admin/menu/${m.id}/photo`), el('div', { class: 'stack' }, el('div', { class: 'f2' }, l1, l3), l2, el('div', { class: 'f2' }, l4, el('label', { class: 'chk' }, sale, 'Available today')),
      el('div', { class: 'acts' }, el('button', { class: 'btn k', type: 'button', 'aria-label': `Move ${m.name} up`, onclick: () => move(-1) }, 'Up'), el('button', { class: 'btn k', type: 'button', 'aria-label': `Move ${m.name} down`, onclick: () => move(1) }, 'Down'), el('button', { class: 'link', type: 'button', onclick: () => { if (confirm(`Delete ${name.value}? This can’t be undone.`)) run(async () => { await api(`/api/admin/menu/${m.id}/delete`, {}); card.remove(); rows.delete(m.id); toast('Dish deleted.'); }); } }, 'Delete dish'))));
    rows.set(m.id, { name, descr, section, price }); box.append(card);
  }
  const save = async () => { await api('/api/admin/menu', { items: [...box.children].map((c) => { const r = rows.get(c.dataset.id); return { id: c.dataset.id, name: r.name.value, descr: r.descr.value, section: r.section.value, price: Number(r.price.value || 0) }; }) }); dirty = false; };
  const [n, a1] = field('Name', { maxlength: '60', required: true }), [g, a2] = field('Group', { maxlength: '40', list: 'groups', required: true }), [d, a3] = field('Description', { maxlength: '120' }), [pr, a4] = field('Price (₱)', { type: 'number', min: '0', step: '1', inputmode: 'numeric' }), [ph, a5] = field('Photo', { type: 'file', accept: 'image/*' });
  const add = el('form', { class: 'box', id: 'add', onsubmit: (e) => { e.preventDefault(); const b = $('button', add); b.disabled = true; run(async () => {
    if (dirty) await save(); const r = await api('/api/admin/menu/add', { name: n.value, section: g.value, descr: d.value, price: Number(pr.value || 0) });
    let bad = ''; if (ph.files[0]) try { await sendPhoto(`/api/admin/menu/${r.id}/photo`, ph.files[0]); } catch (x) { bad = ' ' + x.message; }
    await drawMenu(); toast('Dish added.' + bad);
  }).finally(() => { b.disabled = false; }); } }, el('h2', { class: 'up' }, 'Add a dish'), el('div', { class: 'f2' }, a1, a2), a3, el('div', { class: 'f2' }, a4, a5), el('button', { class: 'btn' }, 'Add dish'));
  view.replaceChildren(groups, el('div', { class: 'stack' }, el('form', { class: 'box', id: 'dishes', onsubmit: (e) => { e.preventDefault(); run(async () => { await save(); toast('Menu saved.'); }); } }, el('h2', { class: 'up' }, 'Your dishes'), el('p', {}, 'Photos and “Available today” save right away. Dish photos are cropped to 1080 x 1080 for you, so keep the food in the middle. Press Save menu for everything else. The first 4 dishes are your best sellers on the home page.'), box, el('div', { class: 'savebar' }, el('button', { class: 'btn' }, 'Save menu'))), add,
    el('div', { class: 'box' }, el('h2', { class: 'up' }, 'Home page photos'), el('div', { class: 'hpics' }, [['hero', 'Big top photo'], ['box', 'Takeaway box'], ['crust', 'Crust close-up'], ['grandma', 'Grandma']].map(([k, t]) => el('div', {}, el('h3', {}, t), photoBox(s.pics[k] || `/img/${k}.jpg`, t, `/api/admin/home-photo/${k}`, k === 'hero' ? 2200 : 1600)))))));
}
async function putPhoto(url, blob) { const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'image/jpeg' }, body: blob }); if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || 'A photo was not saved.'); }
async function saveBackup() { // the browser puts the file together: all records plus every uploaded photo
  const d = await api('/api/admin/backup'); d.photos = {}; const b64 = (blob) => new Promise((ok) => { const r = new FileReader(); r.onload = () => ok(r.result.split(',')[1]); r.readAsDataURL(blob); });
  const urls = [...d.tables.menu.map((m) => m.img), ...d.tables.settings.filter((x) => x.k.startsWith('pic_')).map((x) => x.v)].filter((u) => /^\/photos\//.test(u || ''));
  for (const u of urls) { const r = await fetch(u); if (r.ok) d.photos[u.slice(8)] = await b64(await r.blob()); }
  const qr = d.tables.settings.find((x) => x.k === 'qr')?.v; if (qr) { const r = await fetch('/api/admin/qr'); if (r.ok) d.photos[qr] = await b64(await r.blob()); }
  const a = el('a', { href: URL.createObjectURL(new Blob([JSON.stringify(d)], { type: 'application/json' })), download: `moms-casserole-backup-${new Date().toISOString().slice(0, 10)}.json` }); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); toast('Backup downloaded.');
}
function passwordBox() {
  const o = el('input', { type: 'password', autocomplete: 'current-password', required: true }), n = el('input', { type: 'password', autocomplete: 'new-password', minlength: '10', required: true });
  return el('form', { class: 'box', onsubmit: (e) => { e.preventDefault(); run(async () => { await api('/api/admin/password', { old: o.value.trim(), password: n.value }); e.target.reset(); toast('Password changed.'); }); } }, el('h2', { class: 'up' }, 'Owner password'), el('div', { class: 'f2' }, el('label', {}, 'Current password', o), el('label', {}, 'New password (10 or more characters)', n)), el('button', { class: 'btn k' }, 'Change password'));
}
function backupBox() {
  const f = el('input', { type: 'file', accept: '.json,application/json' });
  return el('div', { class: 'box' }, el('h2', { class: 'up' }, 'Backup and move'), el('p', {}, 'Download everything (orders, menu, photos, settings) in one file. Keep it private: it holds customer details and your Messenger keys.'), el('p', {}, el('button', { class: 'btn y', type: 'button', onclick: (e) => { const b = e.currentTarget; b.disabled = true; run(saveBackup).finally(() => { b.disabled = false; }); } }, 'Download backup')),
    el('label', {}, 'Restore from a backup file', f), el('button', { class: 'btn k', type: 'button', onclick: (e) => { const x = f.files[0], b = e.currentTarget; if (!x) return toast('Choose a backup file first.'); if (!confirm('This replaces ALL orders, dishes and settings here with the backup. Continue?')) return; b.disabled = true;
      run(async () => { let d; try { d = JSON.parse(await x.text()); } catch { throw new Error('That is not a backup file.'); } if (d.app !== 'moms-casserole' || d.v !== 2) throw new Error('That backup is from a different version.');
        for (const [n, v] of Object.entries(d.photos || {})) await putPhoto('/api/admin/photo/' + n, new Blob([Uint8Array.from(atob(v), (c) => c.charCodeAt(0))]));
        await api('/api/admin/restore', { app: d.app, v: d.v, tables: d.tables }); toast('Backup restored.'); draw(); }).finally(() => { b.disabled = false; }); } }, 'Restore'));
}
async function drawPopup() {
  const s = await run(() => api('/api/shop')); if (!s || tab !== 'popup') return; const p = s.popup; dirty = false; const mark = () => { dirty = true; };
  const f = (t, v, n) => { const i = el('input', { value: v, maxlength: String(n), oninput: mark }); return [i, el('label', {}, t, i)]; };
  const pick = (t, v, o) => { const i = el('select', { onchange: mark }, o.map(([k, x]) => el('option', { value: k, selected: k === v }, x))); return [i, el('label', {}, t, i)]; };
  const on = el('input', { type: 'checkbox', checked: p.on, onchange: mark }), [tag, l1] = f('Small sticker', p.tag, 24), [title, l2] = f('Headline', p.title, 50), [text, l3] = f('Message', p.text, 200), [button, l4] = f('Button text', p.button, 30);
  const [go, l5] = pick('Button opens', p.go, [['menu', 'The menu'], ['messenger', 'Messenger chat']]), [often, l6] = pick('Show it', p.often, [['day', 'Once a day per customer'], ['visit', 'Every visit']]);
  const val = () => ({ on: on.checked, tag: tag.value, title: title.value, text: text.value, button: button.value, go: go.value, often: often.value });
  view.replaceChildren(el('form', { class: 'box', id: 'popform', onsubmit: (e) => { e.preventDefault(); run(async () => { await api('/api/admin/popup', val()); dirty = false; toast('Pop-up saved.'); }); } }, el('h2', { class: 'up' }, 'Pop-up ad'), el('p', {}, 'Shows on the home and menu pages a moment after they open. It stays hidden while the shop is closed or when the customer already has food in the cart.'),
    el('div', { class: 'dish' }, photoBox(p.img, 'Pop-up photo', '/api/admin/home-photo/popup', 'dish'), el('div', { class: 'stack' }, el('label', { class: 'chk' }, on, 'Show the pop-up'), el('div', { class: 'f2' }, l2, l1), l3, el('div', { class: 'f2' }, l4, l5), l6)),
    el('div', { class: 'acts' }, el('button', { class: 'btn' }, 'Save pop-up'), el('button', { class: 'btn k', type: 'button', onclick: () => showPopup({ ...val(), img: $('#popform .pbox img').getAttribute('src') }, s.page) }, 'Preview'))));
}
let manual = false; // true when the page has to be subscribed by hand in Meta
async function drawMessenger() {
  const m = await run(() => api('/api/admin/messenger')); if (!m || tab !== 'messenger') return; const live = location.protocol === 'https:';
  const tok = el('input', { type: 'password', autocomplete: 'off', placeholder: m.saved ? 'Saved. Paste a new one to change it.' : 'Starts with EAA...' }), sec = el('input', { type: 'password', autocomplete: 'off', placeholder: m.saved ? 'Saved' : '' });
  const step = (ok, t, ...k) => el('div', { class: 'box' }, el('h2', {}, el('span', { class: 'dot' + (ok ? ' ok' : '') }, ok ? '✓' : ''), t), ...k);
  const copy = (v) => el('div', { class: 'send' }, el('input', { value: v, readonly: true, 'aria-label': 'Copy this' }), el('button', { class: 'btn y', type: 'button', onclick: async () => { try { await navigator.clipboard.writeText(v); toast('Copied.'); } catch { toast('Select the text and copy it.'); } } }, 'Copy'));
  view.replaceChildren(el('div', { class: 'stack' },
    step(live, 'Open this page on your https address', el('p', {}, live ? 'Good. Facebook can reach this address.' : 'You are on a local test address. Open this page on your workers.dev address instead.')),
    step(m.saved, m.name ? `Connected to ${m.name}` : m.saved ? 'Keys saved' : 'Connect your page', manual && !m.seen && el('p', { class: 'err' }, 'One more click in Meta: under “Generate access tokens”, click “Add subscriptions” beside your page and tick “messages”.'), el('form', { class: 'stack', onsubmit: (e) => { e.preventDefault(); const b = $('button', e.target); b.disabled = true; run(async () => { const r = await api('/api/admin/messenger', { token: tok.value, secret: sec.value }); manual = !r.subscribed; toast(r.name ? `Connected to ${r.name}.` : 'Keys saved.'); drawMessenger(); }).finally(() => { b.disabled = false; }); } }, el('div', { class: 'f2' }, el('label', {}, 'Page access token', tok), el('label', {}, 'App secret', sec)), el('button', { class: 'btn' }, m.saved ? 'Check and reconnect' : 'Connect'))),
    step(m.seen > 0, 'Webhook in Meta', el('p', {}, m.seen ? 'Last message from Facebook: ' + new Date(m.seen).toLocaleString('en-PH') : 'Paste these two into “Configure webhooks” in your Meta app, and turn on “messages”.'), el('p', {}, 'Callback URL'), copy(location.origin + '/api/messenger'), el('p', {}, 'Verify token'), copy(m.verifyToken)),
    step(m.staff > 0, m.staff ? `${m.staff} ${m.staff === 1 ? 'person gets' : 'people get'} orders` : 'Link your Messenger', el('p', {}, 'From your own Messenger, send this to your Facebook page. It replies “Linked!”'), copy('link ' + m.staffCode), el('div', { class: 'acts' }, el('button', { class: 'btn k', type: 'button', onclick: () => run(async () => { await api('/api/admin/messenger/test', {}); toast('Test sent. Check Messenger.'); }) }, 'Send me a test'), el('button', { class: 'btn y', type: 'button', onclick: drawMessenger }, 'Refresh')))));
}
let fresh = false; // true until an owner password exists
login.addEventListener('submit', async (e) => { e.preventDefault(); const f = login.elements; try { await api(fresh ? '/api/admin/setup' : '/api/admin/login', fresh ? { code: f.code.value.trim(), password: f.password.value } : { password: f.password.value.trim() }); login.reset(); start(); } catch (x) { toast(x.message); } });
async function start() {
  clearTimeout(timer); rev = 0;
  try { await api('/api/admin/settings'); } catch (e) {
    if (e.code !== 401) toast(e.message); try { fresh = !(await api('/api/admin/state')).ready; } catch { fresh = false; }
    const code = $('#code', login); code.hidden = !fresh; code.querySelector('input').required = fresh; $('h2', login).textContent = fresh ? 'Choose your owner password' : 'Log in'; $('.btn', login).textContent = fresh ? 'Save password' : 'Log in';
    login.elements.password.autocomplete = fresh ? 'new-password' : 'current-password'; app.hidden = true; login.hidden = false; return;
  }
  login.hidden = true; app.hidden = false; drawTabs(); draw(); refresh();
}
start();
