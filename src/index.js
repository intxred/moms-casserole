// Mom's Casserole on Cloudflare: orders, chat, owner page and Messenger relay.
import crypto from 'node:crypto';

class Oops extends Error { constructor(code, msg) { super(msg); this.code = code; } }
let DB, KV, ENV;
const st = (sql, ...a) => DB.prepare(sql).bind(...a);
const get = (sql, ...a) => st(sql, ...a).first();
const all = async (sql, ...a) => (await st(sql, ...a).all()).results;
const run = async (sql, ...a) => (await st(sql, ...a).run()).meta;

// ---------- database: created by itself on the first visit ----------
const SCHEMA = [
  'CREATE TABLE IF NOT EXISTS menu(id TEXT PRIMARY KEY, section TEXT, name TEXT, descr TEXT, price INTEGER DEFAULT 0, img TEXT, available INTEGER DEFAULT 1, sort INTEGER)',
  "CREATE TABLE IF NOT EXISTS orders(id INTEGER PRIMARY KEY AUTOINCREMENT, token TEXT UNIQUE, client_ref TEXT UNIQUE, name TEXT, mobile TEXT, address TEXT, deliver_at TEXT, note TEXT, pay TEXT, pay_status TEXT, ref TEXT DEFAULT '', status TEXT DEFAULT 'received', subtotal INTEGER, delivery INTEGER, total INTEGER, created_at INTEGER, admin_seen INTEGER DEFAULT 0)",
  'CREATE INDEX IF NOT EXISTS orders_ref ON orders(ref)',
  'CREATE TABLE IF NOT EXISTS items(order_id INTEGER, name TEXT, price INTEGER, qty INTEGER)',
  'CREATE INDEX IF NOT EXISTS items_order ON items(order_id)',
  'CREATE TABLE IF NOT EXISTS messages(id INTEGER PRIMARY KEY AUTOINCREMENT, order_id INTEGER, sender TEXT, text TEXT, created_at INTEGER)',
  'CREATE INDEX IF NOT EXISTS messages_order ON messages(order_id, id)',
  'CREATE TABLE IF NOT EXISTS staff(psid TEXT PRIMARY KEY, created_at INTEGER)',
  'CREATE TABLE IF NOT EXISTS relay(mid TEXT PRIMARY KEY, order_id INTEGER)',
  'CREATE TABLE IF NOT EXISTS seen(mid TEXT PRIMARY KEY, created_at INTEGER)',
  "CREATE TABLE IF NOT EXISTS outbox(id INTEGER PRIMARY KEY AUTOINCREMENT, psid TEXT, order_id INTEGER, text TEXT, state TEXT DEFAULT 'waiting', error TEXT, claimed INTEGER DEFAULT 0, created_at INTEGER)",
  'CREATE INDEX IF NOT EXISTS outbox_state ON outbox(state, id)',
  'CREATE TABLE IF NOT EXISTS pause(psid TEXT PRIMARY KEY, n INTEGER, until INTEGER)',
  'CREATE TABLE IF NOT EXISTS sessions(hash TEXT PRIMARY KEY, exp INTEGER)',
  'CREATE TABLE IF NOT EXISTS limits(k TEXT, at INTEGER)',
  'CREATE INDEX IF NOT EXISTS limits_k ON limits(k, at)',
  'CREATE TABLE IF NOT EXISTS settings(k TEXT PRIMARY KEY, v TEXT)',
  // "rev" goes up whenever something changes, so the owner page can check for news very cheaply
  "INSERT OR IGNORE INTO settings VALUES('rev','1')",
  ...['INSERT ON orders', 'UPDATE ON orders', 'INSERT ON messages', 'UPDATE ON outbox', 'INSERT ON staff'].map((w, i) => `CREATE TRIGGER IF NOT EXISTS rev_${i} AFTER ${w} BEGIN UPDATE settings SET v=CAST(v AS INTEGER)+1 WHERE k='rev'; END`),
];
const FIRST_MENU = [
  ['classic-lasagna', 'Lasagna & bakes', 'Classic Lasagna', 'Slow-cooked meat sauce'], ['spinach-lasagna', 'Lasagna & bakes', 'Spinach Lasagna', 'Creamy white sauce'],
  ['four-cheese-lasagna', 'Lasagna & bakes', 'Four-Cheese Lasagna', 'Golden and gooey'], ['baked-mac', 'Lasagna & bakes', 'Baked Mac', 'Red sauce, extra cheese'],
  ['buffalo-wings', 'Chicken wings', 'Buffalo Wings', 'Hot, sticky, crispy'], ['garlic-butter-wings', 'Chicken wings', 'Garlic Butter Wings', 'Crisp and buttery'],
  ['combo-box', 'Combo box', 'Lasagna + Wings Box', 'Half and half, for sharing'],
];
// Upgrades for sites that already have orders. Each one runs once.
const UPGRADES = [[2, [
  'ALTER TABLE outbox ADD COLUMN quick TEXT',
  'CREATE TABLE IF NOT EXISTS focus(psid TEXT PRIMARY KEY, order_id INTEGER, last_msg INTEGER DEFAULT 0, at INTEGER DEFAULT 0, pending TEXT)', // who each staff member is chatting with
  "CREATE TRIGGER IF NOT EXISTS rev_del AFTER DELETE ON orders BEGIN UPDATE settings SET v=CAST(v AS INTEGER)+1 WHERE k='rev'; END",
]]];
const version = async () => { try { return Number((await get("SELECT v FROM settings WHERE k='schema'"))?.v || 0); } catch { return 0; } };
let ready;
async function setup() {
  let v = await version(); if (!v) { await firstSetup(); v = 1; }
  for (const [n, sql] of UPGRADES) if (v < n) {
    try { await DB.batch([...sql.map((x) => DB.prepare(x)), st("UPDATE settings SET v=? WHERE k='schema'", String(n))]); }
    catch (e) { if ((await version()) < n) throw e; } // another visit finished the same upgrade first
  }
}
async function firstSetup() {
  await DB.batch(SCHEMA.map((s) => DB.prepare(s)));
  await DB.batch([
    ...FIRST_MENU.map((m, i) => st('INSERT OR IGNORE INTO menu(id,section,name,descr,img,sort) VALUES(?,?,?,?,?,?)', m[0], m[1], m[2], m[3], `/img/${m[0]}.jpg`, i)),
    st("INSERT OR IGNORE INTO settings VALUES('staff_code',?)", hex(8)), st("INSERT OR IGNORE INTO settings VALUES('verify_token',?)", hex(12)),
    st("INSERT OR IGNORE INTO settings VALUES('schema','1')"),
  ]);
}

