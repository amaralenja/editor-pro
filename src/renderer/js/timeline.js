/* linha do tempo: trilhas, arrastar, aparar, dividir */
const Timeline = (() => {
  const scroll = $('#tlScroll');
  const content = $('#tlContent');
  const heads = $('#tlHeads');
  const RULER = 26, GAP = 3;
  const KIND = {
    text: { h: 28, label: 'Texto', icon: 'text' },
    overlay: { h: 46, label: 'Camada', icon: 'layers' },
    audio: { h: 42, label: 'Áudio', icon: 'music' },
  };
  let LANES = [], contentH = 0;
  // de cima para baixo: textos, camadas, vídeo principal, áudios (como no CapCut)
  function buildLanes() {
    const tr = S.project.tracks;
    LANES = [];
    for (let i = tr.text - 1; i >= 0; i--) LANES.push({ key: 'text' + i, type: 'text', lane: i, ...KIND.text, label: 'Texto ' + (i + 1), add: i === tr.text - 1 });
    for (let i = tr.overlay - 1; i >= 0; i--) LANES.push({ key: 'overlay' + i, type: 'overlay', lane: i, ...KIND.overlay, label: 'Camada ' + (i + 1), add: i === tr.overlay - 1 });
    LANES.push({ key: 'video', type: 'video', lane: 0, h: 62, label: 'Vídeo', icon: 'film' });
    for (let i = 0; i < tr.audio; i++) LANES.push({ key: 'audio' + i, type: 'audio', lane: i, ...KIND.audio, label: 'Áudio ' + (i + 1), add: i === tr.audio - 1 });
    let y = RULER + GAP;
    for (const l of LANES) { l.top = y; y += l.h + GAP; }
    contentH = y + 8;
    heads.innerHTML = '';
    heads.style.height = contentH + 'px';
    for (const l of LANES) {
      const e = h('div', { class: 'thead ' + l.type, style: { top: l.top + 'px', height: l.h + 'px' } }, icon(l.icon), h('span', { class: 'tl-label' }, l.label));
      if (l.add) {
        const b = h('button', { class: 'tadd', title: `Adicionar trilha de ${KIND[l.type].label.toLowerCase()}` }, icon('plus'));
        b.addEventListener('click', () => addTrack(l.type));
        e.append(b);
      }
      heads.append(e);
    }
  }
  function addTrack(type) {
    const max = { text: 12, overlay: 8, audio: 8 }[type];
    if (S.project.tracks[type] >= max) return toast('Limite de trilhas atingido');
    S.project.tracks[type]++;
    commit();
  }
  const laneOf = (type, lane) => LANES.find((l) => l.type === type && (type === 'video' || l.lane === lane));
  const laneAtY = (yy) => LANES.find((l) => yy >= l.top - GAP / 2 && yy < l.top + l.h + GAP / 2) || null;
  scroll.addEventListener('scroll', () => {
    heads.style.transform = `translateY(${-scroll.scrollTop}px)`;
    const r = content.querySelector('.ruler');
    if (r) r.style.top = scroll.scrollTop + 'px';
  });

  let playheadEl = null, snapEl = null, markEl = null;
  let drag = null;

  const px = (t) => t * S.pps;
  const timeAtClientX = (cx) => (cx - scroll.getBoundingClientRect().left + scroll.scrollLeft) / S.pps;
  const yAtClientY = (cy) => cy - scroll.getBoundingClientRect().top + scroll.scrollTop;

  /* ---------- desenho ---------- */
  function render() {
    const end = projectEnd();
    const width = Math.max(scroll.clientWidth, px(end + 15));
    buildLanes();
    content.style.width = width + 'px';
    content.style.height = Math.max(contentH, scroll.clientHeight) + 'px';
    content.innerHTML = '';
    // régua
    const ruler = h('div', { class: 'ruler', style: { top: scroll.scrollTop + 'px' } });
    const steps = [0.5, 1, 2, 5, 10, 15, 30, 60, 120];
    const step = steps.find((s) => s * S.pps >= 70) || 120;
    const total = width / S.pps;
    const minor = step / 5;
    if (minor * S.pps >= 9) for (let t = 0; t <= total; t += minor) if (Math.abs(t / step - Math.round(t / step)) > 1e-6) ruler.append(h('div', { class: 'tick minor', style: { left: px(t) + 'px' } }));
    for (let t = 0; t <= total; t += step) ruler.append(h('div', { class: 'tick', style: { left: px(t) + 'px' } }, h('span', {}, fmtShort(t))));
    content.append(ruler);
    // trilhas
    for (const l of LANES) {
      const lane = h('div', { class: 'lane ' + l.type, 'data-key': l.key, style: { top: l.top + 'px', height: l.h + 'px' } });
      content.append(lane);
      l.el = lane;
    }
    if (!S.project.video.length) laneOf('video').el.append(h('div', { class: 'lane-hint' }, 'Arraste vídeos e fotos para cá'));
    if (!S.project.audio.length) laneOf('audio', 0).el.append(h('div', { class: 'lane-hint' }, 'Arraste músicas e narração para cá'));
    if (!S.project.texts.length) laneOf('text', 0).el.append(h('div', { class: 'lane-hint' }, 'Adicione textos pela aba "Textos"'));
    if (!S.project.overlays.length) laneOf('overlay', 0).el.append(h('div', { class: 'lane-hint' }, 'Arraste aqui para pôr um vídeo/foto por cima'));

    // vídeo
    const lay = videoLayout();
    for (const r of lay) {
      const c = r.clip, m = media(c.mediaId);
      if (!m) continue;
      const el = clipEl('video', c, m.kind === 'image' ? 'image' : 'video', r.start, r.dur, m.name);
      if (m.thumb) el.style.backgroundImage = `url("${fileUrl(m.thumb)}")`;
      const tags = [clipSpeed(c) !== 1 && String(clipSpeed(c)).replace('.', ',') + 'x', c.trans && c.trans !== 'corte' && '⇥', c.move && c.move !== 'nenhum' && '⤢'].filter(Boolean);
      if (tags.length) el.append(h('span', { class: 'clip-tag' }, tags.join(' ')));
      if (drag && drag.mode === 'move' && drag.type === 'video' && drag.id === c.id && drag.started) el.classList.add('ghost');
      laneOf('video').el.append(el);
    }
    // áudio
    for (const a of S.project.audio) {
      const m = media(a.mediaId);
      if (!m) continue;
      const el = clipEl('audio', a, 'audio', a.start, a.dur, m.name);
      if (m.wave && m.duration) {
        el.style.backgroundImage = `url("${fileUrl(m.wave)}")`;
        el.style.backgroundSize = `${px(m.duration)}px 70%`;
        el.style.backgroundPosition = `${-px(a.in)}px center`;
      }
      if (a.fadeIn) el.append(h('div', { class: 'fade in', style: { width: px(Math.min(a.fadeIn, a.dur)) + 'px' } }));
      if (a.fadeOut) el.append(h('div', { class: 'fade out', style: { width: px(Math.min(a.fadeOut, a.dur)) + 'px' } }));
      laneOf('audio', a.lane)?.el.append(el);
    }
    // camadas por cima do vídeo
    for (const o of S.project.overlays) {
      const m = media(o.mediaId);
      if (!m) continue;
      const el = clipEl('overlay', o, 'overlay', o.start, o.dur, m.name);
      if (m.thumb) el.style.backgroundImage = `url("${fileUrl(m.thumb)}")`;
      laneOf('overlay', o.lane)?.el.append(el);
    }
    // textos
    for (const t of S.project.texts) {
      const el = clipEl('text', t, 'text' + (t.auto ? ' auto' : ''), t.start, t.dur, t.text.replace(/\n/g, ' ') || 'Texto');
      laneOf('text', t.lane)?.el.append(el);
    }
    playheadEl = h('div', { class: 'playhead' });
    content.append(playheadEl);
    snapEl = h('div', { class: 'snap-line', hidden: true });
    markEl = h('div', { class: 'insert-mark', hidden: true });
    content.append(snapEl, markEl);
    updatePlayhead();
  }

  function clipEl(type, item, cls, start, dur, name) {
    const sel = S.sel && S.sel.type === type && S.sel.id === item.id;
    const el = h('div', {
      class: `clip ${cls}${sel ? ' sel' : ''}`, 'data-type': type, 'data-id': item.id,
      style: { left: px(start) + 'px', width: Math.max(4, px(dur)) + 'px' },
    },
    h('div', { class: 'h l' }), h('div', { class: 'h r' }),
    h('div', { class: 'cl-name' }, name));
    if (px(dur) > 70 && type !== 'text') el.append(h('div', { class: 'cl-dur' }, fmtShort(dur)));
    return el;
  }

  function updatePlayhead() {
    if (!playheadEl) return;
    const x = px(S.playhead);
    playheadEl.style.left = x + 'px';
    if (Preview.isPlaying()) {
      const vw = scroll.clientWidth;
      if (x > scroll.scrollLeft + vw - 60 || x < scroll.scrollLeft) scroll.scrollLeft = x - 80;
    }
  }

  /* ---------- ímã ---------- */
  function snapPoints(excludeId) {
    const pts = [0, S.playhead];
    for (const r of videoLayout()) {
      if (r.clip.id === excludeId) { pts.push(r.start); break; } // o que vem depois se move junto
      pts.push(r.start, r.start + r.dur);
    }
    for (const a of S.project.audio) if (a.id !== excludeId) pts.push(a.start, a.start + a.dur);
    for (const t of S.project.texts) if (t.id !== excludeId) pts.push(t.start, t.start + t.dur);
    for (const o of S.project.overlays) if (o.id !== excludeId) pts.push(o.start, o.start + o.dur);
    return pts;
  }
  function snapTime(t, excludeId) {
    if (!S.snap) { hideSnap(); return { t, d: Infinity }; }
    const th = 9 / S.pps;
    let best = null, bd = th;
    for (const p of snapPoints(excludeId)) { const d = Math.abs(p - t); if (d < bd) { bd = d; best = p; } }
    if (best == null) return { t, d: Infinity };
    return { t: best, d: bd, hit: true };
  }
  function showSnap(t) { if (snapEl) { snapEl.hidden = false; snapEl.style.left = px(t) + 'px'; } }
  function hideSnap() { if (snapEl) snapEl.hidden = true; }

  function showMark(t, lane) {
    if (!markEl) return;
    markEl.hidden = false;
    markEl.style.left = px(t) + 'px';
    markEl.style.top = lane.top + 'px';
    markEl.style.height = lane.h + 'px';
  }
  function hideMark() { if (markEl) markEl.hidden = true; }

  /* posição de inserção na trilha de vídeo (sem o clipe arrastado) */
  function insertIndexAt(t, excludeId) {
    const list = S.project.video.filter((c) => c.id !== excludeId);
    let acc = 0;
    for (let i = 0; i < list.length; i++) {
      const d = clipDur(list[i]);
      if (t < acc + d / 2) return { index: i, time: acc };
      acc += d;
    }
    return { index: list.length, time: acc };
  }

  /* ---------- mouse ---------- */
  scroll.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    const t = timeAtClientX(e.clientX), yy = yAtClientY(e.clientY);
    const clipNode = e.target.closest('.clip');
    try { scroll.setPointerCapture(e.pointerId); } catch {}
    if (yy < RULER || e.target.closest('.playhead') || !clipNode) {
      if (!clipNode && yy >= RULER) select(null);
      drag = { mode: 'scrub' };
      Preview.seek(t);
      return;
    }
    const type = clipNode.dataset.type, id = clipNode.dataset.id;
    const item = listOf(type).find((x) => x.id === id);
    if (!item) return;
    if (!S.sel || S.sel.id !== id) select({ type, id });
    const handle = e.target.closest('.h');
    let start = item.start;
    if (type === 'video') start = videoLayout().find((r) => r.clip.id === id).start;
    drag = {
      mode: handle ? (handle.classList.contains('l') ? 'trim-l' : 'trim-r') : 'move',
      type, id, t0: t, x0: e.clientX, y0: e.clientY, started: false,
      orig: JSON.parse(JSON.stringify(item)), start,
    };
  });

  scroll.addEventListener('pointermove', (e) => {
    if (!drag) return;
    const t = timeAtClientX(e.clientX);
    if (drag.mode === 'scrub') { Preview.seek(t); return; }
    if (!drag.started) {
      if (Math.abs(e.clientX - drag.x0) < 4 && Math.abs(e.clientY - drag.y0) < 4) return;
      drag.started = true;
    }
    autoScroll(e.clientX);
    const dt = t - drag.t0;
    const item = listOf(drag.type).find((x) => x.id === drag.id);
    if (!item) return;
    const o = drag.orig, m = media(item.mediaId);
    hideSnap();
    if (drag.mode === 'move') {
      if (drag.type === 'video') {
        const ins = insertIndexAt(t, item.id);
        drag.insert = ins.index;
        render();
        showMark(ins.time, laneOf('video'));
        return;
      }
      let ns = Math.max(0, o.start + dt), snapAt = null;
      const a = snapTime(ns, item.id), b = snapTime(ns + o.dur, item.id);
      if (a.hit && a.d <= b.d) { ns = a.t; snapAt = a.t; } else if (b.hit) { ns = b.t - o.dur; snapAt = b.t; }
      item.start = Math.max(0, ns);
      const l = laneAtY(yAtClientY(e.clientY));
      if (l && l.type === drag.type) item.lane = l.lane;
      render();
      Preview.refresh();
      if (snapAt != null) showSnap(snapAt);
      return;
    }
    // aparar
    if (drag.type === 'video') {
      if (m.kind === 'image') {
        if (drag.mode === 'trim-r') {
          let ne = drag.start + clipDur(o) + dt;
          const s = snapTime(ne, item.id); if (s.hit) { ne = s.t; showSnap(ne); }
          item.out = clamp(ne - drag.start, 0.5, 600);
        } else item.out = clamp(o.out - dt, 0.5, 600);
      } else if (drag.mode === 'trim-l') {
        item.in = clamp(o.in + dt * clipSpeed(o), 0, o.out - 0.2);
      } else {
        let ne = drag.start + clipDur(o) + dt;
        const s = snapTime(ne, item.id); if (s.hit) { ne = s.t; showSnap(ne); }
        item.out = clamp(o.in + (ne - drag.start) * clipSpeed(o), o.in + 0.2, m.duration);
      }
    } else if (drag.type === 'audio' || (drag.type === 'overlay' && m.kind === 'video')) {
      if (drag.mode === 'trim-l') {
        let ns = o.start + dt;
        const s = snapTime(ns, item.id); if (s.hit) { ns = s.t; showSnap(ns); }
        let d = ns - o.start;
        d = clamp(d, -o.in, o.dur - 0.2);
        d = Math.max(d, -o.start);
        item.start = o.start + d; item.in = o.in + d; item.dur = o.dur - d;
      } else {
        let ne = o.start + o.dur + dt;
        const s = snapTime(ne, item.id); if (s.hit) { ne = s.t; showSnap(ne); }
        item.dur = clamp(ne - o.start, 0.2, m.duration - o.in);
      }
    } else if (drag.type === 'text' || drag.type === 'overlay') {
      if (drag.mode === 'trim-l') {
        let ns = o.start + dt;
        const s = snapTime(ns, item.id); if (s.hit) { ns = s.t; showSnap(ns); }
        ns = clamp(ns, 0, o.start + o.dur - 0.3);
        item.dur = o.start + o.dur - ns; item.start = ns;
      } else {
        let ne = o.start + o.dur + dt;
        const s = snapTime(ne, item.id); if (s.hit) { ne = s.t; showSnap(ne); }
        item.dur = Math.max(0.3, ne - o.start);
      }
    }
    const snapLeft = snapEl && !snapEl.hidden ? snapEl.style.left : null;
    render();
    Preview.refresh();
    if (snapLeft) { snapEl.hidden = false; snapEl.style.left = snapLeft; }
  });

  const endDrag = () => {
    if (!drag) return;
    const d = drag; drag = null;
    hideSnap(); hideMark();
    if (d.mode === 'scrub' || !d.started) return;
    if (d.mode === 'move' && d.type === 'video' && d.insert != null) {
      const list = S.project.video;
      const i = list.findIndex((c) => c.id === d.id);
      const [c] = list.splice(i, 1);
      list.splice(d.insert, 0, c);
    }
    commit();
    Preview.refresh();
  };
  scroll.addEventListener('pointerup', endDrag);
  scroll.addEventListener('pointercancel', endDrag);
  scroll.addEventListener('lostpointercapture', endDrag);

  function autoScroll(cx) {
    const r = scroll.getBoundingClientRect();
    if (cx > r.right - 40) scroll.scrollLeft += 14;
    else if (cx < r.left + 40) scroll.scrollLeft -= 14;
  }

  scroll.addEventListener('wheel', (e) => {
    e.preventDefault();
    if (e.ctrlKey) {
      const t = timeAtClientX(e.clientX);
      const off = e.clientX - scroll.getBoundingClientRect().left;
      setZoom(S.pps * (e.deltaY < 0 ? 1.15 : 1 / 1.15));
      scroll.scrollLeft = t * S.pps - off;
    } else if (e.shiftKey) scroll.scrollTop += e.deltaY;
    else scroll.scrollLeft += e.deltaY + e.deltaX;
  }, { passive: false });

  function setZoom(v) {
    S.pps = clamp(v, 8, 240);
    const z = $('#zoom'); z.value = S.pps; setRangeFill(z);
    render();
  }

  /* ---------- soltar mídia da biblioteca ---------- */
  function targetFor(cx, cy, m) {
    const r = scroll.getBoundingClientRect();
    if (cx < r.left || cx > r.right || cy < r.top || cy > r.bottom) return null;
    const t = Math.max(0, timeAtClientX(cx));
    const l = laneAtY(yAtClientY(cy));
    if (l && l.type === 'overlay' && (m.kind === 'video' || m.kind === 'image')) {
      let st = t; const s = snapTime(st, null); if (s.hit) st = s.t;
      return { kind: 'overlay', lane: l.lane, start: st };
    }
    if (m.kind === 'audio' || (l && l.type === 'audio' && m.kind === 'video' && m.hasAudio)) {
      const lane = l && l.type === 'audio' ? l.lane : 0;
      let st = t; const s = snapTime(st, null); if (s.hit) st = s.t;
      return { kind: 'audio', lane, start: st };
    }
    if (m.kind === 'video' || m.kind === 'image') {
      const ins = insertIndexAt(t, null);
      return { kind: 'video', index: ins.index, time: ins.time };
    }
    return null;
  }
  function dragOver(cx, cy, m) {
    const tg = targetFor(cx, cy, m);
    LANES.forEach((l) => l.el && l.el.classList.remove('drop'));
    hideMark();
    if (!tg) return null;
    if (tg.kind === 'video') { laneOf('video').el.classList.add('drop'); showMark(tg.time, laneOf('video')); }
    else { const l = laneOf(tg.kind, tg.lane); l.el.classList.add('drop'); showMark(tg.start, l); }
    return tg;
  }
  function dragEnd() { LANES.forEach((l) => l.el && l.el.classList.remove('drop')); hideMark(); }
  function drop(cx, cy, m) {
    const tg = targetFor(cx, cy, m);
    dragEnd();
    if (!tg) return false;
    if (tg.kind === 'video') Actions.addVideo(m, tg.index);
    else if (tg.kind === 'overlay') Actions.addOverlay(m, tg.lane, tg.start);
    else Actions.addAudio(m, tg.lane, tg.start);
    return true;
  }

  on('change', render);
  on('select', render);
  on('time', updatePlayhead);
  window.addEventListener('resize', debounce(render, 100));

  return { render, setZoom, dragOver, drop, dragEnd, addTrack };
})();

