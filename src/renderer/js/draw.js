/* desenho compartilhado entre a prévia e a exportação (o que você vê é o que sai) */
const TEXT_STYLES = {
  falada:    { label: 'Legenda falada',   sample: 'Ele fez isso',   color: '#ffffff', colorIs: 'texto', font: '900 {s}px Montserrat', upper: false, kind: 'stroke', stroke: 0.2, caption: true },
  impacto:   { label: 'Impacto',          sample: 'QUE GOLAÇO',     color: '#ffffff', colorIs: 'texto', font: '900 {s}px Montserrat', upper: true,  kind: 'stroke', stroke: 0.22, shadow: 'hard', caption: true, hl: '#facc15' },
  caixa:     { label: 'Caixa na palavra', sample: 'Olha esse drible', color: '#ffffff', colorIs: 'texto', font: '800 {s}px Montserrat', upper: false, kind: 'stroke', stroke: 0.16, caption: true, hl: '#22c55e', wordBox: true },
  legenda:   { label: 'Legenda clássica', sample: 'Ele fez isso aos 17 anos', color: '#ffffff', colorIs: 'texto', font: '700 {s}px Jakarta', upper: false, kind: 'box', box: 'rgba(0,0,0,0.68)', caption: true },
  amarela:   { label: 'Caixa amarela',    sample: 'Ele falou isso na TV', color: '#0a0d12', colorIs: 'texto', font: '800 {s}px Montserrat', upper: false, kind: 'box', box: '#facc15', caption: true },
  neon:      { label: 'Neon',             sample: 'NEON',           color: '#22c55e', colorIs: 'brilho', font: '900 {s}px Poppins', upper: true,  kind: 'neon', caption: true },
  quadrinho: { label: 'Quadrinho',        sample: 'BOOM!',          color: '#facc15', colorIs: 'texto', font: '400 {s}px Bangers', upper: true,  kind: 'comic', stroke: 0.14, spacing: 0.03, caption: true },
  titulo:    { label: 'Título',           sample: 'GOLAÇO!',        color: '#ffffff', colorIs: 'texto', font: '400 {s}px Anton', upper: true,  kind: 'stroke', stroke: 0.14 },
  bebas:     { label: 'Manchete',         sample: 'A HISTÓRIA',     color: '#ffffff', colorIs: 'texto', font: '400 {s}px "Bebas Neue"', upper: true, kind: 'shadow', spacing: 0.04 },
  contorno:  { label: 'Contorno',         sample: 'LENDA',          color: '#ffffff', colorIs: 'contorno', font: '400 {s}px Anton', upper: true, kind: 'outline' },
  sombra:    { label: 'Sombra longa',     sample: 'TOP 10',         color: '#ffffff', colorIs: 'texto', font: '900 {s}px Poppins', upper: true, kind: 'long', shadowColor: '#16a34a' },
  destaque:  { label: 'Destaque',         sample: 'ÍDOLO',          color: '#facc15', colorIs: 'fundo', font: '900 {s}px Montserrat', upper: true, kind: 'fill' },
  verde:     { label: 'Placa verde',      sample: 'TOP 5',          color: '#16a34a', colorIs: 'fundo', font: '900 {s}px Montserrat', upper: true, kind: 'fill' },
  nome:      { label: 'Nome do jogador',  sample: 'NEYMAR JR',      color: '#facc15', colorIs: 'detalhe', font: '900 {s}px Montserrat', upper: true, kind: 'nome' },
};
const TEXT_ANIMS = {
  nenhum:  'Nenhum',
  pop:     'Pop',
  fade:    'Surgir',
  subir:   'Subir',
  zoom:    'Zoom',
  quicar:  'Quicar',
  palavra: 'Palavra por palavra',
  karaoke: 'Karaokê',
  digitar: 'Digitando',
};
const SWATCHES = ['#ffffff', '#facc15', '#22c55e', '#16a34a', '#38bdf8', '#ef4444', '#f97316', '#a855f7', '#ec4899', '#000000'];
const FONTS_TO_LOAD = ['900 40px Montserrat', '800 40px Montserrat', '400 40px Anton', '400 40px "Bebas Neue"', '400 40px Bangers', '700 40px Poppins', '900 40px Poppins', '700 40px Jakarta'];

