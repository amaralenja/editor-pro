// Legenda automática: junta o áudio da linha do tempo com o ffmpeg e transcreve com o whisper (roda no próprio PC).
const { app } = require('electron');
const fs = require('fs');
const os = require('os');
const path = require('path');
const https = require('https');

const MODELS = {
  rapido: { file: 'ggml-base.bin', url: 'https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-base.bin', size: '148 MB' },
  preciso: { file: 'ggml-small.bin', url: 'https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-small.bin', size: '488 MB' },
};
const MODEL_DIR = path.join(app.getPath('userData'), 'modelos');
fs.mkdirSync(MODEL_DIR, { recursive: true });

function download(url, dest, onPct, redirects = 0) {
  return new Promise((resolve, reject) => {
    if (redirects > 8) return reject(new Error('muitos redirecionamentos'));
    https.get(url, { headers: { 'User-Agent': 'EditorPRO' } }, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        res.resume();
        return resolve(download(new URL(res.headers.location, url).toString(), dest, onPct, redirects + 1));
      }
      if (res.statusCode !== 200) { res.resume(); return reject(new Error('HTTP ' + res.statusCode)); }
      const total = +res.headers['content-length'] || 0;
      let got = 0;
      const tmp = dest + '.part';
      const out = fs.createWriteStream(tmp);
      res.on('data', (c) => { got += c.length; if (total) onPct((got / total) * 100); });
      res.pipe(out);
      out.on('finish', () => out.close(() => { fs.renameSync(tmp, dest); resolve(); }));
      out.on('error', reject);
      res.on('error', reject);
    }).on('error', reject);
  });
}

module.exports = function makeCaptions({ ff, run, BIN_DIR, send, log }) {
  const WHISPER = path.join(BIN_DIR, 'whisper', 'whisper-cli.exe');

  async function ensureModel(kind) {
    const m = MODELS[kind] || MODELS.rapido;
    const f = path.join(MODEL_DIR, m.file);
    if (fs.existsSync(f) && fs.statSync(f).size > 50e6) return f;
    send('caption-progress', { stage: `Baixando o modelo de legenda (${m.size}, só na primeira vez)…`, pct: 0 });
    try {
      await download(m.url, f, (p) => send('caption-progress', { stage: `Baixando o modelo de legenda (${m.size}, só na primeira vez)…`, pct: p }));
    } catch (e) { log('model download', e.message); throw new Error('Não consegui baixar o modelo de legenda. Confira a internet.'); }
    return f;
  }

  // job: { total, sources: [{ src, in, dur, start, volume }] }
  const tempo = (sp) => {
    if (!sp || Math.abs(sp - 1) < 0.001) return '';
    const f = []; let r = sp;
    while (r > 2) { f.push(2); r /= 2; }
    while (r < 0.5) { f.push(0.5); r /= 0.5; }
    f.push(r);
    return f.map((x) => `atempo=${x.toFixed(4)},`).join('');
  };
  async function transcribe(job, kind) {
    if (!fs.existsSync(WHISPER)) throw new Error('Transcritor não encontrado. Reinstale o programa.');
    const sources = (job.sources || []).filter((s) => s.dur > 0.05 && (s.volume == null || s.volume > 0) && fs.existsSync(s.src));
    if (!sources.length) throw new Error('Não tem áudio na linha do tempo para legendar');
    const model = await ensureModel(kind);
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'editorpro-leg-'));
    try {
      job.quiet || send('caption-progress', { stage: 'Separando o áudio…', pct: 0 });
      const args = ['-y'];
      sources.forEach((s) => args.push('-ss', s.in.toFixed(3), '-t', (s.dur * (s.speed || 1)).toFixed(3), '-i', s.src));
      const fc = sources.map((s, i) => {
        const ms = Math.max(0, Math.round(s.start * 1000));
        return `[${i}:a]aresample=16000,aformat=sample_fmts=fltp:channel_layouts=mono,${tempo(s.speed)}volume=${Math.max(0.2, s.volume ?? 1).toFixed(2)},adelay=${ms}|${ms}[a${i}]`;
      });
      fc.push(`${sources.map((_, i) => `[a${i}]`).join('')}amix=inputs=${sources.length}:normalize=0:duration=longest[out]`);
      const wav = path.join(tmp, 'audio.wav');
      args.push('-filter_complex', fc.join(';'), '-map', '[out]', '-t', job.total.toFixed(3), '-ar', '16000', '-ac', '1', '-c:a', 'pcm_s16le', wav);
      const r = await ff(args);
      if (r.code !== 0 || !fs.existsSync(wav)) { log('mixdown', r.err.slice(-2000)); throw new Error('Não consegui separar o áudio'); }

      job.quiet || send('caption-progress', { stage: 'Ouvindo a narração…', pct: 0 });
      const threads = Math.max(2, Math.min(8, Math.floor(os.cpus().length / 2)));
      const base = path.join(tmp, 'saida');
      const w = await run(WHISPER, ['-m', model, '-f', wav, '-l', 'pt', '-ml', '1', '-sow', '-oj', '-of', base, '-pp', '-t', String(threads)], {
        cwd: path.dirname(WHISPER),
        onLine: (l) => { const m = l.match(/progress\s*=\s*(\d+)%/); if (m && !job.quiet) send('caption-progress', { stage: 'Ouvindo a narração…', pct: +m[1] }); },
      });
      if (w.code !== 0 || !fs.existsSync(base + '.json')) { log('whisper', w.code, w.err.slice(-2000)); throw new Error('A transcrição falhou'); }
      const data = JSON.parse(fs.readFileSync(base + '.json', 'utf8'));
      const words = (data.transcription || [])
        .map((s) => ({ w: String(s.text || '').trim(), t0: s.offsets.from / 1000, t1: s.offsets.to / 1000 }))
        .filter((x) => x.w && !/^\[.*\]$/.test(x.w) && !/^\(.*\)$/.test(x.w));
      if (!words.length) throw new Error('Não encontrei fala nesse áudio');
      return words;
    } finally {
      try { fs.rmSync(tmp, { recursive: true, force: true }); } catch {}
    }
  }

  return { transcribe, models: MODELS };
};
