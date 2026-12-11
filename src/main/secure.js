// Cofre de segredos: chave da Anthropic e login do YouTube.
// Tudo é criptografado com o DPAPI do Windows (safeStorage), preso ao seu usuário do Windows.
// A tela do editor nunca recebe os valores de volta, só "configurado / não configurado".
const { app, safeStorage } = require('electron');
const fs = require('fs');
const path = require('path');

const FILE = path.join(app.getPath('userData'), 'cofre.dat');
const CFG = path.join(app.getPath('userData'), 'config.json');

function readVault() {
  try { return JSON.parse(fs.readFileSync(FILE, 'utf8')); } catch { return {}; }
}
function writeVault(v) {
  fs.writeFileSync(FILE + '.tmp', JSON.stringify(v));
  fs.renameSync(FILE + '.tmp', FILE);
}

const secure = {
  available: () => safeStorage.isEncryptionAvailable(),
  set(name, value) {
    if (!safeStorage.isEncryptionAvailable()) throw new Error('A criptografia do Windows não está disponível neste PC');
    const v = readVault();
    v[name] = safeStorage.encryptString(String(value)).toString('base64');
    writeVault(v);
  },
  get(name) {
    const v = readVault();
    if (!v[name]) return null;
    try { return safeStorage.decryptString(Buffer.from(v[name], 'base64')); } catch { return null; }
  },
  has(name) { return !!readVault()[name]; },
  remove(name) { const v = readVault(); delete v[name]; writeVault(v); },
  // mostra só o finalzinho, para a pessoa reconhecer qual chave está salva
  hint(name) { const s = secure.get(name); return s ? '••••' + s.slice(-4) : null; },
};

const config = {
  read() { try { return JSON.parse(fs.readFileSync(CFG, 'utf8')); } catch { return {}; } },
  write(patch) { const c = { ...config.read(), ...patch }; fs.writeFileSync(CFG, JSON.stringify(c, null, 2)); return c; },
};

module.exports = { secure, config };

// ---------- levar as chaves para outro computador ----------
// Arquivo .edkeys: tudo criptografado com AES-256-GCM. A chave do cofre sai da senha da pessoa (scrypt),
// a senha nunca é salva. Senha errada ou arquivo mexido = não abre.
const crypto = require('crypto');
const KDF = { N: 2 ** 17, r: 8, p: 1 };
const MAGIC = 'editor-pro-chaves';
const derive = (password, salt, k = KDF) => new Promise((res, rej) =>
  crypto.scrypt(String(password).normalize('NFC'), salt, 32, { N: k.N, r: k.r, p: k.p, maxmem: 256 * 1024 * 1024 }, (e, key) => (e ? rej(e) : res(key))));

function checkPassword(pw) {
  pw = String(pw || '');
  if (pw.length < 8) throw new Error('A senha precisa ter pelo menos 8 caracteres');
  if (/^(.)\1+$/.test(pw) || /^(12345678|123456789|1234567890|password|senha123|00000000)$/i.test(pw)) throw new Error('Essa senha é fácil demais. Use uma frase ou misture letras e números.');
}

async function exportKeys(password, names) {
  checkPassword(password);
  const c = config.read();
  const payload = { secrets: {}, config: {} };
  for (const n of names) { const v = secure.get(n); if (v) payload.secrets[n] = v; }
  if (!Object.keys(payload.secrets).length) throw new Error('Nenhuma chave salva para exportar. Salve suas chaves primeiro.');
  for (const k of ['zernioChannel', 'styleRefs', 'captionModel', 'autoTikTok']) if (c[k] != null) payload.config[k] = c[k];
  const salt = crypto.randomBytes(16), iv = crypto.randomBytes(12);
  const head = { app: MAGIC, v: 1, kdf: { name: 'scrypt', ...KDF }, salt: salt.toString('base64'), iv: iv.toString('base64'), created: new Date().toISOString() };
  const key = await derive(password, salt);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(Buffer.from(JSON.stringify(head)));
  const data = Buffer.concat([cipher.update(JSON.stringify(payload), 'utf8'), cipher.final()]);
  return { file: JSON.stringify({ ...head, aad: JSON.stringify(head), tag: cipher.getAuthTag().toString('base64'), data: data.toString('base64') }), count: Object.keys(payload.secrets) };
}

async function importKeys(text, password, names) {
  let f;
  try { f = JSON.parse(text); } catch { throw new Error('Esse arquivo não é um backup de chaves do Editor PRO'); }
  if (!f || f.app !== MAGIC || !f.aad || !f.data) throw new Error('Esse arquivo não é um backup de chaves do Editor PRO');
  const head = JSON.parse(f.aad);
  if (head.app !== MAGIC || head.v !== 1 || head.kdf?.name !== 'scrypt') throw new Error('Backup de uma versão que este programa não conhece. Atualize o Editor PRO.');
  const k = head.kdf;
  if (!(k.N >= 2 ** 14 && k.N <= 2 ** 20 && k.r >= 1 && k.r <= 16 && k.p >= 1 && k.p <= 4)) throw new Error('Arquivo de chaves inválido');
  const key = await derive(password, Buffer.from(head.salt, 'base64'), k);
  let payload;
  try {
    const d = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(head.iv, 'base64'));
    d.setAAD(Buffer.from(f.aad));
    d.setAuthTag(Buffer.from(f.tag, 'base64'));
    payload = JSON.parse(Buffer.concat([d.update(Buffer.from(f.data, 'base64')), d.final()]).toString('utf8'));
  } catch { throw new Error('Senha errada (ou o arquivo foi alterado)'); }
  const got = [];
  for (const n of names) if (typeof payload.secrets?.[n] === 'string' && payload.secrets[n]) { secure.set(n, payload.secrets[n]); got.push(n); }
  const cfg = {};
  for (const kk of ['zernioChannel', 'styleRefs', 'captionModel', 'autoTikTok']) if (payload.config && kk in payload.config) cfg[kk] = payload.config[kk];
  config.write(cfg);
  return got;
}

module.exports.exportKeys = exportKeys;
module.exports.importKeys = importKeys;
