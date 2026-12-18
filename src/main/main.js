const { app, BrowserWindow, ipcMain, dialog, shell, Menu, clipboard, net, session } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
const crypto = require('crypto');
const { spawn } = require('child_process');

// ---------- caminhos ----------
const BIN_DIR = app.isPackaged
  ? path.join(process.resourcesPath, 'bin')
  : path.join(__dirname, '..', '..', 'bin');
const FFMPEG = path.join(BIN_DIR, 'ffmpeg.exe');
const USER_BIN = path.join(app.getPath('userData'), 'bin');
const CACHE = path.join(app.getPath('userData'), 'cache');
const BASE_DIR = path.join(app.getPath('videos'), 'Editor PRO');
const DL_DIR = path.join(BASE_DIR, 'Downloads TikTok');
const EXPORT_DIR = path.join(BASE_DIR, 'Exportados');
const PROJ_DIR = path.join(BASE_DIR, 'Projetos');
const AUTOSAVE = path.join(app.getPath('userData'), 'autosave.json');
const LOG = path.join(app.getPath('userData'), 'log.txt');
for (const d of [USER_BIN, CACHE, DL_DIR, EXPORT_DIR, PROJ_DIR]) fs.mkdirSync(d, { recursive: true });

function log(...a) {
  try { fs.appendFileSync(LOG, `[${new Date().toISOString()}] ${a.join(' ')}\n`); } catch {}
}
process.on('uncaughtException', (e) => log('uncaught', e && e.stack));
process.on('unhandledRejection', (e) => log('unhandled', e && (e.stack || e)));

let win = null;
const send = (ch, data) => { if (win && !win.isDestroyed()) win.webContents.send(ch, data); };

// ---------- janela ----------
if (!app.requestSingleInstanceLock()) app.quit();
app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });

function createWindow() {
  win = new BrowserWindow({
    width: 1440, height: 880, minWidth: 1100, minHeight: 680,
    backgroundColor: '#0a0d12',
    show: false,
    title: 'Editor PRO',
    icon: path.join(__dirname, '..', 'renderer', 'icon.png'),
    titleBarStyle: 'hidden',
    titleBarOverlay: { color: '#0a0d12', symbolColor: '#9aa4b2', height: 44 },
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      spellcheck: false,
      backgroundThrottling: false,
    },
  });
  Menu.setApplicationMenu(null);
  win.loadFile(path.join(__dirname, '..', 'renderer', 'index.html'));
  win.once('ready-to-show', () => { win.maximize(); win.show(); });
  // modo de teste automático (só em desenvolvimento)
  if (!app.isPackaged && process.env.EP_TEST) {
    win.webContents.once('did-finish-load', async () => {
      try {
        const code = fs.readFileSync(process.env.EP_TEST, 'utf8');
        const res = await win.webContents.executeJavaScript(code, true);
        console.log('TEST_RESULT', JSON.stringify(res));
      } catch (e) { console.log('TEST_ERROR', e && e.message); }
      if (process.env.EP_SHOT) fs.writeFileSync(process.env.EP_SHOT, (await win.webContents.capturePage()).toPNG());
      if (!process.env.EP_KEEP) app.quit();
    });
  }
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  // link do TikTok copiado: avisa o editor quando a janela volta ao foco
  let lastClip = '';
  win.on('focus', () => {
    try {
      const txt = clipboard.readText().trim();
      if (txt && txt !== lastClip && (/^https?:\/\/(www\.|vm\.|vt\.|m\.)?tiktok\.com\//i.test(txt) || /^https?:\/\/([a-z]{2,3}\.|www\.)?(pinterest\.[a-z.]+\/pin\/|pin\.it\/)/i.test(txt)) && txt.length < 400) {
        lastClip = txt;
        send('tiktok-clipboard', txt);
      }
    } catch {}
  });
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('render-process-gone', (_e, d) => { log('renderer gone', d.reason); if (d.reason !== 'clean-exit') win.reload(); });
}

app.whenReady().then(() => {
  createWindow();
  setupYtDlp();
  setupUpdater();
});
app.on('window-all-closed', () => { killAll(); app.quit(); });

// ---------- ffmpeg ----------
const running = new Set();
function killAll() { for (const p of running) { try { p.kill(); } catch {} } running.clear(); }

function run(bin, args, { onLine, cwd } = {}) {
  return new Promise((resolve, reject) => {
    const p = spawn(bin, args, { windowsHide: true, cwd });
    running.add(p);
    let err = '', out = '', buf = '';
    const feed = (chunk) => {
      buf += chunk.toString();
      const parts = buf.split(/\r|\n/);
      buf = parts.pop();
      for (const l of parts) if (l.trim() && onLine) onLine(l);
    };
    p.stdout.on('data', (c) => { out += c; feed(c); });
    p.stderr.on('data', (c) => { err += c; if (err.length > 200000) err = err.slice(-100000); feed(c); });
    p.on('error', (e) => { running.delete(p); reject(e); });
    p.on('close', (code) => {
      running.delete(p);
      if (p.__cancelled) return reject(new Error('CANCELADO'));
      resolve({ code, out, err });
    });
    run.last = p;
  });
}
const ff = (args, opts) => run(FFMPEG, ['-hide_banner', ...args], opts);

const VIDEO_EXT = ['mp4', 'mov', 'mkv', 'webm', 'avi', 'm4v', '3gp', 'wmv', 'flv', 'ts', 'mts'];
const AUDIO_EXT = ['mp3', 'wav', 'm4a', 'aac', 'ogg', 'flac', 'opus', 'wma'];
const IMAGE_EXT = ['jpg', 'jpeg', 'png', 'webp', 'bmp'];
const OK_VCODEC = ['h264', 'vp8', 'vp9', 'av1'];
const OK_ACODEC = ['aac', 'mp3', 'opus', 'vorbis', 'flac', 'pcm_s16le', 'pcm_s24le', 'pcm_f32le', 'pcm_u8'];
const OK_CONTAINER = ['mp4', 'mov', 'webm', 'm4v'];

function kindOf(p) {
  const e = path.extname(p).slice(1).toLowerCase();
  if (VIDEO_EXT.includes(e)) return 'video';
  if (AUDIO_EXT.includes(e)) return 'audio';
  if (IMAGE_EXT.includes(e)) return 'image';
  return null;
}

function cacheKey(p) {
  const st = fs.statSync(p);
  return crypto.createHash('sha1').update(p + '|' + st.size + '|' + st.mtimeMs).digest('hex').slice(0, 16);
}

