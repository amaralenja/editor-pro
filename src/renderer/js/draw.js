/* desenho compartilhado entre a prévia e a exportação (o que você vê é o que sai) */
const TEXT_STYLES = {
  titulo:   { label: 'Título',          css: 'tp-titulo',   sample: 'GOLAÇO!',        color: '#ffffff', colorIs: 'texto' },
  destaque: { label: 'Destaque',        css: 'tp-destaque', sample: 'ÍDOLO',          color: '#facc15', colorIs: 'fundo' },
  nome:     { label: 'Nome do jogador', css: 'tp-nome',     sample: 'NEYMAR JR',      color: '#facc15', colorIs: 'detalhe' },
  verde:    { label: 'Placa verde',     css: 'tp-verde',    sample: 'TOP 5',          color: '#16a34a', colorIs: 'fundo' },
  legenda:  { label: 'Legenda',         css: 'tp-legenda',  sample: 'Ele fez isso aos 17 anos', color: '#ffffff', colorIs: 'texto' },
  falada:   { label: 'Legenda falada',  css: 'tp-falada',   sample: 'Ele fez isso',   color: '#ffffff', colorIs: 'texto' },
};
const SWATCHES = ['#ffffff', '#facc15', '#22c55e', '#16a34a', '#38bdf8', '#ef4444', '#f97316', '#a855f7', '#000000'];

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

/* desenha vídeo/imagem no quadro 9:16 */
function drawVisual(ctx, src, sw, sh, clip, W, H) {
  if (!sw || !sh) return;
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

function wrapLines(ctx, text, maxW) {
  const out = [];
  for (const para of String(text).split('\n')) {
    const words = para.split(/\s+/).filter(Boolean);
    if (!words.length) { out.push(''); continue; }
    let line = words[0];
    for (let i = 1; i < words.length; i++) {
      const test = line + ' ' + words[i];
      if (ctx.measureText(test).width > maxW) { out.push(line); line = words[i]; } else line = test;
    }
    out.push(line);
  }
  return out;
}

/* desenha um texto. W/H = tamanho do quadro (o texto é pensado em 1080 de largura) */
function drawText(ctx, t, W, H) {
  const st = TEXT_STYLES[t.style] || TEXT_STYLES.titulo;
  const k = W / 1080;
  const size = Math.max(6, (t.size || 96) * k);
  const color = t.color || st.color;
  const upper = t.style !== 'legenda' && t.style !== 'falada';
  const text = upper ? String(t.text || '').toUpperCase() : String(t.text || '');
  if (!text.trim()) return null;
  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  if (t.style === 'titulo') ctx.font = `400 ${size}px Impact, "Arial Black", sans-serif`;
  else if (t.style === 'legenda') ctx.font = `700 ${size}px "Segoe UI", Arial, sans-serif`;
  else if (t.style === 'falada') ctx.font = `900 ${size}px "Segoe UI Black", "Arial Black", sans-serif`;
  else ctx.font = `900 ${size}px "Arial Black", "Segoe UI", sans-serif`;
  const boxed = t.style !== 'titulo' && t.style !== 'falada';
  const padX = size * 0.38;
  const lines = wrapLines(ctx, text, W * 0.86 - (boxed ? padX * 2 : 0));
  const lh = size * (boxed ? 1.42 : 1.12);
  const blockH = lines.length * lh;
  let top = (t.y == null ? 0.2 : t.y) * H - blockH / 2;
  top = clamp(top, -blockH / 2, H - blockH / 2);
  const cx = (t.x == null ? 0.5 : t.x) * W;
  let minX = Infinity, maxX = -Infinity;
  lines.forEach((ln, i) => {
    if (!ln) return;
    const y = top + lh * i + lh / 2;
    const w = ctx.measureText(ln).width;
    const half = w / 2 + (boxed ? padX + size * 0.15 : size * 0.4);
    minX = Math.min(minX, cx - half); maxX = Math.max(maxX, cx + half);
    if (t.style === 'titulo' || t.style === 'falada') {
      ctx.lineJoin = 'round';
      ctx.lineWidth = size * (t.style === 'falada' ? 0.2 : 0.16);
      ctx.strokeStyle = '#000';
      ctx.shadowColor = 'rgba(0,0,0,0.55)';
      ctx.shadowBlur = size * 0.25;
      ctx.shadowOffsetY = size * 0.05;
      ctx.strokeText(ln, cx, y);
      ctx.shadowColor = 'transparent';
      ctx.fillStyle = color;
      ctx.fillText(ln, cx, y);
      return;
    }
    const bh = lh * 0.86, bx = cx - w / 2 - padX, by = y - bh / 2, bwid = w + padX * 2, r = size * 0.18;
    let txtColor;
    if (t.style === 'nome') {
      const bar = size * 0.22;
      ctx.fillStyle = '#ffffff';
      ctx.beginPath(); ctx.roundRect(bx + bar / 2, by, bwid, bh, r); ctx.fill();
      ctx.fillStyle = color;
      ctx.beginPath(); ctx.roundRect(bx - bar / 2, by, bar, bh, [r, 0, 0, r]); ctx.fill();
      txtColor = '#0a0d12';
      ctx.fillStyle = txtColor;
      ctx.fillText(ln, cx + bar / 2, y + size * 0.03);
      return;
    }
    if (t.style === 'legenda') {
      ctx.fillStyle = 'rgba(0,0,0,0.68)';
      txtColor = color;
    } else {
      ctx.fillStyle = color;
      txtColor = luminance(color) > 0.45 ? '#0a0d12' : '#ffffff';
    }
    ctx.beginPath(); ctx.roundRect(bx, by, bwid, bh, r); ctx.fill();
    ctx.fillStyle = txtColor;
    ctx.fillText(ln, cx, y + size * 0.03);
  });
  ctx.restore();
  if (minX === Infinity) return null;
  const m = size * 0.35;
  return { x: minX, y: top - m, w: maxX - minX, h: blockH + m * 2 };
}

/* gera o PNG transparente de um texto, recortado só na área ocupada (exportação mais leve) */
function textToPng(t, W, H) {
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const b = drawText(c.getContext('2d'), t, W, H);
  if (!b) return null;
  const x = clamp(Math.floor(b.x), 0, W - 1), y = clamp(Math.floor(b.y), 0, H - 1);
  const w = clamp(Math.ceil(b.x + b.w) - x, 1, W - x), hh = clamp(Math.ceil(b.y + b.h) - y, 1, H - y);
  const o = document.createElement('canvas');
  o.width = w; o.height = hh;
  o.getContext('2d').drawImage(c, x, y, w, hh, 0, 0, w, hh);
  return { png: o.toDataURL('image/png'), x, y };
}

/* posição de uma camada (vídeo/foto por cima) no quadro: centro em x·W, y·H, largura scale·W */
function overlayRect(o, m, W, H) {
  const ar = m && m.width && m.height ? m.height / m.width : 16 / 9;
  const w = o.scale * W, h = w * ar;
  return { x: o.x * W - w / 2, y: o.y * H - h / 2, w, h };
}
