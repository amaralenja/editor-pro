// Zernio: parceira que conecta os canais do YouTube, posta os vídeos e entrega as métricas.
// A chave da Zernio fica no cofre criptografado; a tela nunca recebe a chave.
// Documentação: https://docs.zernio.com
const { shell } = require('electron');
const http = require('http');
const https = require('https');
const fs = require('fs');
const path = require('path');
const { secure, config } = require('./secure');

const BASE = 'https://zernio.com/api/v1';
let log = () => {};

function key(k) {
  const v = k || secure.get('zernio');
  if (!v) throw new Error('Coloque a chave da Zernio em Configurações');
  return v;
}

async function api(method, p, { query, body, apiKey } = {}) {
  const u = new URL(BASE + p);
  for (const [k, v] of Object.entries(query || {})) if (v != null && v !== '') u.searchParams.set(k, v);
  let r;
  try {
    r = await fetch(u, {
      method,
      headers: { Authorization: 'Bearer ' + key(apiKey), ...(body ? { 'Content-Type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(60000),
    });
  } catch (e) {
    throw new Error('Sem conexão com a Zernio. Confira sua internet.');
  }
  const text = await r.text();
  let j = {};
  try { j = text ? JSON.parse(text) : {}; } catch {}
  if (r.status === 401 || r.status === 403) throw new Error('Chave da Zernio inválida ou sem permissão. Confira em Configurações.');
  if (r.status === 402) throw new Error('Seu plano da Zernio não inclui métricas (add-on de Analytics).');
  if (r.status === 429) throw new Error('Muitos pedidos seguidos para a Zernio. Espere um pouco.');
  if (r.status >= 400) {
    const msg = j.error?.message || j.message || (typeof j.error === 'string' ? j.error : '') || `erro ${r.status}`;
    log('zernio', method, p, r.status, text.slice(0, 500));
    throw new Error('Zernio: ' + msg);
  }
  return { status: r.status, data: j };
}

async function testKey(k) { await api('GET', '/profiles', { apiKey: k }); return true; }

/* ---------- canais ---------- */
const arr = (x) => (Array.isArray(x) ? x : []);
function channelOf(a) {
  return {
    id: a._id || a.id,
    name: a.displayName || a.username || 'Canal',
    username: a.username || '',
    picture: a.profilePicture || null,
    url: a.profileUrl || null,
    followers: Number.isFinite(+a.followersCount) ? +a.followersCount : null,
    profileId: a.profileId?._id || a.profileId || null,
    needsReconnection: !!a.needsReconnection || a.isActive === false,
  };
}
async function channels() {
  const { data } = await api('GET', '/accounts', { query: { platform: 'youtube' } });
  const list = arr(data.accounts).filter((a) => !a.platform || a.platform === 'youtube').map(channelOf);
  const def = config.read().zernioChannel;
  if (list.length && !list.some((c) => c.id === def)) config.write({ zernioChannel: list[0].id });
  return { list, selected: config.read().zernioChannel || null };
}

// cada perfil da Zernio guarda um canal: usa um perfil vazio ou cria outro
async function freeProfile() {
  const { data } = await api('GET', '/profiles');
  const profiles = arr(data.profiles || data.data || data);
  const used = new Set((await channels()).list.map((c) => String(c.profileId)));
  const free = profiles.find((p) => !used.has(String(p._id)));
  if (free) return free._id;
  const c = await api('POST', '/profiles', { body: { name: `Editor PRO ${profiles.length + 1}`, description: 'Canal conectado pelo Editor PRO' } });
  return c.data.profile?._id || c.data._id;
}

async function connect() {
  const profileId = await freeProfile();
  const server = http.createServer();
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const redirect = `http://127.0.0.1:${server.address().port}/`;
  const done = new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('A conexão do canal demorou demais. Tente de novo.')), 10 * 60 * 1000);
    server.on('request', (req, res) => {
      const u = new URL(req.url, redirect);
      if (u.pathname !== '/') { res.writeHead(404); return res.end(); }
      const ok = u.searchParams.get('connected') && !u.searchParams.get('error');
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(`<html><body style="font-family:Segoe UI;background:#0a0d12;color:#e8edf3;display:flex;align-items:center;justify-content:center;height:100vh">
        <div style="text-align:center"><h2>${ok ? '✅ Canal conectado!' : '❌ Não deu certo'}</h2><p>Pode fechar esta aba e voltar ao Editor PRO.</p></div></body></html>`);
      clearTimeout(timer);
      if (ok) resolve({ accountId: u.searchParams.get('accountId'), username: u.searchParams.get('username') });
      else reject(new Error('Conexão não concluída: ' + (u.searchParams.get('error_message') || u.searchParams.get('error') || 'cancelada')));
    });
  });
  try {
    const { data } = await api('GET', '/connect/youtube', { query: { profileId, redirect_url: redirect } });
    if (!data.authUrl) throw new Error('A Zernio não devolveu o link de conexão');
    await shell.openExternal(data.authUrl);
    const r = await done;
    if (r.accountId) config.write({ zernioChannel: r.accountId });
    return r;
  } finally { server.close(); }
}

