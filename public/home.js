import { $, el, shop, dishCard } from '/app.js';
shop().then((s) => { // your own uploaded top photo fills the whole header
  if (s.pics.hero) { const h = $('#hero'); h.className = 'hero-pic'; h.src = s.pics.hero; h.alt = 'Mom’s Casserole'; }
  for (const k of ['box', 'crust', 'grandma']) if (s.pics[k]) $(`img[src="/img/${k}.jpg"]`).src = s.pics[k];
  $('#best').append(...s.menu.slice(0, 4).map((m) => dishCard(m, s.open)));
}).catch((e) => $('#best').append(el('p', { class: 'err' }, e.message)));
