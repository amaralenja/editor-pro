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
