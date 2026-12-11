const { contextBridge, ipcRenderer, webUtils } = require('electron');

const call = (ch, ...a) => ipcRenderer.invoke(ch, ...a);
const on = (ch, fn) => { const h = (_e, d) => fn(d); ipcRenderer.on(ch, h); return () => ipcRenderer.removeListener(ch, h); };

contextBridge.exposeInMainWorld('api', {
  appInfo: () => call('app-info'),
  pickMedia: () => call('pick-media'),
  probe: (p) => call('probe', p),
  makeProxy: (info) => call('make-proxy', info),
  exists: (paths) => call('exists', paths),
  tiktok: (url) => call('tiktok', url),
  chooseExport: (name) => call('choose-export', name),
  exportVideo: (job) => call('export', job),
  cancelExport: () => call('export-cancel'),
  showInFolder: (p) => call('show-in-folder', p),
  openPath: (p) => call('open-path', p),
  autosaveWrite: (json) => call('autosave-write', json),
  autosaveRead: () => call('autosave-read'),
  projectSave: (json, current) => call('project-save', json, current),
  projectOpen: () => call('project-open'),
  installUpdate: () => call('update-install'),
  pathForFile: (file) => { try { return webUtils.getPathForFile(file); } catch { return ''; } },
  onProxyProgress: (fn) => on('proxy-progress', fn),
  onExportProgress: (fn) => on('export-progress', fn),
  onTiktokProgress: (fn) => on('tiktok-progress', fn),
  onUpdateStatus: (fn) => on('update-status', fn),
});
