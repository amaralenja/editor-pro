/* Painel do canal: métricas do YouTube (via Zernio), vídeos, comentários e agendados */
const Dashboard = (() => {
  const root = $('#dash'), body = $('#dashBody'), chanBox = $('#dashChan');
  const C = { views: '#338ced', subs: '#22c55e', cat: ['#338ced', '#e76624', '#00a888', '#d28e05', '#e24d8b'], other: '#4b5563' };
  let section = 'overview', accountId = null, chans = null, data = null, reqId = 0;
  let range = { key: '30', from: null, to: null };

  /* ---------- formatos ---------- */
  const nf = new Intl.NumberFormat('pt-BR');
  const compact = new Intl.NumberFormat('pt-BR', { notation: 'compact', maximumFractionDigits: 1 });
  const fmtN = (v) => (v == null || !Number.isFinite(v) ? '—' : nf.format(Math.round(v)));
  const fmtC = (v) => (v == null || !Number.isFinite(v) ? '—' : compact.format(v));
  const pctS = (v, dec = 1) => (v == null || !Number.isFinite(v) ? '—' : (v * 100).toFixed(dec).replace('.', ',') + '%');
  const ymdL = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const parse = (s) => new Date(String(s).slice(0, 10) + 'T12:00:00');
  const addD = (s, n) => { const d = parse(s); d.setDate(d.getDate() + n); return ymdL(d); };
  const between = (a, b) => Math.round((parse(b) - parse(a)) / 864e5);
  const fmtD = (s) => parse(s).toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' }).replace('.', '');
  const fmtDL = (s) => parse(s).toLocaleDateString('pt-BR', { day: 'numeric', month: 'long', year: 'numeric' });
  const MES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
  const DOW = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
  const DOW_L = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
  const svgEl = (tag, attrs = {}) => { const e = document.createElementNS('http://www.w3.org/2000/svg', tag); for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v); return e; };
  const ago = (iso) => {
    if (!iso) return '';
    const s = (Date.now() - new Date(iso)) / 1000;
    if (s < 3600) return `há ${Math.max(1, Math.round(s / 60))} min`;
    if (s < 86400) return `há ${Math.round(s / 3600)} h`;
    if (s < 86400 * 30) return `há ${Math.round(s / 86400)} d`;
    return new Date(iso).toLocaleDateString('pt-BR');
  };
  const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
  const niceMax = (v) => { if (v <= 0) return 1; const p = 10 ** Math.floor(Math.log10(v)), n = v / p; return (n <= 1 ? 1 : n <= 1.5 ? 1.5 : n <= 2 ? 2 : n <= 3 ? 3 : n <= 5 ? 5 : n <= 7.5 ? 7.5 : 10) * p; };

  /* ---------- períodos ---------- */
  const RANGES = [['hoje', 'Hoje'], ['ontem', 'Ontem'], ['7', '7 dias'], ['15', '15 dias'], ['30', '30 dias'], ['90', '90 dias'], ['tudo', 'Tempo todo'], ['custom', 'Personalizado']];
  function resolveRange() {
    const today = ymdL(new Date());
    if (range.key === 'hoje') return { from: today, to: today };
    if (range.key === 'ontem') { const y = addD(today, -1); return { from: y, to: y }; }
    if (range.key === 'tudo') return { from: addD(today, -3650), to: today };
    if (range.key === 'custom' && range.from) return { from: range.from, to: range.to || range.from };
    const n = +range.key || 30;
    return { from: addD(today, -(n - 1)), to: today };
  }
  function rangeLabel() {
    const r = resolveRange();
    if (range.key === 'tudo') return 'Todo o histórico do canal';
    if (r.from === r.to) return fmtDL(r.from);
    return `${fmtD(r.from)} – ${fmtDL(r.to)} · comparado com os ${between(r.from, r.to) + 1} dias anteriores`;
  }
  function renderRangeBar() {
    const bar = $('#dashRange');
    bar.innerHTML = '';
    for (const [k, lbl] of RANGES) {
      const custom = k === 'custom' && range.key === 'custom' && range.from;
      const b = h('button', { class: 'rchip' + (range.key === k ? ' on' : '') }, k === 'custom' ? icon('calendar') : null, custom ? `${fmtD(range.from)} – ${fmtD(range.to || range.from)}` : lbl);
      b.addEventListener('click', () => {
        if (k === 'custom') { openRangePicker(b); return; }
        range = { key: k }; renderRangeBar(); load();
      });
      bar.append(b);
    }
  }

  /* calendário de intervalo (dois meses lado a lado) */
  let picker = null;
  function openRangePicker(anchor) {
    closePicker();
    const r = resolveRange();
    let a = range.key === 'custom' ? range.from : null, b2 = range.key === 'custom' ? range.to : null;
    const view = parse(r.to); view.setDate(1); view.setMonth(view.getMonth() - 1);
    const pop = h('div', { class: 'rpick' });
    const months = h('div', { class: 'rp-months' });
    const info = h('div', { class: 'rp-info' });
    const apply = h('button', { class: 'btn-primary sm' }, 'Aplicar');
    const today = ymdL(new Date());
    const draw = () => {
      months.innerHTML = '';
      for (let k = 0; k < 2; k++) {
        const m = new Date(view.getFullYear(), view.getMonth() + k, 1);
        months.append(monthGrid(m, {
          cls: (s) => {
            const c = [];
            if (s > today) c.push('future');
            if (a && s === a) c.push('start');
            if ((b2 || a) && s === (b2 || a)) c.push('end');
            if (a && b2 && s > a && s < b2) c.push('in');
            return c.join(' ');
          },
          onPick: (s) => {
            if (s > today) return;
            if (!a || b2) { a = s; b2 = null; } else { b2 = s; if (b2 < a) [a, b2] = [b2, a]; }
            draw();
          },
          head: k === 0 ? 'prev' : 'next',
          onNav: (d) => { view.setMonth(view.getMonth() + d); draw(); },
        }));
      }
      info.textContent = a && b2 ? `${fmtD(a)} até ${fmtD(b2)} · ${between(a, b2) + 1} dias` : a ? 'Agora clique no último dia' : 'Clique no primeiro dia';
      apply.disabled = !a;
    };
    apply.addEventListener('click', () => { range = { key: 'custom', from: a, to: b2 || a }; closePicker(); renderRangeBar(); load(); });
    pop.append(months, h('div', { class: 'rp-foot' }, info, h('button', { class: 'btn-ghost sm', onclick: closePicker }, 'Cancelar'), apply));
    draw();
    document.body.append(pop);
    const rr = anchor.getBoundingClientRect();
    pop.style.top = rr.bottom + 8 + 'px';
    pop.style.left = Math.max(12, Math.min(window.innerWidth - pop.offsetWidth - 12, rr.right - pop.offsetWidth)) + 'px';
    picker = pop;
    setTimeout(() => document.addEventListener('pointerdown', outside), 0);
  }
  function outside(e) { if (picker && !picker.contains(e.target)) closePicker(); }
  function closePicker() { if (picker) { picker.remove(); picker = null; } document.removeEventListener('pointerdown', outside); }

  /* grade de um mês (filtro, calendário de postagens e agendamento) */
  function monthGrid(m, { cls, onPick, head, onNav, marks }) {
    const g = h('div', { class: 'mgrid' });
    g.append(h('div', { class: 'mg-head' },
      head === 'prev' || head === 'both' ? h('button', { class: 'icon-btn sm', onclick: () => onNav(-1), title: 'Mês anterior' }, icon('left')) : h('span'),
      h('b', {}, `${MES[m.getMonth()]} ${m.getFullYear()}`),
      head === 'next' || head === 'both' ? h('button', { class: 'icon-btn sm', onclick: () => onNav(1), title: 'Próximo mês' }, icon('right')) : h('span')));
    const days = h('div', { class: 'mg-days' });
    for (const d of DOW) days.append(h('i', {}, d));
    const first = new Date(m.getFullYear(), m.getMonth(), 1);
    for (let k = 0; k < first.getDay(); k++) days.append(h('span'));
    const n = new Date(m.getFullYear(), m.getMonth() + 1, 0).getDate();
    const today = ymdL(new Date());
    for (let d = 1; d <= n; d++) {
      const s = ymdL(new Date(m.getFullYear(), m.getMonth(), d));
      const b = h('button', { class: 'mg-day ' + (cls ? cls(s) : '') + (s === today ? ' today' : '') }, h('span', {}, d));
      const mk = marks && marks(s);
      if (mk) b.append(mk);
      if (onPick) b.addEventListener('click', () => onPick(s)); else b.tabIndex = -1;
      days.append(b);
    }
    g.append(days);
    return g;
  }

  /* ---------- gráficos ---------- */
  function areaChart({ rows, color, fmtV = fmtN, unit = '', height = 270, prev = null }) {
    const wrap = h('div', { class: 'chart' });
    let lastW = 0;
    const draw = () => {
      const W = Math.max(260, Math.round(wrap.clientWidth || 640)), H = height, L = 50, R = 16, T = 16, B = 30;
      if (W === lastW) return;
      lastW = W;
      wrap.innerHTML = '';
      const vals = rows.map((d) => d.value).concat(prev ? prev.map((d) => d.value) : []);
      const lo = Math.min(0, ...vals);
      const top = niceMax(Math.max(1, ...vals));
      const n = rows.length;
      const x = (i) => L + (n === 1 ? (W - L - R) / 2 : (i * (W - L - R)) / (n - 1));
      const y = (v) => T + (1 - (v - lo) / (top - lo)) * (H - T - B);
      const id = 'g' + Math.random().toString(36).slice(2, 8);
      const svg = svgEl('svg', { viewBox: `0 0 ${W} ${H}`, width: W, height: H });
      const defs = svgEl('defs');
      const grad = svgEl('linearGradient', { id, x1: 0, x2: 0, y1: 0, y2: 1 });
      grad.append(svgEl('stop', { offset: '0%', 'stop-color': color, 'stop-opacity': 0.3 }), svgEl('stop', { offset: '100%', 'stop-color': color, 'stop-opacity': 0 }));
      defs.append(grad); svg.append(defs);
      const g = svgEl('g', { class: 'grid' }), ax = svgEl('g', { class: 'axis' });
      for (let k = 0; k <= 4; k++) {
        const v = lo + ((top - lo) * k) / 4, yy = y(v);
        g.append(svgEl('line', { x1: L, x2: W - R, y1: yy, y2: yy }));
        const t = svgEl('text', { x: L - 10, y: yy + 4, 'text-anchor': 'end' }); t.textContent = fmtC(v); ax.append(t);
      }
      const step = Math.max(1, Math.ceil(n / Math.max(2, Math.floor(W / 86))));
      rows.forEach((d, i) => {
        if (i % step && i !== n - 1) return;
        if (i !== n - 1 && n - 1 - i < step) return;
        const t = svgEl('text', { x: x(i), y: H - 8, 'text-anchor': n > 1 && i === 0 ? 'start' : n > 1 && i === n - 1 ? 'end' : 'middle' }); t.textContent = fmtD(d.date); ax.append(t);
      });
      svg.append(g, ax);
      const smooth = (pts) => pts.map((p, i) => {
        if (!i) return `M${p[0]},${p[1]}`;
        const p0 = pts[i - 1], cx = (p0[0] + p[0]) / 2;
        return `C${cx},${p0[1]} ${cx},${p[1]} ${p[0]},${p[1]}`;
      }).join('');
      if (prev && prev.length === n && n > 1) svg.append(svgEl('path', { d: smooth(prev.map((d, i) => [x(i), y(d.value)])), fill: 'none', stroke: '#8693a4', 'stroke-width': 1.5, 'stroke-dasharray': '4 5' }));
      const pts = rows.map((d, i) => [x(i), y(d.value)]);
      if (n > 1) svg.append(svgEl('path', { d: smooth(pts) + `L${x(n - 1)},${y(Math.max(0, lo))}L${x(0)},${y(Math.max(0, lo))}Z`, fill: `url(#${id})` }));
      if (n > 1) svg.append(svgEl('path', { d: smooth(pts), fill: 'none', stroke: color, 'stroke-width': 2.25, 'stroke-linecap': 'round' }));
      else svg.append(svgEl('circle', { cx: pts[0][0], cy: pts[0][1], r: 5, fill: color }));
      const cross = svgEl('line', { y1: T, y2: H - B, stroke: '#3a4658', 'stroke-width': 1, visibility: 'hidden' });
      const dot = svgEl('circle', { r: 5, fill: color, stroke: '#11161e', 'stroke-width': 2.5, visibility: 'hidden' });
      svg.append(cross, dot);
      const tipEl = h('div', { class: 'chart-tip', hidden: true });
      wrap.append(svg, tipEl);
      wrap.onpointermove = (e) => {
        const r = svg.getBoundingClientRect();
        const px = ((e.clientX - r.left) / r.width) * W;
        const i = n === 1 ? 0 : clamp(Math.round(((px - L) / (W - L - R)) * (n - 1)), 0, n - 1);
        const d = rows[i], cx = x(i), cy = y(d.value);
        cross.setAttribute('x1', cx); cross.setAttribute('x2', cx); cross.setAttribute('visibility', 'visible');
        dot.setAttribute('cx', cx); dot.setAttribute('cy', cy); dot.setAttribute('visibility', 'visible');
        tipEl.hidden = false; tipEl.innerHTML = '';
        tipEl.append(h('span', { class: 'tt-date' }, cap(parse(d.date).toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' }))), h('b', {}, fmtV(d.value) + unit));
        if (prev && prev[i]) tipEl.append(h('span', { class: 'tt-prev' }, `antes: ${fmtV(prev[i].value)}${unit}`));
        tipEl.style.left = (cx / W) * r.width + 'px';
        tipEl.style.top = (cy / H) * r.height + 'px';
        tipEl.classList.toggle('flip', cx > W * 0.75);
      };
      wrap.onpointerleave = () => { tipEl.hidden = true; cross.setAttribute('visibility', 'hidden'); dot.setAttribute('visibility', 'hidden'); };
    };
    requestAnimationFrame(draw);
    new ResizeObserver(debounce(draw, 60)).observe(wrap);
    return wrap;
  }

  function spark(vals, color) {
    const W = 120, H = 38;
    const svg = svgEl('svg', { viewBox: `0 0 ${W} ${H}`, class: 'spark', preserveAspectRatio: 'none' });
    if (!vals || vals.length < 2) return svg;
    const lo = Math.min(...vals), hi = Math.max(...vals), sp = hi - lo || 1;
    const pts = vals.map((v, i) => [(i / (vals.length - 1)) * W, H - 3 - ((v - lo) / sp) * (H - 6)]);
    const d = pts.map((p, i) => (i ? 'L' : 'M') + p[0].toFixed(1) + ',' + p[1].toFixed(1)).join('');
    const id = 's' + Math.random().toString(36).slice(2, 8);
    const grad = svgEl('linearGradient', { id, x1: 0, x2: 0, y1: 0, y2: 1 });
    grad.append(svgEl('stop', { offset: '0%', 'stop-color': color, 'stop-opacity': 0.3 }), svgEl('stop', { offset: '100%', 'stop-color': color, 'stop-opacity': 0 }));
    const defs = svgEl('defs'); defs.append(grad);
    svg.append(defs, svgEl('path', { d: d + `L${W},${H}L0,${H}Z`, fill: `url(#${id})` }), svgEl('path', { d, fill: 'none', stroke: color, 'stroke-width': 1.75, 'vector-effect': 'non-scaling-stroke', 'stroke-linejoin': 'round' }));
    return svg;
  }

  function donut(parts, total, centerLabel) {
    const S2 = 180, r = 72, sw = 22, c = 2 * Math.PI * r;
    const svg = svgEl('svg', { viewBox: `0 0 ${S2} ${S2}`, class: 'donut' });
    svg.append(svgEl('circle', { cx: S2 / 2, cy: S2 / 2, r, fill: 'none', stroke: '#1c2430', 'stroke-width': sw }));
    let acc = 0;
    const gap = parts.filter((p) => p.value > 0).length > 1 ? 2.5 : 0;
    for (const p of parts) {
      const len = (p.value / (total || 1)) * c;
      if (len <= 0) continue;
      const seg = svgEl('circle', { cx: S2 / 2, cy: S2 / 2, r, fill: 'none', stroke: p.color, 'stroke-width': sw, 'stroke-dasharray': `${Math.max(0.5, len - gap)} ${c}`, 'stroke-dashoffset': -acc, transform: `rotate(-90 ${S2 / 2} ${S2 / 2})` });
      const t = svgEl('title'); t.textContent = `${p.label}: ${fmtN(p.value)} (${pctS(p.value / total)})`; seg.append(t);
      svg.append(seg);
      acc += len;
    }
    return h('div', { class: 'donut-wrap' }, svg, h('div', { class: 'donut-center' }, h('b', {}, fmtC(total)), h('span', {}, centerLabel)));
  }

  function ring(value, color, inner) {
    const S2 = 168, r = 68, sw = 12, c = 2 * Math.PI * r;
    const svg = svgEl('svg', { viewBox: `0 0 ${S2} ${S2}`, class: 'ring' });
    svg.append(svgEl('circle', { cx: S2 / 2, cy: S2 / 2, r, fill: 'none', stroke: '#1c2430', 'stroke-width': sw }));
    svg.append(svgEl('circle', { cx: S2 / 2, cy: S2 / 2, r, fill: 'none', stroke: color, 'stroke-width': sw, 'stroke-linecap': 'round', 'stroke-dasharray': `${Math.max(0.01, clamp(value, 0, 1)) * c} ${c}`, transform: `rotate(-90 ${S2 / 2} ${S2 / 2})` }));
    return h('div', { class: 'ring-wrap' }, svg, h('div', { class: 'ring-center' }, ...inner));
  }

  /* ---------- números ---------- */
  function compute(d) {
    const fromS = d.from, toS = d.to;
    const len = between(fromS, toS) + 1;
    const inCur = (s) => s >= fromS && s <= toS;
    const vids = d.videos.filter((v) => inCur(v.publishedAt.slice(0, 10)));
    const prevV = d.prevVideos || [];
    const sum = (arr, k) => arr.reduce((a, x) => a + (x[k] || 0), 0);
    let daily = null, dailyPrev = null;
    if (d.daily && d.daily.rows.length) {
      const map = new Map(d.daily.rows.map((r) => [r.date, r]));
      const zero = { views: 0, minutes: 0, subsGained: 0, subsLost: 0, likes: 0, comments: 0, shares: 0 };
      const mk = (start, n) => Array.from({ length: n }, (_, i) => { const s = addD(start, i); const r = map.get(s); return { ...zero, ...(r || {}), date: s, has: !!r }; });
      daily = mk(fromS, Math.min(len, 3700));
      while (daily.length > 1 && !daily[daily.length - 1].has) daily.pop(); // o YouTube atrasa ~3 dias
      if (!daily.some((x) => x.has)) daily = null;
      else if (d.daily.rows.some((r) => r.date < fromS)) dailyPrev = mk(addD(fromS, -len), daily.length);
    }
    const views = daily ? sum(daily, 'views') : sum(vids, 'views');
    const viewsPrev = daily ? (dailyPrev ? sum(dailyPrev, 'views') : null) : prevV.length ? sum(prevV, 'views') : null;
    const minutes = daily ? sum(daily, 'minutes') : 0;
    const minutesPrev = dailyPrev ? sum(dailyPrev, 'minutes') : null;
    const fol = d.followers || [];
    const subsNow = d.channel?.followers ?? (fol.length ? fol[fol.length - 1].value : null);
    const folCur = fol.filter((x) => inCur(x.date));
    const before = [...fol].reverse().find((x) => x.date < fromS) || folCur[0];
    let gained = folCur.length && before && folCur[folCur.length - 1] !== before ? folCur[folCur.length - 1].value - before.value : null;
    if (gained == null && daily && daily.some((x) => x.subsGained || x.subsLost)) gained = sum(daily, 'subsGained') - sum(daily, 'subsLost');
    const folPrev = fol.filter((x) => x.date >= addD(fromS, -len) && x.date < fromS);
    const gainedPrev = folPrev.length >= 2 ? folPrev[folPrev.length - 1].value - folPrev[0].value : dailyPrev && dailyPrev.some((x) => x.subsGained) ? sum(dailyPrev, 'subsGained') - sum(dailyPrev, 'subsLost') : null;
    const eng = (arr) => { const v = sum(arr, 'views'); return v ? (sum(arr, 'likes') + sum(arr, 'comments') + sum(arr, 'shares')) / v : null; };
    return { len, vids, prevV, daily, dailyPrev, views, viewsPrev, minutes, minutesPrev, subsNow, gained, gainedPrev, folCur, engR: eng(vids), engPrev: eng(prevV), likes: sum(vids, 'likes'), comments: sum(vids, 'comments'), shares: sum(vids, 'shares'), likesPrev: sum(prevV, 'likes') };
  }

  const delta = (cur, prev, mode = 'pct') => {
    if (cur == null || prev == null || !Number.isFinite(cur) || !Number.isFinite(prev)) return null;
    if (mode === 'pts') return { v: cur - prev, txt: `${cur - prev >= 0 ? '+' : '−'}${Math.abs((cur - prev) * 100).toFixed(1).replace('.', ',')} p.p.` };
    if (!prev) return cur ? { v: 1, txt: 'novo' } : null;
    const r = (cur - prev) / prev;
    return { v: r, txt: `${r >= 0 ? '+' : '−'}${Math.abs(r * 100).toFixed(Math.abs(r) < 0.1 ? 1 : 0).replace('.', ',')}%` };
  };
  const deltaChip = (dl) => (dl ? h('span', { class: 'dchip ' + (dl.v > 0 ? 'up' : dl.v < 0 ? 'down' : '') }, icon(dl.v >= 0 ? 'up' : 'down'), dl.txt) : null);

  function card(title, sub, ...kids) {
    const c = h('section', { class: 'card' });
    if (title) c.append(h('header', { class: 'card-h' }, h('div', {}, h('h3', {}, title), sub ? h('p', {}, sub) : null)));
    c.append(...kids.flat().filter(Boolean));
    return c;
  }
  function kpiCard({ label, ic, color, value, dl, note, sparkVals }) {
    const el = h('section', { class: 'card kpi2' },
      h('div', { class: 'kpi-top' }, h('span', { class: 'kpi-ic' }, icon(ic)), h('span', { class: 'kpi-label' }, label), deltaChip(dl)),
      h('div', { class: 'kpi-val' }, value),
      h('div', { class: 'kpi-foot' }, h('small', {}, note || ''), sparkVals ? spark(sparkVals, color) : null));
    el.style.setProperty('--kc', color);
    return el;
  }
  const empty = (ic, title, text, btn) => h('div', { class: 'dash-empty' }, h('div', { class: 'de-ic' }, icon(ic)), h('b', {}, title), h('p', {}, text), btn || null);
  const span = (n, el) => h('div', { class: 'span-' + n }, el);

  /* ---------- visão geral ---------- */
  function renderOverview(d) {
    const m = compute(d);
    body.innerHTML = '';
    for (const w of d.warnings || []) body.append(h('div', { class: 'dash-warn' }, icon('alert'), h('span', {}, w)));
    const g = h('div', { class: 'dgrid' });
    body.append(g);

    g.append(
      span(3, kpiCard({ label: 'Inscritos', ic: 'users', color: C.subs, value: fmtN(m.subsNow),
        dl: m.gained != null ? { v: m.gained, txt: `${m.gained >= 0 ? '+' : '−'}${fmtN(Math.abs(m.gained))}` } : null,
        note: m.gained == null ? 'o crescimento aparece em alguns dias' : `ganhos no período${m.gainedPrev != null ? ` · antes ${m.gainedPrev >= 0 ? '+' : ''}${fmtN(m.gainedPrev)}` : ''}`,
        sparkVals: m.folCur.length > 1 ? m.folCur.map((x) => x.value) : null })),
      span(3, kpiCard({ label: 'Visualizações', ic: 'eye', color: C.views, value: fmtN(m.views), dl: delta(m.views, m.viewsPrev),
        note: m.daily ? 'do canal, no período' : 'dos vídeos publicados no período', sparkVals: m.daily ? m.daily.map((x) => x.views) : null })),
      span(3, m.minutes
        ? kpiCard({ label: 'Tempo assistido', ic: 'clock', color: '#00a888', value: fmtN(m.minutes / 60) + ' h', dl: delta(m.minutes, m.minutesPrev),
          note: m.views ? `${Math.round((m.minutes * 60) / m.views)} s assistidos por view` : '', sparkVals: m.daily.map((x) => x.minutes) })
        : kpiCard({ label: 'Curtidas', ic: 'heart', color: '#e24d8b', value: fmtN(m.likes), dl: delta(m.likes, m.likesPrev || null),
          note: `${fmtN(m.comments)} comentários · ${fmtN(m.shares)} compartilhamentos` })),
      span(3, kpiCard({ label: 'Engajamento', ic: 'fire', color: '#e76624', value: pctS(m.engR), dl: delta(m.engR, m.engPrev, 'pts'),
        note: `${fmtN(m.likes + m.comments + m.shares)} interações em ${m.vids.length} ${m.vids.length === 1 ? 'vídeo' : 'vídeos'}` })),
    );

    // gráfico principal com abas (uma métrica por vez)
    const tabs = [];
    if (m.daily) {
      tabs.push({ k: 'views', label: 'Visualizações', rows: m.daily.map((x) => ({ date: x.date, value: x.views })), color: C.views, unit: '', prev: m.dailyPrev ? m.dailyPrev.map((x) => ({ date: x.date, value: x.views })) : null });
      if (m.daily.some((x) => x.subsGained || x.subsLost)) tabs.push({ k: 'subs', label: 'Inscritos ganhos', rows: m.daily.map((x) => ({ date: x.date, value: x.subsGained - x.subsLost })), color: C.subs, unit: '', prev: m.dailyPrev ? m.dailyPrev.map((x) => ({ date: x.date, value: x.subsGained - x.subsLost })) : null });
      if (m.minutes) tabs.push({ k: 'min', label: 'Horas assistidas', rows: m.daily.map((x) => ({ date: x.date, value: x.minutes / 60 })), color: '#00a888', unit: ' h', fmtV: (v) => v.toFixed(1).replace('.', ','), prev: m.dailyPrev ? m.dailyPrev.map((x) => ({ date: x.date, value: x.minutes / 60 })) : null });
    } else if (m.len <= 400) {
      const rows = [];
      for (let i = 0; i < m.len; i++) { const s = addD(d.from, i); rows.push({ date: s, value: m.vids.filter((v) => v.publishedAt.slice(0, 10) === s).reduce((a, v) => a + v.views, 0) }); }
      tabs.push({ k: 'views', label: 'Visualizações', rows, color: C.views, unit: '', prev: null });
    }
    if (m.folCur.length > 1) tabs.push({ k: 'fol', label: 'Total de inscritos', rows: m.folCur.map((x) => ({ date: x.date, value: x.value })), color: C.subs, unit: '', prev: null });
    const chartBox = h('div', { class: 'chart-box' });
    const tabBar = h('div', { class: 'ctabs' });
    const legend = h('div', { class: 'clegend' });
    const pick = (k) => {
      const t = tabs.find((x) => x.k === k) || tabs[0];
      $$('button', tabBar).forEach((b) => b.classList.toggle('on', b.dataset.k === t.k));
      chartBox.innerHTML = '';
      const fv = t.fmtV || fmtN;
      chartBox.append(t.rows.length < 2
        ? h('div', { class: 'big-single' }, h('b', {}, fv(t.rows[0]?.value || 0) + t.unit), h('span', {}, t.rows[0] ? fmtDL(t.rows[0].date) : 'sem dados'))
        : areaChart({ rows: t.rows, color: t.color, unit: t.unit, fmtV: fv, prev: t.prev }));
      legend.innerHTML = '';
      if (t.prev && t.rows.length > 1) legend.append(h('span', {}, h('i', { style: { background: t.color } }), 'Período escolhido'), h('span', {}, h('i', { class: 'dashed' }), 'Mesmo número de dias antes'));
    };
    for (const t of tabs) tabBar.append(h('button', { 'data-k': t.k, onclick: () => pick(t.k) }, t.label));
    const src = m.daily ? (d.daily.source === 'canal' ? 'Dados por dia do YouTube · chegam com até 3 dias de atraso' : `Por dia, somando os vídeos mais vistos · até 3 dias de atraso`) : 'Pela data em que cada vídeo foi publicado';
    const main = h('section', { class: 'card' }, h('header', { class: 'card-h' }, h('div', {}, h('h3', {}, 'Desempenho do canal'), h('p', {}, src)), tabBar), chartBox, legend);
    if (tabs.length) pick(tabs[0].k); else chartBox.append(empty('chart', 'Sem dados no período', 'Escolha um período maior ou publique um vídeo.'));
    g.append(span(8, main));

    // meta de inscritos
    const subs = m.subsNow || 0;
    const steps = [100, 500, 1000, 5000, 10000, 25000, 50000, 100000, 250000, 500000, 1e6, 2.5e6, 5e6, 1e7, 2.5e7, 5e7, 1e8];
    const goal = steps.find((s) => s > subs) || subs * 2 || 100;
    const prevGoal = [...steps].reverse().find((s) => s <= subs) || 0;
    const perDay = m.gained != null && m.len ? m.gained / m.len : null;
    const eta = perDay > 0 ? Math.ceil((goal - subs) / perDay) : null;
    const prog = (subs - prevGoal) / (goal - prevGoal || 1);
    g.append(span(4, card('Rumo à próxima meta', `de ${fmtC(prevGoal)} para ${fmtC(goal)} inscritos`,
      ring(prog, C.subs, [h('b', {}, pctS(prog, 0)), h('span', {}, 'concluído')]),
      h('div', { class: 'goal-rows' },
        h('div', {}, h('span', {}, 'Faltam'), h('b', {}, fmtN(Math.max(0, goal - subs)))),
        h('div', {}, h('span', {}, 'Ritmo no período'), h('b', {}, perDay == null ? '—' : `${perDay >= 0 ? '+' : '−'}${Math.abs(perDay).toFixed(Math.abs(perDay) < 10 ? 1 : 0).replace('.', ',')} por dia`)),
        h('div', {}, h('span', {}, 'Chega lá em'), h('b', {}, eta == null ? '—' : eta > 3650 ? 'mais de 10 anos' : eta > 60 ? `~${Math.round(eta / 30)} meses` : `~${eta} dias`))))));

    g.append(span(4, postCalendar(d)));

    // melhor dia para postar
    const byDow = Array.from({ length: 7 }, () => ({ n: 0, v: 0 }));
    const pool = d.videos.concat(d.prevVideos || []);
    for (const v of pool) { const k = new Date(v.publishedAt).getDay(); if (Number.isFinite(k)) { byDow[k].n++; byDow[k].v += v.views; } }
    const avg = byDow.map((b) => (b.n ? b.v / b.n : 0));
    const best = avg.indexOf(Math.max(...avg));
    const mx = Math.max(1, ...avg);
    const bars = h('div', { class: 'dow' });
    byDow.forEach((b, i) => {
      bars.append(h('div', { class: 'dow-col' + (i === best && b.n ? ' best' : ''), title: `${DOW_L[i]}: ${b.n} ${b.n === 1 ? 'vídeo' : 'vídeos'} · média de ${fmtN(avg[i])} views` },
        h('small', {}, avg[i] ? fmtC(avg[i]) : '–'),
        h('div', { class: 'dow-bar' }, h('i', { style: { height: Math.max(3, (avg[i] / mx) * 100) + '%' } })),
        h('span', {}, DOW[i])));
    });
    g.append(span(4, card('Melhor dia para postar', pool.length ? `média de views por vídeo · ${pool.length} vídeos analisados` : 'publique alguns vídeos para descobrir', bars,
      pool.length && byDow[best].n ? h('div', { class: 'insight' }, icon('trophy'), h('span', {}, 'Vídeos postados na ', h('b', {}, DOW_L[best]), ' rendem mais: ', h('b', {}, fmtN(avg[best])), ' views em média.')) : null)));

    const top = [...m.vids].sort((a, b) => b.views - a.views)[0];
    g.append(span(4, card('Vídeo que mais viralizou', 'entre os publicados no período', top ? viralCard(top, m) : empty('fire', 'Nenhum vídeo no período', 'Os vídeos publicados no período aparecem aqui.'))));

    const sorted = [...m.vids].sort((a, b) => b.views - a.views);
    g.append(span(8, card('Top vídeos', `${m.vids.length} ${m.vids.length === 1 ? 'publicado' : 'publicados'} no período · clique para abrir`, m.vids.length ? videoTable(sorted.slice(0, 7)) : empty('video', 'Sem vídeos', 'Nenhum vídeo publicado nesse período.'))));

    const totalV = sorted.reduce((a, v) => a + v.views, 0);
    const parts = sorted.slice(0, 4).map((v, i) => ({ label: v.title, value: v.views, color: C.cat[i] }));
    if (sorted.length > 4) parts.push({ label: 'Outros vídeos', value: sorted.slice(4).reduce((a, v) => a + v.views, 0), color: C.other });
    g.append(span(4, card('De onde vêm as views', 'quanto cada vídeo do período puxou',
      totalV ? [donut(parts, totalV, 'views'), h('div', { class: 'dlegend' }, parts.map((p) => h('div', {}, h('i', { style: { background: p.color } }), h('span', { title: p.label }, p.label), h('b', {}, pctS(p.value / totalV, 0)))))] : empty('eye', 'Sem views ainda', 'Quando os vídeos do período tiverem views, a divisão aparece aqui.'))));

    const eng = sorted.slice(0, 6).filter((v) => v.likes + v.comments + v.shares > 0);
    if (eng.length) {
      const mxE = Math.max(...eng.map((v) => v.likes + v.comments + v.shares));
      const list = h('div', { class: 'stack-list' });
      const names = { likes: 'Curtidas', comments: 'Comentários', shares: 'Compartilhamentos' };
      for (const v of eng) {
        const tot = v.likes + v.comments + v.shares;
        list.append(h('div', { class: 'stack-row' },
          h('span', { class: 'st-title', title: v.title }, v.title),
          h('div', { class: 'st-track' }, h('div', { class: 'st-bar', style: { width: (tot / mxE) * 100 + '%' } },
            ...['likes', 'comments', 'shares'].map((k, ci) => (v[k] ? h('i', { style: { flexGrow: v[k], background: C.cat[ci] }, title: `${names[k]}: ${fmtN(v[k])}` }) : null)))),
          h('b', {}, fmtN(tot))));
      }
      g.append(span(12, card('Interações por vídeo', 'curtidas, comentários e compartilhamentos dos vídeos com mais views', list,
        h('div', { class: 'clegend' }, ...['likes', 'comments', 'shares'].map((k, ci) => h('span', {}, h('i', { style: { background: C.cat[ci] } }), names[k]))))));
    }
  }

  function viralCard(v, m) {
    const er = v.views ? (v.likes + v.comments + v.shares) / v.views : null;
    const share = m.views ? v.views / m.views : null;
    return h('div', { class: 'viral' },
      h('div', { class: 'viral-thumb', style: v.thumb ? { backgroundImage: `url("${v.thumb}")` } : {} }, h('span', { class: 'vbadge' }, icon('fire'), 'Nº 1')),
      h('div', { class: 'viral-info' },
        h('b', { class: 'viral-title', title: v.title }, v.title),
        h('div', { class: 'viral-big' }, fmtN(v.views), h('small', {}, 'views')),
        h('div', { class: 'viral-stats' }, h('span', { title: 'Curtidas' }, icon('heart'), fmtC(v.likes)), h('span', { title: 'Comentários' }, icon('comment'), fmtC(v.comments)), h('span', { title: 'Compartilhamentos' }, icon('share'), fmtC(v.shares))),
        h('div', { class: 'viral-meta' }, fmtDL(v.publishedAt.slice(0, 10)), er != null ? ` · ${pctS(er)} de engajamento` : '', share != null && share <= 1 ? ` · ${pctS(share, 0)} das views` : ''),
        v.url ? h('button', { class: 'btn-ghost sm', onclick: () => window.api.openExternal(v.url) }, icon('youtube'), 'Abrir no YouTube') : null));
  }

  function videoTable(list) {
    const mx = Math.max(1, ...list.map((v) => v.views));
    const t = h('div', { class: 'vlist' });
    t.append(h('div', { class: 'vrow head' }, h('span', {}, '#'), h('span', {}, 'Vídeo'), h('span', {}, 'Visualizações'), h('span', { class: 'r' }, 'Curtidas'), h('span', { class: 'r' }, 'Coment.'), h('span', { class: 'r' }, 'Engaj.')));
    list.forEach((v, i) => {
      const er = v.views ? (v.likes + v.comments + v.shares) / v.views : null;
      const row = h('div', { class: 'vrow' },
        h('span', { class: 'rank' + (i < 3 ? ' top' : '') }, i + 1),
        h('div', { class: 'vcell' }, h('div', { class: 'vthumb', style: v.thumb ? { backgroundImage: `url("${v.thumb}")` } : {} }), h('div', { class: 'vt' }, h('b', { title: v.title }, v.title), h('small', {}, fmtDL(v.publishedAt.slice(0, 10))))),
        h('div', { class: 'vviews' }, h('b', {}, fmtN(v.views)), h('div', { class: 'mini-bar' }, h('i', { style: { width: (v.views / mx) * 100 + '%' } }))),
        h('span', { class: 'r' }, fmtN(v.likes)), h('span', { class: 'r' }, fmtN(v.comments)), h('span', { class: 'r' }, pctS(er)));
      if (v.url) { row.classList.add('link'); row.addEventListener('click', () => window.api.openExternal(v.url)); }
      t.append(row);
    });
    return t;
  }

  let calMonth = null, schedCache = null;
  function postCalendar(d) {
    const wrap = h('div');
    const pubs = new Map(), sch = new Map();
    for (const v of d.videos.concat(d.prevVideos || [])) { const k = ymdL(new Date(v.publishedAt)); pubs.set(k, (pubs.get(k) || 0) + 1); }
    for (const p of schedCache || []) { const k = ymdL(new Date(p.scheduledFor)); sch.set(k, (sch.get(k) || 0) + 1); }
    if (!calMonth) calMonth = parse(d.to);
    calMonth = new Date(calMonth.getFullYear(), calMonth.getMonth(), 1);
    const draw = () => {
      wrap.innerHTML = '';
      wrap.append(monthGrid(calMonth, {
        head: 'both',
        onNav: (k) => { calMonth = new Date(calMonth.getFullYear(), calMonth.getMonth() + k, 1); draw(); },
        cls: (s) => (s >= d.from && s <= d.to ? 'inr' : '') + (pubs.get(s) ? ' pub' : '') + (sch.get(s) ? ' sch' : ''),
        marks: (s) => (pubs.get(s) || sch.get(s) ? h('em', { title: `${pubs.get(s) ? pubs.get(s) + ' publicado(s) ' : ''}${sch.get(s) ? sch.get(s) + ' agendado(s)' : ''}` }, pubs.get(s) ? h('i', { class: 'p' }) : null, sch.get(s) ? h('i', { class: 's' }) : null) : null),
      }));
    };
    draw();
    const n = d.videos.length;
    return card('Calendário de postagens', `${n} ${n === 1 ? 'vídeo publicado' : 'vídeos publicados'} no período`, wrap,
      h('div', { class: 'clegend' }, h('span', {}, h('i', { style: { background: C.subs } }), 'Publicado'), h('span', {}, h('i', { style: { background: C.views } }), 'Agendado'), h('span', {}, h('i', { class: 'inr' }), 'Período escolhido')));
  }

  /* ---------- vídeos ---------- */
  let vSort = 'views', vSearch = '';
  function renderVideos(d) {
    body.innerHTML = '';
    const list = [...d.videos];
    const sorts = [['views', 'Mais vistos'], ['recent', 'Mais recentes'], ['eng', 'Mais engajamento'], ['comments', 'Mais comentados']];
    const search = h('input', { class: 'input', placeholder: 'Buscar pelo título…', value: vSearch });
    const tableBox = h('div');
    const tools = h('div', { class: 'vtools' }, h('label', { class: 'search-wrap' }, icon('zoomin'), search),
      h('div', { class: 'chips' }, sorts.map(([k, l]) => h('button', { class: 'chip' + (vSort === k ? ' on' : ''), onclick: () => { vSort = k; renderVideos(d); } }, l))));
    const draw = () => {
      const q = vSearch.trim().toLowerCase();
      const er = (v) => (v.views ? (v.likes + v.comments + v.shares) / v.views : 0);
      const f = list.filter((v) => !q || v.title.toLowerCase().includes(q))
        .sort((a, b) => (vSort === 'recent' ? b.publishedAt.localeCompare(a.publishedAt) : vSort === 'eng' ? er(b) - er(a) : vSort === 'comments' ? b.comments - a.comments : b.views - a.views));
      tableBox.innerHTML = '';
      tableBox.append(f.length ? videoTable(f) : empty('video', 'Nenhum vídeo', q ? 'Nada encontrado com essa busca.' : 'Nenhum vídeo publicado nesse período.'));
    };
    search.addEventListener('input', () => { vSearch = search.value; draw(); });
    draw();
    body.append(card('Vídeos do período', `${list.length} ${list.length === 1 ? 'vídeo' : 'vídeos'} · clique para abrir no YouTube`, tools, tableBox));
  }

  /* ---------- comentários ---------- */
  let cVideo = null;
  async function renderComments(d) {
    body.innerHTML = '';
    const sortRecent = (a) => [...a].sort((x, y) => y.publishedAt.localeCompare(x.publishedAt));
    const all = d.videos.length ? sortRecent(d.videos) : sortRecent(d.prevVideos || []).slice(0, 20);
    if (!all.length) { body.append(empty('comment', 'Nenhum vídeo para ver comentários', 'Escolha um período maior lá em cima.')); return; }
    if (!cVideo || !all.some((v) => v.id === cVideo.id)) cVideo = [...all].sort((a, b) => b.comments - a.comments)[0];
    const side = h('div', { class: 'card cm-side' }, h('div', { class: 'cm-side-h' }, 'Escolha o vídeo'));
    for (const v of all) {
      side.append(h('button', { class: 'cm-vid' + (v.id === cVideo.id ? ' on' : ''), onclick: () => { cVideo = v; renderComments(d); } },
        h('div', { class: 'vthumb', style: v.thumb ? { backgroundImage: `url("${v.thumb}")` } : {} }),
        h('div', { class: 'vt' }, h('b', {}, v.title), h('small', {}, icon('comment'), fmtN(v.comments), ' · ', fmtD(v.publishedAt.slice(0, 10))))));
    }
    const listBox = h('div', { class: 'cm-list' }, h('div', { class: 'loading' }, h('span', { class: 'spin' }), 'Carregando comentários…'));
    const mainC = h('div', { class: 'card cm-main' },
      h('div', { class: 'cm-head' }, h('div', {}, h('h3', {}, cVideo.title), h('p', {}, `${fmtN(cVideo.comments)} comentários · ${fmtN(cVideo.views)} views`)),
        cVideo.url ? h('button', { class: 'btn-ghost sm', onclick: () => window.api.openExternal(cVideo.url) }, icon('external'), 'Ver no YouTube') : null),
      h('div', { class: 'cm-note' }, icon('alert'), h('span', {}, 'O YouTube não deixa curtir comentários por aplicativos de fora. Aqui você responde (com ajuda da IA), oculta ou apaga.')),
      listBox);
    body.append(h('div', { class: 'cm' }, side, mainC));
    const vid = cVideo;
    const r = await window.api.ytComments({ accountId, postId: vid.videoId || vid.id });
    if (vid !== cVideo) return;
    listBox.innerHTML = '';
    if (!r.ok) { listBox.append(empty('alert', 'Não deu para carregar', r.error)); return; }
    if (!r.data.list.length) { listBox.append(empty('comment', 'Sem comentários ainda', 'Quando a galera comentar, aparece aqui.')); return; }
    for (const c of r.data.list) listBox.append(commentEl(c, vid));
  }

  const avatar = (c, cls = '') => h('div', { class: 'av ' + cls, style: c.avatar ? { backgroundImage: `url("${c.avatar}")` } : {} }, c.avatar ? '' : (c.author[0] || '?').toUpperCase());
  function commentEl(c, video) {
    const el = h('div', { class: 'cmt' + (c.hidden ? ' hidden-c' : '') });
    const replyBox = h('div', { class: 'reply-box', hidden: true });
    const ta = h('textarea', { class: 'input', rows: 2, placeholder: `Responder ${c.author}…` });
    const sugg = h('div', { class: 'sugg' });
    const send = h('button', { class: 'btn-primary sm' }, icon('send'), h('span', {}, 'Responder'));
    const aiBtn = h('button', { class: 'btn-ghost sm' }, icon('spark'), h('span', {}, 'Sugerir com IA'));
    replyBox.append(ta, sugg, h('div', { class: 'row end' }, aiBtn, send));
    aiBtn.addEventListener('click', async () => {
      aiBtn.disabled = true; aiBtn.lastChild.textContent = 'Pensando…';
      const r = await window.api.aiResposta({ comentario: c.text, autor: c.author, video: video.title });
      aiBtn.disabled = false; aiBtn.lastChild.textContent = 'Sugerir com IA';
      if (!r.ok) { toast(r.error, 'err'); return; }
      sugg.innerHTML = '';
      for (const s of r.data) sugg.append(h('button', { class: 'sugg-item', onclick: () => { ta.value = s; ta.focus(); } }, s));
    });
    const replies = h('div', { class: 'replies' }, c.replies.map((r) => h('div', { class: 'cmt reply' + (r.isOwner ? ' mine' : '') }, avatar(r, 'sm'),
      h('div', { class: 'cbody' }, h('div', { class: 'cmeta' }, h('b', {}, r.author), r.isOwner ? h('span', { class: 'owner' }, 'Você') : null, h('span', {}, ago(r.at))), h('p', {}, r.text)))));
    send.addEventListener('click', async () => {
      const txt = ta.value.trim();
      if (!txt) { ta.focus(); return; }
      send.disabled = true;
      const r = await window.api.ytReply(c.id, txt);
      send.disabled = false;
      if (!r.ok) { toast(r.error, 'err'); return; }
      replies.append(h('div', { class: 'cmt reply mine' }, h('div', { class: 'av sm me' }, icon('check')), h('div', { class: 'cbody' }, h('div', { class: 'cmeta' }, h('b', {}, 'Você'), h('span', {}, 'agora')), h('p', {}, txt))));
      ta.value = ''; sugg.innerHTML = ''; replyBox.hidden = true;
      toast('Resposta enviada', 'ok');
    });
    const hideBtn = h('button', {}, icon('eyeoff'), h('span', {}, c.hidden ? 'Mostrar' : 'Ocultar'));
    hideBtn.addEventListener('click', async () => {
      hideBtn.disabled = true;
      const r = await window.api.ytModerate(c.id, c.hidden ? 'published' : 'rejected');
      hideBtn.disabled = false;
      if (!r.ok) { toast(r.error, 'err'); return; }
      c.hidden = !c.hidden; el.classList.toggle('hidden-c', c.hidden); hideBtn.lastChild.textContent = c.hidden ? 'Mostrar' : 'Ocultar';
      toast(c.hidden ? 'Comentário ocultado do vídeo' : 'Comentário visível de novo', 'ok');
    });
    const act = h('div', { class: 'cact' },
      h('span', { class: 'clikes', title: 'Curtidas' }, icon('heart'), fmtN(c.likes)),
      c.canReply ? h('button', { onclick: () => { replyBox.hidden = !replyBox.hidden; if (!replyBox.hidden) ta.focus(); } }, icon('reply'), h('span', {}, 'Responder')) : null,
      hideBtn,
      c.canDelete ? h('button', { class: 'danger', onclick: async () => {
        if (!confirm('Apagar este comentário do YouTube? Não dá para desfazer.')) return;
        const r = await window.api.ytCommentDelete(c.id);
        if (!r.ok) { toast(r.error, 'err'); return; }
        el.remove(); toast('Comentário apagado', 'ok');
      } }, icon('trash'), h('span', {}, 'Apagar')) : null);
    el.append(avatar(c), h('div', { class: 'cbody' }, h('div', { class: 'cmeta' }, h('b', {}, c.author), h('span', {}, ago(c.at)), c.hidden ? h('span', { class: 'tag' }, 'oculto') : null), h('p', {}, c.text), act, replyBox, replies));
    return el;
  }

  /* ---------- agendados ---------- */
  async function renderSchedule() {
    body.innerHTML = '';
    body.append(h('div', { class: 'loading' }, h('span', { class: 'spin' }), 'Carregando agendados…'));
    const r = await window.api.ytScheduled();
    if (section !== 'schedule') return;
    body.innerHTML = '';
    if (!r.ok) { body.append(empty('alert', 'Não deu para carregar os agendados', r.error)); return; }
    schedCache = r.data;
    if (!r.data.length) { body.append(empty('calendar', 'Nada agendado', 'Na hora de exportar, marque "Postar no YouTube" e escolha "Agendar".')); return; }
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    const list = h('div', { class: 'sched-list' });
    for (const p of r.data) {
      const when = new Date(p.scheduledFor);
      list.append(h('div', { class: 'sched-row' },
        h('div', { class: 'sdate' }, h('b', {}, when.getDate()), h('span', {}, MES[when.getMonth()].slice(0, 3))),
        h('div', { class: 'sinfo' }, h('b', {}, p.title), h('small', {}, icon('clock'), when.toLocaleString('pt-BR', { weekday: 'long', hour: '2-digit', minute: '2-digit' }), ' · ', { public: 'Público', unlisted: 'Não listado', private: 'Privado' }[p.visibility] || p.visibility)),
        h('button', { class: 'btn-ghost sm', onclick: () => SchedPicker.open(when, async (nd) => {
          const rr = await window.api.ytReschedule(p.id, nd.toISOString(), tz);
          if (!rr.ok) { toast(rr.error, 'err'); return false; }
          toast('Horário alterado', 'ok'); renderSchedule(); return true;
        }) }, icon('calendar'), 'Mudar horário'),
        h('button', { class: 'btn-ghost sm danger', onclick: async () => {
          if (!confirm('Cancelar este agendamento? O vídeo não será publicado.')) return;
          const rr = await window.api.ytCancel(p.id);
          if (!rr.ok) { toast(rr.error, 'err'); return; }
          toast('Agendamento cancelado', 'ok'); renderSchedule();
        } }, icon('x'), 'Cancelar')));
    }
    body.append(card('Próximas postagens', `${r.data.length} ${r.data.length === 1 ? 'vídeo agendado' : 'vídeos agendados'} · horário de ${tz}`, list));
  }

  /* ---------- carregar ---------- */
  const TITLES = { overview: 'Visão geral', videos: 'Vídeos', comments: 'Comentários', schedule: 'Agendados' };
  function renderSection() {
    $('#dashTitle').textContent = TITLES[section];
    $$('#dashNav button').forEach((b) => b.classList.toggle('on', b.dataset.sec === section));
    $('#dashRange').style.visibility = section === 'schedule' ? 'hidden' : 'visible';
    $('#dashSub').textContent = section === 'schedule' ? 'Vídeos que vão ao ar sozinhos' : rangeLabel();
    if (section === 'schedule') { if (accountId) renderSchedule(); return; }
    if (!data) return;
    if (section === 'overview') renderOverview(data);
    else if (section === 'videos') renderVideos(data);
    else renderComments(data);
  }

  function skeleton() {
    body.innerHTML = '';
    const g = h('div', { class: 'dgrid' });
    for (const s of [3, 3, 3, 3, 8, 4, 4, 4, 4]) g.append(h('div', { class: 'span-' + s }, h('div', { class: 'card skel' + (s === 3 ? ' short' : '') })));
    body.append(g);
  }

  async function load() {
    const my = ++reqId;
    $('#dashSub').textContent = rangeLabel();
    if (section !== 'schedule') skeleton();
    const r = resolveRange();
    const [res, sch] = await Promise.all([window.api.ytDashboard({ accountId, from: r.from, to: r.to }), schedCache ? null : window.api.ytScheduled()]);
    if (my !== reqId) return;
    if (sch && sch.ok) schedCache = sch.data;
    if (!res.ok) {
      data = null;
      if (section === 'schedule') return;
      body.innerHTML = '';
      body.append(empty('alert', 'Não deu para carregar as métricas', res.error, h('button', { class: 'btn-ghost', onclick: load }, icon('refresh'), 'Tentar de novo')));
      return;
    }
    data = res.data;
    renderSection();
  }

  function renderChan() {
    chanBox.innerHTML = '';
    if (!chans || !chans.list.length) return;
    const c = chans.list.find((x) => x.id === accountId) || chans.list[0];
    chanBox.append(h('div', { class: 'cavatar', style: c.picture ? { backgroundImage: `url("${c.picture}")` } : {} }, c.picture ? '' : (c.name[0] || '?')),
      h('div', { class: 'cinfo' }, h('b', { title: c.name }, c.name), h('small', {}, c.followers != null ? `${fmtC(c.followers)} inscritos` : c.username ? '@' + c.username : 'YouTube')));
    if (chans.list.length > 1) {
      const sel = h('select', { class: 'csel', title: 'Trocar de canal' });
      for (const x of chans.list) sel.append(h('option', { value: x.id, selected: x.id === accountId ? 'selected' : null }, x.name));
      sel.addEventListener('change', () => { accountId = sel.value; data = null; schedCache = null; renderChan(); load(); });
      chanBox.append(sel);
    }
    if (c.needsReconnection) chanBox.append(h('div', { class: 'creconn' }, icon('alert'), 'Reconecte o canal em Configurações'));
  }

  async function open() {
    root.hidden = false;
    paintIcons(root);
    renderRangeBar();
    renderSection();
    const st = await Settings.get();
    if (!st.zernio) {
      body.innerHTML = '';
      body.append(empty('youtube', 'Conecte seu canal do YouTube', 'Coloque a chave da Zernio em Configurações e conecte o canal. Depois as métricas aparecem aqui.', h('button', { class: 'btn-primary', onclick: () => Settings.open() }, icon('gear'), 'Abrir Configurações')));
      return;
    }
    const r = await window.api.ytChannels();
    if (!r.ok) { body.innerHTML = ''; body.append(empty('alert', 'Não deu para falar com a Zernio', r.error)); return; }
    chans = r.data;
    if (!chans.list.length) {
      body.innerHTML = '';
      body.append(empty('youtube', 'Nenhum canal conectado', 'Abra Configurações e clique em "Conectar canal do YouTube".', h('button', { class: 'btn-primary', onclick: () => Settings.open() }, icon('gear'), 'Abrir Configurações')));
      return;
    }
    accountId = accountId && chans.list.some((c) => c.id === accountId) ? accountId : chans.selected || chans.list[0].id;
    renderChan();
    load();
  }
  function close() { closePicker(); root.hidden = true; }

  $$('#dashNav button').forEach((b) => b.addEventListener('click', () => { section = b.dataset.sec; renderSection(); }));
  $('#dashClose').addEventListener('click', close);
  $('#dashReload').addEventListener('click', () => { schedCache = null; if (section === 'schedule') renderSchedule(); else if (accountId) load(); else open(); });
  $('#btnDash').addEventListener('click', open);
  window.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || root.hidden) return;
    if (picker) closePicker(); else if (!$('.sp-modal')) close();
  });
  return {
    open, close, monthGrid, isOpen: () => !root.hidden,
    // usado nos testes: desenha com dados prontos
    renderData: (d, opts = {}) => { data = d; if (opts.range) range = opts.range; if (opts.section) section = opts.section; if (opts.sched) schedCache = opts.sched; root.hidden = false; paintIcons(root); renderRangeBar(); renderSection(); },
  };
})();

