// Pop-up ad. Edit it on the owner page, under "Pop-up ad".
import { el, shop, store, cart } from '/app.js';
export function showPopup(p, page, onclose) {
  const m = page && `https://m.me/${page}?text=${encodeURIComponent('Hi! I have a question about your menu.')}`;
  const d = el('dialog', { class: 'pop', 'aria-labelledby': 'pop-t', onclose: () => { d.remove(); onclose?.(); }, onclick: (e) => { if (e.target === d) d.close(); } },
    el('img', { class: 'pop-mom', src: '/img/mini-mom.webp', alt: '' }),
    el('div', { class: 'pop-card' }, el('button', { class: 'pop-x', type: 'button', 'aria-label': 'Close', onclick: () => d.close() }, '×'),
      el('div', { class: 'pop-pic' }, el('img', { src: p.img || '/img/popup.jpg', alt: '' }), p.tag && el('span', {}, p.tag)),
      el('div', { class: 'pop-copy' }, el('h2', { id: 'pop-t', class: 'up' }, p.title), p.text && el('p', {}, p.text),
        el('a', p.go === 'messenger' && m ? { class: 'btn wide', href: m, target: '_blank', rel: 'noopener' } : { class: 'btn wide', href: '/menu.html', onclick: (e) => { if (location.pathname === '/menu.html') { e.preventDefault(); d.close(); } } }, p.button),
        p.go !== 'messenger' && m && el('a', { class: 'btn k wide', href: m, target: '_blank', rel: 'noopener' }, 'Chat on Messenger'),
        el('button', { class: 'link', type: 'button', onclick: () => d.close() }, 'No thanks')))) ;
  document.body.append(d); d.showModal(); return d;
}
if (['/', '/index.html', '/menu.html'].includes(location.pathname)) shop().then((s) => {
  const p = s.popup; if (!p?.on || !s.open || cart.count()) return;
  const today = `${s.now.slice(0, 10)}:${p.version}`;
  try { if (p.often === 'visit' ? sessionStorage.getItem('mc_pop') === String(p.version) : store.get('mc_pop') === today) return; } catch { return; }
  const wait = () => { if (document.querySelector('.loader') || document.hidden) return setTimeout(wait, 400); setTimeout(() => { if (cart.count() || document.querySelector('dialog[open]')) return; store.set('mc_pop', today); try { sessionStorage.setItem('mc_pop', p.version); } catch { /* ignore */ } showPopup(p, s.page); }, 2000); };
  wait();
}).catch(() => {});
