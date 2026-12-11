// Prepara a pasta bin/ com ffmpeg.exe e yt-dlp.exe, que vão junto no instalador.
const fs = require('fs');
const path = require('path');
const https = require('https');

const BIN = path.join(__dirname, '..', 'bin');
fs.mkdirSync(BIN, { recursive: true });

function copyFfmpeg() {
  const dest = path.join(BIN, 'ffmpeg.exe');
  let src;
  try { src = require('ffmpeg-static'); } catch { src = null; }
  if (!src || !fs.existsSync(src)) {
    if (fs.existsSync(dest)) return console.log('[bins] ffmpeg já existe');
    throw new Error('ffmpeg-static não encontrado. Rode "npm install" de novo.');
  }
  fs.copyFileSync(src, dest);
  console.log('[bins] ffmpeg copiado');
}

function download(url, dest, redirects = 0) {
  return new Promise((resolve, reject) => {
    if (redirects > 8) return reject(new Error('muitos redirecionamentos'));
    https.get(url, { headers: { 'User-Agent': 'editor-pro-build' } }, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        res.resume();
        return resolve(download(res.headers.location, dest, redirects + 1));
      }
      if (res.statusCode !== 200) { res.resume(); return reject(new Error('HTTP ' + res.statusCode)); }
      const tmp = dest + '.part';
      const out = fs.createWriteStream(tmp);
      res.pipe(out);
      out.on('finish', () => out.close(() => { fs.renameSync(tmp, dest); resolve(); }));
      out.on('error', reject);
    }).on('error', reject);
  });
}

async function main() {
  copyFfmpeg();
  const yt = path.join(BIN, 'yt-dlp.exe');
  if (!fs.existsSync(yt) || process.env.FORCE_YTDLP) {
    console.log('[bins] baixando yt-dlp.exe ...');
    await download('https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp.exe', yt);
    console.log('[bins] yt-dlp pronto');
  } else {
    console.log('[bins] yt-dlp já existe');
  }
}

main().catch((e) => { console.error('[bins] erro:', e.message); process.exit(1); });