async function probe(file) {
  const kind = kindOf(file);
  if (!kind) throw new Error('Formato não suportado');
  if (!fs.existsSync(file)) throw new Error('Arquivo não encontrado');
  const { err } = await ff(['-i', file]);
  const info = { path: file, name: path.basename(file), kind, duration: 0, width: 0, height: 0, hasAudio: false, vcodec: '', acodec: '' };
  const d = err.match(/Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/);
  if (d) info.duration = +d[1] * 3600 + +d[2] * 60 + parseFloat(d[3]);
  const v = err.match(/Stream #[^\n]*?Video:\s*([a-z0-9_]+)[^\n]*?(\d{2,5})x(\d{2,5})/i);
  if (v) { info.vcodec = v[1].toLowerCase(); info.width = +v[2]; info.height = +v[3]; }
  const a = err.match(/Stream #[^\n]*?Audio:\s*([a-z0-9_]+)/i);
  if (a) { info.hasAudio = true; info.acodec = a[1].toLowerCase(); }
  const rot = err.match(/rotation of (-?\d+(?:\.\d+)?) degrees/) || err.match(/rotate\s*:\s*(-?\d+)/);
  if (rot && Math.abs(Math.round(parseFloat(rot[1]))) % 180 === 90) { const t = info.width; info.width = info.height; info.height = t; }
  if (kind === 'video' && !v) throw new Error('O arquivo não tem vídeo');
  if (kind === 'audio' && !a) throw new Error('O arquivo não tem áudio');
  if (kind === 'image') { info.duration = 0; info.hasAudio = false; }

  const key = cacheKey(file);
  info.key = key;
  // miniatura / forma de onda
  if (kind === 'audio') {
    const wave = path.join(CACHE, key + '_wave.png');
    if (!fs.existsSync(wave)) {
      await ff(['-y', '-i', file, '-filter_complex', 'aformat=channel_layouts=mono,showwavespic=s=800x80:colors=#4ade80', '-frames:v', '1', wave]);
    }
    if (fs.existsSync(wave)) info.wave = wave;
  } else {
    const thumb = path.join(CACHE, key + '_thumb.jpg');
    if (!fs.existsSync(thumb)) {
      const args = ['-y'];
      if (kind === 'video') args.push('-ss', String(Math.min(1, info.duration / 3)));
      args.push('-i', file, '-frames:v', '1', '-vf', 'scale=240:-2', '-q:v', '5', thumb);
      await ff(args);
    }
    if (fs.existsSync(thumb)) info.thumb = thumb;
    if (kind === 'video' && info.hasAudio) {
      const wave = path.join(CACHE, key + '_wave.png');
      if (!fs.existsSync(wave)) await ff(['-y', '-i', file, '-filter_complex', 'aformat=channel_layouts=mono,showwavespic=s=800x80:colors=#4ade80', '-frames:v', '1', wave]);
      if (fs.existsSync(wave)) info.wave = wave;
    }
  }
  // precisa de cópia leve para a prévia?
  const ext = path.extname(file).slice(1).toLowerCase();
  if (kind === 'video') {
    info.needsProxy = !OK_VCODEC.includes(info.vcodec) || (info.hasAudio && !OK_ACODEC.includes(info.acodec)) ||
      !OK_CONTAINER.includes(ext) || Math.max(info.width, info.height) > 1920;
  } else if (kind === 'audio') {
    info.needsProxy = !OK_ACODEC.includes(info.acodec) || ['wma'].includes(ext);
  } else info.needsProxy = false;
  if (info.needsProxy) {
    const pp = path.join(CACHE, key + (kind === 'audio' ? '_proxy.m4a' : '_proxy.mp4'));
    if (fs.existsSync(pp)) { info.proxy = pp; info.needsProxy = false; }
  }
  return info;
}

// fila de cópias leves (uma por vez, para não pesar o PC)
let proxyQueue = Promise.resolve();
function makeProxy(info) {
  const job = async () => {
    const out = path.join(CACHE, info.key + (info.kind === 'audio' ? '_proxy.m4a' : '_proxy.mp4'));
    if (fs.existsSync(out)) return out;
    const tmp = out.replace(/(\.\w+)$/, '_tmp$1');
    const args = ['-y', '-i', info.path];
    if (info.kind === 'audio') args.push('-vn', '-c:a', 'aac', '-b:a', '160k', tmp);
    else args.push('-vf', "scale='if(gte(iw,ih),min(1280,iw),-2)':'if(gte(iw,ih),-2,min(1280,ih))',format=yuv420p",
      '-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '24', '-g', '15',
      '-c:a', 'aac', '-b:a', '128k', '-ac', '2', '-movflags', '+faststart', tmp);
    const r = await ff(args, {
      onLine: (l) => {
        const t = l.match(/time=(\d+):(\d+):(\d+(?:\.\d+)?)/);
        if (t && info.duration) send('proxy-progress', { path: info.path, pct: Math.min(99, ((+t[1] * 3600 + +t[2] * 60 + +t[3]) / info.duration) * 100) });
      },
    });
    if (r.code !== 0 || !fs.existsSync(tmp)) { log('proxy fail', r.err.slice(-2000)); throw new Error('Não consegui preparar esse arquivo'); }
    fs.renameSync(tmp, out);
    return out;
  };
  const p = proxyQueue.then(job, job);
  proxyQueue = p.catch(() => {});
  return p;
}

// ---------- exportação ----------
const even = (n) => Math.max(2, Math.round(n / 2) * 2);
const fx = (n) => Number(n).toFixed(3);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

// filtro de cor do clipe (mesmos números da prévia)
function gradeFilter(g) {
  if (!g) return '';
  const f = [];
  if (Math.abs(g.b) > 0.004 || Math.abs(g.c - 1) > 0.004 || Math.abs(g.s - 1) > 0.004)
    f.push(`eq=brightness=${fx(g.b * 0.6)}:contrast=${fx(g.c)}:saturation=${fx(g.s)}`);
  if (Math.abs(g.w) > 0.004) {
    const w = g.w * 0.22;
    f.push(`colorbalance=rs=${fx(w)}:gs=${fx(w * 0.25)}:bs=${fx(-w)}:rm=${fx(w * 0.8)}:bm=${fx(-w * 0.8)}`);
  }
  if (g.v > 0.004) f.push(`vignette=angle=${fx(0.3 + g.v * 0.75)}`);
  return f.length ? f.join(',') + ',' : '';
}

function videoFilter(c, W, H) {
  const sw = c.sw || W, sh = c.sh || H, z = c.zoom || 1;
  const px = c.posX || 0, py = c.posY || 0;
  const sp = c.speed && c.speed !== 1 ? `setpts=(PTS-STARTPTS)/${fx(c.speed)},` : '';
  const tail = `${gradeFilter(c.grade)}setsar=1,fps=30,${motionFilter(c, W, H)}format=yuv420p[v]`;
  if (c.fit === 'cover') {
    const s = Math.max(W / sw, H / sh) * z;
    const nw = Math.max(W, even(sw * s)), nh = Math.max(H, even(sh * s));
    const x = Math.round((nw - W) * (1 + px) / 2), y = Math.round((nh - H) * (1 + py) / 2);
    return `[0:v]${sp}scale=${nw}:${nh},crop=${W}:${H}:${x}:${y},${tail}`;
  }
  // encaixar com fundo desfocado
  const bw0 = Math.round(W / 6), bh0 = Math.round(H / 6);
  const bs = Math.max(bw0 / sw, bh0 / sh);
  const bw = Math.max(bw0, even(sw * bs)), bh = Math.max(bh0, even(sh * bs));
  const s = Math.min(W / sw, H / sh) * z;
  const fw = even(sw * s), fh = even(sh * s);
  const x = Math.round((W - fw) * (1 + px) / 2), y = Math.round((H - fh) * (1 + py) / 2);
  return `[0:v]${sp}split[a][b];[a]scale=${bw}:${bh},crop=${bw0}:${bh0},boxblur=6:2,eq=brightness=-0.12,scale=${W}:${H}[bg];` +
    `[b]scale=${fw}:${fh}[fg];[bg][fg]overlay=${x}:${y},${tail}`;
}

// velocidade: atempo só aceita 0.5–2 por vez
function atempo(sp) {
  const f = [];
  let r = sp;
  while (r > 2) { f.push(2); r /= 2; }
  while (r < 0.5) { f.push(0.5); r /= 0.5; }
  if (Math.abs(r - 1) > 0.001) f.push(r);
  return f.map((x) => `atempo=${x.toFixed(4)}`).join(',');
}
// movimento e transição de entrada (t = tempo dentro do trecho, já na velocidade final)
const easeOut = (d) => `(1-pow(1-min(t/${fx(d)},1),2))`;
function motionFilter(c, W, H) {
  const dur = Math.max(0.1, c.dur);
  const z = [];
  if (c.move === 'aproximar') z.push(`(1+0.22*min(t/${fx(dur)},1))`);
  else if (c.move === 'afastar') z.push(`(1.22-0.22*min(t/${fx(dur)},1))`);
  else if (c.move === 'impacto') z.push(`(1.4-0.4*${easeOut(0.45)})`);
  if (c.trans === 'zoom') z.push(`(1.45-0.45*${easeOut(0.32)})`);
  const f = [];
  if (z.length) {
    const Z = z.join('*');
    f.push(`scale=w='max(${W},trunc(${W}*${Z}/2)*2)':h='max(${H},trunc(${H}*${Z}/2)*2)':eval=frame`, `crop=${W}:${H}:(iw-${W})/2:(ih-${H})/2`);
  }
  if (c.trans === 'chicote') {
    f.push(`split[cw1][cw2];[cw1]drawbox=c=black:t=fill[cwb];[cwb][cw2]overlay=x='${W}*0.55*pow(1-min(t/0.26,1),2)':y=0:eval=frame`);
    f.push(`avgblur=sizeX=28:sizeY=1:enable='lt(t,0.16)'`);
  }
  if (c.trans === 'flash') f.push('fade=t=in:st=0:d=0.3:color=white');
  if (c.trans === 'escuro') f.push('fade=t=in:st=0:d=0.35:color=black');
  return f.length ? f.join(',') + ',' : '';
}
// abaixar a música quando tem voz: trechos com voz viram uma curva de volume suave
function duckExpr(spans, level) {
  if (!spans || !spans.length) return null;
  const a = 0.15, r = 0.35;
  const terms = spans.slice(0, 400).map(([s, e]) => `clip(min((t-${fx(s - a)})/${a},(${fx(e + r)}-t)/${r}),0,1)`);
  let m = terms[0];
  for (let i = 1; i < terms.length; i++) m = `max(${m},${terms[i]})`;
  return `1-${fx(1 - level)}*${m}`;
}

let exportCancelled = false;
async function doExport(job) {
  exportCancelled = false;
  const { width: W, height: H, clips, audios = [], texts = [], outPath, total } = job;
  if (!clips || !clips.length) throw new Error('Coloque pelo menos um vídeo ou imagem na linha do tempo');
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'editorpro-'));
  const totalWork = total * 2;
  let done = 0;
  const progress = (stage, cur) => send('export-progress', { stage, pct: Math.min(99.5, ((done + cur) / totalWork) * 100) });
  const timeOf = (l) => { const t = l.match(/time=(\d+):(\d+):(\d+(?:\.\d+)?)/); return t ? +t[1] * 3600 + +t[2] * 60 + +t[3] : null; };
  const check = (r, what) => {
    if (exportCancelled) throw new Error('CANCELADO');
    if (r.code !== 0) { log(what, r.err.slice(-3000)); throw new Error(`Falha ao ${what}. Detalhes em log.txt`); }
  };
  try {
    // 1) cada trecho padronizado
    const list = [];
    for (let i = 0; i < clips.length; i++) {
      const c = clips[i];
      if (!fs.existsSync(c.src)) throw new Error('Arquivo sumiu: ' + path.basename(c.src));
      const seg = path.join(tmp, `seg_${i}.mp4`);
      const dur = fx(c.dur);
      const speed = c.kind === 'video' ? clamp(+c.speed || 1, 0.25, 4) : 1;
      c.speed = speed;
      const args = ['-y'];
      if (c.kind === 'image') args.push('-loop', '1', '-framerate', '30', '-t', dur, '-i', c.src);
      else args.push('-ss', fx(c.in), '-t', fx(c.dur * speed + 0.05), '-i', c.src);
      const useA = c.kind === 'video' && c.hasAudio;
      if (!useA) args.push('-f', 'lavfi', '-t', dur, '-i', 'anullsrc=r=48000:cl=stereo');
      const vol = c.volume == null ? 1 : c.volume;
      const af = useA
        ? `[0:a]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo,${speed !== 1 ? atempo(speed) + ',' : ''}volume=${fx(vol)},apad[a]`
        : `[1:a]aformat=sample_fmts=fltp:channel_layouts=stereo[a]`;
      args.push('-filter_complex', videoFilter(c, W, H) + ';' + af, '-map', '[v]', '-map', '[a]',
        '-t', dur, '-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '14', '-pix_fmt', 'yuv420p',
        '-c:a', 'aac', '-b:a', '256k', '-ar', '48000', '-ac', '2', seg);
      const r = await ff(args, { onLine: (l) => { const t = timeOf(l); if (t != null) progress(`Preparando trecho ${i + 1}/${clips.length}`, t); } });
      check(r, `preparar o trecho ${i + 1}`);
      done += c.dur;
      list.push(`file '${seg.replace(/\\/g, '/').replace(/'/g, "'\\''")}'`);
    }
    const listFile = path.join(tmp, 'lista.txt');
    fs.writeFileSync(listFile, list.join('\n'));

    // 2) junta tudo: camadas (sobreposições), textos e áudios
    const args = ['-y', '-f', 'concat', '-safe', '0', '-i', listFile];
    let idx = 1;
    const overlays = job.overlays || [];
    const oIn = [];
    for (const o of overlays) {
      if (!fs.existsSync(o.src)) throw new Error('Arquivo sumiu: ' + path.basename(o.src));
      if (o.kind === 'image') args.push('-loop', '1', '-framerate', '30', '-t', fx(o.dur), '-i', o.src);
      else args.push('-ss', fx(o.in), '-t', fx(o.dur), '-i', o.src);
      oIn.push({ ...o, idx: idx++ });
    }
    const aIn = [];
    for (const a of audios) {
      if (!fs.existsSync(a.src)) throw new Error('Arquivo sumiu: ' + path.basename(a.src));
      args.push('-ss', fx(a.in), '-t', fx(a.dur), '-i', a.src);
      aIn.push({ ...a, idx: idx++ });
    }
    const tIn = [];
    texts.forEach((t, k) => {
      if (t.frames) {
        // texto com efeito: sequência de quadros (quadros iguais viram cópias do mesmo arquivo)
        const dir = path.join(tmp, `texto_${k}`);
        fs.mkdirSync(dir);
        let n = 0;
        for (const fr of t.frames) {
          const first = path.join(dir, `q${String(n).padStart(5, '0')}.png`);
          fs.writeFileSync(first, Buffer.from(fr.png.split(',')[1], 'base64'));
          n++;
          for (let r = 1; r < fr.n; r++) { fs.copyFileSync(first, path.join(dir, `q${String(n).padStart(5, '0')}.png`)); n++; }
        }
        args.push('-framerate', '30', '-start_number', '0', '-i', path.join(dir, 'q%05d.png'));
      } else {
        const f = path.join(tmp, `texto_${k}.png`);
        fs.writeFileSync(f, Buffer.from(t.png.split(',')[1], 'base64'));
        args.push('-i', f);
      }
      tIn.push({ start: t.start, end: t.end, x: t.x, y: t.y, seq: !!t.frames, idx: idx++ });
    });
    const fc = [];
    let vLabel = '0:v';
    oIn.forEach((o, k) => {
      const out = `vo${k}`;
      fc.push(`[${o.idx}:v]scale=${even(o.w)}:${even(o.h)},setsar=1,fps=30,format=yuva420p,setpts=PTS-STARTPTS+${fx(o.start)}/TB[ov${k}]`);
      fc.push(`[${vLabel}][ov${k}]overlay=${Math.round(o.x)}:${Math.round(o.y)}:eof_action=pass:enable='between(t,${fx(o.start)},${fx(o.start + o.dur)})'[${out}]`);
      vLabel = out;
    });
    tIn.forEach((t, k) => {
      const out = `vt${k}`;
      let src = `${t.idx}:v`;
      if (t.seq) { fc.push(`[${t.idx}:v]format=rgba,setpts=PTS-STARTPTS+${fx(t.start)}/TB[ts${k}]`); src = `ts${k}`; }
      fc.push(`[${vLabel}][${src}]overlay=${Math.round(t.x || 0)}:${Math.round(t.y || 0)}${t.seq ? ':eof_action=pass' : ''}:enable='between(t,${fx(t.start)},${fx(t.end)})'[${out}]`);
      vLabel = out;
    });
    // som das camadas entra junto com os áudios
    for (const o of oIn) if (o.kind === 'video' && o.hasAudio && (o.volume ?? 1) > 0) aIn.push({ idx: o.idx, start: o.start, dur: o.dur, volume: o.volume, fadeIn: 0, fadeOut: 0 });
    let aLabel = '0:a';
    if (aIn.length) {
      const mix = ['[0:a]'];
      aIn.forEach((a, k) => {
        const ms = Math.max(0, Math.round(a.start * 1000));
        let f = `[${a.idx}:a]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo,volume=${fx(a.volume == null ? 1 : a.volume)}`;
        if (a.fadeIn) f += `,afade=t=in:st=0:d=${fx(Math.min(a.fadeIn, a.dur / 2))}`;
        if (a.fadeOut) f += `,afade=t=out:st=${fx(Math.max(0, a.dur - Math.min(a.fadeOut, a.dur / 2)))}:d=${fx(Math.min(a.fadeOut, a.dur / 2))}`;
        const dk = a.duck ? duckExpr(a.duck, clamp(+a.duckLevel || 0.25, 0.05, 0.9)) : null;
        if (dk) f += `,volume='${dk}':eval=frame`;
        f += `,adelay=${ms}|${ms}[a${k}]`;
        fc.push(f);
        mix.push(`[a${k}]`);
      });
      fc.push(`${mix.join('')}amix=inputs=${mix.length}:normalize=0:duration=first,alimiter=limit=0.95[aout]`);
      aLabel = 'aout';
    }
    if (fc.length) {
      const script = path.join(tmp, 'filtros.txt');
      fs.writeFileSync(script, fc.join(';\n'));
      args.push('-filter_complex_script', script);
    }
    const mapOf = (l) => (l.includes(':') ? l : `[${l}]`);
    const crf = job.quality === 'leve' ? '23' : '20';
    args.push('-map', mapOf(vLabel), '-map', mapOf(aLabel), '-t', fx(total),
      '-c:v', 'libx264', '-preset', 'veryfast', '-crf', crf, '-pix_fmt', 'yuv420p', '-r', '30',
      '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', outPath);
    const r = await ff(args, { onLine: (l) => { const t = timeOf(l); if (t != null) progress('Finalizando vídeo', t); } });
    check(r, 'finalizar o vídeo');
    send('export-progress', { stage: 'Pronto!', pct: 100 });
    return outPath;
  } finally {
    try { fs.rmSync(tmp, { recursive: true, force: true }); } catch {}
  }
}