/* filtros de cor: o mesmo cálculo vale para a prévia e para a exportação */
const FILTERS = {
  nenhum:  { label: 'Original', b: 0, c: 1, s: 1, w: 0, v: 0 },
  vivido:  { label: 'Vívido',   b: 0.02, c: 1.12, s: 1.38, w: 0, v: 0.1 },
  estadio: { label: 'Estádio',  b: 0.04, c: 1.1, s: 1.25, w: -0.1, v: 0.15 },
  cinema:  { label: 'Cinema',   b: -0.03, c: 1.18, s: 0.85, w: 0.18, v: 0.45 },
  quente:  { label: 'Quente',   b: 0.02, c: 1.05, s: 1.1, w: 0.45, v: 0.1 },
  frio:    { label: 'Frio',     b: 0, c: 1.06, s: 0.95, w: -0.45, v: 0.1 },
  drama:   { label: 'Drama',    b: -0.06, c: 1.35, s: 0.9, w: 0, v: 0.6 },
  retro:   { label: 'Retrô',    b: 0.03, c: 0.92, s: 0.65, w: 0.4, v: 0.35 },
  pb:      { label: 'P&B',      b: 0, c: 1.15, s: 0, w: 0, v: 0.3 },
};
function filterParams(c) {
  const f = FILTERS[c && c.filter] || FILTERS.nenhum;
  const a = (c && c.adj) || {};
  return {
    b: clamp(f.b + (a.b || 0), -0.5, 0.5),
    c: clamp(f.c * (1 + (a.c || 0)), 0.3, 2.5),
    s: clamp(f.s * (1 + (a.s || 0)), 0, 3),
    w: clamp(f.w + (a.w || 0), -1, 1),
    v: clamp(f.v + (a.v || 0), 0, 1),
  };
}
const filterIsNeutral = (p) => Math.abs(p.b) < 0.005 && Math.abs(p.c - 1) < 0.005 && Math.abs(p.s - 1) < 0.005 && Math.abs(p.w) < 0.005 && p.v < 0.005;
function cssFilter(p) { return `brightness(${(1 + p.b).toFixed(3)}) contrast(${p.c.toFixed(3)}) saturate(${p.s.toFixed(3)})`; }
// temperatura e vinheta por cima do quadro (prévia)
function drawGrade(ctx, p, W, H) {
  if (Math.abs(p.w) > 0.005) {
    ctx.save();
    ctx.globalCompositeOperation = 'soft-light';
    ctx.fillStyle = p.w > 0 ? `rgba(255,140,40,${(p.w * 0.55).toFixed(3)})` : `rgba(40,120,255,${(-p.w * 0.55).toFixed(3)})`;
    ctx.fillRect(0, 0, W, H);
    ctx.restore();
  }
  if (p.v > 0.005) {
    const g = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.35, W / 2, H / 2, Math.hypot(W, H) / 2);
    g.addColorStop(0, 'rgba(0,0,0,0)');
    g.addColorStop(1, `rgba(0,0,0,${(p.v * 0.75).toFixed(3)})`);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
  }
}

function luminance(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex || '');
  if (!m) return 1;
  const n = parseInt(m[1], 16);
  const c = [n >> 16, (n >> 8) & 255, n & 255].map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
}

const _blur = document.createElement('canvas');
_blur.width = 24; _blur.height = 43;
const _bctx = _blur.getContext('2d');

/* desenha vídeo/imagem no quadro 9:16, com o filtro de cor do clipe */
function drawVisual(ctx, src, sw, sh, clip, W, H) {
  if (!sw || !sh) return;
  const p = filterParams(clip);
  const neutral = filterIsNeutral(p);
  if (!neutral) ctx.filter = cssFilter(p);
  _drawVisual(ctx, src, sw, sh, clip, W, H);
  ctx.filter = 'none';
  if (!neutral) drawGrade(ctx, p, W, H);
}
function _drawVisual(ctx, src, sw, sh, clip, W, H) {
  const z = clip.zoom || 1, px = clip.posX || 0, py = clip.posY || 0;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'medium';
  if (clip.fit === 'cover') {
    const s = Math.max(W / sw, H / sh) * z;
    const nw = sw * s, nh = sh * s;
    ctx.drawImage(src, (W - nw) * (1 + px) / 2, (H - nh) * (1 + py) / 2, nw, nh);
    return;
  }
  // fundo desfocado
  const bw = _blur.width, bh = _blur.height;
  const bs = Math.max(bw / sw, bh / sh);
  _bctx.drawImage(src, (bw - sw * bs) / 2, (bh - sh * bs) / 2, sw * bs, sh * bs);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(_blur, 0, 0, W, H);
  ctx.fillStyle = 'rgba(0,0,0,0.22)';
  ctx.fillRect(0, 0, W, H);
  const s = Math.min(W / sw, H / sh) * z;
  const fw = sw * s, fh = sh * s;
  ctx.imageSmoothingQuality = 'medium';
  ctx.drawImage(src, (W - fw) * (1 + px) / 2, (H - fh) * (1 + py) / 2, fw, fh);
}

