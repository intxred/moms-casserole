// Mini Mom mascot + 3-second loading screen. Everything is drawn on one 1920 x 1080 canvas, so every frame lines up.
(() => {
  const K = '#0D0D0D', R = '#E10600', Y = '#FFC800', W = '#FFFFFF', O = '#F09A00';
  const heart = 'M0 14C-34 -8 -16 -36 0 -18C16 -36 34 -8 0 14Z';
  const S = `stroke="${K}" stroke-width="10" stroke-linejoin="round" stroke-linecap="round"`;
  let sq = ''; for (let i = -40; i < 80; i++) sq += `M${i * 40} ${i % 2 ? 40 : 0}h40v40h-40z`;
  const layer = (y, h, c) => `<path d="M770 ${y}q25 -9 50 0t50 0t50 0t50 0t50 0t50 0t50 0t50 0V${y + h + 12}H770Z" fill="${c}"/>`;
  const mitt = (x, d) => `<g transform="translate(${x} 712) scale(${d} 1)"><path d="M-34 -34C-34 -62 20 -66 26 -36L30 26C30 54 -32 56 -34 28Z" fill="${W}" ${S}/><path d="M14 -14C34 -36 58 -18 46 2C40 14 26 16 16 14" fill="${W}" ${S}/><path d="M-33 34H29" stroke="${R}" stroke-width="12"/></g>`;
  const head = `<circle cx="960" cy="240" r="58" fill="${K}"/><ellipse cx="960" cy="418" rx="174" ry="158" fill="${K}"/>
    <ellipse cx="960" cy="458" rx="138" ry="124" fill="${W}"/>
    <path d="M818 470C806 336 890 296 960 306C1040 296 1114 336 1102 470C1082 428 1036 404 990 360C952 408 884 426 818 470Z" fill="${K}"/>
    <path d="M960 296C924 262 896 268 900 296C904 322 934 318 960 296C996 262 1024 268 1020 296C1016 322 986 318 960 296Z" fill="${R}" ${S}/><circle cx="960" cy="296" r="13" fill="${Y}" ${S}/>
    <circle cx="820" cy="506" r="12" fill="${Y}"/><circle cx="1100" cy="506" r="12" fill="${Y}"/>
    <circle cx="872" cy="516" r="21" fill="${R}"/><circle cx="1048" cy="516" r="21" fill="${R}"/>
    <g data-p="eyes"><ellipse cx="908" cy="472" rx="14" ry="20" fill="${K}"/><ellipse cx="1012" cy="472" rx="14" ry="20" fill="${K}"/><circle cx="913" cy="464" r="5" fill="${W}"/><circle cx="1017" cy="464" r="5" fill="${W}"/></g>
    <path data-p="happy" d="M886 480Q908 448 930 480M990 480Q1012 448 1034 480" fill="none" stroke="${K}" stroke-width="11" stroke-linecap="round"/>
    <path d="M924 510Q960 520 996 510C992 560 928 560 924 510Z" fill="${K}"/><path d="M942 540Q960 528 978 540Q960 554 942 540Z" fill="${R}"/>`;
  const dish = `<rect x="742" y="676" width="436" height="44" rx="22" fill="${K}"/><clipPath id="mcd"><rect x="780" y="636" width="360" height="136" rx="26"/></clipPath>
    <rect x="780" y="636" width="360" height="136" rx="26" fill="${R}"/><g clip-path="url(#mcd)">${layer(674, 14, Y)}${layer(692, 8, W)}${layer(704, 14, R)}${layer(722, 14, Y)}${layer(740, 8, W)}${layer(752, 24, R)}</g>
    <rect x="780" y="636" width="360" height="136" rx="26" fill="none" ${S}/>
    <path d="M770 650C762 622 796 606 830 612C862 592 904 604 934 600C972 588 1010 602 1042 602C1078 594 1122 606 1140 618C1160 626 1160 652 1146 660V686C1146 704 1118 704 1118 686V668H1064V704C1064 724 1034 724 1034 704V668H928V690C928 708 902 708 902 690V668H846V712C846 732 814 732 814 712V668H790C778 666 772 660 770 650Z" fill="${Y}" ${S}/>
    <g fill="${O}"><ellipse cx="836" cy="634" rx="22" ry="9"/><ellipse cx="962" cy="624" rx="26" ry="9"/><ellipse cx="1086" cy="634" rx="24" ry="9"/></g><g fill="${R}"><circle cx="892" cy="640" r="8"/><circle cx="1026" cy="636" r="8"/><circle cx="1120" cy="646" r="6"/></g>`;
  const steam = (x) => `<path d="M${x} 590C${x - 26} 560 ${x + 26} 536 ${x} 500" fill="none" stroke-linecap="round" stroke="${K}" stroke-width="26"/><path d="M${x} 590C${x - 26} 560 ${x + 26} 536 ${x} 500" fill="none" stroke-linecap="round" stroke="${W}" stroke-width="11"/>`;
  const scene = `<rect data-p="bg" x="-3000" y="-3000" width="8000" height="8000" fill="${R}"/><circle data-p="disc" cx="0" cy="0" r="372" fill="${Y}"/>
    <g data-p="mom"><g data-p="body"><path d="M806 960C806 700 858 606 960 596C1062 606 1114 700 1114 960Z" fill="${R}" ${S}/><path d="M926 560V620Q960 648 994 620V560Z" fill="${W}" ${S}/><path d="M884 640L900 740H1020L1036 640L1062 660L1074 960H846L858 660Z" fill="${W}" ${S}/></g>
      <g data-p="head">${head}</g><g data-p="steam">${steam(738)}${steam(1182)}</g>
      <path data-p="armLb"/><path data-p="armRb"/><path data-p="armL"/><path data-p="armR"/><g data-p="dish">${dish}${mitt(772, 1)}${mitt(1148, -1)}</g></g>
    <g data-p="h1"><path d="${heart}" fill="${R}" ${S} transform="scale(1.5)"/></g><g data-p="h2"><path d="${heart}" fill="${R}" ${S} transform="scale(1.1)"/></g>
    <g data-p="front"><rect x="-3000" y="806" width="8000" height="4000" fill="${R}"/><g transform="translate(0 806)"><rect x="-1600" y="0" width="4800" height="80" fill="${W}"/><path d="${sq}" fill="${K}"/></g>
      <g data-p="name"><text x="0" y="0" text-anchor="middle" font-family="Yellowtail, cursive" font-size="92" fill="${W}">Mom’s Casserole</text></g>
      <rect x="760" y="1016" width="400" height="22" rx="11" fill="${K}"/><rect data-p="bar" x="764" y="1020" width="0" height="14" rx="7" fill="${Y}"/></g>`;
  const clamp = (x) => Math.max(0, Math.min(1, x)), seg = (t, a, b) => clamp((t - a) / (b - a));
  const out = (x) => 1 - (1 - x) ** 3, back = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : 1 + 2.7 * (x - 1) ** 3 + 1.7 * (x - 1) ** 2);
  function mount(svg) {
    svg.innerHTML = scene; const p = {}; svg.querySelectorAll('[data-p]').forEach((n) => { p[n.dataset.p] = n; });
    const set = (n, a, v) => p[n].setAttribute(a, v), at = (n, x, y, s) => { set(n, 'transform', `translate(${x} ${y}) scale(${Math.max(s, 0.0001)})`); };
    const arm = (side, dy) => { const s = side === 'L' ? -1 : 1, d = `M${960 + s * 104} 676Q${960 + s * 196} ${712 + dy * 0.6} ${960 + s * 186} ${716 + dy}`; for (const [n, c, w] of [['arm' + side + 'b', K, 72], ['arm' + side, R, 52]]) { set(n, 'd', d); set(n, 'fill', 'none'); set(n, 'stroke', c); set(n, 'stroke-width', w); set(n, 'stroke-linecap', 'round'); } };
    return function pose(t) {
      at('disc', 960, 506, back(seg(t, 0, 0.45)));
      const live = seg(t, 1.2, 1.5) * (1 - seg(t, 2.75, 3)), wave = Math.sin((t - 1.2) * Math.PI * 2 / 0.9);
      const rise = 640 * (1 - back(seg(t, 0.2, 0.8)));
      set('mom', 'transform', `translate(0 ${rise + live * wave * 6})`);
      const dy = 230 * (1 - back(seg(t, 0.75, 1.25))) - live * wave * 5;
      set('dish', 'transform', `translate(0 ${dy})`); arm('L', dy); arm('R', dy);
      set('head', 'transform', `rotate(${live * Math.sin((t - 1.2) * Math.PI * 2 / 1.55) * 4.5} 960 590)`);
      const smile = t > 1.35 || (t > 0.95 && t < 1.05); set('eyes', 'opacity', smile ? 0 : 1); set('happy', 'opacity', smile ? 1 : 0);
      const st = seg(t, 1.25, 1.6); set('steam', 'opacity', st); set('steam', 'transform', `translate(0 ${30 * (1 - st) - live * wave * 9})`);
      const h1 = seg(t, 1.5, 1.85), h2 = seg(t, 1.75, 2.1); at('h1', 1262, 366 - 46 * out(seg(t, 1.5, 2.8)), back(h1)); at('h2', 668, 330 - 40 * out(seg(t, 1.75, 2.9)), back(h2));
      at('name', 960, 974, back(seg(t, 0.55, 1)));
      set('bar', 'width', 392 * (1 - (1 - seg(t, 0.15, 2.7)) ** 1.6));
    };
  }
  window.MiniMom = { mount, heart };

  // ----- loading screen: 3 seconds, once per visit, tap to skip -----
  const me = document.currentScript; if (!me || me.dataset.auto === 'no') return;
  try { if (sessionStorage.getItem('mc_hello')) return; sessionStorage.setItem('mc_hello', '1'); } catch { return; }
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const box = document.createElement('div'), svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  box.className = 'loader'; box.setAttribute('role', 'status'); box.setAttribute('aria-label', 'Loading Mom’s Casserole'); svg.setAttribute('aria-hidden', 'true');
  const fit = () => svg.setAttribute('viewBox', innerWidth / innerHeight < 1.1 ? '540 60 840 1080' : '0 0 1920 1080');
  fit(); addEventListener('resize', fit); box.append(svg); document.documentElement.append(box); document.documentElement.classList.add('loading');
  const pose = mount(svg); pose(0); let start, done = false;
  const end = () => { if (done) return; done = true; box.classList.add('bye'); document.documentElement.classList.remove('loading'); setTimeout(() => { box.remove(); removeEventListener('resize', fit); }, 320); };
  box.addEventListener('click', end); addEventListener('keydown', end, { once: true }); setTimeout(end, 2700); // slides away by 3.0 s
  requestAnimationFrame(function f(now) { start ??= now; pose((now - start) / 1000); if (box.isConnected) requestAnimationFrame(f); });
})();