// ---------- TikTok (yt-dlp) ----------
const YTDLP = path.join(USER_BIN, 'yt-dlp.exe');
const YT_STAMP = path.join(USER_BIN, 'last-update.txt');
let ytUpdating = null;
function setupYtDlp() {
  try {
    const bundled = path.join(BIN_DIR, 'yt-dlp.exe');
    if (!fs.existsSync(YTDLP) && fs.existsSync(bundled)) fs.copyFileSync(bundled, YTDLP);
    const last = fs.existsSync(YT_STAMP) ? +fs.readFileSync(YT_STAMP, 'utf8') : 0;
    if (Date.now() - last > 24 * 3600 * 1000) updateYtDlp();
  } catch (e) { log('ytdlp setup', e.stack); }
}
function updateYtDlp() {
  if (ytUpdating) return ytUpdating;
  ytUpdating = run(YTDLP, ['-U']).then((r) => {
    log('yt-dlp -U', r.code, (r.out + r.err).slice(-300));
    fs.writeFileSync(YT_STAMP, String(Date.now()));
  }).catch((e) => log('yt-dlp update fail', e.message)).finally(() => { ytUpdating = null; });
  return ytUpdating;
}

async function downloadTikTok(url, dir = DL_DIR) {
  url = String(url || '').trim();
  if (!/^https?:\/\//i.test(url)) throw new Error('Cole um link válido (começando com https://)');
  if (!fs.existsSync(YTDLP)) throw new Error('Baixador não encontrado. Reinstale o programa.');
  if (ytUpdating) await ytUpdating;
  const attempt = async () => {
    let file = null;
    const r = await run(YTDLP, [
      url, '--no-playlist', '--newline', '--progress', '--no-mtime', '--restrict-filenames',
      '-S', 'vcodec:h264,res:1080,acodec:m4a', '-f', 'bv*+ba/b', '--merge-output-format', 'mp4',
      '--ffmpeg-location', FFMPEG,
      '-o', path.join(dir, dir === DL_DIR ? '%(uploader).40s_%(id)s.%(ext)s' : 'pinterest_%(id)s.%(ext)s'),
      '--print', 'after_move:filepath',
    ], {
      onLine: (l) => {
        const m = l.match(/\[download\]\s+(\d+(?:\.\d+)?)%/);
        if (m) send('tiktok-progress', { pct: parseFloat(m[1]) });
        else if (/^[a-z]:\\/i.test(l.trim()) && /\.(mp4|webm|mkv|mov)$/i.test(l.trim())) file = l.trim();
      },
    });
    if (r.code !== 0 || !file || !fs.existsSync(file)) { log('yt-dlp', r.code, r.err.slice(-2000)); return null; }
    return file;
  };
  let file = await attempt();
  if (!file) { send('tiktok-progress', { pct: 0, msg: 'Atualizando o baixador e tentando de novo…' }); await updateYtDlp(); file = await attempt(); }
  if (!file) throw new Error('Não consegui baixar. Confira se o link está certo e se o vídeo é público.');
  return file;
}

// ---------- Pinterest: foto no tamanho original ou vídeo ----------
const PIN_DIR = path.join(BASE_DIR, 'Downloads Pinterest');
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36';
async function getUrl(url, kind) {
  const r = await net.fetch(url, { headers: { 'user-agent': UA, 'accept-language': 'pt-BR,pt;q=0.9' }, redirect: 'follow' });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  return kind === 'buf' ? Buffer.from(await r.arrayBuffer()) : { text: await r.text(), url: r.url || url };
}
async function downloadPinterest(url) {
  url = String(url || '').trim();
  if (!/^https?:\/\/([a-z]{2,3}\.|www\.)?(pinterest\.[a-z.]+|pin\.it)\//i.test(url)) throw new Error('Cole o link de um pin do Pinterest');
  send('tiktok-progress', { pct: 10, msg: 'Abrindo o pin…' });
  let page;
  try { page = await getUrl(url); } catch (e) { log('pin page', e.message); throw new Error('Não consegui abrir esse pin. Confira o link e a internet.'); }
  const html = page.text;
  const id = ((page.url.match(/\/pin\/(?:[^/]*--)?(\d+)/) || url.match(/\/pin\/(?:[^/]*--)?(\d+)/) || [])[1]) || String(Date.now());
  fs.mkdirSync(PIN_DIR, { recursive: true });
  // pin de vídeo: o yt-dlp baixa
  if (/v\d*\.pinimg\.com\\?\/videos\\?\//.test(html)) {
    send('tiktok-progress', { pct: 20, msg: 'É um vídeo · baixando…' });
    return downloadTikTok(/^https?:/.test(page.url) ? page.url : url, PIN_DIR);
  }
  const og = (html.match(/property="og:image"[^>]*content="([^"]+)"/) || html.match(/content="([^"]+)"[^>]*property="og:image"/) || [])[1];
  if (!og) throw new Error('Esse pin não tem foto nem vídeo para baixar.');
  send('tiktok-progress', { pct: 60, msg: 'Baixando a foto…' });
  return pinSaveImage(og, id);
}

// baixa a foto de um pin na maior resolução que existir (original > 1200 > 736)
async function pinSaveImage(imgUrl, id) {
  fs.mkdirSync(PIN_DIR, { recursive: true });
  const hash = (String(imgUrl).match(/pinimg\.com\/[^/]+\/(.+)$/) || [])[1];
  const tries = hash ? ['originals', '1200x', '736x', '474x'].map((s) => `https://i.pinimg.com/${s}/${hash}`) : [imgUrl];
  for (const u of tries) {
    for (const ext of u.includes('/originals/') ? ['', '.png', '.webp'] : ['']) {
      const src = ext ? u.replace(/\.\w+$/, ext) : u;
      try {
        const buf = await getUrl(src, 'buf');
        if (buf.length < 2000) continue;
        const e = (src.match(/\.(jpe?g|png|webp|gif)$/i) || [, 'jpg'])[1].toLowerCase();
        const f = path.join(PIN_DIR, `pinterest_${id}.${e === 'jpeg' ? 'jpg' : e}`);
        fs.writeFileSync(f, buf);
        if (e === 'webp' || e === 'gif') { // vira jpg para o editor abrir em qualquer PC
          const j = f.replace(/\.\w+$/, '.jpg');
          const r = await ff(['-y', '-i', f, '-frames:v', '1', '-q:v', '2', j]);
          if (r.code === 0) { fs.unlinkSync(f); return j; }
        }
        return f;
      } catch {}
    }
  }
  throw new Error('Não consegui baixar a foto desse pin.');
}

// ---------- busca no Pinterest (janela escondida; com login da pessoa aparecem mais fotos e os vídeos) ----------
const PIN_PART = 'persist:pinterest';
let pinWin = null, pinWinTimer = null, pinBusy = Promise.resolve();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
function pinWindow() {
  if (!pinWin || pinWin.isDestroyed()) {
    pinWin = new BrowserWindow({ show: false, width: 1280, height: 2200, webPreferences: { partition: PIN_PART, backgroundThrottling: false, sandbox: true } });
    pinWin.webContents.setAudioMuted(true);
    pinWin.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  }
  clearTimeout(pinWinTimer);
  pinWinTimer = setTimeout(() => { if (pinWin && !pinWin.isDestroyed()) pinWin.destroy(); pinWin = null; }, 120000);
  return pinWin;
}
const PIN_SCRAPE = `(() => {
  const out = [];
  for (const img of document.images) {
    const src = img.currentSrc || img.src || '';
    const m = src.match(/i\\.pinimg\\.com\\/(?:\\d+x\\d*|originals)\\/([0-9a-f]{2}\\/[0-9a-f]{2}\\/[0-9a-f]{2}\\/[0-9a-f]{20,}\\.\\w+)/);
    if (!m || img.naturalWidth < 150) continue;
    const a = img.closest('a[href*="/pin/"]');
    const pin = a ? ((a.getAttribute('href') || '').match(/\\/pin\\/(?:[^/]*--)?(\\d+)/) || [])[1] || null : null;
    const card = img.closest('[data-grid-item]') || img.closest('[data-test-id="pin"]') || (a && a.parentElement);
    const video = !!(card && (card.querySelector('video') || card.querySelector('[data-test-id*="video" i]') || /\\b\\d{1,2}:\\d{2}\\b/.test(card.innerText || '')));
    out.push({ hash: m[1], pin, video, alt: (img.alt || '').slice(0, 140), w: img.naturalWidth, h: img.naturalHeight });
  }
  return out;
})()`;
async function pinLogged() {
  try { const c = await session.fromPartition(PIN_PART).cookies.get({ name: '_auth' }); return c.some((x) => x.value === '1'); } catch { return false; }
}
function pinSearch(q, limit = 30) {
  q = String(q || '').replace(/\s+/g, ' ').trim().slice(0, 120);
  if (!q) throw new Error('Diga o que buscar no Pinterest');
  const job = pinBusy.then(async () => {
    const w = pinWindow();
    try { await w.loadURL('https://br.pinterest.com/search/pins/?q=' + encodeURIComponent(q) + '&rs=typed'); }
    catch (e) { log('pin search load', e.message); throw new Error('Não consegui abrir o Pinterest. Confira a internet.'); }
    const seen = new Map();
    const grab = async () => { for (const it of await w.webContents.executeJavaScript(PIN_SCRAPE).catch(() => [])) if (!seen.has(it.hash)) seen.set(it.hash, it); };
    for (let i = 0; i < 24 && seen.size < Math.min(limit, 10); i++) { await sleep(500); await grab(); }
    for (let s = 0; s < 4 && seen.size < limit; s++) { await w.webContents.executeJavaScript('window.scrollBy(0, 1800)').catch(() => {}); await sleep(1200); await grab(); }
    if (!seen.size) throw new Error(`Não achei nada no Pinterest para "${q}"`);
    return { logged: await pinLogged(), items: [...seen.values()].slice(0, limit) };
  });
  pinBusy = job.catch(() => {});
  return job;
}
// vídeos: a aba de vídeos do Pinterest funciona sem login; a capinha do vídeo tem o mesmo código do arquivo
const PIN_VSCRAPE = `(() => [...document.querySelectorAll('video')].map((v) => {
  const m = (v.poster || '').match(/thumbnails\\/[^/]+\\/([0-9a-f]{2}\\/[0-9a-f]{2}\\/[0-9a-f]{2}\\/[0-9a-f]{20,})/);
  if (!m) return null;
  const card = v.closest('[data-test-id="pinrep-video"], [data-test-id="gated-pin-rep"], [data-grid-item]');
  const t = ((card && card.innerText) || '').match(/(\\d{1,2}):(\\d{2})/);
  const a = card && card.querySelector('a[href*="/pin/"]');
  return { vhash: m[1], dur: v.duration && isFinite(v.duration) ? v.duration : t ? +t[1] * 60 + +t[2] : 0, pin: a ? ((a.getAttribute('href') || '').match(/\\/pin\\/(\\d+)/) || [])[1] || null : null, alt: ((card && card.innerText) || '').replace(/\\s+/g, ' ').slice(0, 120) };
}).filter(Boolean))()`;
function pinSearchVideos(q, limit = 24) {
  q = String(q || '').replace(/\s+/g, ' ').trim().slice(0, 120);
  if (!q) throw new Error('Diga o que buscar no Pinterest');
  const job = pinBusy.then(async () => {
    const w = pinWindow();
    try { await w.loadURL('https://br.pinterest.com/search/videos/?q=' + encodeURIComponent(q) + '&rs=typed'); }
    catch (e) { log('pin video search', e.message); throw new Error('Não consegui abrir o Pinterest. Confira a internet.'); }
    const seen = new Map();
    const grab = async () => { for (const it of await w.webContents.executeJavaScript(PIN_VSCRAPE).catch(() => [])) { const o = seen.get(it.vhash); if (!o || (!o.dur && it.dur)) seen.set(it.vhash, it); } };
    for (let i = 0; i < 24 && seen.size < Math.min(limit, 8); i++) { await sleep(500); await grab(); }
    await sleep(1200); await grab(); // dá tempo de ler a duração
    for (let s = 0; s < 2 && seen.size < limit; s++) { await w.webContents.executeJavaScript('window.scrollBy(0, 1800)').catch(() => {}); await sleep(1300); await grab(); }
    if (!seen.size) throw new Error(`Não achei vídeo no Pinterest para "${q}"`);
    return [...seen.values()].slice(0, limit);
  });
  pinBusy = job.catch(() => {});
  return job;
}
async function pinFetchVideo(it) {
  const vh = String(it?.vhash || '');
  if (!/^[0-9a-f]{2}\/[0-9a-f]{2}\/[0-9a-f]{2}\/[0-9a-f]{20,}$/.test(vh)) throw new Error('Vídeo inválido');
  fs.mkdirSync(PIN_DIR, { recursive: true });
  const f = path.join(PIN_DIR, `pinterest_v_${vh.split('/').pop().slice(0, 16)}.mp4`);
  if (fs.existsSync(f) && fs.statSync(f).size > 50000) return f;
  for (const kind of ['mc', 'iht']) {
    try {
      const buf = await getUrl(`https://v1.pinimg.com/videos/${kind}/720p/${vh}.mp4`, 'buf');
      if (buf.length > 50000) { fs.writeFileSync(f, buf); return f; }
    } catch {}
  }
  for (const kind of ['iht', 'mc']) { // sem mp4 pronto: junta o streaming
    const r = await ff(['-y', '-user_agent', UA, '-i', `https://v1.pinimg.com/videos/${kind}/hls/${vh}.m3u8`, '-c', 'copy', '-bsf:a', 'aac_adtstoasc', f]);
    if (r.code === 0 && fs.existsSync(f) && fs.statSync(f).size > 50000) return f;
  }
  throw new Error('Não consegui baixar esse vídeo do Pinterest.');
}
async function pinFetch(it) {
  if (!it || !/^[0-9a-f/]+\.\w+$/.test(String(it.hash || ''))) throw new Error('Pin inválido');
  if (it.video && it.pin) {
    const f = await downloadTikTok(`https://www.pinterest.com/pin/${it.pin}/`, PIN_DIR).catch((e) => { log('pin video', e.message); return null; });
    if (f) return f;
  }
  const id = it.pin || it.hash.split('/').pop().replace(/\.\w+$/, '').slice(0, 16);
  const done = ['jpg', 'png'].map((e) => path.join(PIN_DIR, `pinterest_${id}.${e}`)).find((f) => fs.existsSync(f));
  return done || pinSaveImage('https://i.pinimg.com/736x/' + it.hash, id);
}
function pinLogin() {
  return new Promise((resolve) => {
    const w = new BrowserWindow({ parent: win, width: 520, height: 760, title: 'Entrar no Pinterest', autoHideMenuBar: true, webPreferences: { partition: PIN_PART, sandbox: true } });
    w.webContents.setWindowOpenHandler(({ url }) => (/accounts\.google\.com|pinterest\./.test(url) ? { action: 'allow', overrideBrowserWindowOptions: { parent: w, webPreferences: { partition: PIN_PART, sandbox: true } } } : { action: 'deny' }));
    w.loadURL('https://br.pinterest.com/login/');
    const iv = setInterval(async () => { if (await pinLogged()) { clearInterval(iv); setTimeout(() => { if (!w.isDestroyed()) w.close(); }, 1200); } }, 1500);
    w.on('closed', async () => { clearInterval(iv); resolve(await pinLogged()); });
  });
}
async function pinLogout() {
  await session.fromPartition(PIN_PART).clearStorageData();
  return false;
}

// ---------- atualização automática ----------
let autoUpdater = null;
function setupUpdater() {
  if (!app.isPackaged) return;
  try {
    autoUpdater = require('electron-updater').autoUpdater;
    autoUpdater.autoDownload = true;
    autoUpdater.autoInstallOnAppQuit = true;
    autoUpdater.on('update-available', (i) => send('update-status', { state: 'baixando', version: i.version }));
    autoUpdater.on('download-progress', (p) => send('update-status', { state: 'baixando', pct: p.percent }));
    autoUpdater.on('update-downloaded', (i) => send('update-status', { state: 'pronto', version: i.version }));
    autoUpdater.on('error', (e) => log('updater', e && e.message));
    const check = () => autoUpdater.checkForUpdates().catch((e) => log('updater check', e.message));
    setTimeout(check, 8000);
    setInterval(check, 2 * 3600 * 1000);
  } catch (e) { log('updater setup', e.stack); }
}

// ---------- IPC ----------
const MEDIA_FILTERS = [
  { name: 'Mídia', extensions: [...VIDEO_EXT, ...AUDIO_EXT, ...IMAGE_EXT] },
  { name: 'Vídeos', extensions: VIDEO_EXT }, { name: 'Áudios', extensions: AUDIO_EXT }, { name: 'Imagens', extensions: IMAGE_EXT },
];
const handle = (ch, fn) => ipcMain.handle(ch, async (_e, ...a) => {
  try { return { ok: true, data: await fn(...a) }; }
  catch (e) { if (e.message !== 'CANCELADO') log(ch, e.stack); return { ok: false, error: e.message }; }
});

handle('app-info', () => ({ version: app.getVersion(), exportDir: EXPORT_DIR, dlDir: DL_DIR }));
handle('pick-media', async () => {
  const r = await dialog.showOpenDialog(win, { title: 'Importar mídia', properties: ['openFile', 'multiSelections'], filters: MEDIA_FILTERS });
  return r.canceled ? [] : r.filePaths;
});
handle('probe', (p) => probe(p));
handle('make-proxy', (info) => makeProxy(info));
handle('exists', (paths) => paths.map((p) => { try { return fs.existsSync(p); } catch { return false; } }));
handle('pin-search', (q, limit) => pinSearch(q, limit));
handle('pin-fetch', (it) => pinFetch(it));
handle('pin-videos', (q, limit) => pinSearchVideos(q, limit));
handle('pin-fetch-video', (it) => pinFetchVideo(it));
handle('pin-status', () => pinLogged());
handle('pin-login', () => pinLogin());
handle('pin-logout', () => pinLogout());
handle('voice-text', async (bytes, dur) => {
  const f = path.join(app.getPath('temp'), `editorpro-voz-${Date.now()}.webm`);
  fs.writeFileSync(f, Buffer.from(bytes));
  try {
    const d = Math.max(0.5, Math.min(300, +dur || 10));
    const words = await captions.transcribe({ total: d + 0.5, sources: [{ src: f, in: 0, dur: d + 0.5, start: 0, volume: 1 }], quiet: true }, config.read().captionModel || 'rapido');
    return words.map((w) => w.w).join(' ').replace(/\s+([,.!?])/g, '$1').trim();
  } finally { try { fs.unlinkSync(f); } catch {} }
});
handle('ai-chat', (messages) => ai.chat(messages));
handle('ai-buscas', (p) => ai.buscasPorFrase(p || {}));
handle('tiktok', (url) => /pinterest\.|pin\.it\//i.test(String(url)) ? downloadPinterest(url) : downloadTikTok(url));
handle('choose-export', async (name) => {
  const r = await dialog.showSaveDialog(win, { title: 'Salvar vídeo', defaultPath: path.join(EXPORT_DIR, name), filters: [{ name: 'Vídeo MP4', extensions: ['mp4'] }] });
  return r.canceled ? null : r.filePath;
});
handle('export', (job) => doExport(job));
// efeito sonoro de transição (feito na hora pelo ffmpeg, sem direito autoral)
handle('sfx-whoosh', async () => {
  const dir = path.join(app.getPath('userData'), 'sfx');
  const f = path.join(dir, 'whoosh.wav');
  if (fs.existsSync(f)) return f;
  fs.mkdirSync(dir, { recursive: true });
  const r = await ff(['-y', '-f', 'lavfi', '-i', 'anoisesrc=d=0.7:c=pink:a=0.9:r=48000',
    '-af', "highpass=f=250,lowpass=f=5500,afade=t=in:st=0:d=0.42:curve=exp,afade=t=out:st=0.42:d=0.28:curve=exp,volume=2.2,aecho=0.6:0.4:30:0.25,pan=stereo|c0=c0|c1=c0", '-t', '0.7', f]);
  if (r.code !== 0) { log('whoosh', r.err.slice(-1000)); throw new Error('Não consegui criar o som de transição'); }
  return f;
});
// capa feita no editor: salva o PNG na pasta de exportados
handle('cover-save', (dataUrl, name) => {
  fs.mkdirSync(EXPORT_DIR, { recursive: true });
  const safe = String(name || 'capa').replace(/[\\/:*?"<>|]/g, '').trim().slice(0, 80) || 'capa';
  let f = path.join(EXPORT_DIR, `Capa - ${safe}.png`), n = 2;
  while (fs.existsSync(f)) f = path.join(EXPORT_DIR, `Capa - ${safe} (${n++}).png`);
  fs.writeFileSync(f, Buffer.from(String(dataUrl).split(',')[1], 'base64'));
  return f;
});
// nível do som a cada 50 ms (para achar silêncios e saber onde tem voz)
const levelCache = new Map();
handle('audio-levels', async (file) => {
  const st = fs.statSync(file);
  const key = file + '|' + st.size + '|' + st.mtimeMs;
  if (levelCache.has(key)) return levelCache.get(key);
  const db = [];
  let cur = null;
  const r = await ff(['-nostats', '-i', file, '-vn', '-af', 'aresample=16000,aformat=channel_layouts=mono,asetnsamples=n=800:p=0,astats=metadata=1:reset=1:measure_overall=RMS_level:measure_perchannel=none,ametadata=print:key=lavfi.astats.Overall.RMS_level:file=-', '-f', 'null', '-'],
    { onLine: (l) => { const m = l.match(/RMS_level=(-?[\d.]+|-inf)/); if (m) db.push(m[1] === '-inf' ? -100 : Math.max(-100, Math.round(+m[1]))); } });
  if (r.code !== 0 && !db.length) { log('níveis de áudio', r.err.slice(-1500)); throw new Error('Não deu para ler o som deste arquivo'); }
  const out = { step: 0.05, db };
  levelCache.set(key, out);
  return out;
});
handle('export-cancel', () => { exportCancelled = true; for (const p of running) { if (p.spawnfile === FFMPEG || String(p.spawnargs[0]).includes('ffmpeg')) { p.__cancelled = true; try { p.kill(); } catch {} } } return true; });
handle('show-in-folder', (p) => { shell.showItemInFolder(p); return true; });
handle('open-path', (p) => shell.openPath(p));
handle('autosave-write', (json) => { fs.writeFileSync(AUTOSAVE + '.tmp', json); fs.renameSync(AUTOSAVE + '.tmp', AUTOSAVE); return true; });
handle('autosave-read', () => (fs.existsSync(AUTOSAVE) ? fs.readFileSync(AUTOSAVE, 'utf8') : null));
handle('project-save', async (json, current) => {
  let file = current;
  if (!file) {
    const r = await dialog.showSaveDialog(win, { title: 'Salvar projeto', defaultPath: path.join(PROJ_DIR, 'meu-video.edpro'), filters: [{ name: 'Projeto Editor PRO', extensions: ['edpro'] }] });
    if (r.canceled) return null;
    file = r.filePath;
  }
  fs.writeFileSync(file, json);
  return file;
});
handle('project-open', async () => {
  const r = await dialog.showOpenDialog(win, { title: 'Abrir projeto', defaultPath: PROJ_DIR, properties: ['openFile'], filters: [{ name: 'Projeto Editor PRO', extensions: ['edpro'] }] });
  if (r.canceled) return null;
  return { path: r.filePaths[0], json: fs.readFileSync(r.filePaths[0], 'utf8') };
});
handle('update-install', () => { if (autoUpdater) autoUpdater.quitAndInstall(true, true); return true; });

// ---------- configurações, cofre, IA, legendas, YouTube ----------
const { secure, config } = require('./secure');
const ai = require('./ai');
const zernio = require('./zernio');
zernio.init({ log });
const captions = require('./captions')({ ff, run, BIN_DIR, send, log });
const SECRET_NAMES = ['anthropic', 'zernio'];

handle('settings-get', () => {
  const c = config.read();
  return {
    encryption: secure.available(),
    anthropic: secure.hint('anthropic'),
    zernio: secure.hint('zernio'),
    autoTikTok: c.autoTikTok !== false,
    captionModel: c.captionModel || 'rapido',
    styleRefs: c.styleRefs || '',
  };
});
handle('settings-set', (patch) => {
  const allowed = {};
  for (const k of ['autoTikTok', 'captionModel', 'styleRefs']) if (k in patch) allowed[k] = patch[k];
  config.write(allowed);
  return true;
});
// a tela manda o segredo uma vez; ele é testado, criptografado e nunca mais volta para a tela
handle('secret-set', async (name, value) => {
  if (!SECRET_NAMES.includes(name)) throw new Error('Campo desconhecido');
  value = String(value || '').trim();
  if (!value) throw new Error('Campo vazio');
  if (name === 'anthropic') {
    if (!/^sk-ant-/.test(value)) throw new Error('Isso não parece uma chave da Anthropic (começa com sk-ant-)');
    await ai.testKey(value);
  }
  if (name === 'zernio') await zernio.testKey(value);
  secure.set(name, value);
  if (name === 'zernio') config.write({ zernioChannel: null });
  return secure.hint(name);
});
handle('secret-remove', (name) => {
  if (!SECRET_NAMES.includes(name)) throw new Error('Campo desconhecido');
  secure.remove(name);
  return true;
});
// backup das chaves com senha, para levar a outro computador
handle('keys-export', async (password) => {
  const { exportKeys } = require('./secure');
  const out = await exportKeys(password, SECRET_NAMES);
  const r = await dialog.showSaveDialog(win, {
    title: 'Salvar backup das chaves',
    defaultPath: path.join(app.getPath('documents'), 'Chaves Editor PRO.edkeys'),
    filters: [{ name: 'Backup de chaves do Editor PRO', extensions: ['edkeys'] }],
  });
  if (r.canceled || !r.filePath) return null;
  fs.writeFileSync(r.filePath, out.file);
  log('chaves exportadas', out.count.join(','));
  return { path: r.filePath, count: out.count };
});
handle('keys-pick', async () => {
  const r = await dialog.showOpenDialog(win, { title: 'Abrir backup das chaves', properties: ['openFile'], filters: [{ name: 'Backup de chaves do Editor PRO', extensions: ['edkeys'] }] });
  if (r.canceled || !r.filePaths[0]) return null;
  const st = fs.statSync(r.filePaths[0]);
  if (st.size > 256 * 1024) throw new Error('Esse arquivo não é um backup de chaves do Editor PRO');
  return r.filePaths[0];
});
handle('keys-import', async (file, password) => {
  const { importKeys } = require('./secure');
  if (!file || !/\.edkeys$/i.test(file)) throw new Error('Escolha o arquivo .edkeys');
  const got = await importKeys(fs.readFileSync(file, 'utf8'), password, SECRET_NAMES);
  log('chaves importadas', got.join(','));
  return got;
});
handle('ai-roteiro', (params) => ai.gerarRoteiro(params));
handle('ai-ideias', (p) => ai.sugerirTemas(p || {}));
handle('ai-legendas', (linhas, contexto) => ai.corrigirLegendas(linhas, contexto));
handle('ai-postagem', (params) => ai.gerarPostagem(params));
handle('captions', (job) => captions.transcribe(job, config.read().captionModel || 'rapido'));
handle('yt-channels', () => zernio.channels());
handle('yt-connect', () => zernio.connect());
handle('yt-select', (id) => zernio.select(String(id || '')));
handle('yt-upload', (file, meta) => zernio.upload(file, meta, (pct, stage) => send('yt-progress', { pct, stage })));
handle('yt-dashboard', (opts) => zernio.dashboard(opts || {}));
handle('yt-scheduled', () => zernio.scheduled());
handle('yt-reschedule', (id, when, tz) => zernio.reschedule(id, when, tz));
handle('yt-cancel', (id) => zernio.cancelPost(id));
handle('yt-comments', (o) => zernio.comments(o || {}));
handle('yt-reply', (id, text) => zernio.reply(id, text));
handle('yt-moderate', (id, st) => zernio.moderate(id, st));
handle('yt-comment-delete', (id) => zernio.removeComment(id));
handle('ai-resposta', (o) => ai.sugerirResposta(o || {}));
handle('open-external', (url) => {
  if (!/^https:\/\/(console\.anthropic\.com|platform\.claude\.com|console\.cloud\.google\.com|developers\.google\.com|(www\.)?youtube\.com|studio\.youtube\.com|zernio\.com|docs\.zernio\.com|app\.zernio\.com|elevenlabs\.io)\//.test(url)) throw new Error('Link bloqueado');
  return shell.openExternal(url);
});