/* quebra o texto em linhas de palavras (com índice global de cada palavra) */
function wrapWords(ctx, text, maxW, spacing) {
  const lines = [];
  let gi = 0;
  const wOf = (str) => ctx.measureText(str).width + spacing * str.length;
  for (const para of String(text).split('\n')) {
    const words = para.split(/\s+/).filter(Boolean);
    if (!words.length) { lines.push([]); continue; }
    let line = [{ w: words[0], i: gi++ }], lw = wOf(words[0]);
    for (let k = 1; k < words.length; k++) {
      const ww = wOf(words[k]), sp = wOf(' ');
      if (lw + sp + ww > maxW) { lines.push(line); line = [{ w: words[k], i: gi++ }]; lw = ww; }
      else { line.push({ w: words[k], i: gi++ }); lw += sp + ww; }
    }
    lines.push(line);
  }
  return lines;
}

const ease = {
  outCubic: (p) => 1 - (1 - p) ** 3,
  outBack: (p) => { const c1 = 1.9, c3 = c1 + 1; return 1 + c3 * (p - 1) ** 3 + c1 * (p - 1) ** 2; },
  outBounce: (p) => { const n = 7.5625, d = 2.75; if (p < 1 / d) return n * p * p; if (p < 2 / d) return n * (p -= 1.5 / d) * p + 0.75; if (p < 2.5 / d) return n * (p -= 2.25 / d) * p + 0.9375; return n * (p -= 2.625 / d) * p + 0.984375; },
};

/* tempo de cada palavra dentro do texto (segundos desde o início do texto) */
function wordTimes(t, n) {
  if (Array.isArray(t.words) && t.words.length === n) return t.words;
  const dur = Math.max(0.3, t.dur || 2);
  const words = String(t.text || '').split(/\s+/).filter(Boolean);
  const weights = words.map((w) => 1 + w.length * 0.25);
  const total = weights.reduce((a, b) => a + b, 0) || 1;
  let acc = 0;
  return weights.map((w) => { const t0 = (acc / total) * dur; acc += w; return { t0, t1: (acc / total) * dur }; });
}

/* estado da animação num instante (time = segundos desde o início do texto; null = parado, completo) */
const INTRO = 0.28;
function animState(t, time, nWords, nChars) {
  const st = { alpha: 1, scale: 1, dy: 0, words: Infinity, chars: Infinity, active: -1 };
  if (time == null || !t.anim || t.anim === 'nenhum') return st;
  const p = clamp(time / INTRO, 0, 1);
  switch (t.anim) {
    case 'pop': st.scale = 0.55 + 0.45 * ease.outBack(p); st.alpha = Math.min(1, p * 3); break;
    case 'fade': st.alpha = p; break;
    case 'subir': st.dy = (1 - ease.outCubic(p)) * 0.045; st.alpha = p; break;
    case 'zoom': st.scale = 1.5 - 0.5 * ease.outCubic(p); st.alpha = p; break;
    case 'quicar': { const q = clamp(time / 0.55, 0, 1); st.dy = -(1 - ease.outBounce(q)) * 0.07; st.alpha = Math.min(1, q * 5); break; }
    case 'digitar': { const per = Math.min(0.055, ((t.dur || 2) * 0.7) / Math.max(1, nChars)); st.chars = Math.floor(time / per) + 1; break; }
    case 'palavra':
    case 'karaoke': {
      const wt = wordTimes(t, nWords);
      let k = -1;
      for (let i = 0; i < wt.length; i++) if (time >= wt[i].t0 - 0.02) k = i;
      if (t.anim === 'palavra') { st.words = k + 1; const since = time - (wt[Math.max(0, k)]?.t0 || 0); st.pop = clamp(since / 0.18, 0, 1); }
      else st.active = Math.max(0, k);
      break;
    }
  }
  return st;
}
// o que muda entre quadros (para não repetir PNG igual na exportação)
function animKey(t, time, nWords, nChars) {
  const s = animState(t, time, nWords, nChars);
  if (t.anim === 'palavra') return `w${s.words}-${s.pop >= 1 ? 'f' : Math.round(s.pop * 20)}`;
  if (t.anim === 'karaoke') return 'k' + s.active;
  if (t.anim === 'digitar') return 'c' + Math.min(s.chars, nChars);
  if (time >= (t.anim === 'quicar' ? 0.55 : INTRO)) return 'end';
  return 'f' + Math.round(time * 30);
}