function select(id) { config.write({ zernioChannel: id }); return true; }

/* ---------- postar ---------- */
function put(url, file, size, onPct) {
  return new Promise((resolve, reject) => {
    const req = https.request(url, { method: 'PUT', headers: { 'Content-Type': 'video/mp4', 'Content-Length': size } }, (r) => {
      r.resume();
      r.on('end', () => (r.statusCode >= 200 && r.statusCode < 300 ? resolve() : reject(new Error('Falha ao enviar o arquivo (' + r.statusCode + ')'))));
    });
    req.on('error', reject);
    let sent = 0;
    const rs = fs.createReadStream(file, { highWaterMark: 1 << 20 });
    rs.on('data', (c) => { sent += c.length; onPct((sent / size) * 100); });
    rs.on('error', reject);
    rs.pipe(req);
  });
}

const postUrl = (p) => {
  for (const x of arr(p?.platforms).concat(arr(p?.platformAnalytics))) if (x?.platformPostUrl) return x.platformPostUrl;
  return p?.platformPostUrl || null;
};

async function upload(file, meta, onPct) {
  const accountId = meta.accountId || config.read().zernioChannel;
  if (!accountId) throw new Error('Conecte um canal do YouTube em Configurações');
  const size = fs.statSync(file).size;
  onPct(0, 'Preparando envio…');
  const pre = (await api('POST', '/media/presign', { body: { filename: path.basename(file).replace(/[^\w.\-]+/g, '_'), contentType: 'video/mp4', size } })).data;
  if (!pre.uploadUrl || !pre.publicUrl) throw new Error('A Zernio não devolveu o link de envio');
  await put(pre.uploadUrl, file, size, (p) => onPct(p * 0.9, 'Enviando o vídeo…'));
  onPct(92, 'Publicando no YouTube…');
  const body = {
    content: meta.descricao || '',
    tags: (meta.tags || []).map((t) => String(t).replace(/^#/, '').slice(0, 100)).filter(Boolean).slice(0, 30),
    mediaItems: [{ type: 'video', url: pre.publicUrl }],
    platforms: [{
      platform: 'youtube', accountId,
      platformSpecificData: { title: String(meta.titulo || 'Vídeo').slice(0, 100), visibility: meta.privacidade || 'public', categoryId: '17', madeForKids: false },
    }],
    publishNow: true,
  };
  const r = (await api('POST', '/posts', { body })).data;
  const post = r.post || r;
  const id = post._id || post.id;
  let url = postUrl(post);
  // o YouTube processa o vídeo; espera um pouco pelo link
  for (let i = 0; !url && id && i < 24; i++) {
    await new Promise((res) => setTimeout(res, 5000));
    try {
      const g = (await api('GET', '/posts/' + id)).data;
      const p = g.post || g;
      url = postUrl(p);
      const st = arr(p.platforms)[0]?.status || p.status;
      if (st === 'failed') throw new Error('O YouTube recusou o vídeo: ' + (arr(p.platforms)[0]?.errorMessage || 'sem detalhes'));
    } catch (e) { if (/recusou/.test(e.message)) throw e; }
  }
  onPct(100, 'Publicado!');
  return { id, url, pending: !url };
}

/* ---------- painel de métricas ---------- */
const ymd = (d) => d.toISOString().slice(0, 10);
const num = (v) => (Number.isFinite(+v) ? +v : 0);
const firstNum = (o, keys) => { for (const k of keys) if (o && o[k] != null && Number.isFinite(+o[k])) return +o[k]; return null; };

function followerSeries(data, accountId) {
  const pick = (x) => (Array.isArray(x) ? x : null);
  let rows = pick(data.stats?.[accountId]) || pick(data.stats);
  if (!rows) {
    const acc = arr(data.accounts).find((a) => (a._id || a.id || a.accountId) === accountId) || arr(data.accounts)[0];
    rows = pick(acc?.stats) || pick(acc?.history) || pick(acc?.data) || [];
  }
  return rows.map((r) => ({ date: String(r.date || r.day || r.timestamp || '').slice(0, 10), value: firstNum(r, ['followers', 'followersCount', 'count', 'value', 'total']) }))
    .filter((r) => r.date && r.value != null).sort((a, b) => a.date.localeCompare(b.date));
}

function videoOf(p) {
  const a = p.analytics || arr(p.platformAnalytics)[0]?.analytics || {};
  const psd = arr(p.platforms)[0]?.platformSpecificData || p.platformSpecificData || {};
  const text = String(psd.title || p.title || p.content || '').trim();
  return {
    title: text.split('\n')[0].slice(0, 120) || 'Vídeo sem título',
    url: postUrl(p),
    thumb: p.thumbnailUrl || p.thumbnail || arr(p.mediaItems)[0]?.thumbnail || null,
    publishedAt: String(p.publishedAt || p.createdAt || '').slice(0, 10),
    views: num(a.views ?? a.impressions),
    likes: num(a.likes), comments: num(a.comments), shares: num(a.shares),
  };
}

async function dashboard({ accountId, days = 28 }) {
  accountId = accountId || config.read().zernioChannel;
  if (!accountId) throw new Error('Conecte um canal do YouTube em Configurações');
  const to = new Date(), from = new Date(Date.now() - (days - 1) * 864e5);
  const q = { fromDate: ymd(from), toDate: ymd(to) };
  const warn = [];
  const safe = (p, what) => p.catch((e) => { warn.push(`${what}: ${e.message}`); return null; });

  const [acc, fol, an] = await Promise.all([
    safe(api('GET', '/accounts', { query: { platform: 'youtube' } }), 'Canal'),
    safe(api('GET', '/accounts/follower-stats', { query: { accountIds: accountId, ...q } }), 'Inscritos'),
    (async () => {
      const posts = [];
      for (let page = 1; page <= 5; page++) {
        const r = await api('GET', '/analytics', { query: { accountId, platform: 'youtube', source: 'all', limit: 100, page, ...q } });
        posts.push(...arr(r.data.posts));
        if (page >= (r.data.pagination?.pages || 1)) return { posts, overview: r.data.overview || null };
      }
      return { posts, overview: null };
    })().catch((e) => { warn.push('Vídeos: ' + e.message); return null; }),
  ]);
  if (fol) log('zernio follower-stats keys', Object.keys(fol.data || {}), JSON.stringify(fol.data).slice(0, 400));
  if (an) log('zernio analytics sample', JSON.stringify(an.posts[0] || {}).slice(0, 600));

  const ch = arr(acc?.data.accounts).map(channelOf).find((c) => c.id === accountId) || null;
  const series = fol ? followerSeries(fol.data, accountId) : [];
  const videos = an ? an.posts.map(videoOf).filter((v) => v.publishedAt) : [];
  if (!acc && !fol && !an) throw new Error(warn[0] || 'Não foi possível carregar as métricas');
  return { channel: ch, days, from: q.fromDate, to: q.toDate, followers: series, videos, warnings: warn };
}

module.exports = { init: (o) => { log = o.log || log; }, testKey, channels, connect, select, upload, dashboard };
