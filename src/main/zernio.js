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
const BASE2 = 'https://api.zernio.com/v2';
let log = () => {};

function key(k) {
  const v = k || secure.get('zernio');
  if (!v) throw new Error('Coloque a chave da Zernio em Configurações');
  return v;
}

async function api(method, p, { query, body, apiKey, v2, headers } = {}) {
  const u = new URL((v2 ? BASE2 : BASE) + p);
  for (const [k, v] of Object.entries(query || {})) if (v != null && v !== '') u.searchParams.set(k, v);
  const auth = 'Bearer ' + key(apiKey);
  let r;
  try {
    r = await fetch(u, {
      method,
      headers: { Authorization: auth, ...(body ? { 'Content-Type': 'application/json' } : {}), ...(headers || {}) },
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
  };
  if (meta.scheduledFor) {
    if (new Date(meta.scheduledFor).getTime() < Date.now() + 60000) throw new Error('O horário agendado já passou. Escolha outro.');
    body.scheduledFor = new Date(meta.scheduledFor).toISOString();
    if (meta.timezone) body.timezone = meta.timezone;
  } else body.publishNow = true;
  const r = (await api('POST', '/posts', { body })).data;
  const post = r.post || r;
  const id = post._id || post.id;
  let url = postUrl(post);
  if (meta.scheduledFor) { onPct(100, 'Agendado!'); return { id, url: null, scheduled: body.scheduledFor }; }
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
const num = (v) => (Number.isFinite(+v) ? +v : 0);
const firstNum = (o, keys) => { for (const k of keys) if (o && o[k] != null && Number.isFinite(+o[k])) return +o[k]; return null; };
const addDays = (ymdStr, n) => { const d = new Date(ymdStr + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const daysBetween = (a, b) => Math.round((new Date(b + 'T12:00:00Z') - new Date(a + 'T12:00:00Z')) / 864e5);

function followerSeries(data, accountId) {
  const pick = (x) => (Array.isArray(x) ? x : null);
  let rows = pick(data.stats?.[accountId]) || pick(data.stats);
  if (!rows && data.stats && typeof data.stats === 'object') {
    const first = Object.values(data.stats).find(Array.isArray);
    if (first) rows = first;
  }
  if (!rows) {
    const acc = arr(data.accounts).find((a) => (a._id || a.id || a.accountId) === accountId) || arr(data.accounts)[0];
    rows = pick(acc?.stats) || pick(acc?.history) || pick(acc?.data) || pick(acc?.followerStats) || [];
  }
  return rows.map((r) => ({ date: String(r.date || r.day || r.timestamp || '').slice(0, 10), value: firstNum(r, ['followers', 'followersCount', 'followerCount', 'count', 'value', 'total']) }))
    .filter((r) => r.date && r.value != null).sort((a, b) => a.date.localeCompare(b.date));
}

function ytId(url) {
  const m = /(?:shorts\/|[?&]v=|youtu\.be\/)([\w-]{11})/.exec(url || '');
  return m ? m[1] : null;
}

function videoOf(p) {
  const a = p.analytics || arr(p.platformAnalytics)[0]?.analytics || {};
  const pl = arr(p.platforms)[0] || {};
  const psd = pl.platformSpecificData || p.platformSpecificData || {};
  const text = String(psd.title || p.title || p.content || '').trim();
  const url = postUrl(p);
  const vid = pl.platformPostId || p.platformPostId || ytId(url);
  return {
    id: p._id || p.id || vid,
    videoId: vid || null,
    title: text.split('\n')[0].slice(0, 120) || 'Vídeo sem título',
    url,
    thumb: p.thumbnailUrl || p.thumbnail || arr(p.mediaItems)[0]?.thumbnail || (vid ? `https://i.ytimg.com/vi/${vid}/mqdefault.jpg` : null),
    publishedAt: String(p.publishedAt || p.createdAt || '').slice(0, 19),
    views: num(a.views ?? a.impressions),
    likes: num(a.likes), comments: num(a.comments), shares: num(a.shares),
  };
}

// procura, dentro de uma resposta qualquer, uma lista de linhas por dia
function findDaily(o, depth = 0) {
  if (!o || depth > 4) return null;
  if (Array.isArray(o)) {
    if (o.length && typeof o[0] === 'object' && (o[0].date || o[0].day) && firstNum(o[0], ['views']) != null) return o;
    for (const x of o) { const r = findDaily(x, depth + 1); if (r) return r; }
    return null;
  }
  if (typeof o === 'object') for (const v of Object.values(o)) { const r = findDaily(v, depth + 1); if (r) return r; }
  return null;
}
const dayRow = (r) => ({
  date: String(r.date || r.day).slice(0, 10),
  views: num(r.views),
  minutes: num(r.estimatedMinutesWatched ?? r.watchTimeMinutes ?? r.minutesWatched),
  subsGained: num(r.subscribersGained), subsLost: num(r.subscribersLost),
  likes: num(r.likes), comments: num(r.comments), shares: num(r.shares),
});

async function pool(items, n, fn) {
  const out = new Array(items.length); let i = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => { while (i < items.length) { const k = i++; out[k] = await fn(items[k]).catch(() => null); } }));
  return out;
}

async function dailyViews(accountId, from, to, videos) {
  // 1) canal inteiro (YouTube Analytics do canal)
  try {
    const r = await api('GET', '/analytics/youtube/channel-insights', { query: { accountId, fromDate: from, toDate: to } });
    log('zernio channel-insights', JSON.stringify(r.data).slice(0, 700));
    const rows = findDaily(r.data);
    if (rows && rows.length) return { source: 'canal', rows: rows.map(dayRow).sort((a, b) => a.date.localeCompare(b.date)) };
  } catch (e) { log('channel-insights falhou', e.message); }
  // 2) soma dos vídeos mais vistos, dia a dia (máximo de 90 dias)
  const f2 = daysBetween(from, to) > 89 ? addDays(to, -89) : from;
  const top = videos.filter((v) => v.videoId).sort((a, b) => b.views - a.views).slice(0, 12);
  if (!top.length) return null;
  const res = await pool(top, 4, (v) => api('GET', '/analytics/youtube/daily-views', { query: { accountId, videoId: v.videoId, fromDate: f2, toDate: to } }));
  const by = new Map();
  let ok = 0;
  res.forEach((r) => {
    if (!r) return;
    ok++;
    for (const x of arr(r.data.dailyViews).map(dayRow)) {
      const c = by.get(x.date) || { date: x.date, views: 0, minutes: 0, subsGained: 0, subsLost: 0, likes: 0, comments: 0, shares: 0 };
      for (const k of ['views', 'minutes', 'subsGained', 'subsLost', 'likes', 'comments', 'shares']) c[k] += x[k];
      by.set(x.date, c);
    }
  });
  if (!ok) return null;
  return { source: `soma dos ${ok} vídeos mais vistos`, rows: [...by.values()].sort((a, b) => a.date.localeCompare(b.date)) };
}

async function dashboard({ accountId, from, to }) {
  accountId = accountId || config.read().zernioChannel;
  if (!accountId) throw new Error('Conecte um canal do YouTube em Configurações');
  const today = new Date().toISOString().slice(0, 10);
  to = to || today;
  from = from || addDays(to, -27);
  const len = daysBetween(from, to) + 1;
  const prevFrom = addDays(from, -len);
  const warn = [];
  const safe = (p, what) => p.catch((e) => { warn.push(`${what}: ${e.message}`); return null; });
  const folFrom = daysBetween(prevFrom, to) > 364 ? addDays(to, -364) : prevFrom;

  const [acc, fol, an] = await Promise.all([
    safe(api('GET', '/accounts', { query: { platform: 'youtube' } }), 'Canal'),
    safe(api('GET', '/accounts/follower-stats', { query: { accountIds: accountId, fromDate: folFrom, toDate: to } }), 'Inscritos'),
    (async () => {
      const posts = [];
      for (let page = 1; page <= 8; page++) {
        const r = await api('GET', '/analytics', { query: { accountId, platform: 'youtube', source: 'all', limit: 100, page, fromDate: prevFrom, toDate: to } });
        posts.push(...arr(r.data.posts));
        if (page >= (r.data.pagination?.pages || 1)) break;
      }
      return posts;
    })().catch((e) => { warn.push('Vídeos: ' + e.message); return null; }),
  ]);
  if (fol) log('zernio follower-stats', JSON.stringify(fol.data).slice(0, 500));
  if (!acc && !fol && !an) throw new Error(warn[0] || 'Não foi possível carregar as métricas');

  const ch = arr(acc?.data.accounts).map(channelOf).find((c) => c.id === accountId) || null;
  const all = an ? an.map(videoOf).filter((v) => v.publishedAt) : [];
  const videos = all.filter((v) => v.publishedAt.slice(0, 10) >= from);
  const prevVideos = all.filter((v) => v.publishedAt.slice(0, 10) < from);
  const daily = await dailyViews(accountId, daysBetween(prevFrom, to) <= 180 ? prevFrom : from, to, all).catch((e) => { log('daily', e.message); return null; });
  return {
    channel: ch, from, to, prevFrom,
    followers: fol ? followerSeries(fol.data, accountId) : [],
    videos, prevVideos, daily, warnings: warn,
  };
}

/* ---------- agendados ---------- */
async function scheduled(accountId) {
  accountId = accountId || config.read().zernioChannel;
  const r = await api('GET', '/posts', { query: { status: 'scheduled', platform: 'youtube', limit: 100 } });
  return arr(r.data.posts)
    .filter((p) => !accountId || arr(p.platforms).some((x) => (x.accountId?._id || x.accountId) === accountId))
    .map((p) => {
      const psd = arr(p.platforms)[0]?.platformSpecificData || {};
      return {
        id: p._id || p.id,
        title: String(psd.title || p.content || 'Vídeo').split('\n')[0].slice(0, 120),
        scheduledFor: p.scheduledFor,
        visibility: psd.visibility || 'public',
        thumb: arr(p.mediaItems)[0]?.thumbnail || null,
      };
    })
    .sort((a, b) => String(a.scheduledFor).localeCompare(String(b.scheduledFor)));
}
async function reschedule(id, when, timezone) {
  if (new Date(when).getTime() < Date.now() + 60000) throw new Error('Esse horário já passou. Escolha outro.');
  await api('PUT', '/posts/' + encodeURIComponent(id), { body: { scheduledFor: new Date(when).toISOString(), ...(timezone ? { timezone } : {}), isDraft: false } });
  return true;
}
async function cancelPost(id) { await api('DELETE', '/posts/' + encodeURIComponent(id)); return true; }

/* ---------- comentários ---------- */
function commentOf(c) {
  return {
    id: c.id,
    text: c.message || c.text || '',
    author: c.from?.name || c.from?.username || 'Alguém',
    avatar: c.from?.picture || null,
    isOwner: !!c.from?.isOwner,
    likes: num(c.likeCount),
    replyCount: num(c.replyCount),
    replies: arr(c.replies).map(commentOf),
    at: c.createdTime || c.createdAt || null,
    hidden: !!c.isHidden,
    canReply: c.canReply !== false, canDelete: !!c.canDelete,
    url: c.url || null,
  };
}
async function comments({ accountId, postId, cursor }) {
  accountId = accountId || config.read().zernioChannel;
  const r = await api('GET', '/comments', { v2: true, query: { accountId, postId, limit: 50, cursor } });
  return { list: arr(r.data.data).map(commentOf), next: r.data.pagination?.hasMore ? r.data.pagination.nextCursor : null };
}
async function reply(commentId, text) {
  text = String(text || '').trim();
  if (!text) throw new Error('Escreva a resposta');
  const r = await api('POST', `/comments/${encodeURIComponent(commentId)}/replies`, { v2: true, body: { text: text.slice(0, 9000) }, headers: { 'Idempotency-Key': require('crypto').randomUUID() } });
  return r.data;
}
async function moderate(commentId, status) {
  await api('PATCH', `/comments/${encodeURIComponent(commentId)}`, { v2: true, body: { moderationStatus: status } });
  return true;
}
async function removeComment(commentId) { await api('DELETE', `/comments/${encodeURIComponent(commentId)}`, { v2: true }); return true; }

module.exports = {
  init: (o) => { log = o.log || log; }, testKey, channels, connect, select, upload, dashboard,
  scheduled, reschedule, cancelPost, comments, reply, moderate, removeComment,
};