/* desenha um texto. W/H = tamanho do quadro (o texto é pensado em 1080 de largura). time = segundos desde o início do texto */
function drawText(ctx, t, W, H, time = null) {
  const st = TEXT_STYLES[t.style] || TEXT_STYLES.titulo;
  const k = W / 1080;
  const size = Math.max(6, (t.size || 96) * k);
  const color = t.color || st.color;
  const hl = t.hl || st.hl || '#facc15';
  const raw = String(t.text || '');
  const text = st.upper ? raw.toUpperCase() : raw;
  if (!text.trim()) return null;
  ctx.save();
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.font = st.font.replace('{s}', size.toFixed(2));
  const spacing = (st.spacing || 0) * size;
  try { ctx.letterSpacing = spacing.toFixed(2) + 'px'; } catch {}
  const boxed = st.kind === 'box' || st.kind === 'fill' || st.kind === 'nome';
  const padX = size * 0.38;
  const lines = wrapWords(ctx, text, W * 0.86 - (boxed ? padX * 2 : 0), 0);
  const nWords = lines.reduce((a, l) => a + l.length, 0);
  const nChars = text.replace(/\s+/g, '').length;
  const an = animState(t, time, nWords, nChars);
  const lh = size * (boxed ? 1.42 : 1.12);
  const blockH = lines.length * lh;
  let top = (t.y == null ? 0.2 : t.y) * H - blockH / 2;
  top = clamp(top, -blockH / 2, H - blockH / 2);
  const cx = (t.x == null ? 0.5 : t.x) * W;
  const cy = top + blockH / 2;
  const dy = an.dy * H;
  if (an.alpha < 1) ctx.globalAlpha = Math.max(0, an.alpha);
  ctx.translate(cx, cy + dy); ctx.scale(an.scale, an.scale); ctx.translate(-cx, -cy);
  const sp = ctx.measureText(' ').width;
  let minX = Infinity, maxX = -Infinity, charsLeft = an.chars;
  lines.forEach((line, li) => {
    if (!line.length) return;
    const y = top + lh * li + lh / 2;
    // palavras visíveis desta linha (digitar / palavra por palavra)
    const parts = [];
    for (const wd of line) {
      if (wd.i >= an.words) break;
      let str = wd.w;
      if (charsLeft !== Infinity) { if (charsLeft <= 0) break; str = str.slice(0, charsLeft); charsLeft -= wd.w.length; }
      parts.push({ str, i: wd.i, w: ctx.measureText(str).width });
    }
    const fullW = line.reduce((a, wd) => a + ctx.measureText(wd.w).width, 0) + sp * (line.length - 1);
    if (!parts.length) return;
    const visW = parts.reduce((a, p) => a + p.w, 0) + sp * (parts.length - 1);
    let x0 = cx - fullW / 2;
    const ext = boxed ? padX + size * 0.15 : size * 0.4;
    minX = Math.min(minX, cx - fullW / 2 - ext); maxX = Math.max(maxX, cx + fullW / 2 + ext);
    const bh = lh * 0.86, r = size * 0.18;
    // fundos das placas
    if (st.kind === 'box' || st.kind === 'fill') {
      ctx.fillStyle = st.kind === 'box' ? st.box : color;
      ctx.beginPath(); ctx.roundRect(x0 - padX, y - bh / 2, visW + padX * 2, bh, r); ctx.fill();
    } else if (st.kind === 'nome') {
      const bar = size * 0.22;
      ctx.fillStyle = '#ffffff';
      ctx.beginPath(); ctx.roundRect(x0 - padX + bar / 2, y - bh / 2, visW + padX * 2, bh, r); ctx.fill();
      ctx.fillStyle = color;
      ctx.beginPath(); ctx.roundRect(x0 - padX - bar / 2, y - bh / 2, bar, bh, [r, 0, 0, r]); ctx.fill();
      x0 += bar / 2;
    }
    const baseTxt = st.kind === 'fill' ? (luminance(color) > 0.45 ? '#0a0d12' : '#ffffff') : st.kind === 'nome' ? '#0a0d12' : color;
    let x = x0;
    for (const p of parts) {
      const active = p.i === an.active;
      const popIn = t.anim === 'palavra' && p.i === an.words - 1 && an.pop < 1;
      ctx.save();
      if (popIn) { const s2 = 0.7 + 0.3 * ease.outBack(an.pop); ctx.translate(x + p.w / 2, y); ctx.scale(s2, s2); ctx.translate(-(x + p.w / 2), -y); }
      if (active && st.wordBox) {
        ctx.fillStyle = hl;
        ctx.beginPath(); ctx.roundRect(x - size * 0.14, y - size * 0.62, p.w + size * 0.28, size * 1.18, size * 0.16); ctx.fill();
      }
      const fill = active ? (st.wordBox ? (luminance(hl) > 0.45 ? '#0a0d12' : '#ffffff') : hl) : baseTxt;
      drawWord(ctx, st, p.str, x, y + (boxed ? size * 0.03 : 0), size, fill, color, active && st.wordBox);
      ctx.restore();
      x += p.w + sp;
    }
  });
  ctx.restore();
  if (minX === Infinity) return null;
  const m = size * 0.35;
  // caixa ocupada já com a escala e o deslocamento da animação
  const bx = minX, by = top - m, bw = maxX - minX, bhh = blockH + m * 2, s = an.scale;
  return { x: cx + (bx - cx) * s, y: cy + dy + (by - cy) * s, w: bw * s, h: bhh * s };
}

