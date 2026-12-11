const { app, BrowserWindow, ipcMain, dialog, screen, Menu, desktopCapturer, shell } = require('electron');
const path = require('path');
const fs = require('fs');
const { pathToFileURL } = require('url');

// AirPlay / 外部ディスプレイ上の非フォーカス聴衆ウィンドウで描画・rAF・スクロール同期が
// スロットリングされないようにする
app.commandLine.appendSwitch('disable-renderer-backgrounding');
app.commandLine.appendSwitch('disable-background-timer-throttling');
app.commandLine.appendSwitch('disable-backgrounding-occluded-windows');

let presenterWindow = null;
let audienceWindow = null;
let audienceDisplayId = null;
let audienceIsFullscreen = false;
let audienceIsFrameless = false;

function createPresenterWindow() {
  const primaryDisplay = screen.getPrimaryDisplay();
  const { width, height } = primaryDisplay.workAreaSize;

  presenterWindow = new BrowserWindow({
    width: Math.min(1480, width - 40),
    height: Math.min(920, height - 40),
    minWidth: 960,
    minHeight: 620,
    title: 'DocPresenter — 発表者画面',
    backgroundColor: '#0f1117',
    titleBarStyle: 'hiddenInset',
    trafficLightPosition: { x: 14, y: 14 },
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      webviewTag: true,
      sandbox: false,
      backgroundThrottling: false
    }
  });

  presenterWindow.loadFile(path.join(__dirname, 'presenter/index.html'));

  presenterWindow.on('closed', () => {
    presenterWindow = null;
    if (audienceWindow && !audienceWindow.isDestroyed()) {
      audienceWindow.close();
    }
  });
}

function isAudienceInFullscreen() {
  if (!audienceWindow || audienceWindow.isDestroyed()) return false;
  return audienceIsFullscreen;
}

function getDisplaysInfo() {
  const primaryId = screen.getPrimaryDisplay().id;
  return screen.getAllDisplays().map((d, idx) => ({
    id: d.id,
    label: d.label || (d.id === primaryId ? `メインディスプレイ ${idx + 1}` : `外部ディスプレイ ${idx + 1}`),
    isPrimary: d.id === primaryId,
    internal: !!d.internal,
    bounds: d.bounds,
    size: d.size
  }));
}

function notifyPresenterStatus() {
  if (!presenterWindow || presenterWindow.isDestroyed()) return;
  const isOpen = !!(audienceWindow && !audienceWindow.isDestroyed());
  const isFullscreen = isOpen ? isAudienceInFullscreen() : false;
  presenterWindow.webContents.send('audience:status', {
    isOpen,
    isFullscreen,
    displayId: audienceDisplayId,
    displays: getDisplaysInfo()
  });
}

function positionAudienceOnDisplay(win, targetDisplay, fullscreen) {
  if (!win || win.isDestroyed() || !targetDisplay) return;
  if (fullscreen) {
    const b = targetDisplay.bounds;
    win.setBounds(b, false);
    if (process.platform === 'darwin') {
      // AirPlay / Sidecar 等の仮想拡張ディスプレイでもメニューバーを覆って確実に全画面表示する
      win.setAlwaysOnTop(true, 'screen-saver');
      win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
    } else {
      win.setFullScreen(true);
    }
    // show() で確実に描画コンテキストを起動させる（showInactive はAirPlay上で描画が止まることがある）
    win.show();
    // AirPlay等での初回座標スナップ対策として直後にboundsを再適用し、発表者画面へフォーカスを戻す
    setTimeout(() => {
      if (win && !win.isDestroyed() && audienceIsFullscreen) {
        win.setBounds(b, false);
        if (presenterWindow && !presenterWindow.isDestroyed()) {
          presenterWindow.webContents.send('sync:request-full-state');
          const primary = screen.getPrimaryDisplay();
          if (targetDisplay.id !== primary.id) {
            presenterWindow.focus();
          }
        }
      }
    }, 150);
  } else {
    const w = Math.min(1280, Math.floor(targetDisplay.workArea.width * 0.8));
    const h = Math.min(760, Math.floor(targetDisplay.workArea.height * 0.8));
    if (process.platform === 'darwin') {
      win.setAlwaysOnTop(false);
    }
    win.setBounds(
      {
        x: targetDisplay.workArea.x + Math.floor((targetDisplay.workArea.width - w) / 2),
        y: targetDisplay.workArea.y + Math.floor((targetDisplay.workArea.height - h) / 2),
        width: w,
        height: h
      },
      false
    );
    win.show();
    win.focus();
  }
}