/* ---------- ações de edição ---------- */
const Actions = {
  addVideo(m, index) {
    if (!isReady(m.id)) { toast('Espere o arquivo terminar de carregar'); return; }
    const landscape = m.width > m.height * 1.05;
    const c = {
      id: uid(), mediaId: m.id, in: 0, out: m.kind === 'image' ? 3 : m.duration,
      fit: landscape ? 'blur' : 'cover', zoom: 1, posX: 0, posY: 0, volume: 1,
    };
    if (index == null) index = S.project.video.length;
    S.project.video.splice(index, 0, c);
    S.sel = { type: 'video', id: c.id };
    commit(); emit('select');
    Preview.refresh();
  },
  addOverlay(m, lane = 0, start = null) {
    if (!isReady(m.id)) { toast('Espere o arquivo terminar de carregar'); return; }
    if (start == null) start = S.playhead;
    const o = { id: uid(), mediaId: m.id, lane, start, in: 0, dur: m.kind === 'image' ? 3 : m.duration, x: 0.5, y: 0.3, scale: 0.6, volume: 0 };
    S.project.overlays.push(o);
    S.sel = { type: 'overlay', id: o.id };
    commit(); emit('select');
    Preview.refresh();
  },
  addAudio(m, lane = 0, start = null) {
    if (!isReady(m.id)) { toast('Espere o arquivo terminar de carregar'); return; }
    if (!m.hasAudio && m.kind !== 'audio') { toast('Esse arquivo não tem som'); return; }
    if (start == null) {
      const inLane = S.project.audio.filter((a) => a.lane === lane);
      start = inLane.length ? Math.max(...inLane.map((a) => a.start + a.dur)) : 0;
    }
    const a = { id: uid(), mediaId: m.id, lane, start, in: 0, dur: m.duration, volume: m.kind === 'audio' ? 1 : 1, fadeIn: 0, fadeOut: 0 };
    S.project.audio.push(a);
    S.sel = { type: 'audio', id: a.id };
    commit(); emit('select');
  },
  addText(style) {
    const t0 = S.playhead;
    const busy = (ln) => S.project.texts.some((t) => t.lane === ln && t0 < t.start + t.dur && t0 + 3 > t.start);
    let lane = 0;
    while (busy(lane) && lane < S.project.tracks.text) lane++;
    if (lane >= S.project.tracks.text) S.project.tracks.text = Math.min(12, lane + 1);
    lane = Math.min(lane, 11);
    const st = TEXT_STYLES[style];
    const t = {
      id: uid(), lane, start: t0, dur: 3, text: st.sample, style, x: 0.5,
      size: { titulo: 120, bebas: 140, contorno: 130, legenda: 62, falada: 74, impacto: 72, caixa: 70, neon: 96, quadrinho: 110, sombra: 100 }[style] || 78, color: '',
      y: st.caption ? 0.7 : style === 'nome' ? 0.62 : 0.18, anim: st.caption ? 'pop' : 'nenhum', hl: '',
    };
    S.project.texts.push(t);
    S.sel = { type: 'text', id: t.id };
    commit(); emit('select');
    Preview.refresh();
  },
  split() {
    const t = S.playhead;
    let target = S.sel ? { ...S.sel } : null;
    const inside = (s, d) => t > s + 0.05 && t < s + d - 0.05;
    if (target) {
      const it = findItem(target);
      let s = it?.start;
      if (target.type === 'video') { const r = videoLayout().find((x) => x.clip.id === target.id); s = r ? r.start : null; }
      const d = target.type === 'video' ? clipDur(it) : it?.dur;
      if (!it || s == null || !inside(s, d)) target = null;
    }
    if (!target) {
      const r = videoLayout().find((x) => inside(x.start, x.dur));
      if (r) target = { type: 'video', id: r.clip.id };
    }
    if (!target) { toast('Coloque a agulha (linha vermelha) em cima de um clipe para dividir'); return; }
    const it = findItem(target);
    if (target.type === 'video') {
      const r = videoLayout().find((x) => x.clip.id === it.id);
      const local = it.in + (t - r.start) * clipSpeed(it);
      const b = { ...it, id: uid(), in: local };
      if (media(it.mediaId).kind === 'image') { b.in = 0; b.out = it.out - (t - r.start); it.out = t - r.start; }
      else it.out = local;
      S.project.video.splice(S.project.video.indexOf(it) + 1, 0, b);
    } else if (target.type === 'audio') {
      const rel = t - it.start;
      const b = { ...it, id: uid(), start: t, in: it.in + rel, dur: it.dur - rel, fadeIn: 0 };
      it.dur = rel; it.fadeOut = 0;
      S.project.audio.push(b);
    } else if (target.type === 'overlay') {
      const rel = t - it.start;
      const b = { ...it, id: uid(), start: t, in: media(it.mediaId).kind === 'image' ? 0 : it.in + rel, dur: it.dur - rel };
      it.dur = rel;
      S.project.overlays.push(b);
    } else {
      const rel = t - it.start;
      const b = { ...it, id: uid(), start: t, dur: it.dur - rel, words: undefined };
      it.dur = rel; it.words = undefined;
      S.project.texts.push(b);
    }
    commit();
    Preview.refresh();
  },
  removeSelected() {
    if (!S.sel) { toast('Clique em um clipe para selecionar'); return; }
    const list = listOf(S.sel.type);
    const i = list.findIndex((x) => x.id === S.sel.id);
    if (i >= 0) list.splice(i, 1);
    S.sel = null;
    commit(); emit('select');
    if (S.playhead > projectEnd()) Preview.seek(projectEnd());
    Preview.refresh();
  },
};