function drawWord(ctx, st, str, x, y, size, fill, color, onBox) {
  ctx.lineJoin = 'round';
  switch (st.kind) {
    case 'stroke':
      if (!onBox) {
        ctx.lineWidth = size * st.stroke;
        ctx.strokeStyle = '#000';
        if (st.shadow === 'hard') { ctx.shadowColor = 'rgba(0,0,0,0.9)'; ctx.shadowOffsetY = size * 0.09; ctx.shadowBlur = 0; }
        else { ctx.shadowColor = 'rgba(0,0,0,0.55)'; ctx.shadowBlur = size * 0.25; ctx.shadowOffsetY = size * 0.05; }
        ctx.strokeText(str, x, y);
        ctx.shadowColor = 'transparent';
      }
      ctx.fillStyle = fill; ctx.fillText(str, x, y); break;
    case 'neon':
      ctx.shadowColor = fill === color ? color : fill; ctx.shadowBlur = size * 0.45;
      ctx.lineWidth = size * 0.07; ctx.strokeStyle = fill === color ? color : fill; ctx.strokeText(str, x, y);
      ctx.shadowBlur = size * 0.2; ctx.fillStyle = '#ffffff'; ctx.fillText(str, x, y);
      ctx.shadowColor = 'transparent'; break;
    case 'comic':
      ctx.fillStyle = '#000'; ctx.fillText(str, x + size * 0.07, y + size * 0.08);
      ctx.lineWidth = size * st.stroke; ctx.strokeStyle = '#000'; ctx.strokeText(str, x, y);
      ctx.fillStyle = fill; ctx.fillText(str, x, y); break;
    case 'shadow':
      ctx.shadowColor = 'rgba(0,0,0,0.75)'; ctx.shadowBlur = size * 0.18; ctx.shadowOffsetY = size * 0.06;
      ctx.fillStyle = fill; ctx.fillText(str, x, y); ctx.shadowColor = 'transparent'; break;
    case 'outline':
      ctx.lineWidth = Math.max(2, size * 0.05); ctx.strokeStyle = fill;
      ctx.shadowColor = 'rgba(0,0,0,0.6)'; ctx.shadowBlur = size * 0.12; ctx.strokeText(str, x, y); ctx.shadowColor = 'transparent'; break;
    case 'long': {
      ctx.fillStyle = st.shadowColor;
      for (let i = 8; i >= 1; i--) ctx.fillText(str, x + size * 0.012 * i, y + size * 0.012 * i);
      ctx.lineWidth = size * 0.05; ctx.strokeStyle = '#000'; ctx.strokeText(str, x, y);
      ctx.fillStyle = fill; ctx.fillText(str, x, y); break;
    }
    default:
      ctx.fillStyle = fill; ctx.fillText(str, x, y);
  }
}