/* escolher dia e horário (agendar e reagendar) */
const SchedPicker = (() => {
  let pop = null;
  const OK_MIN = [0, 5, 10, 15, 20, 30, 40, 45, 50];
  function close() { if (pop) { pop.remove(); pop = null; } }
  function build(initial, onChange) {
    let sel = initial ? new Date(initial) : null;
    if (!sel || sel < new Date()) { sel = new Date(); sel.setDate(sel.getDate() + 1); sel.setHours(18, 0, 0, 0); }
    if (!OK_MIN.includes(sel.getMinutes())) sel.setMinutes(0);
    let view = new Date(sel.getFullYear(), sel.getMonth(), 1);
    const el = h('div', { class: 'sp' });
    const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const set = (d) => { sel = d; draw(); onChange(sel); };
    const draw = () => {
      el.innerHTML = '';
      const now = new Date();
      const today = ymd(now);
      const quick = h('div', { class: 'sp-quick' });
      const q = (lbl, dd, hh) => { const d = new Date(); d.setDate(d.getDate() + dd); d.setHours(hh, 0, 0, 0); return [lbl, d]; };
      const sat = (6 - now.getDay() + 7) % 7 || 7;
      for (const [lbl, d] of [q('Hoje 18h', 0, 18), q('Hoje 21h', 0, 21), q('Amanhã 12h', 1, 12), q('Amanhã 18h', 1, 18), q('Sábado 11h', sat, 11)]) {
        if (d < new Date(Date.now() + 5 * 60000)) continue;
        quick.append(h('button', { class: 'chip' + (Math.abs(d - sel) < 60000 ? ' on' : ''), onclick: () => { view = new Date(d.getFullYear(), d.getMonth(), 1); set(d); } }, lbl));
      }
      const cal = Dashboard.monthGrid(view, {
        head: 'both',
        onNav: (k) => { view = new Date(view.getFullYear(), view.getMonth() + k, 1); draw(); },
        cls: (s) => (s < today ? 'future' : '') + (s === ymd(sel) ? ' start end' : ''),
        onPick: (s) => { if (s < today) return; const [y, m, d] = s.split('-').map(Number); set(new Date(y, m - 1, d, sel.getHours(), sel.getMinutes())); },
      });
      const hours = h('select', { class: 'input' });
      for (let i = 0; i < 24; i++) hours.append(h('option', { value: i, selected: i === sel.getHours() ? 'selected' : null }, String(i).padStart(2, '0') + 'h'));
      const mins = h('select', { class: 'input' });
      for (const m of OK_MIN) mins.append(h('option', { value: m, selected: m === sel.getMinutes() ? 'selected' : null }, String(m).padStart(2, '0') + ' min'));
      const upd = () => set(new Date(sel.getFullYear(), sel.getMonth(), sel.getDate(), +hours.value, +mins.value));
      hours.addEventListener('change', upd); mins.addEventListener('change', upd);
      const past = sel < new Date(Date.now() + 5 * 60000);
      el.append(quick, h('div', { class: 'sp-body' }, cal, h('div', { class: 'sp-time' },
        h('span', { class: 'sp-lbl' }, icon('clock'), 'Horário'), h('div', { class: 'row' }, hours, mins),
        h('div', { class: 'sp-sum' + (past ? ' bad' : '') }, icon(past ? 'alert' : 'calendar'),
          h('span', {}, past ? 'Esse horário já passou. Escolha outro.' : sel.toLocaleString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }))),
        h('small', { class: 'muted' }, 'Fuso: ' + Intl.DateTimeFormat().resolvedOptions().timeZone))));
    };
    draw();
    onChange(sel);
    return el;
  }
  function open(initial, onSave) {
    close();
    let cur = null;
    const save = h('button', { class: 'btn-primary' }, icon('check'), 'Salvar horário');
    const back = h('div', { class: 'modal-back sp-modal' });
    const m = h('div', { class: 'modal' }, h('div', { class: 'm-head' }, h('h2', {}, 'Mudar horário'), h('button', { class: 'tbtn icon', onclick: close }, icon('x'))),
      build(initial, (d) => { cur = d; save.disabled = d < new Date(Date.now() + 5 * 60000); }),
      h('div', { class: 'm-actions' }, h('button', { class: 'btn-ghost', onclick: close }, 'Cancelar'), save));
    save.addEventListener('click', async () => { save.disabled = true; const ok = await onSave(cur); if (ok) close(); else save.disabled = false; });
    back.append(m);
    back.addEventListener('pointerdown', (e) => { if (e.target === back) close(); });
    document.body.append(back);
    pop = back;
  }
  return { build, open, close };
})();
