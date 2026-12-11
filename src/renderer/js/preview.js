/* motor da prévia: toca a linha do tempo no canvas 9:16 */
const Preview = (() => {
  const canvas = $('#preview');
  const ctx = canvas.getContext('2d', { alpha: false });
  const W = canvas.width, H = canvas.height;
  const pool = $('#mediaPool');
  const vids = [0, 1].map(() => {
    const v = document.createElement('video');
    v.preload = 'auto'; v.playsInline = true; v.muted = false;
    v.addEventListener('seeked', () => { dirty = true; });
    v.addEventListener('loadeddata', () => { dirty = true; });
    v.addEventListener('error', () => { v.__err = true; dirty = true; });
    pool.append(v);
    return v;
  });
  const images = {};
  const audios = {};
  const ovs = {};      // camada id -> <video>
  let boxes = [];      // áreas clicáveis do último quadro (textos e camadas)
  let playing = false, t0 = 0, perf0 = 0, dirty = true;

  const now = () => (playing ? t0 + (performance.now() - perf0) / 1000 : S.playhead);

  function image(m) {
    let im = images[m.id];
    if (!im || im.__src !== m.path) {
      im = new Image();
      im.__src = m.path;
      im.onload = () => { dirty = true; };
      im.src = fileUrl(m.path);
      images[m.id] = im;
    }
    return im;
  }
  function audioFor(clip, m) {
    let a = audios[clip.id];
    const src = fileUrl(mediaSrc(m));
    if (!a) { a = new Audio(); a.preload = 'auto'; audios[clip.id] = a; }
    if (a.__src !== src) { a.src = src; a.__src = src; }
    return a;
  }

  function load(v, clip, local) {
    const m = media(clip.mediaId);
    const src = fileUrl(mediaSrc(m));
    if (v.__src !== src) {
      v.__src = src; v.__clip = clip.id; v.__err = false;
      v.src = src;
      v.__pendingSeek = local;
      v.onloadedmetadata = () => { if (v.__pendingSeek != null) { v.currentTime = v.__pendingSeek; v.__pendingSeek = null; } };
    } else if (v.__clip !== clip.id) {
      v.__clip = clip.id;
      if (v.readyState >= 1) v.currentTime = local; else v.__pendingSeek = local;
    }
  }
  function elFor(clip, avoid) {
    let v = vids.find((x) => x.__clip === clip.id);
    if (v) return v;
    v = vids.find((x) => x !== avoid && (!avoid || x.__clip !== avoid.__clip)) || vids[0];
    return v;
  }

  function sync(t, forceSeek) {
    const lay = videoLayout();
    let i = lay.findIndex((r) => t >= r.start && t < r.start + r.dur);
    if (i < 0 && lay.length && t >= totalVideo() - 1e-6) i = -1;
    const cur = i >= 0 ? lay[i] : null;
    const nxt = i >= 0 ? lay[i + 1] : null;
    let curEl = null;
    if (cur && media(cur.clip.mediaId)?.kind === 'video' && isReady(cur.clip.mediaId)) {
      curEl = elFor(cur.clip);
      const sp = clipSpeed(cur.clip);
      const local = cur.clip.in + (t - cur.start) * sp;
      load(curEl, cur.clip, local);
      curEl.volume = clamp(cur.clip.volume ?? 1, 0, 1);
      if (curEl.playbackRate !== sp) curEl.playbackRate = sp;
      if (curEl.readyState >= 1 && curEl.__pendingSeek == null) {
        if (playing) {
          if (curEl.paused) { if (Math.abs(curEl.currentTime - local) > 0.08) curEl.currentTime = local; curEl.play().catch(() => {}); }
          else if (Math.abs(curEl.currentTime - local) > 0.35) curEl.currentTime = local;
        } else {
          if (!curEl.paused) curEl.pause();
          if (forceSeek || Math.abs(curEl.currentTime - local) > 0.03) curEl.currentTime = local;
        }
      }
    }
    for (const v of vids) {
      if (v === curEl) continue;
      if (!v.paused) v.pause();
      if (nxt && media(nxt.clip.mediaId)?.kind === 'video' && isReady(nxt.clip.mediaId) && (!curEl || v !== curEl)) {
        load(v, nxt.clip, nxt.clip.in);
      }
    }
    // áudios
    const live = new Set();
    for (const a of S.project.audio) {
      const m = media(a.mediaId);
      if (!m || !isReady(a.mediaId)) continue;
      live.add(a.id);
      const el = audioFor(a, m);
      const active = playing && t >= a.start && t < a.start + a.dur;
      if (!active) { if (!el.paused) el.pause(); continue; }
      const local = a.in + (t - a.start);
      const rel = t - a.start;
      let g = a.volume ?? 1;
      if (a.fadeIn && rel < a.fadeIn) g *= rel / a.fadeIn;
      if (a.fadeOut && a.dur - rel < a.fadeOut) g *= (a.dur - rel) / a.fadeOut;
      if (a.duck) g *= Voice.gainAt(a, t);
      el.volume = clamp(g, 0, 1);
      if (el.paused) { el.currentTime = local; el.play().catch(() => {}); }
      else if (Math.abs(el.currentTime - local) > 0.3) el.currentTime = local;
    }
    for (const id of Object.keys(audios)) if (!live.has(id)) { audios[id].pause(); audios[id].removeAttribute('src'); audios[id].load(); delete audios[id]; }
    // camadas de vídeo
    const liveO = new Set();
    for (const o of S.project.overlays) {
      const m = media(o.mediaId);
      if (!m || m.kind !== 'video' || !isReady(o.mediaId)) continue;
      const near = t >= o.start - 1.5 && t < o.start + o.dur;
      if (!near) continue;
      liveO.add(o.id);
      let v = ovs[o.id];
      const src = fileUrl(mediaSrc(m));
      if (!v) {
        v = document.createElement('video'); v.preload = 'auto'; v.playsInline = true;
        v.addEventListener('seeked', () => { dirty = true; }); v.addEventListener('loadeddata', () => { dirty = true; });
        pool.append(v); ovs[o.id] = v;
      }
      if (v.__src !== src) { v.__src = src; v.src = src; }
      const local = o.in + clamp(t - o.start, 0, o.dur);
      v.volume = clamp(o.volume ?? 1, 0, 1);
      const active = t >= o.start && t < o.start + o.dur;
      if (v.readyState < 1) continue;
      if (playing && active) {
        if (v.paused) { v.currentTime = local; v.play().catch(() => {}); }
        else if (Math.abs(v.currentTime - local) > 0.35) v.currentTime = local;
      } else {
        if (!v.paused) v.pause();
        if (forceSeek || Math.abs(v.currentTime - local) > 0.04) v.currentTime = local;
      }
    }
    for (const id of Object.keys(ovs)) if (!liveO.has(id)) { ovs[id].pause(); ovs[id].removeAttribute('src'); ovs[id].load(); ovs[id].remove(); delete ovs[id]; }
    return { cur, curEl };
  }

  // clipe com movimento/transição: zoom pelo centro, deslize, flash ou entrada do preto
  function drawClip(src, sw, sh, cur, t) {
    const f = clipFx(cur.clip, t - cur.start, cur.dur);
    const moved = f.z !== 1 || f.dx;
    if (moved) { ctx.save(); ctx.translate(W / 2 + f.dx * W, H / 2); ctx.scale(f.z, f.z); ctx.translate(-W / 2, -H / 2); }
    drawVisual(ctx, src, sw, sh, cur.clip, W, H);
    if (moved) ctx.restore();
    if (f.blur) { ctx.save(); ctx.globalAlpha = 0.5; ctx.drawImage(canvas, -14, 0); ctx.drawImage(canvas, 14, 0); ctx.restore(); }
    if (f.flash) { ctx.fillStyle = `rgba(255,255,255,${f.flash})`; ctx.fillRect(0, 0, W, H); }
    if (f.dark) { ctx.fillStyle = `rgba(0,0,0,${f.dark})`; ctx.fillRect(0, 0, W, H); }
  }

  function draw(t, cur, curEl) {
    let drew = false;
    if (cur) {
      const m = media(cur.clip.mediaId);
      if (m && m.kind === 'image') {
        const im = image(m);
        if (im.complete && im.naturalWidth) { ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H); drawClip(im, im.naturalWidth, im.naturalHeight, cur, t); drew = true; }
      } else if (curEl && curEl.readyState >= 2 && curEl.videoWidth) {
        ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H);
        drawClip(curEl, curEl.videoWidth, curEl.videoHeight, cur, t);
        drew = true;
      } else if (m && !isReady(m.id)) {
        ctx.fillStyle = '#05080b'; ctx.fillRect(0, 0, W, H);
        ctx.fillStyle = '#8693a4'; ctx.font = '600 15px "Segoe UI"'; ctx.textAlign = 'center';
        ctx.fillText('Preparando arquivo…', W / 2, H / 2);
        drew = true;
      } else if (curEl && curEl.__err) {
        ctx.fillStyle = '#05080b'; ctx.fillRect(0, 0, W, H);
        ctx.fillStyle = '#fca5a5'; ctx.font = '600 15px "Segoe UI"'; ctx.textAlign = 'center';
        ctx.fillText('Não deu para mostrar este vídeo', W / 2, H / 2);
        drew = true;
      }
      if (!drew) return false; // mantém o último quadro enquanto carrega
    } else {
      ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H);
    }
    boxes = [];
    for (const o of [...S.project.overlays].sort((a, b) => a.lane - b.lane)) {
      if (!(t >= o.start && t < o.start + o.dur)) continue;
      const m = media(o.mediaId);
      if (!m) continue;
      const r = overlayRect(o, m, W, H);
      let src = null, sw = 0, sh = 0;
      if (m.kind === 'image') { const im = image(m); if (im.complete && im.naturalWidth) { src = im; sw = im.naturalWidth; sh = im.naturalHeight; } }
      else { const v = ovs[o.id]; if (v && v.readyState >= 2 && v.videoWidth) { src = v; sw = v.videoWidth; sh = v.videoHeight; } }
      if (src) { ctx.imageSmoothingQuality = 'medium'; ctx.drawImage(src, r.x, r.y, r.w, r.w * sh / sw); }
      boxes.push({ type: 'overlay', id: o.id, ...r });
    }
    for (const tx of [...S.project.texts].sort((a, b) => a.lane - b.lane)) {
      if (t >= tx.start && t < tx.start + tx.dur) { const b = drawText(ctx, tx, W, H, t - tx.start); if (b) boxes.push({ type: 'text', id: tx.id, ...b }); }
    }
    // contorno do item selecionado (só na prévia, não sai no vídeo)
    if (!playing && S.sel) {
      const b = boxes.find((x) => x.id === S.sel.id);
      if (b) { ctx.save(); ctx.strokeStyle = '#22c55e'; ctx.lineWidth = 1.5; ctx.setLineDash([5, 4]); ctx.strokeRect(b.x, b.y, b.w, b.h); ctx.restore(); }
    }
    return true;
  }

  function frame() {
    requestAnimationFrame(frame);
    if (!playing && !dirty) return;
    let t = now();
    const end = totalVideo();
    if (playing && t >= end) { pause(); S.playhead = end; t = end; emit('time'); }
    if (playing) { S.playhead = t; emit('time'); }
    const { cur, curEl } = sync(t, false);
    if (draw(t, cur, curEl) && !playing) dirty = false;
  }
  requestAnimationFrame(frame);

  function play() {
    if (playing) return;
    const end = totalVideo();
    if (end <= 0) { toast('Coloque um vídeo na linha do tempo primeiro'); return; }
    if (S.playhead >= end - 0.05) S.playhead = 0;
    t0 = S.playhead; perf0 = performance.now(); playing = true;
    emit('play', true);
  }
  function pause() {
    if (!playing) return;
    S.playhead = now(); playing = false;
    for (const v of vids) v.pause();
    for (const a of Object.values(audios)) a.pause();
    for (const v of Object.values(ovs)) v.pause();
    dirty = true;
    emit('play', false);
  }
  function seek(t) {
    t = clamp(t, 0, Math.max(projectEnd(), 0));
    S.playhead = t;
    if (playing) { t0 = t; perf0 = performance.now(); for (const a of Object.values(audios)) a.pause(); }
    dirty = true;
    sync(t, true);
    emit('time');
  }
  /* arrastar texto/camada direto na tela do celular; roda do mouse muda o tamanho */
  let pdrag = null;
  const toCanvas = (e) => { const r = canvas.getBoundingClientRect(); return { x: (e.clientX - r.left) * W / r.width, y: (e.clientY - r.top) * H / r.height }; };
  canvas.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    const p = toCanvas(e);
    const hit = [...boxes].reverse().find((b) => p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h);
    if (!hit) return;
    if (playing) pause();
    if (!S.sel || S.sel.id !== hit.id) select({ type: hit.type, id: hit.id });
    const it = findItem({ type: hit.type, id: hit.id });
    if (!it) return;
    try { canvas.setPointerCapture(e.pointerId); } catch {}
    pdrag = { it, p0: p, x0: it.x ?? 0.5, y0: it.y ?? 0.5, moved: false };
    canvas.style.cursor = 'grabbing';
  });
  canvas.addEventListener('pointermove', (e) => {
    const p = toCanvas(e);
    if (!pdrag) { canvas.style.cursor = boxes.some((b) => p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h) ? 'grab' : ''; return; }
    let nx = pdrag.x0 + (p.x - pdrag.p0.x) / W, ny = pdrag.y0 + (p.y - pdrag.p0.y) / H;
    if (Math.abs(nx - 0.5) < 0.015) nx = 0.5; // gruda no centro
    pdrag.it.x = clamp(nx, -0.2, 1.2); pdrag.it.y = clamp(ny, -0.2, 1.2);
    if (pdrag.it.auto) Captions.sync(pdrag.it);
    pdrag.moved = true; dirty = true;
  });
  const endP = () => { if (pdrag) { const m = pdrag.moved; pdrag = null; canvas.style.cursor = ''; if (m) commit(); } };
  canvas.addEventListener('pointerup', endP);
  canvas.addEventListener('pointercancel', endP);
  const commitSoon = debounce(() => commit(), 400);
  canvas.addEventListener('wheel', (e) => {
    const it = findItem(S.sel);
    if (!it || (S.sel.type !== 'text' && S.sel.type !== 'overlay')) return;
    e.preventDefault();
    const k = e.deltaY < 0 ? 1.06 : 1 / 1.06;
    if (S.sel.type === 'overlay') it.scale = clamp(it.scale * k, 0.05, 3);
    else { it.size = clamp(it.size * k, 20, 300); if (it.auto) Captions.sync(it); }
    dirty = true; emit('props'); commitSoon();
  }, { passive: false });

  return {
    play, pause, seek,
    toggle: () => (playing ? pause() : play()),
    isPlaying: () => playing,
    refresh: () => { dirty = true; },
    // mostra um trecho e para (prévia do efeito do texto)
    playRange(start, dur) {
      seek(start); play();
      clearTimeout(this.__pr);
      this.__pr = setTimeout(() => { if (playing) pause(); }, dur * 1000);
    },
    release(mediaId) { for (const v of vids) if (v.__src && media(mediaId) && v.__src === fileUrl(mediaSrc(media(mediaId)))) { v.removeAttribute('src'); v.load(); v.__src = null; v.__clip = null; } },
  };
})();