/* quanto a animação pode crescer/mexer (para recortar a área certa na exportação) */
function animExtent(t) {
  switch (t.anim) {
    case 'zoom': return { s: 1.5, dyMin: 0, dyMax: 0 };
    case 'pop': return { s: 1.12, dyMin: 0, dyMax: 0 };
    case 'subir': return { s: 1, dyMin: 0, dyMax: 0.045 };
    case 'quicar': return { s: 1, dyMin: -0.07, dyMax: 0 };
    case 'palavra': return { s: 1.08, dyMin: 0, dyMax: 0 };
    default: return { s: 1.06, dyMin: 0, dyMax: 0 };
  }
}

/* prepara um texto para a exportação: um PNG parado, ou uma sequência de quadros se tiver efeito */
const _measure = document.createElement('canvas').getContext('2d');
function textExport(t, W, H) {
  const b = drawText(_measure, t, W, H, null);
  if (!b) return null;
  const animated = t.anim && t.anim !== 'nenhum';
  const e = animated ? animExtent(t) : { s: 1, dyMin: 0, dyMax: 0 };
  const cx = b.x + b.w / 2, cyy = b.y + b.h / 2;
  let x = cx - (b.w * e.s) / 2 - 4, y = cyy - (b.h * e.s) / 2 + e.dyMin * H - 4;
  let x2 = cx + (b.w * e.s) / 2 + 4, y2 = cyy + (b.h * e.s) / 2 + e.dyMax * H + 4;
  x = clamp(Math.floor(x), 0, W - 1); y = clamp(Math.floor(y), 0, H - 1);
  const w = clamp(Math.ceil(x2) - x, 1, W - x), hh = clamp(Math.ceil(y2) - y, 1, H - y);
  const c = document.createElement('canvas');
  c.width = w; c.height = hh;
  const ctx = c.getContext('2d');
  const shot = (time) => { ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, w, hh); ctx.translate(-x, -y); drawText(ctx, t, W, H, time); return c.toDataURL('image/png'); };
  if (!animated) return { png: shot(null), x, y };
  const words = String(t.text || '').split(/\s+/).filter(Boolean).length;
  const chars = String(t.text || '').replace(/\s+/g, '').length;
  const n = Math.max(1, Math.round(t.dur * 30));
  const frames = [];
  let lastKey = null;
  for (let i = 0; i < n; i++) {
    const time = i / 30;
    const key = animKey(t, time, words, chars);
    if (key === lastKey) { frames[frames.length - 1].n++; continue; }
    lastKey = key;
    frames.push({ png: shot(time), n: 1 });
  }
  return { frames, x, y };
}

/* miniatura de um estilo de texto (para os botões de estilo) */
function styleThumb(key, label, w = 132, hgt = 64) {
  const c = document.createElement('canvas');
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  c.width = w * dpr; c.height = hgt * dpr;
  c.style.width = w + 'px'; c.style.height = hgt + 'px';
  const ctx = c.getContext('2d');
  const st = TEXT_STYLES[key];
  const draw = () => {
    ctx.clearRect(0, 0, c.width, c.height);
    const W = c.width, H = c.height;
    const fake = { style: key, text: label || st.sample, size: 0, x: 0.5, y: 0.5 };
    // acha o tamanho que cabe
    let size = 200;
    for (; size > 20; size -= 6) {
      fake.size = size;
      const b = drawText(_measure, fake, 1080, (1080 * H) / W, null);
      if (b && b.w < 1080 * 0.9 && b.h < ((1080 * H) / W) * 0.95) break;
    }
    fake.size = size;
    drawText(ctx, fake, W, H, null);
  };
  draw();
  document.fonts.ready.then(draw);
  return c;
}

/* posição de uma camada (vídeo/foto por cima) no quadro: centro em x·W, y·H, largura scale·W */
function overlayRect(o, m, W, H) {
  const ar = m && m.width && m.height ? m.height / m.width : 16 / 9;
  const w = o.scale * W, h = w * ar;
  return { x: o.x * W - w / 2, y: o.y * H - h / 2, w, h };
}
