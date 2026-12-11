const { contextBridge, ipcRenderer, webUtils } = require('electron');

contextBridge.exposeInMainWorld('electronAPI', {
  // 聴衆ウィンドウ操作
  getAudienceStatus: () => ipcRenderer.invoke('audience:get-status'),
  openAudience: (opts) => ipcRenderer.invoke('audience:open', opts),
  closeAudience: () => ipcRenderer.invoke('audience:close'),
  toggleAudienceFullscreen: () => ipcRenderer.invoke('audience:toggle-fullscreen'),
  onAudienceStatus: (cb) => {
    const listener = (_event, data) => cb(data);
    ipcRenderer.on('audience:status', listener);
    return () => ipcRenderer.removeListener('audience:status', listener);
  },

  // ファイル操作
  openPdfDialog: (title, multi = false) => ipcRenderer.invoke('dialog:open-pdf', title, multi),
  openVideoDialog: () => ipcRenderer.invoke('dialog:open-video'),
  readFileBuffer: (filePath) => ipcRenderer.invoke('file:read-buffer', filePath),
  fileToUrl: (filePath) => ipcRenderer.invoke('file:to-url', filePath),
  getPathForFile: (file) => webUtils.getPathForFile(file),

  // ウィンドウキャプチャ・システム設定
  getCaptureSources: () => ipcRenderer.invoke('capture:get-sources'),
  openScreenCaptureSettings: () => ipcRenderer.invoke('system:open-screen-capture-settings'),
  openDisplaySettings: () => ipcRenderer.invoke('system:open-display-settings'),

  // アプリパス・サンプル
  getAppPaths: () => ipcRenderer.invoke('app:get-paths'),
  checkSamples: () => ipcRenderer.invoke('app:check-samples'),

  // 同期通信
  sendToAudience: (payload) => ipcRenderer.send('sync:to-audience', payload),
  onFromPresenter: (cb) => {
    const listener = (_event, payload) => cb(payload);
    ipcRenderer.on('sync:from-presenter', listener);
    return () => ipcRenderer.removeListener('sync:from-presenter', listener);
  },
  sendToPresenter: (payload) => ipcRenderer.send('sync:to-presenter', payload),
  onFromAudience: (cb) => {
    const listener = (_event, payload) => cb(payload);
    ipcRenderer.on('sync:from-audience', listener);
    return () => ipcRenderer.removeListener('sync:from-audience', listener);
  },
  onRequestFullState: (cb) => {
    const listener = () => cb();
    ipcRenderer.on('sync:request-full-state', listener);
    return () => ipcRenderer.removeListener('sync:request-full-state', listener);
  }
});