// ---------- helpers ----------
const hex = (n) => crypto.randomBytes(n).toString('hex');
const sha = (v) => crypto.createHash('sha256').update(String(v)).digest('hex');
const hmac = (secret, data) => crypto.createHmac('sha256', secret).update(data).digest('hex');
const same = (a, b) => crypto.timingSafeEqual(crypto.createHash('sha256').update(String(a)).digest(), crypto.createHash('sha256').update(String(b)).digest());
const code = (id) => `MC-${1000 + Number(id)}`;
const peso = (n) => '₱' + String(Number(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
const clean = (v, max) => (typeof v === 'string' ? v : '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').trim().slice(0, max);
const manilaNow = () => new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 16);
const settings = async () => Object.fromEntries((await all('SELECT k,v FROM settings')).map((r) => [r.k, r.v]));
const putSetting = (k, v) => st('INSERT INTO settings VALUES(?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v', k, String(v));
const send = (v, status = 200, headers = {}) => new Response(JSON.stringify(v), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer', ...headers } });
async function limit(k, max, ms) {
  const now = Date.now(), r = await get('SELECT COUNT(*) n FROM limits WHERE k=? AND at>?', k, now - ms);
  if (r.n >= max) throw new Oops(429, 'Too many tries. Please wait a few minutes.');
  await run('INSERT INTO limits VALUES(?,?)', k, now);
}
async function bytes(req, max) {
  if (Number(req.headers.get('content-length')) > max) throw new Oops(413, 'That is too large.');
  const b = new Uint8Array(await req.arrayBuffer()); if (b.length > max) throw new Oops(413, 'That is too large.'); return b;
}
async function json(req, max = 40_000) {
  if (!/^application\/json/.test(req.headers.get('content-type') || '')) throw new Oops(415, 'Please send JSON.');
  const raw = await bytes(req, max); let v; try { v = JSON.parse(new TextDecoder().decode(raw)); } catch { throw new Oops(400, 'Bad request.'); }
  if (!v || typeof v !== 'object' || Array.isArray(v)) throw new Oops(400, 'Bad request.'); return v;
}
const STATUS = {
  confirmed: ['Confirmed', 'Your order is confirmed!'], cooking: ['In the oven', 'Your order is in the oven.'], on_the_way: ['On the way', 'Your order is on the way.'],
  delivered: ['Delivered', 'Delivered. Enjoy your meal!'], cancelled: ['Cancelled', 'This order was cancelled.'],
};

// ---------- orders and chat ----------
const sayStmt = (id, sender, text) => st('INSERT INTO messages(order_id,sender,text,created_at) VALUES(?,?,?,?)', id, sender, text, Date.now());
const orderById = (id) => get('SELECT * FROM orders WHERE id=?', id);
async function orderByToken(t) { const o = await get('SELECT * FROM orders WHERE token=?', t); if (!o) throw new Oops(404, 'We could not find that order.'); return o; }
const publicOrder = (o, items, hasQr) => ({ code: code(o.id), name: o.name, status: o.status, pay: o.pay, payStatus: o.pay_status, ref: o.ref, deliverAt: o.deliver_at, address: o.address, subtotal: o.subtotal, delivery: o.delivery, total: o.total, items, hasQr });
const messagesAfter = (id, after) => all('SELECT id,sender,text,created_at AS at FROM messages WHERE order_id=? AND id>? ORDER BY id LIMIT 300', id, Number(after) || 0);

async function createOrder(b, ctx) {
  const clientRef = clean(b.clientRef, 60);
  if (clientRef.length < 16) throw new Oops(400, 'Please refresh the page and try again.');
  const old = await get('SELECT token FROM orders WHERE client_ref=?', clientRef);
  if (old) return old.token; // a double tap never makes two orders
  const S = await settings();
  if ((S.open ?? '1') !== '1') throw new Oops(409, 'We are closed right now. Please try again later.');
  const name = clean(b.name, 80), address = clean(b.address, 300), note = clean(b.note, 300), when = clean(b.deliverAt, 16);
  const mobile = clean(b.mobile, 20).replace(/[\s()-]/g, '').replace(/^\+?63/, '0');
  if (name.length < 2) throw new Oops(400, 'Please enter your name.');
  if (!/^09\d{9}$/.test(mobile)) throw new Oops(400, 'Please enter a mobile number like 0917 123 4567.');
  if (address.length < 8) throw new Oops(400, 'Please enter your full delivery address.');
  if (!/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(when) || Number.isNaN(Date.parse(when + ':00Z'))) throw new Oops(400, 'Please pick a date and time.');
  if (when < manilaNow()) throw new Oops(400, 'That delivery time has passed. Please pick a later one.');
  if (!['gcash', 'cod'].includes(b.pay)) throw new Oops(400, 'Please choose how you want to pay.');
  if (!Array.isArray(b.items) || !b.items.length || b.items.length > 30) throw new Oops(400, 'Your order is empty.');
  const menu = new Map((await all('SELECT * FROM menu')).map((m) => [m.id, m])), lines = new Map();
  for (const it of b.items) {
    const m = menu.get(String(it?.id)), qty = Number(it?.qty);
    if (!m || !m.available || m.price <= 0) throw new Oops(409, `${m?.name || 'One dish'} is not available right now. Please remove it.`);
    if (!Number.isInteger(qty) || qty < 1 || qty > 50 || lines.has(m.id)) throw new Oops(400, 'Please check the quantities.');
    lines.set(m.id, { m, qty });
  }
  const L = [...lines.values()], subtotal = L.reduce((s, l) => s + l.m.price * l.qty, 0), delivery = Number(S.delivery || 0), total = subtotal + delivery;
  if (Number.isInteger(b.expectedTotal) && b.expectedTotal !== total) throw new Oops(409, 'A price changed. Please refresh and check your order again.');
  const token = hex(20), mine = '(SELECT id FROM orders WHERE token=?)';
  try {
    await DB.batch([ // all of it is saved, or none of it
      st('INSERT INTO orders(token,client_ref,name,mobile,address,deliver_at,note,pay,pay_status,subtotal,delivery,total,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)', token, clientRef, name, mobile, address, when, note, b.pay, b.pay === 'cod' ? 'cash' : 'unpaid', subtotal, delivery, total, Date.now()),
      ...L.map(({ m, qty }) => st(`INSERT INTO items VALUES(${mine},?,?,?)`, token, m.name, m.price, qty)),
      st(`INSERT INTO messages(order_id,sender,text,created_at) SELECT id,'system','Hi! We got your order MC-' || (1000+id) || '. We’ll confirm it soon.',? FROM orders WHERE token=?`, Date.now(), token),
    ]);
  } catch (e) { const again = await get('SELECT token FROM orders WHERE client_ref=?', clientRef); if (again) return again.token; throw e; }
  const { id } = await get('SELECT id FROM orders WHERE token=?', token);
  const fresh = { id, name, status: 'received', pay_status: b.pay === 'cod' ? 'cash' : 'unpaid' };
  await notify(ctx, id, `${dot(id)} NEW ORDER ${code(id)}\n${b.pay === 'cod' ? 'CASH ON DELIVERY' : 'GCASH / QR (not paid yet)'}\n\n${L.map(({ m, qty }) => `${qty} x ${m.name}`).join('\n')}\nTotal: ${peso(total)}\n\n${name}, ${mobile}\n${address}\nFor: ${when.replace('T', ' ')}${note ? `\nNote: ${note}` : ''}`, steps(fresh));
  return token;
}
async function setStatus(o, status) {
  if (!Object.hasOwn(STATUS, status)) throw new Oops(400, 'Unknown status.');
  if (o.status !== status) await DB.batch([st('UPDATE orders SET status=? WHERE id=?', status, o.id), sayStmt(o.id, 'system', STATUS[status][1])]);
}
async function markPaid(o) {
  if (o.pay_status !== 'paid') await DB.batch([st("UPDATE orders SET pay_status='paid' WHERE id=?", o.id), sayStmt(o.id, 'system', 'Payment received. Thank you!')]);
}

// ---------- Messenger relay ----------
const GRAPH = () => ENV.GRAPH_URL || 'https://graph.facebook.com/v24.0';
async function notify(ctx, orderId, text, quick = [], except = '') {
  const m = await run('INSERT INTO outbox(psid,order_id,text,quick,created_at) SELECT psid,?,?,?,? FROM staff WHERE psid<>?', orderId, text.slice(0, 1900), JSON.stringify(quick), Date.now(), except);
  if (m.changes) ctx.waitUntil(flush());
}
async function botSay(ctx, psid, text, quick = [], orderId = null) { await run('INSERT INTO outbox(psid,order_id,text,quick,created_at) VALUES(?,?,?,?,?)', psid, orderId, text.slice(0, 1900), JSON.stringify(quick), Date.now()); ctx.waitUntil(flush()); }
// Buttons under a message. Facebook allows 20 letters each.
const btn = (title, payload) => ({ content_type: 'text', title: [...title].slice(0, 20).join(''), payload });
const DOTS = ['🔴', '🟡', '🟢', '🔵', '🟣', '🟠', '🟤'], dot = (id) => DOTS[id % DOTS.length], first = (o) => o.name.split(/\s+/)[0];
const tagOf = (o) => `${dot(o.id)} ${code(o.id)} ${o.name}`;
const chatBtn = (o) => btn(`${dot(o.id)} ${first(o)}`, `to:${o.id}`), replyBtn = (o) => btn(`💬 Reply to ${first(o)}`, `to:${o.id}`);
const NEXT = { received: ['✅ Confirm', 'confirmed'], confirmed: ['🔥 In the oven', 'cooking'], cooking: ['🛵 On the way', 'on_the_way'], on_the_way: ['🏠 Delivered', 'delivered'] };
const steps = (o) => [...(o.pay_status === 'checking' ? [btn('💰 Paid', `pd:${o.id}`)] : []), ...(NEXT[o.status] ? [btn(NEXT[o.status][0], `st:${o.id}:${NEXT[o.status][1]}`)] : []), replyBtn(o)];
async function graphSend(token, psid, text, quick = []) {
  const r = await fetch(`${GRAPH()}/me/messages`, { method: 'POST', signal: AbortSignal.timeout(12_000), headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` }, body: JSON.stringify({ recipient: { id: psid }, messaging_type: 'RESPONSE', message: quick.length ? { text, quick_replies: quick.slice(0, 13) } : { text } }) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.error) throw new Error(j.error?.message || `Facebook error ${r.status}`);
  return j.message_id;
}
async function flush() {
  const S = await settings(); if (!S.page_token || !S.app_secret) return;
  const now = Date.now(), blocked = new Set((await all('SELECT psid FROM pause WHERE until>?', now)).map((r) => r.psid));
  for (const m of await all("SELECT * FROM outbox WHERE state='waiting' ORDER BY id LIMIT 30")) {
    if (blocked.has(m.psid)) continue;
    if (!(await run("UPDATE outbox SET state='sending', claimed=? WHERE id=? AND state='waiting'", Date.now(), m.id)).changes) continue; // another visit is already sending it
    try {
      const mid = await graphSend(S.page_token, m.psid, m.text, JSON.parse(m.quick || '[]'));
      await DB.batch([st("UPDATE outbox SET state='sent', error=NULL WHERE id=?", m.id), st('DELETE FROM pause WHERE psid=?', m.psid), ...(mid && m.order_id ? [st('INSERT OR REPLACE INTO relay VALUES(?,?)', mid, m.order_id)] : [])]);
    } catch (e) { // wait longer after each failure, up to 30 minutes
      blocked.add(m.psid); const n = ((await get('SELECT n FROM pause WHERE psid=?', m.psid))?.n || 0) + 1;
      await DB.batch([st("UPDATE outbox SET state='waiting', error=? WHERE id=?", String(e.message).slice(0, 300), m.id), st('INSERT OR REPLACE INTO pause VALUES(?,?,?)', m.psid, n, Date.now() + Math.min(30, 2 ** (n - 1)) * 60_000)]);
    }
  }
}
const COMMANDS = { '/confirm': 'confirmed', '/cook': 'cooking', '/way': 'on_the_way', '/done': 'delivered', '/cancel': 'cancelled' };
const HELP = 'How to use:\n1. Tap “Reply to ...” under a message. Then everything you type goes to that customer.\n2. Type an order number, like 1003, to switch to that customer.\n3. If I’m not sure who a message is for, I’ll ask before sending.\n\nTap the buttons to move an order along, or type /confirm /paid /cook /way /done /cancel\n\nSend "orders" to see active orders, "exit" to stop chatting.\nSend "open" every morning so Facebook keeps delivering your alerts.';
const lastMsg = async () => (await get('SELECT COALESCE(MAX(id),0) n FROM messages')).n;
async function setFocus(psid, orderId) { await run("INSERT INTO focus(psid,order_id,last_msg,at,pending) VALUES(?,?,?,?,NULL) ON CONFLICT(psid) DO UPDATE SET order_id=excluded.order_id, last_msg=excluded.last_msg, at=excluded.at, pending=NULL", psid, orderId, await lastMsg(), Date.now()); }
const activeOrders = () => all("SELECT * FROM orders WHERE status NOT IN ('delivered','cancelled') ORDER BY id DESC LIMIT 12");
async function toCustomer(ctx, psid, o, body, mid) {
  await DB.batch([sayStmt(o.id, 'shop', body), ...(mid ? [st('INSERT OR REPLACE INTO relay VALUES(?,?)', mid, o.id)] : [])]);
  await notify(ctx, o.id, `${tagOf(o)}\n(a teammate replied) ${body}`, [], psid);
}
async function openChat(ctx, psid, o) { // switch to one customer and show the last few messages
  const recent = (await all("SELECT sender,text FROM messages WHERE order_id=? AND sender<>'system' ORDER BY id DESC LIMIT 6", o.id)).reverse();
  await setFocus(psid, o.id);
  return botSay(ctx, psid, `Now chatting with ${tagOf(o)}\n${recent.length ? '\n' + recent.map((m) => `${m.sender === 'shop' ? 'You' : first(o)}: ${m.text.slice(0, 200)}`).join('\n') + '\n' : ''}\nEverything you type goes to ${first(o)}.`, steps(o).slice(0, -1), o.id);
}
async function onMessenger(ev, ctx, S) {
  const psid = ev.sender?.id, msg = ev.message;
  if (!psid || !msg?.mid || msg.is_echo) return;
  if (!(await run('INSERT OR IGNORE INTO seen VALUES(?,?)', msg.mid, Date.now())).changes) return; // Facebook sometimes sends twice
  const text = clean(msg.text, 1000), linked = await get('SELECT 1 x FROM staff WHERE psid=?', psid), link = text.match(/^link\s+(\S+)$/i);
  if (link) {
    try { await limit('link:' + psid, 5, 3600e3); } catch { return; }
    if (!same(link[1], S.staff_code)) return botSay(ctx, psid, 'That code is not right.');
    await run('INSERT OR IGNORE INTO staff VALUES(?,?)', psid, Date.now());
    return botSay(ctx, psid, 'Linked! New orders will arrive here.\n\n' + HELP);
  }
  if (!linked) return; // never show orders to anyone who is not staff
  await run('DELETE FROM pause WHERE psid=?', psid); // they just wrote to us, so Facebook allows alerts again
  if (/^unlink$/i.test(text)) { await DB.batch([st("DELETE FROM outbox WHERE psid=? AND state='waiting'", psid), st('DELETE FROM staff WHERE psid=?', psid), st('DELETE FROM focus WHERE psid=?', psid)]); return; }
  if (/^(open|help|\/help)$/i.test(text)) return botSay(ctx, psid, /^open$/i.test(text) ? 'Good to go. Order alerts are on.' : HELP);
  if (/^\/?orders$/i.test(text)) {
    const list = await all("SELECT * FROM orders WHERE status NOT IN ('delivered','cancelled') ORDER BY id DESC LIMIT 15");
    return botSay(ctx, psid, list.length ? list.map((o) => `${tagOf(o)}\n    ${peso(o.total)}, ${STATUS[o.status]?.[0] || 'New'}, ${o.pay === 'cod' ? 'cash' : o.pay_status}`).join('\n') + '\n\nTap a customer to chat:' : 'No active orders.', list.slice(0, 13).map(chatBtn));
  }
  if (/^exit$/i.test(text)) { await run('DELETE FROM focus WHERE psid=?', psid); return botSay(ctx, psid, 'OK. You’re not chatting with anyone now.'); }

  // a button was tapped
  const tap = /^(to|pd|st):(\d{1,9})(?::([a-z_]+))?$/.exec(msg.quick_reply?.payload || '');
  if (tap) {
    const o = await orderById(Number(tap[2])); if (!o) return botSay(ctx, psid, 'That order was deleted.');
    if (tap[1] === 'pd') { if (o.pay === 'cod') return botSay(ctx, psid, `${tagOf(o)} is cash on delivery.`); await markPaid(o); const n = await orderById(o.id); return botSay(ctx, psid, `${tagOf(o)}\nMarked as paid.`, steps(n), o.id); }
    if (tap[1] === 'st') { await setStatus(o, tap[3]); const n = await orderById(o.id); return botSay(ctx, psid, `${tagOf(o)}\nNow: ${STATUS[n.status][0]}`, steps(n), o.id); }
    const f = await get('SELECT pending FROM focus WHERE psid=?', psid);
    if (f?.pending) { await setFocus(psid, o.id); await toCustomer(ctx, psid, o, f.pending); return botSay(ctx, psid, `Sent to ${tagOf(o)}. Keep typing to chat with ${first(o)}.`, [], o.id); }
    return openChat(ctx, psid, o);
  }
  const only = text.match(/^(?:MC-?)?(\d{4,9})$/i); // just an order number: switch to that customer
  if (only) { const o = await orderById(Number(only[1]) - 1000); if (o) return openChat(ctx, psid, o); }

  let body = text, order; const tag = text.match(/^MC-?(\d{4,9})\b[:,]?\s*/i);
  if (tag) { order = await orderById(Number(tag[1]) - 1000); body = text.slice(tag[0].length); }
  else if (msg.reply_to?.mid) { const r = await get('SELECT order_id FROM relay WHERE mid=?', msg.reply_to.mid); if (r) order = await orderById(r.order_id); }
  if (!order && !tag) { // plain message: use the open chat, unless someone else wrote in the meantime
    const f = await get('SELECT * FROM focus WHERE psid=?', psid);
    if (f?.order_id && f.at > Date.now() - 2 * 3600e3) {
      const other = !text.startsWith('/') && await get("SELECT 1 x FROM messages WHERE id>? AND sender='customer' AND order_id<>? LIMIT 1", f.last_msg, f.order_id);
      if (!other) order = await orderById(f.order_id);
    }
  }
  if (!body) return botSay(ctx, psid, 'Not sent. Only text works here for now.');
  if (!order) {
    const list = await activeOrders();
    if (!list.length) return botSay(ctx, psid, 'Not sent. There are no active orders right now.');
    if (tag || body.startsWith('/')) return botSay(ctx, psid, 'Which order? Tap one, then try again.', list.map(chatBtn));
    await run("INSERT INTO focus(psid,pending) VALUES(?,?) ON CONFLICT(psid) DO UPDATE SET pending=excluded.pending", psid, body);
    return botSay(ctx, psid, `Not sent yet. Who is this for?\n\n“${body.slice(0, 300)}”`, list.map(chatBtn));
  }
  const cmd = body.toLowerCase();
  if (cmd === '/paid') { if (order.pay === 'cod') return botSay(ctx, psid, `${code(order.id)} is cash on delivery.`); await markPaid(order); return botSay(ctx, psid, `${tagOf(order)}\nMarked as paid.`, steps(await orderById(order.id)), order.id); }
  if (Object.hasOwn(COMMANDS, cmd)) { await setStatus(order, COMMANDS[cmd]); return botSay(ctx, psid, `${tagOf(order)}\nNow: ${STATUS[COMMANDS[cmd]][0]}`, steps(await orderById(order.id)), order.id); }
  if (body.startsWith('/')) return botSay(ctx, psid, 'I don’t know that shortcut. Send "help" to see them.');
  await toCustomer(ctx, psid, order, body, msg.mid); await setFocus(psid, order.id);
}
async function graph(pathname, method, token, secret) {
  let r; try { r = await fetch(`${GRAPH()}/${pathname}${pathname.includes('?') ? '&' : '?'}appsecret_proof=${hmac(secret, token)}`, { method, signal: AbortSignal.timeout(12_000), headers: { authorization: `Bearer ${token}` } }); } catch { throw new Oops(502, 'Could not reach Facebook. Please try again.'); }
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.error) {
    const msg = j.error?.message || `error ${r.status}`, c = j.error?.code, e = new Oops(400, 'Facebook said: ' + msg);
    if (/appsecret_proof/i.test(msg)) e.message = 'The App secret does not match this token. Copy it again from App settings > Basic, from the same app that made the token.';
    else if (c === 190) e.message = 'Facebook does not accept that Page access token. Click Generate again in Meta and paste the new one.';
    else e.noPermission = c === 10 || c === 3 || (c >= 200 && c <= 299) || (c === 100 && /permission|pages_/i.test(msg)); // the key is real, it just may not do this one thing
    throw e;
  }
  return j;
}

// ---------- owner page ----------
async function hashPassword(pw, salt) {
  const key = await globalThis.crypto.subtle.importKey('raw', new TextEncoder().encode(pw), 'PBKDF2', false, ['deriveBits']);
  return Buffer.from(await globalThis.crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: Buffer.from(salt, 'hex'), iterations: 20_000 }, key, 256)).toString('hex');
}
async function passwordStmt(pw) {
  if (typeof pw !== 'string' || pw.trim().length < 10 || pw.length > 200) throw new Oops(400, 'Use at least 10 characters for the password.');
  const salt = hex(16); return putSetting('pw', `${salt}:${await hashPassword(pw.trim(), salt)}`);
}
async function startSession() {
  const t = hex(32); await run('INSERT INTO sessions VALUES(?,?)', sha(t), Date.now() + 7 * 864e5);
  return { 'set-cookie': `mc_admin=${t}; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=604800` };
}
async function needAdmin(req) {
  const t = /(?:^|;\s*)mc_admin=([a-f0-9]{64})/.exec(req.headers.get('cookie') || '')?.[1];
  if (!t || !(await get('SELECT 1 x FROM sessions WHERE hash=? AND exp>?', sha(t), Date.now()))) throw new Oops(401, 'Please log in.');
  return sha(t);
}
const TYPES = { png: 'image/png', jpg: 'image/jpeg', webp: 'image/webp' }, PHOTO = /^[a-f0-9]{24}\.(png|jpg|webp)$/, HOME_PICS = ['hero', 'box', 'crust', 'grandma', 'popup'];
const sniff = (b) => { const h = Buffer.from(b.subarray(0, 12)); return h.subarray(0, 4).toString('hex') === '89504e47' ? 'png' : h.subarray(0, 3).toString('hex') === 'ffd8ff' ? 'jpg' : h.subarray(8, 12).toString() === 'WEBP' ? 'webp' : null; };
async function readImage(req) {
  if (!/^image\//.test(req.headers.get('content-type') || '')) throw new Oops(415, 'Please choose an image.');
  const b = await bytes(req, 5_000_000), type = sniff(b); if (!type) throw new Oops(400, 'Please use a JPG, PNG or WebP image.'); return { b, type };
}
async function savePhoto(req) { const { b, type } = await readImage(req), name = `${hex(12)}.${type}`; await KV.put(name, b); return name; }
const dropPhoto = async (v) => { const n = String(v || '').replace('/photos/', ''); if (PHOTO.test(n)) await KV.delete(n); };
async function showPhoto(name, cache) { const b = await KV.get(name, 'stream'); if (!b) throw new Oops(404, 'Photo not found.'); return new Response(b, { headers: { 'content-type': TYPES[name.split('.')[1]], 'cache-control': cache, 'x-content-type-options': 'nosniff' } }); }
const POPUP = { on: true, tag: 'Hello!', title: 'Lasagna night?', text: 'Pick a tray, tell us when, and we’ll bake it fresh for you.', button: 'Order now', go: 'menu', often: 'day', version: 1 };
const popup = (S) => { try { return { ...POPUP, ...JSON.parse(S.popup || '{}'), img: S.pic_popup || '/img/popup.jpg' }; } catch { return POPUP; } };
function dish(it) {
  const d = { name: clean(it?.name, 60), descr: clean(it?.descr, 120), section: clean(it?.section, 40), price: Number(it?.price) };
  if (!d.name) throw new Oops(400, 'Each dish needs a name.');
  if (!d.section) throw new Oops(400, `Please choose a group for ${d.name}.`);
  if (!Number.isInteger(d.price) || d.price < 0 || d.price > 1_000_000) throw new Oops(400, `Please type a whole-number price for ${d.name}.`);
  return d;
}
const TABLES = {
  menu: 'id,section,name,descr,price,img,available,sort', orders: 'id,token,client_ref,name,mobile,address,deliver_at,note,pay,pay_status,ref,status,subtotal,delivery,total,created_at,admin_seen',
  items: 'order_id,name,price,qty', messages: 'id,order_id,sender,text,created_at', staff: 'psid,created_at', relay: 'mid,order_id', settings: 'k,v',
};
const PRIVATE = "('pw','rev','schema')"; // these stay with each site
async function restore(b) {
  if (b?.app !== 'moms-casserole' || b.v !== 2 || Object.keys(TABLES).some((t) => !Array.isArray(b.tables?.[t]))) throw new Oops(400, 'That is not a Mom’s Casserole backup.');
  const work = ['items', 'messages', 'relay', 'outbox', 'focus', 'orders', 'menu', 'staff'].map((t) => st(`DELETE FROM ${t}`)); work.push(st(`DELETE FROM settings WHERE k NOT IN ${PRIVATE}`));
  for (const [t, c] of Object.entries(TABLES)) {
    const cols = c.split(','), rows = b.tables[t].map((r) => cols.map((k) => (['string', 'number'].includes(typeof r?.[k]) ? r[k] : null)));
    for (let i = 0; i < rows.length; i += 200) work.push(st(`INSERT OR IGNORE INTO ${t}(${c}) SELECT ${cols.map((_, n) => `json_extract(value,'$[${n}]')`).join(',')} FROM json_each(?)${t === 'settings' ? ` WHERE json_extract(value,'$[0]') NOT IN ${PRIVATE}` : ''}`, JSON.stringify(rows.slice(i, i + 200))));
  }
  try { await DB.batch(work); } catch (e) { console.error(e); throw new Oops(400, 'That backup is damaged. Nothing was changed.'); }
}

// ---------- routes ----------
async function api(req, url, ctx) {
  const p = url.pathname, GET = req.method === 'GET', POST = req.method === 'POST', ip = req.headers.get('cf-connecting-ip') || 'local'; let m;
  if (GET && p === '/api/health') return send({ ok: true });
  if (GET && p === '/api/shop') {
    const [menu, S] = await Promise.all([all('SELECT id,section,name,descr,price,img,available FROM menu ORDER BY sort'), settings()]);
    return send({ menu, delivery: Number(S.delivery || 0), open: (S.open ?? '1') === '1', page: S.page || '', now: manilaNow(), popup: popup(S), pics: Object.fromEntries(HOME_PICS.filter((k) => S['pic_' + k]).map((k) => [k, S['pic_' + k]])) });
  }
  if (POST && p === '/api/orders') { await limit('order:' + ip, 15, 3600e3); return send({ token: await createOrder(await json(req), ctx) }); }
  if ((m = p.match(/^\/api\/orders\/([a-f0-9]{40})(?:\/(message|ref|qr))?$/))) {
    const o = await orderByToken(m[1]);
    if (GET && !m[2]) {
      const [items, messages, qr] = await Promise.all([all('SELECT name,price,qty FROM items WHERE order_id=?', o.id), messagesAfter(o.id, url.searchParams.get('after')), get("SELECT v FROM settings WHERE k='qr'")]);
      return send({ order: publicOrder(o, items, Boolean(qr?.v)), messages });
    }
    if (GET && m[2] === 'qr') { const qr = await get("SELECT v FROM settings WHERE k='qr'"); if (!qr?.v) throw new Oops(404, 'No QR yet.'); return showPhoto(qr.v, 'no-store'); }
    if (POST && m[2] === 'message') {
      const text = clean((await json(req)).text, 1000); if (!text) throw new Oops(400, 'Type a message first.');
      await limit('msg:' + o.id, 20, 300e3);
      const [r] = await DB.batch([sayStmt(o.id, 'customer', text), st('UPDATE orders SET admin_seen=0 WHERE id=?', o.id)]);
      await notify(ctx, o.id, `${tagOf(o)}\n${text}`, [replyBtn(o)]); return send({ id: r.meta.last_row_id });
    }
    if (POST && m[2] === 'ref') {
      const ref = clean((await json(req)).ref, 40).replace(/[\s-]/g, '').toUpperCase();
      if (o.pay !== 'gcash' || o.pay_status === 'paid') throw new Oops(409, 'This order does not need a payment.');
      if (o.status === 'cancelled') throw new Oops(409, 'This order was cancelled. Please don’t send a payment.');
      if (!/^[A-Z0-9]{6,30}$/.test(ref)) throw new Oops(400, 'Please type the reference number from your receipt.');
      await limit('ref:' + o.id, 8, 3600e3);
      const used = await get('SELECT id FROM orders WHERE ref=? AND id<>?', ref, o.id);
      await DB.batch([st("UPDATE orders SET ref=?, pay_status='checking', admin_seen=0 WHERE id=?", ref, o.id), sayStmt(o.id, 'system', `We got your reference number ${ref}. We’re checking your payment.`)]);
      await notify(ctx, o.id, `${tagOf(o)}\nSays they PAID ${peso(o.total)}\nReference: ${ref}${used ? `\nWARNING: ${code(used.id)} already used this number.` : ''}\n\nCheck your own GCash or bank history first, then tap Paid.`, steps({ ...o, pay_status: 'checking' }));
      return send({ ok: true });
    }
  }
  if (p === '/api/messenger') {
    const S = await settings();
    if (GET) {
      const q = url.searchParams;
      if (q.get('hub.mode') === 'subscribe' && same(q.get('hub.verify_token'), S.verify_token)) return new Response(q.get('hub.challenge') || '', { headers: { 'content-type': 'text/plain' } });
      throw new Oops(403, 'Wrong verify token.');
    }
    if (POST) {
      if (!S.app_secret) throw new Oops(503, 'Messenger is not set up.');
      const raw = await bytes(req, 1_000_000);
      if (!same(req.headers.get('x-hub-signature-256') || '', 'sha256=' + hmac(S.app_secret, raw))) throw new Oops(403, 'Bad signature.');
      const data = JSON.parse(new TextDecoder().decode(raw));
      if (Date.now() - Number(S.webhook_seen || 0) > 60_000) await putSetting('webhook_seen', Date.now()).run();
      if (data.object === 'page') for (const e of data.entry || []) for (const ev of e.messaging || []) { try { await onMessenger(ev, ctx, S); } catch (err) { console.error('Messenger event failed:', err); } }
      ctx.waitUntil(flush()); return send({ ok: true });
    }
  }
  if (p === '/api/admin/state' && GET) return send({ ready: Boolean(await get("SELECT 1 x FROM settings WHERE k='pw'")) });
  if (POST && p === '/api/admin/setup') { // first visit only: choose the owner password with the setup code
    await limit('login:' + ip, 8, 900e3); const b = await json(req);
    if (await get("SELECT 1 x FROM settings WHERE k='pw'")) throw new Oops(409, 'The password is already set. Please log in.');
    if (!ENV.SETUP_CODE || !same(clean(b.code, 80).toLowerCase(), ENV.SETUP_CODE)) throw new Oops(401, 'That setup code is not right.');
    await (await passwordStmt(b.password)).run(); return send({ ok: true }, 200, await startSession());
  }
  if (POST && p === '/api/admin/login') {
    await limit('login:' + ip, 8, 900e3); const pw = clean((await json(req)).password, 200), S = await get("SELECT v FROM settings WHERE k='pw'"), [salt, want] = (S?.v || ':').split(':');
    if (!want || !same(await hashPassword(pw, salt), want)) throw new Oops(401, 'Wrong password.');
    return send({ ok: true }, 200, await startSession());
  }
  if (p.startsWith('/api/admin/')) {
    const session = await needAdmin(req);
    if (POST && p === '/api/admin/logout') { await json(req); await run('DELETE FROM sessions WHERE hash=?', session); return send({ ok: true }); }
    if (POST && p === '/api/admin/password') { const b = await json(req); await limit('change:' + ip, 8, 900e3); const [salt, want] = (await get("SELECT v FROM settings WHERE k='pw'")).v.split(':'); if (!same(await hashPassword(clean(b.old, 200), salt), want)) throw new Oops(400, 'Your current password is not right.'); await DB.batch([await passwordStmt(b.password), st('DELETE FROM sessions WHERE hash<>?', session)]); return send({ ok: true }); }
    if (GET && p === '/api/admin/orders') {
      const rev = (await get("SELECT v FROM settings WHERE k='rev'")).v; if (url.searchParams.get('rev') === String(rev)) return send({ same: true });
      const [orders, items, staff, wait, S] = await Promise.all([all('SELECT * FROM orders ORDER BY id DESC LIMIT 100'), all('SELECT order_id,name,price,qty FROM items WHERE order_id IN (SELECT id FROM orders ORDER BY id DESC LIMIT 100)'), get('SELECT COUNT(*) n FROM staff'), get("SELECT COUNT(*) n, MAX(error) error FROM outbox WHERE state='waiting'"), settings()]);
      const by = Map.groupBy(items, (i) => i.order_id);
      return send({ rev, orders: orders.map((o) => ({ id: o.id, ...publicOrder(o, (by.get(o.id) || []).map(({ name, price, qty }) => ({ name, price, qty })), Boolean(S.qr)), mobile: o.mobile, note: o.note, unread: !o.admin_seen, createdAt: o.created_at })), messenger: { on: Boolean(S.page_token && S.app_secret), staff: staff.n, waiting: wait.n, error: wait.error || '' } });
    }
    if (POST && (m = p.match(/^\/api\/admin\/orders\/(\d{1,9})\/delete$/))) { // removes the order, its chat and its unsent alerts for good
      await json(req); const id = Number(m[1]); if (!(await orderById(id))) throw new Oops(404, 'That order was already deleted.');
      await DB.batch([...['items', 'messages', 'relay', 'outbox', 'focus'].map((t) => st(`DELETE FROM ${t} WHERE order_id=?`, id)), st('DELETE FROM orders WHERE id=?', id)]); return send({ ok: true });
    }
    if ((m = p.match(/^\/api\/admin\/orders\/(\d{1,9})$/))) {
      const o = await orderById(Number(m[1])); if (!o) throw new Oops(404, 'Order not found.');
      if (GET) { if (!o.admin_seen) await run('UPDATE orders SET admin_seen=1 WHERE id=?', o.id); return send({ messages: await messagesAfter(o.id, 0) }); }
      if (POST) {
        const b = await json(req);
        if (b.status) await setStatus(o, String(b.status));
        if (b.paid === true) { if (o.pay === 'cod') throw new Oops(409, 'This order is cash on delivery.'); await markPaid(o); }
        if (b.text !== undefined) { const t = clean(b.text, 1000); if (!t) throw new Oops(400, 'Type a message first.'); await sayStmt(o.id, 'shop', t).run(); }
        return send({ ok: true });
      }
    }
    if (p === '/api/admin/settings') {
      if (GET) { const S = await settings(); return send({ delivery: Number(S.delivery || 0), open: (S.open ?? '1') === '1', page: S.page || '', hasQr: Boolean(S.qr) }); }
      const b = await json(req), fee = Number(b.delivery), page = clean(b.page, 80);
      if (!Number.isInteger(fee) || fee < 0 || fee > 100000) throw new Oops(400, 'Delivery fee must be a whole number.');
      if (page && !/^[A-Za-z0-9.]{3,80}$/.test(page)) throw new Oops(400, 'Type only the page username, like momscasserole.');
      await DB.batch([putSetting('delivery', fee), putSetting('open', b.open ? '1' : '0'), putSetting('page', page)]); return send({ ok: true });
    }
    if (GET && p === '/api/admin/backup') {
      const names = Object.keys(TABLES), res = await DB.batch(names.map((t) => st(`SELECT ${TABLES[t]} FROM ${t}${t === 'settings' ? ` WHERE k NOT IN ${PRIVATE}` : ''}`)));
      return send({ app: 'moms-casserole', v: 2, made: new Date().toISOString(), tables: Object.fromEntries(names.map((t, i) => [t, res[i].results])) });
    }
    if (POST && p === '/api/admin/restore') { await restore(await json(req, 20_000_000)); return send({ ok: true }); }
    if (POST && (m = p.match(/^\/api\/admin\/photo\/([a-z0-9.]+)$/)) && PHOTO.test(m[1])) { const { b } = await readImage(req); await KV.put(m[1], b); return send({ ok: true }); }
    if (POST && p === '/api/admin/popup') {
      const b = await json(req), v = { on: Boolean(b.on), tag: clean(b.tag, 24), title: clean(b.title, 50), text: clean(b.text, 200), button: clean(b.button, 30), go: b.go === 'messenger' ? 'messenger' : 'menu', often: b.often === 'visit' ? 'visit' : 'day', version: Date.now() };
      if (!v.title || !v.button) throw new Oops(400, 'The pop-up needs a headline and a button.');
      if (v.go === 'messenger' && !(await settings()).page) throw new Oops(400, 'Add your Facebook page username in Shop settings first.');
      await putSetting('popup', JSON.stringify(v)).run(); return send({ popup: v });
    }
    if (p === '/api/admin/messenger') {
      const S = await settings();
      if (GET) return send({ saved: Boolean(S.page_token && S.app_secret), name: S.page_name || '', seen: Number(S.webhook_seen || 0), staff: (await get('SELECT COUNT(*) n FROM staff')).n, staffCode: S.staff_code, verifyToken: S.verify_token });
      const b = await json(req), token = clean(b.token, 600).replace(/\s/g, '') || S.page_token, secret = clean(b.secret, 100).replace(/\s/g, '') || S.app_secret;
      if (!token || !secret) throw new Oops(400, 'Paste both the Page access token and the App secret.');
      // Messenger tokens often may not read the page name or subscribe the page. That is fine: only wrong keys should stop us.
      let name = '', subscribed = true;
      try { name = (await graph('me?fields=name', 'GET', token, secret)).name || ''; } catch (e) { if (!e.noPermission) throw e; }
      try { await graph('me/subscribed_apps?subscribed_fields=messages', 'POST', token, secret); } catch (e) { if (!e.noPermission) throw e; subscribed = false; }
      await DB.batch([putSetting('page_token', token), putSetting('app_secret', secret), putSetting('page_name', clean(name, 100)), st('DELETE FROM pause')]); ctx.waitUntil(flush()); return send({ name, subscribed });
    }
    if (POST && p === '/api/admin/messenger/test') {
      await json(req); const S = await settings(); if (!S.page_token) throw new Oops(400, 'Connect your page first.');
      const list = await all('SELECT psid FROM staff LIMIT 20'); if (!list.length) throw new Oops(400, 'Nobody is linked yet. Do the link step first.');
      try { for (const x of list) await graphSend(S.page_token, x.psid, 'Test from your website. Messenger is working!'); } catch (e) { throw new Oops(400, 'Facebook said: ' + e.message); } return send({ ok: true });
    }
    if (POST && p === '/api/admin/menu') {
      const b = await json(req, 200_000); if (!Array.isArray(b.items) || !b.items.length || b.items.length > 200) throw new Oops(400, 'Bad request.');
      await DB.batch(b.items.map((it, i) => { const d = dish(it); return st('UPDATE menu SET name=?, descr=?, section=?, price=?, sort=? WHERE id=?', d.name, d.descr, d.section, d.price, i, String(it.id)); })); return send({ ok: true });
    }
    if (POST && p === '/api/admin/menu/add') {
      const d = dish(await json(req)), id = 'dish-' + hex(6); if ((await get('SELECT COUNT(*) n FROM menu')).n >= 200) throw new Oops(409, 'The menu is full.');
      await run("INSERT INTO menu(id,section,name,descr,price,img,sort) VALUES(?,?,?,?,?,'',(SELECT COALESCE(MAX(sort),0)+1 FROM menu))", id, d.section, d.name, d.descr, d.price); return send({ id });
    }
    if (POST && (m = p.match(/^\/api\/admin\/menu\/([a-z0-9-]{1,60})\/(photo|available|delete)$/))) {
      const row = await get('SELECT * FROM menu WHERE id=?', m[1]); if (!row) throw new Oops(404, 'That dish was already deleted.');
      if (m[2] === 'photo') { const img = '/photos/' + await savePhoto(req); await run('UPDATE menu SET img=? WHERE id=?', img, row.id); ctx.waitUntil(dropPhoto(row.img)); return send({ img }); }
      const b = await json(req);
      if (m[2] === 'available') await run('UPDATE menu SET available=? WHERE id=?', b.available ? 1 : 0, row.id); else { await run('DELETE FROM menu WHERE id=?', row.id); ctx.waitUntil(dropPhoto(row.img)); }
      return send({ ok: true });
    }
    if (POST && (m = p.match(/^\/api\/admin\/home-photo\/([a-z]+)$/)) && HOME_PICS.includes(m[1])) { const k = 'pic_' + m[1], old = await get('SELECT v FROM settings WHERE k=?', k), img = '/photos/' + await savePhoto(req); await putSetting(k, img).run(); ctx.waitUntil(dropPhoto(old?.v)); return send({ img }); }
    if (p === '/api/admin/qr') {
      const old = await get("SELECT v FROM settings WHERE k='qr'");
      if (GET) { if (!old?.v) throw new Oops(404, 'No QR yet.'); return showPhoto(old.v, 'no-store'); }
      const name = await savePhoto(req); await putSetting('qr', name).run(); ctx.waitUntil(dropPhoto(old?.v)); return send({ ok: true });
    }
  }
  throw new Oops(404, 'Not found.');
}

export default {
  async fetch(req, env, ctx) {
    ({ DB, KV } = env); ENV = env; const url = new URL(req.url);
    try {
      if (url.pathname === '/') return env.ASSETS.fetch(new Request(new URL('/index.html', url), req));
      if (url.pathname.startsWith('/photos/')) {
        const name = url.pathname.slice(8); if (!PHOTO.test(name) || req.method !== 'GET') throw new Oops(404, 'Photo not found.');
        const key = new Request(url.origin + url.pathname), hit = await caches.default.match(key); if (hit) return hit;
        const r = await showPhoto(name, 'public, max-age=31536000, immutable'); ctx.waitUntil(caches.default.put(key, r.clone())); return r;
      }
      if (!url.pathname.startsWith('/api/')) return env.ASSETS.fetch(req);
      try { await (ready ||= setup()); } catch (e) { ready = undefined; throw e; }
      return await api(req, url, ctx);
    } catch (e) {
      if (!(e instanceof Oops)) console.error(e);
      return send({ error: e instanceof Oops ? e.message : 'Something went wrong. Please try again.' }, e instanceof Oops ? e.code : 500);
    }
  },
  async scheduled(ev, env) {
    ({ DB, KV } = env); ENV = env; await setup(); const now = Date.now();
    await run("UPDATE outbox SET state='waiting' WHERE state='sending' AND claimed<?", now - 120_000); await flush();
    if (ev.cron !== '*/5 * * * *') await DB.batch([st('DELETE FROM seen WHERE created_at<?', now - 7 * 864e5), st('DELETE FROM limits WHERE at<?', now - 864e5), st('DELETE FROM sessions WHERE exp<?', now), st("DELETE FROM outbox WHERE state='sent' AND created_at<?", now - 7 * 864e5)]); // daily tidy-up
  },
};