function openAudienceWindow({ displayId = null, fullscreen = false } = {}) {
  const displays = screen.getAllDisplays();
  const primary = screen.getPrimaryDisplay();

  // デフォルトでは外部ディスプレイ（有線・無線AirPlay/Sidecar含む）を優先
  let targetDisplay = displays.find((d) => d.id === displayId);
  if (!targetDisplay) {
    targetDisplay = displays.find((d) => d.id !== primary.id) || primary;
  }
  audienceDisplayId = targetDisplay.id;
  const needFrameless = process.platform === 'darwin' && fullscreen;

  // 既存ウィンドウがあり、フレーム有無が一致していればそのまま移動
  if (audienceWindow && !audienceWindow.isDestroyed() && audienceIsFrameless === needFrameless) {
    audienceIsFullscreen = !!fullscreen;
    positionAudienceOnDisplay(audienceWindow, targetDisplay, fullscreen);
    notifyPresenterStatus();
    return;
  }

  // フレーム有無を切り替える場合は安全に作り直す（状態は自動再同期される）
  if (audienceWindow && !audienceWindow.isDestroyed()) {
    audienceWindow.removeAllListeners('closed');
    audienceWindow.destroy();
    audienceWindow = null;
  }

  audienceIsFullscreen = !!fullscreen;
  audienceIsFrameless = needFrameless;

  const w = Math.min(1280, Math.floor(targetDisplay.workArea.width * 0.8));
  const h = Math.min(760, Math.floor(targetDisplay.workArea.height * 0.8));
  const initBounds = fullscreen
    ? targetDisplay.bounds
    : {
        x: targetDisplay.workArea.x + Math.floor((targetDisplay.workArea.width - w) / 2),
        y: targetDisplay.workArea.y + Math.floor((targetDisplay.workArea.height - h) / 2),
        width: w,
        height: h
      };

  // macOS全画面はフレームレス＋screen-saverレベルでAirPlay/Sidecarでも100%確実に全面表示
  audienceWindow = new BrowserWindow({
    x: initBounds.x,
    y: initBounds.y,
    width: initBounds.width,
    height: initBounds.height,
    frame: !needFrameless,
    hasShadow: !needFrameless,
    resizable: !needFrameless,
    movable: !needFrameless,
    enableLargerThanScreen: true,
    fullscreen: process.platform !== 'darwin' ? fullscreen : false,
    show: false,
    title: 'DocPresenter — 聴衆画面',
    backgroundColor: '#000000',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      webviewTag: true,
      sandbox: false,
      backgroundThrottling: false
    }
  });

  audienceWindow.loadFile(path.join(__dirname, 'audience/index.html'));

  audienceWindow.once('ready-to-show', () => {
    positionAudienceOnDisplay(audienceWindow, targetDisplay, fullscreen);
    notifyPresenterStatus();
  });

  audienceWindow.on('closed', () => {
    audienceWindow = null;
    audienceIsFullscreen = false;
    audienceIsFrameless = false;
    notifyPresenterStatus();
  });

  audienceWindow.webContents.on('did-finish-load', () => {
    notifyPresenterStatus();
    // 発表者画面に最新状態の同期をリクエスト
    if (presenterWindow && !presenterWindow.isDestroyed()) {
      presenterWindow.webContents.send('sync:request-full-state');
    }
  });
}

function closeAudienceWindow() {
  if (audienceWindow && !audienceWindow.isDestroyed()) {
    audienceWindow.close();
  }
}

