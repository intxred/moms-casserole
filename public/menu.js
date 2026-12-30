import { $, el, shop, dishCard, cart } from '/app.js';
const bar = $('#bar');
const draw = () => { const n = cart.count(); bar.hidden = !n; bar.firstChild.textContent = `Checkout (${n} ${n === 1 ? 'item' : 'items'})`; };
draw(); document.addEventListener('cart', draw);
shop().then((s) => {
  [...new Set(s.menu.map((m) => m.section))].forEach((name, i) => {
    $('#pills').append(el('a', { class: 'btn ' + (i ? 'y' : 'k'), href: '#s' + i }, name));
    $('#menu').append(el('section', { class: 'sect', id: 's' + i }, el('div', { class: 'head' }, el('h2', { class: 'up' }, name)), el('div', { class: 'cards' }, s.menu.filter((m) => m.section === name).map((m) => dishCard(m, s.open)))));
  });
}).catch((e) => $('#menu').append(el('p', { class: 'err' }, e.message)));