app.whenReady().then(() => {
  // macOS標準メニュー（コピーペーストや終了ショートカットが使えるように最小限設定）
  const template = [
    ...(process.platform === 'darwin'
      ? [
          {
            label: app.name,
            submenu: [
              { role: 'about' },
              { type: 'separator' },
              { role: 'hide' },
              { role: 'hideOthers' },
              { role: 'unhide' },
              { type: 'separator' },
              { role: 'quit' }
            ]
          }
        ]
      : []),
    {
      label: '編集',
      submenu: [
        { role: 'undo' },
        { role: 'redo' },
        { type: 'separator' },
        { role: 'cut' },
        { role: 'copy' },
        { role: 'paste' },
        { role: 'selectAll' }
      ]
    },
    {
      label: '表示',
      submenu: [
        { role: 'reload' },
        { role: 'toggleDevTools' },
        { type: 'separator' },
        { role: 'togglefullscreen' }
      ]
    },
    {
      label: 'ウィンドウ',
      submenu: [{ role: 'minimize' }, { role: 'close' }]
    }
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));

  createPresenterWindow();

  screen.on('display-added', () => notifyPresenterStatus());
  screen.on('display-removed', (_event, oldDisplay) => {
    // 出力先だった無線ディスプレイが切断された場合、安全に通知
    if (audienceWindow && !audienceWindow.isDestroyed() && oldDisplay?.id === audienceDisplayId) {
      audienceIsFullscreen = false;
    }
    notifyPresenterStatus();
  });
  screen.on('display-metrics-changed', (_event, display) => {
    // AirPlay / Sidecar 等の解像度・配置が変わった場合、全画面聴衆ウィンドウを自動追従
    if (
      audienceWindow &&
      !audienceWindow.isDestroyed() &&
      audienceIsFullscreen &&
      display?.id === audienceDisplayId
    ) {
      audienceWindow.setBounds(display.bounds, false);
    }
    notifyPresenterStatus();
  });

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createPresenterWindow();
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

// ================= IPC ハンドラ =================

// ディスプレイ一覧と聴衆ウィンドウ状態の取得
ipcMain.handle('audience:get-status', () => {
  const isOpen = !!(audienceWindow && !audienceWindow.isDestroyed());
  return {
    isOpen,
    isFullscreen: isOpen ? isAudienceInFullscreen() : false,
    displayId: audienceDisplayId,
    displays: getDisplaysInfo()
  };
});

// 聴衆ウィンドウ操作
ipcMain.handle('audience:open', (_event, opts) => {
  openAudienceWindow(opts || {});
  return true;
});

ipcMain.handle('audience:close', () => {
  closeAudienceWindow();
  return true;
});

ipcMain.handle('audience:toggle-fullscreen', () => {
  if (audienceWindow && !audienceWindow.isDestroyed()) {
    const nextFs = !isAudienceInFullscreen();
    openAudienceWindow({ displayId: audienceDisplayId, fullscreen: nextFs });
    return nextFs;
  }
  return false;
});

// macOS ディスプレイ設定（AirPlay / 無線拡張ディスプレイ設定）を開く
ipcMain.handle('system:open-display-settings', () => {
  if (process.platform === 'darwin') {
    shell.openExternal('x-apple.systempreferences:com.apple.Displays-Settings.extension');
  }
});

// ファイル選択ダイアログ（PDF・単一または複数）
ipcMain.handle('dialog:open-pdf', async (_event, title = 'PDFファイルを選択', multi = false) => {
  const result = await dialog.showOpenDialog(presenterWindow, {
    title,
    properties: multi ? ['openFile', 'multiSelections'] : ['openFile'],
    filters: [{ name: 'PDFドキュメント', extensions: ['pdf'] }]
  });
  if (result.canceled || !result.filePaths.length) return multi ? [] : null;
  if (multi) {
    return result.filePaths.map((filePath) => ({
      path: filePath,
      name: path.basename(filePath)
    }));
  }
  const filePath = result.filePaths[0];
  return {
    path: filePath,
    name: path.basename(filePath)
  };
});

// キャプチャ可能な他アプリウィンドウ・画面一覧を取得
ipcMain.handle('capture:get-sources', async () => {
  try {
    const sources = await desktopCapturer.getSources({
      types: ['window', 'screen'],
      thumbnailSize: { width: 320, height: 180 },
      fetchWindowIcons: true
    });
    return sources
      .filter((s) => s.name && !s.name.startsWith('DocPresenter'))
      .map((s) => ({
        id: s.id,
        name: s.name,
        isScreen: s.id.startsWith('screen:'),
        thumbnail: s.thumbnail ? s.thumbnail.toDataURL() : '',
        appIcon: s.appIcon && !s.appIcon.isEmpty() ? s.appIcon.toDataURL() : ''
      }));
  } catch (err) {
    console.error('desktopCapturer error:', err);
    return { error: err.message || 'ウィンドウ一覧の取得に失敗しました' };
  }
});

// macOS 画面収録のプライバシー設定を開く
ipcMain.handle('system:open-screen-capture-settings', () => {
  if (process.platform === 'darwin') {
    shell.openExternal('x-apple.systempreferences:com.apple.preference.security?Privacy_ScreenCapture');
  }
});

// ファイル選択ダイアログ（動画）
ipcMain.handle('dialog:open-video', async () => {
  const result = await dialog.showOpenDialog(presenterWindow, {
    title: '動画ファイルを選択',
    properties: ['openFile', 'multiSelections'],
    filters: [
      { name: '動画ファイル', extensions: ['mp4', 'webm', 'mov', 'm4v', 'ogg', 'mkv'] }
    ]
  });
  if (result.canceled || !result.filePaths.length) return [];
  return result.filePaths.map((filePath) => ({
    path: filePath,
    name: path.basename(filePath),
    url: pathToFileURL(filePath).href
  }));
});

// ファイルパスからBufferを読み込む（PDF.js用）
ipcMain.handle('file:read-buffer', async (_event, filePath) => {
  const data = await fs.promises.readFile(filePath);
  return new Uint8Array(data);
});

// ローカルパスをfile:// URLに変換（動画用）
ipcMain.handle('file:to-url', (_event, filePath) => {
  return pathToFileURL(filePath).href;
});

// アプリのルートパスとサンプルファイル取得
ipcMain.handle('app:get-paths', () => {
  const root = path.resolve(__dirname, '..');
  return {
    root,
    pdfWorkerUrl: pathToFileURL(path.join(root, 'node_modules/pdfjs-dist/build/pdf.worker.min.mjs')).href,
    pdfModuleUrl: pathToFileURL(path.join(root, 'node_modules/pdfjs-dist/build/pdf.min.mjs')).href,
    cMapUrl: pathToFileURL(path.join(root, 'node_modules/pdfjs-dist/cmaps/')).href,
    standardFontDataUrl: pathToFileURL(path.join(root, 'node_modules/pdfjs-dist/standard_fonts/')).href,
    samplesDir: path.join(root, 'samples')
  };
});

// サンプルPDFが存在するかチェック
ipcMain.handle('app:check-samples', () => {
  const samplesDir = path.resolve(__dirname, '../samples');
  const audienceSample = path.join(samplesDir, 'audience-doc.pdf');
  const presenterSample = path.join(samplesDir, 'presenter-notes.pdf');
  return {
    exists: fs.existsSync(audienceSample) && fs.existsSync(presenterSample),
    audiencePath: audienceSample,
    presenterPath: presenterSample
  };
});

// 発表者 → 聴衆への同期メッセージ転送（超低遅延 send）
ipcMain.on('sync:to-audience', (_event, payload) => {
  if (audienceWindow && !audienceWindow.isDestroyed()) {
    audienceWindow.webContents.send('sync:from-presenter', payload);
  }
});

// 聴衆 → 発表者への通知（例: 準備完了、動画の再生時間フィードバックなど）
ipcMain.on('sync:to-presenter', (_event, payload) => {
  if (presenterWindow && !presenterWindow.isDestroyed()) {
    presenterWindow.webContents.send('sync:from-audience', payload);
  }
});
