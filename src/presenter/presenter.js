import { PdfDocumentViewer } from '../shared/pdf-viewer.js';
import { LaserOverlay } from '../shared/laser-overlay.js';

// ================= アプリ状態 =================
const state = {
  mainDocPath: null,
  mainDocName: null,
  audienceDocPath: null,
  audienceDocName: null,
  presenterDocPath: null,
  presenterDocName: null,
  audienceZoom: 1.0,
  presenterZoom: 1.0,
  activeMode: 'doc', // 'doc' | 'video' | 'web' | 'window'
  activeMediaId: 'doc',
  mediaItems: [], // { id, type: 'pdf'|'video'|'web'|'window', title, url?, path?, sourceId? }
  currentVideoUrl: null,
  currentWebUrl: '',
  currentWindowSourceId: null,
  currentWindowTitle: '',
  blackout: false,
  audienceOpen: false,
  audienceFullscreen: false,
  selectedDisplayId: null,
  syncNotesScroll: false,
  laser: {
    enabled: false,
    mode: 'dot', // 'dot' | 'trail'
    color: 'red',
    size: 'md',
    isPointerDown: false
  }
};

// PDFファイルごとのスクロール位置・ズーム倍率を記憶
const pdfViewMemory = new Map();
let activeWindowStream = null;

// ================= DOM参照 =================
const el = {
  // トップバー
  timerDisplay: document.getElementById('timer-display'),
  btnTimerToggle: document.getElementById('btn-timer-toggle'),
  btnTimerReset: document.getElementById('btn-timer-reset'),
  btnLaserToggle: document.getElementById('btn-laser-toggle'),
  btnLaserDot: document.getElementById('btn-laser-dot'),
  btnLaserTrail: document.getElementById('btn-laser-trail'),
  swatches: document.querySelectorAll('.swatch'),
  sizeBtns: document.querySelectorAll('.size-seg .seg-btn'),
  btnBlackout: document.getElementById('btn-blackout'),
  btnBlackoutOff: document.getElementById('btn-blackout-off'),
  blackoutBanner: document.getElementById('presenter-blackout-banner'),
  selectDisplay: document.getElementById('select-display'),
  btnRefreshDisplays: document.getElementById('btn-refresh-displays'),
  btnDisplaySettings: document.getElementById('btn-display-settings'),
  btnAudienceWindow: document.getElementById('btn-audience-window'),
  btnAudienceFullscreen: document.getElementById('btn-audience-fullscreen'),
  btnAudienceLabel: document.getElementById('btn-audience-label'),

  // 左ペイン（聴衆ステージ）
  paneAudience: document.getElementById('pane-audience'),
  panePresenter: document.getElementById('pane-presenter'),
  splitter: document.getElementById('pane-splitter'),
  modeBadge: document.getElementById('mode-badge'),
  audienceDocName: document.getElementById('audience-doc-name'),
  btnOpenAudiencePdf: document.getElementById('btn-open-audience-pdf'),
  btnEmptyOpenAudience: document.getElementById('btn-empty-open-audience'),
  btnLoadSamples: document.getElementById('btn-load-samples'),
  audiencePdfControls: document.getElementById('audience-pdf-controls'),
  btnAudPrev: document.getElementById('btn-aud-prev'),
  btnAudNext: document.getElementById('btn-aud-next'),
  audPageInfo: document.getElementById('aud-page-info'),
  btnAudFitPage: document.getElementById('btn-aud-fit-page'),
  btnAudZoomOut: document.getElementById('btn-aud-zoom-out'),
  btnAudZoomIn: document.getElementById('btn-aud-zoom-in'),
  audZoomInfo: document.getElementById('aud-zoom-info'),

  audienceStage: document.getElementById('audience-stage'),
  stageDoc: document.getElementById('stage-doc'),
  stageVideo: document.getElementById('stage-video'),
  stageWeb: document.getElementById('stage-web'),
  stageWindow: document.getElementById('stage-window'),
  audiencePdfScroll: document.getElementById('audience-pdf-scroll'),
  audienceEmpty: document.getElementById('audience-empty'),
  laserCanvas: document.getElementById('presenter-laser-canvas'),

  // アプリウィンドウ共有コントロール
  windowCaptureTitle: document.getElementById('window-capture-title'),
  btnWindowReconnect: document.getElementById('btn-window-reconnect'),
  presenterWindowVideo: document.getElementById('presenter-window-video'),
  windowCaptureError: document.getElementById('window-capture-error'),
  windowCaptureErrorMsg: document.getElementById('window-capture-error-msg'),
  btnWindowRetry: document.getElementById('btn-window-retry'),
  btnOpenScreenSettingsInline: document.getElementById('btn-open-screen-settings-inline'),

  // 動画コントロール
  presenterVideo: document.getElementById('presenter-video'),
  btnVidPlay: document.getElementById('btn-vid-play'),
  vidTime: document.getElementById('vid-time'),
  vidSeek: document.getElementById('vid-seek'),
  btnVidMute: document.getElementById('btn-vid-mute'),
  vidVolume: document.getElementById('vid-volume'),
  chkVidLoop: document.getElementById('chk-vid-loop'),

  // Webコントロール
  btnWebBack: document.getElementById('btn-web-back'),
  btnWebForward: document.getElementById('btn-web-forward'),
  btnWebReload: document.getElementById('btn-web-reload'),
  webUrlInput: document.getElementById('web-url-input'),
  btnWebGo: document.getElementById('btn-web-go'),
  presenterWebview: document.getElementById('presenter-webview'),
  webLaserCatcher: document.getElementById('web-laser-catcher'),

  // 右ペイン（発表者専用資料）
  presenterDocName: document.getElementById('presenter-doc-name'),
  chkSyncNotes: document.getElementById('chk-sync-notes'),
  btnOpenPresenterPdf: document.getElementById('btn-open-presenter-pdf'),
  btnEmptyOpenPresenter: document.getElementById('btn-empty-open-presenter'),
  btnPresPrev: document.getElementById('btn-pres-prev'),
  btnPresNext: document.getElementById('btn-pres-next'),
  presPageInfo: document.getElementById('pres-page-info'),
  btnPresFitPage: document.getElementById('btn-pres-fit-page'),
  btnPresZoomOut: document.getElementById('btn-pres-zoom-out'),
  btnPresZoomIn: document.getElementById('btn-pres-zoom-in'),
  presZoomInfo: document.getElementById('pres-zoom-info'),
  presenterNotesStage: document.getElementById('presenter-notes-stage'),
  presenterPdfScroll: document.getElementById('presenter-pdf-scroll'),
  presenterEmpty: document.getElementById('presenter-empty'),

  // 下部ドック
  mediaList: document.getElementById('media-list'),
  cardDoc: document.getElementById('card-doc'),
  cardDocSub: document.getElementById('card-doc-sub'),
  btnAddPdf: document.getElementById('btn-add-pdf'),
  btnAddVideo: document.getElementById('btn-add-video'),
  btnAddWeb: document.getElementById('btn-add-web'),
  btnAddWindow: document.getElementById('btn-add-window'),

  // Web追加モーダル
  modalAddWeb: document.getElementById('modal-add-web'),
  inputWebTitle: document.getElementById('input-web-title'),
  inputWebUrl: document.getElementById('input-web-url'),
  btnModalCancel: document.getElementById('btn-modal-cancel'),
  btnModalConfirm: document.getElementById('btn-modal-confirm'),

  // アプリウィンドウ選択モーダル
  modalAddWindow: document.getElementById('modal-add-window'),
  windowSourceGrid: document.getElementById('window-source-grid'),
  btnRefreshWindows: document.getElementById('btn-refresh-windows'),
  btnOpenScreenSettings: document.getElementById('btn-open-screen-settings'),
  btnWindowModalCancel: document.getElementById('btn-window-modal-cancel')
};

// ================= PDFビューア & レーザー初期化 =================
let scrollSyncRaf = null;
let pendingScrollState = null;

const audienceViewer = new PdfDocumentViewer(el.audiencePdfScroll, {
  padding: 32,
  onPageChange: (cur, total) => {
    el.audPageInfo.textContent = `${cur} / ${total}`;
  },
  onScrollSync: (syncState) => {
    pendingScrollState = syncState;
    if (!scrollSyncRaf) {
      scrollSyncRaf = requestAnimationFrame(() => {
        scrollSyncRaf = null;
        if (pendingScrollState) {
          window.electronAPI.sendToAudience({
            type: 'doc:scroll',
            state: pendingScrollState
          });
          // 発表者メモ連動スクロールがONなら右ペインも追従
          if (state.syncNotesScroll && presenterViewer.pageCount > 0) {
            const maxScroll = Math.max(
              0,
              el.presenterPdfScroll.scrollHeight - el.presenterPdfScroll.clientHeight
            );
            el.presenterPdfScroll.scrollTop = pendingScrollState.globalRatio * maxScroll;
          }
        }
      });
    }
  }
});

const presenterViewer = new PdfDocumentViewer(el.presenterPdfScroll, {
  padding: 32,
  onPageChange: (cur, total) => {
    el.presPageInfo.textContent = `${cur} / ${total}`;
  }
});

const laserOverlay = new LaserOverlay(el.laserCanvas);

// ================= PDF読み込み関数 =================
function saveCurrentPdfViewState() {
  if (state.audienceDocPath && audienceViewer.pageCount > 0) {
    pdfViewMemory.set(state.audienceDocPath, {
      scrollState: audienceViewer.getScrollSyncState(),
      zoom: audienceViewer.zoom,
      fitMode: audienceViewer.fitMode
    });
  }
}

async function showAudiencePdf(filePath, fileName, { mediaId = 'doc', isMain = false } = {}) {
  try {
    saveCurrentPdfViewState();

    const remembered = pdfViewMemory.get(filePath);
    const targetZoom = remembered?.zoom ?? audienceViewer.zoom ?? 1.0;
    const targetFitMode = remembered?.fitMode ?? audienceViewer.fitMode ?? 'width';

    if (state.audienceDocPath !== filePath) {
      audienceViewer.fitMode = targetFitMode;
      audienceViewer.zoom = targetZoom;
      await audienceViewer.loadFromFilePath(filePath, fileName);
      state.audienceDocPath = filePath;
      state.audienceDocName = audienceViewer.fileName;
    }

    if (isMain) {
      state.mainDocPath = filePath;
      state.mainDocName = state.audienceDocName;
      el.cardDocSub.textContent = state.mainDocName;
    }

    el.audienceDocName.textContent = state.audienceDocName;
    el.audienceEmpty.classList.add('hidden');
    el.audZoomInfo.textContent = `${Math.round(audienceViewer.zoom * 100)}%`;
    el.btnAudFitPage.classList.toggle('active', audienceViewer.fitMode === 'page');

    if (remembered?.scrollState) {
      audienceViewer.applyScrollSyncState(remembered.scrollState);
    }

    // 動画・ウィンドウ共有を停止してドキュメントモードへ
    stopActiveWindowStream();
    if (!el.presenterVideo.paused) {
      el.presenterVideo.pause();
      syncVideoState('pause');
    }

    state.activeMode = 'doc';
    state.activeMediaId = mediaId;
    updateStageLayers();

    window.electronAPI.sendToAudience({
      type: 'doc:load',
      filePath,
      fileName: state.audienceDocName,
      zoom: audienceViewer.zoom,
      fitMode: audienceViewer.fitMode,
      scrollState: audienceViewer.getScrollSyncState()
    });
    window.electronAPI.sendToAudience({ type: 'mode:set', mode: 'doc' });
  } catch (err) {
    console.error('Failed to load audience PDF:', err);
    alert(`聴衆用PDFの読み込みに失敗しました:\n${err.message}`);
  }
}

async function loadAudiencePdf(filePath, fileName) {
  await showAudiencePdf(filePath, fileName, { mediaId: 'doc', isMain: true });
}

async function loadPresenterPdf(filePath, fileName) {
  try {
    await presenterViewer.loadFromFilePath(filePath, fileName);
    state.presenterDocPath = filePath;
    state.presenterDocName = presenterViewer.fileName;
    el.presenterDocName.textContent = state.presenterDocName;
    el.presenterEmpty.classList.add('hidden');
    el.presZoomInfo.textContent = `${Math.round(presenterViewer.zoom * 100)}%`;
  } catch (err) {
    console.error('Failed to load presenter PDF:', err);
    alert(`発表者用PDFの読み込みに失敗しました:\n${err.message}`);
  }
}

// ================= モード切替（資料 / 動画 / Web / アプリ画面） =================
function stopActiveWindowStream() {
  if (activeWindowStream) {
    activeWindowStream.getTracks().forEach((t) => t.stop());
    activeWindowStream = null;
  }
  el.presenterWindowVideo.srcObject = null;
}

function updateStageLayers() {
  el.stageDoc.classList.toggle('active', state.activeMode === 'doc');
  el.stageVideo.classList.toggle('active', state.activeMode === 'video');
  el.stageWeb.classList.toggle('active', state.activeMode === 'web');
  el.stageWindow.classList.toggle('active', state.activeMode === 'window');

  el.audiencePdfControls.classList.toggle('hidden', state.activeMode !== 'doc');

  el.modeBadge.className = `mode-badge ${state.activeMode}`;
  if (state.activeMode === 'doc') {
    el.modeBadge.textContent = '聴衆画面：資料';
    el.audienceDocName.textContent = state.audienceDocName || '未選択';
  } else if (state.activeMode === 'video') {
    el.modeBadge.textContent = '聴衆画面：動画';
    const item = state.mediaItems.find((m) => m.id === state.activeMediaId);
    el.audienceDocName.textContent = item ? item.title : '';
  } else if (state.activeMode === 'web') {
    el.modeBadge.textContent = '聴衆画面：Webサイト';
    const item = state.mediaItems.find((m) => m.id === state.activeMediaId);
    el.audienceDocName.textContent = item ? item.title : state.currentWebUrl;
  } else if (state.activeMode === 'window') {
    el.modeBadge.textContent = '聴衆画面：アプリ画面';
    el.audienceDocName.textContent = state.currentWindowTitle || '';
  }

  // Web上でレーザーONの時だけ透明キャプチャ層を有効化
  updateLaserCatcher();

  // ドックのアクティブ表示更新
  document.querySelectorAll('.media-card').forEach((card) => {
    card.classList.toggle(
      'active',
      card.dataset.id === state.activeMediaId ||
        (state.activeMediaId === 'doc' && card.id === 'card-doc')
    );
  });
}

async function switchToDocMode() {
  if (state.mainDocPath) {
    await showAudiencePdf(state.mainDocPath, state.mainDocName, { mediaId: 'doc', isMain: true });
    return;
  }
  stopActiveWindowStream();
  if (!el.presenterVideo.paused) {
    el.presenterVideo.pause();
    syncVideoState('pause');
  }
  state.activeMode = 'doc';
  state.activeMediaId = 'doc';
  updateStageLayers();
  window.electronAPI.sendToAudience({ type: 'mode:set', mode: 'doc' });
}

async function switchToPdfItem(item) {
  await showAudiencePdf(item.path, item.title, { mediaId: item.id, isMain: false });
}

function switchToVideoItem(item) {
  saveCurrentPdfViewState();
  stopActiveWindowStream();
  state.activeMode = 'video';
  state.activeMediaId = item.id;
  updateStageLayers();

  if (state.currentVideoUrl !== item.url) {
    state.currentVideoUrl = item.url;
    el.presenterVideo.src = item.url;
    el.presenterVideo.load();
  }

  // 聴衆画面が開いている間は二重音声を防ぐため発表者側をミュート
  el.presenterVideo.muted = state.audienceOpen ? true : el.vidVolume.value === '0';

  window.electronAPI.sendToAudience({
    type: 'mode:set',
    mode: 'video',
    videoUrl: item.url,
    volume: Number(el.vidVolume.value),
    muted: isAudienceMuted,
    loop: el.chkVidLoop.checked
  });
}

function switchToWebItem(item) {
  saveCurrentPdfViewState();
  stopActiveWindowStream();
  if (!el.presenterVideo.paused) {
    el.presenterVideo.pause();
    syncVideoState('pause');
  }
  state.activeMode = 'web';
  state.activeMediaId = item.id;
  updateStageLayers();

  navigateWeb(item.url);
}

async function startPresenterWindowCapture(sourceId, title) {
  stopActiveWindowStream();
  el.windowCaptureTitle.textContent = title || '';
  el.windowCaptureError.classList.add('hidden');

  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: {
        mandatory: {
          chromeMediaSource: 'desktop',
          chromeMediaSourceId: sourceId,
          maxFrameRate: 30
        }
      }
    });
    activeWindowStream = stream;
    el.presenterWindowVideo.srcObject = stream;
    await el.presenterWindowVideo.play().catch(() => {});
  } catch (err) {
    console.error('Window capture failed:', err);
    el.windowCaptureErrorMsg.textContent =
      '対象ウィンドウが閉じられたか、macOSの「画面収録」権限が必要です。';
    el.windowCaptureError.classList.remove('hidden');
  }
}

async function switchToWindowItem(item) {
  saveCurrentPdfViewState();
  if (!el.presenterVideo.paused) {
    el.presenterVideo.pause();
    syncVideoState('pause');
  }
  state.activeMode = 'window';
  state.activeMediaId = item.id;
  state.currentWindowSourceId = item.sourceId;
  state.currentWindowTitle = item.title;
  updateStageLayers();

  await startPresenterWindowCapture(item.sourceId, item.title);

  window.electronAPI.sendToAudience({
    type: 'mode:set',
    mode: 'window',
    sourceId: item.sourceId,
    title: item.title
  });
}

el.btnWindowReconnect.addEventListener('click', () => {
  if (state.currentWindowSourceId) {
    startPresenterWindowCapture(state.currentWindowSourceId, state.currentWindowTitle);
    window.electronAPI.sendToAudience({
      type: 'mode:set',
      mode: 'window',
      sourceId: state.currentWindowSourceId,
      title: state.currentWindowTitle
    });
  }
});
el.btnWindowRetry.addEventListener('click', () => el.btnWindowReconnect.click());
el.btnOpenScreenSettingsInline.addEventListener('click', () => {
  window.electronAPI.openScreenCaptureSettings();
});

// ================= 動画同期コントロール =================
let isAudienceMuted = false;
let isSeeking = false;

function formatTime(sec) {
  if (!Number.isFinite(sec) || sec < 0) return '00:00';
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function syncVideoState(action) {
  window.electronAPI.sendToAudience({
    type: 'video:control',
    action,
    currentTime: el.presenterVideo.currentTime || 0,
    paused: el.presenterVideo.paused,
    volume: Number(el.vidVolume.value),
    muted: isAudienceMuted,
    loop: el.chkVidLoop.checked
  });
}

el.btnVidPlay.addEventListener('click', () => {
  if (el.presenterVideo.paused) {
    el.presenterVideo.play().catch(() => {});
    syncVideoState('play');
  } else {
    el.presenterVideo.pause();
    syncVideoState('pause');
  }
});

el.presenterVideo.addEventListener('play', () => {
  el.btnVidPlay.textContent = '⏸ 一時停止';
});

el.presenterVideo.addEventListener('pause', () => {
  el.btnVidPlay.textContent = '▶ 再生';
});

el.presenterVideo.addEventListener('timeupdate', () => {
  const cur = el.presenterVideo.currentTime || 0;
  const dur = el.presenterVideo.duration || 0;
  el.vidTime.textContent = `${formatTime(cur)} / ${formatTime(dur)}`;
  if (!isSeeking && dur > 0) {
    el.vidSeek.value = String(Math.floor((cur / dur) * 1000));
  }
});

el.vidSeek.addEventListener('input', () => {
  isSeeking = true;
  const dur = el.presenterVideo.duration || 0;
  if (dur > 0) {
    const t = (Number(el.vidSeek.value) / 1000) * dur;
    el.presenterVideo.currentTime = t;
    syncVideoState('seek');
  }
});

el.vidSeek.addEventListener('change', () => {
  isSeeking = false;
  syncVideoState('seek');
});

el.vidVolume.addEventListener('input', () => {
  const v = Number(el.vidVolume.value);
  isAudienceMuted = v === 0;
  el.btnVidMute.textContent = isAudienceMuted ? '🔇' : '🔊';
  if (!state.audienceOpen) {
    el.presenterVideo.volume = v;
    el.presenterVideo.muted = isAudienceMuted;
  }
  syncVideoState('volume');
});

el.btnVidMute.addEventListener('click', () => {
  isAudienceMuted = !isAudienceMuted;
  el.btnVidMute.textContent = isAudienceMuted ? '🔇' : '🔊';
  if (!state.audienceOpen) {
    el.presenterVideo.muted = isAudienceMuted;
  }
  syncVideoState('volume');
});

el.chkVidLoop.addEventListener('change', () => {
  el.presenterVideo.loop = el.chkVidLoop.checked;
  syncVideoState('loop');
});

// ================= Webサイト同期コントロール =================
function normalizeUrl(raw) {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (/^https?:\/\//i.test(trimmed) || /^file:\/\//i.test(trimmed)) {
    return trimmed;
  }
  return `https://${trimmed}`;
}

function navigateWeb(url) {
  const normalized = normalizeUrl(url);
  if (!normalized) return;
  state.currentWebUrl = normalized;
  el.webUrlInput.value = normalized;
  if (el.presenterWebview.getAttribute('src') !== normalized) {
    el.presenterWebview.setAttribute('src', normalized);
  }
  window.electronAPI.sendToAudience({
    type: 'mode:set',
    mode: 'web',
    webUrl: normalized
  });
}

el.btnWebGo.addEventListener('click', () => navigateWeb(el.webUrlInput.value));
el.webUrlInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') navigateWeb(el.webUrlInput.value);
});
el.btnWebBack.addEventListener('click', () => {
  if (el.presenterWebview.canGoBack()) el.presenterWebview.goBack();
});
el.btnWebForward.addEventListener('click', () => {
  if (el.presenterWebview.canGoForward()) el.presenterWebview.goForward();
});
el.btnWebReload.addEventListener('click', () => {
  el.presenterWebview.reload();
  window.electronAPI.sendToAudience({ type: 'web:reload' });
});

// 発表者側Webviewの遷移を聴衆側へ自動同期
function syncWebUrlFromView(url) {
  if (!url || url === 'about:blank') return;
  state.currentWebUrl = url;
  el.webUrlInput.value = url;
  if (state.activeMode === 'web') {
    window.electronAPI.sendToAudience({ type: 'web:navigate', url });
  }
}

el.presenterWebview.addEventListener('did-navigate', (e) => syncWebUrlFromView(e.url));
el.presenterWebview.addEventListener('did-navigate-in-page', (e) => syncWebUrlFromView(e.url));

// 発表者側Webviewのスクロール監視を注入し、聴衆側Webviewとスクロール同期
el.presenterWebview.addEventListener('dom-ready', () => {
  el.presenterWebview.executeJavaScript(`
    (function() {
      if (window.__docPresenterScrollHooked) return;
      window.__docPresenterScrollHooked = true;
      let timer = null;
      const emit = () => {
        const doc = document.documentElement;
        const body = document.body;
        const maxY = Math.max(1, (doc.scrollHeight || body.scrollHeight) - window.innerHeight);
        const maxX = Math.max(1, (doc.scrollWidth || body.scrollWidth) - window.innerWidth);
        const ry = Math.max(0, Math.min(1, window.scrollY / maxY));
        const rx = Math.max(0, Math.min(1, window.scrollX / maxX));
        console.log('__DP_SCROLL__:' + rx.toFixed(5) + ',' + ry.toFixed(5));
      };
      window.addEventListener('scroll', () => {
        if (timer) return;
        timer = requestAnimationFrame(() => {
          timer = null;
          emit();
        });
      }, { passive: true });
    })();
  `).catch(() => {});
});

el.presenterWebview.addEventListener('console-message', (e) => {
  if (typeof e.message === 'string' && e.message.startsWith('__DP_SCROLL__:')) {
    const [rxStr, ryStr] = e.message.slice('__DP_SCROLL__:'.length).split(',');
    const rx = parseFloat(rxStr);
    const ry = parseFloat(ryStr);
    if (Number.isFinite(rx) && Number.isFinite(ry) && state.activeMode === 'web') {
      window.electronAPI.sendToAudience({ type: 'web:scroll', rx, ry });
    }
  }
});

// ================= メディアキュー管理 =================
function renderMediaQueue() {
  // card-doc 以外を再描画
  el.mediaList.querySelectorAll('.media-card:not(#card-doc)').forEach((n) => n.remove());

  for (const item of state.mediaItems) {
    const btn = document.createElement('button');
    btn.className = 'media-card';
    btn.dataset.id = item.id;
    btn.dataset.type = item.type;
    if (state.activeMediaId === item.id) btn.classList.add('active');

    const iconMap = {
      pdf: '📑',
      video: '🎬',
      web: '🌐',
      window: '🖥️'
    };
    const subMap = {
      pdf: '追加PDF資料',
      video: '動画ファイル',
      web: (item.url || '').replace(/^https?:\/\//, ''),
      window: item.isScreen ? 'ディスプレイ画面' : 'アプリウィンドウ'
    };
    const icon = iconMap[item.type] || '📄';
    const sub = subMap[item.type] || '';

    btn.innerHTML = `
      <span class="card-icon">${icon}</span>
      <span class="card-text">
        <span class="card-title"></span>
        <span class="card-sub"></span>
      </span>
      <span class="card-remove" title="キューから削除">✕</span>
    `;
    btn.querySelector('.card-title').textContent = item.title;
    btn.querySelector('.card-sub').textContent = sub;

    btn.addEventListener('click', (e) => {
      if (e.target.closest('.card-remove')) {
        e.stopPropagation();
        state.mediaItems = state.mediaItems.filter((m) => m.id !== item.id);
        if (state.activeMediaId === item.id) {
          switchToDocMode();
        }
        renderMediaQueue();
        return;
      }
      if (item.type === 'pdf') {
        switchToPdfItem(item);
      } else if (item.type === 'video') {
        switchToVideoItem(item);
      } else if (item.type === 'web') {
        switchToWebItem(item);
      } else if (item.type === 'window') {
        switchToWindowItem(item);
      }
    });

    el.mediaList.appendChild(btn);
  }
}

el.cardDoc.addEventListener('click', () => switchToDocMode());

// PDFをキューに追加
el.btnAddPdf.addEventListener('click', async () => {
  const files = await window.electronAPI.openPdfDialog('キューに追加するPDFを選択', true);
  if (!files || !files.length) return;
  let lastItem = null;
  for (const f of files) {
    const item = {
      id: `pdf-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      type: 'pdf',
      title: f.name,
      path: f.path
    };
    state.mediaItems.push(item);
    lastItem = item;
  }
  renderMediaQueue();
  if (lastItem) await switchToPdfItem(lastItem);
});

el.btnAddVideo.addEventListener('click', async () => {
  const files = await window.electronAPI.openVideoDialog();
  if (!files || !files.length) return;
  let lastItem = null;
  for (const f of files) {
    const item = {
      id: `vid-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      type: 'video',
      title: f.name,
      url: f.url,
      path: f.path
    };
    state.mediaItems.push(item);
    lastItem = item;
  }
  renderMediaQueue();
  if (lastItem) switchToVideoItem(lastItem);
});

// Web追加モーダル
function openWebModal() {
  el.inputWebTitle.value = '';
  el.inputWebUrl.value = '';
  el.modalAddWeb.classList.remove('hidden');
  setTimeout(() => el.inputWebUrl.focus(), 30);
}

function closeWebModal() {
  el.modalAddWeb.classList.add('hidden');
}

function confirmAddWeb() {
  const url = normalizeUrl(el.inputWebUrl.value);
  if (!url) return;
  let title = el.inputWebTitle.value.trim();
  if (!title) {
    try {
      title = new URL(url).hostname;
    } catch {
      title = url;
    }
  }
  const item = {
    id: `web-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    type: 'web',
    title,
    url
  };
  state.mediaItems.push(item);
  closeWebModal();
  renderMediaQueue();
  switchToWebItem(item);
}

el.btnAddWeb.addEventListener('click', openWebModal);
el.btnModalCancel.addEventListener('click', closeWebModal);
el.btnModalConfirm.addEventListener('click', confirmAddWeb);
el.inputWebUrl.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') confirmAddWeb();
  if (e.key === 'Escape') closeWebModal();
});
el.modalAddWeb.addEventListener('click', (e) => {
  if (e.target === el.modalAddWeb) closeWebModal();
});

// ================= 別アプリウィンドウ選択モーダル =================
async function loadWindowSourcesIntoModal() {
  el.windowSourceGrid.innerHTML = '<div class="source-empty-msg">ウィンドウ一覧を取得中...</div>';
  const res = await window.electronAPI.getCaptureSources();

  if (!res || res.error) {
    el.windowSourceGrid.innerHTML = `
      <div class="source-empty-msg">
        ウィンドウ一覧を取得できませんでした。<br />
        macOSの「システム設定 → プライバシーとセキュリティ → 画面収録」で許可が必要な場合があります。<br />
        右上の「権限設定」ボタンから設定を開けます。
      </div>
    `;
    return;
  }

  if (!res.length) {
    el.windowSourceGrid.innerHTML =
      '<div class="source-empty-msg">共有可能なウィンドウが見つかりませんでした。対象のアプリを開いた状態で「一覧を更新」を押してください。</div>';
    return;
  }

  el.windowSourceGrid.innerHTML = '';
  for (const src of res) {
    const card = document.createElement('button');
    card.className = 'source-card';
    card.innerHTML = `
      <div class="source-thumb-wrap">
        ${src.thumbnail ? `<img class="source-thumb" src="${src.thumbnail}" alt="" />` : ''}
      </div>
      <div class="source-meta">
        ${src.appIcon ? `<img class="source-icon" src="${src.appIcon}" alt="" />` : `<span>${src.isScreen ? '🖥️' : '🪟'}</span>`}
        <span class="source-name"></span>
      </div>
    `;
    card.querySelector('.source-name').textContent = src.name;
    card.addEventListener('click', async () => {
      const item = {
        id: `win-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        type: 'window',
        title: src.name,
        sourceId: src.id,
        isScreen: src.isScreen
      };
      state.mediaItems.push(item);
      closeWindowModal();
      renderMediaQueue();
      await switchToWindowItem(item);
    });
    el.windowSourceGrid.appendChild(card);
  }
}

function openWindowModal() {
  el.modalAddWindow.classList.remove('hidden');
  loadWindowSourcesIntoModal();
}

function closeWindowModal() {
  el.modalAddWindow.classList.add('hidden');
}

el.btnAddWindow.addEventListener('click', openWindowModal);
el.btnRefreshWindows.addEventListener('click', loadWindowSourcesIntoModal);
el.btnOpenScreenSettings.addEventListener('click', () => {
  window.electronAPI.openScreenCaptureSettings();
});
el.btnWindowModalCancel.addEventListener('click', closeWindowModal);
el.modalAddWindow.addEventListener('click', (e) => {
  if (e.target === el.modalAddWindow) closeWindowModal();
});

// ================= レーザーポインター制御 =================
function updateLaserCatcher() {
  const needCatcher = state.laser.enabled && state.activeMode === 'web';
  el.webLaserCatcher.classList.toggle('active', needCatcher);
  el.audienceStage.classList.toggle('laser-cursor', state.laser.enabled);
}

function setLaserEnabled(enabled) {
  state.laser.enabled = enabled;
  el.btnLaserToggle.classList.toggle('active', enabled);
  updateLaserCatcher();
  if (!enabled) {
    state.laser.isPointerDown = false;
    laserOverlay.clearAll();
    window.electronAPI.sendToAudience({ type: 'laser:hide', clearTrails: true });
  }
}

el.btnLaserToggle.addEventListener('click', () => setLaserEnabled(!state.laser.enabled));

function setLaserMode(mode) {
  state.laser.mode = mode;
  el.btnLaserDot.classList.toggle('active', mode === 'dot');
  el.btnLaserTrail.classList.toggle('active', mode === 'trail');
  laserOverlay.setStyle({ mode });
}

el.btnLaserDot.addEventListener('click', () => setLaserMode('dot'));
el.btnLaserTrail.addEventListener('click', () => setLaserMode('trail'));

el.swatches.forEach((btn) => {
  btn.addEventListener('click', () => {
    el.swatches.forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    state.laser.color = btn.dataset.color;
    laserOverlay.setStyle({ color: state.laser.color });
  });
});

el.sizeBtns.forEach((btn) => {
  btn.addEventListener('click', () => {
    el.sizeBtns.forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    state.laser.size = btn.dataset.size;
    laserOverlay.setStyle({ size: state.laser.size });
  });
});

function handleStagePointerMove(e) {
  if (!state.laser.enabled) return;

  // 動画コントロールバー・Webツールバー・ウィンドウツールバー上ではレーザーを非表示
  if (e.target.closest('.video-controls-bar, .web-toolbar, .window-toolbar, .blackout-banner')) {
    laserOverlay.hidePointer();
    window.electronAPI.sendToAudience({ type: 'laser:hide' });
    return;
  }

  const stageRect = el.audienceStage.getBoundingClientRect();
  const localX = e.clientX - stageRect.left;
  const localY = e.clientY - stageRect.top;
  const isDrawing = state.laser.mode === 'trail' ? true : state.laser.isPointerDown;

  laserOverlay.updatePoint(localX, localY, {
    isDrawing,
    color: state.laser.color,
    size: state.laser.size,
    mode: state.laser.mode
  });

  // 聴衆画面へ送る精密座標を計算
  let coord = null;
  if (state.activeMode === 'doc' && audienceViewer.pageCount > 0) {
    coord = audienceViewer.clientPointToPdfCoord(e.clientX, e.clientY);
  }
  if (!coord) {
    // 動画・Web・アプリ画面・またはPDF余白の場合は対象コンテンツ領域の正規化座標
    let refEl = el.audienceStage;
    if (state.activeMode === 'video') refEl = el.presenterVideo;
    else if (state.activeMode === 'web') refEl = el.presenterWebview;
    else if (state.activeMode === 'window') refEl = el.presenterWindowVideo;
    const refRect = refEl.getBoundingClientRect();
    coord = {
      kind: 'viewport',
      normX: (e.clientX - refRect.left) / Math.max(1, refRect.width),
      normY: (e.clientY - refRect.top) / Math.max(1, refRect.height)
    };
  }

  window.electronAPI.sendToAudience({
    type: 'laser:move',
    coord,
    isDrawing,
    color: state.laser.color,
    size: state.laser.size,
    mode: state.laser.mode
  });
}

el.audienceStage.addEventListener('mousemove', handleStagePointerMove);
el.audienceStage.addEventListener('mousedown', (e) => {
  if (!state.laser.enabled) return;
  if (e.target.closest('.video-controls-bar, .web-toolbar, .blackout-banner')) return;
  state.laser.isPointerDown = true;
  handleStagePointerMove(e);
});
window.addEventListener('mouseup', () => {
  if (state.laser.isPointerDown) {
    state.laser.isPointerDown = false;
    laserOverlay.endStroke();
    window.electronAPI.sendToAudience({ type: 'laser:stroke-end' });
  }
});
el.audienceStage.addEventListener('mouseleave', () => {
  if (!state.laser.enabled) return;
  state.laser.isPointerDown = false;
  laserOverlay.hidePointer();
  window.electronAPI.sendToAudience({ type: 'laser:hide' });
});

// ================= ブラックアウト（暗転） =================
function setBlackout(on) {
  state.blackout = on;
  el.btnBlackout.classList.toggle('active-warn', on);
  el.blackoutBanner.classList.toggle('hidden', !on);
  window.electronAPI.sendToAudience({ type: 'blackout:set', active: on });
}

el.btnBlackout.addEventListener('click', () => setBlackout(!state.blackout));
el.btnBlackoutOff.addEventListener('click', () => setBlackout(false));

// ================= 聴衆ウィンドウ & ディスプレイ管理 =================
function renderAudienceStatus(status) {
  state.audienceOpen = status.isOpen;
  state.audienceFullscreen = status.isFullscreen;

  // 動画の二重音声防止を更新
  if (state.activeMode === 'video') {
    el.presenterVideo.muted = state.audienceOpen ? true : isAudienceMuted;
  }

  // ディスプレイ一覧更新
  const prevVal = el.selectDisplay.value;
  el.selectDisplay.innerHTML = '';
  const displays = status.displays || [];
  let defaultExternal = displays.find((d) => !d.isPrimary);

  displays.forEach((d) => {
    const opt = document.createElement('option');
    opt.value = String(d.id);
    const tag = d.isPrimary ? 'メイン' : '外部';
    const name = d.label ? `${d.label} ` : '';
    opt.textContent = `${tag}: ${name}(${d.size.width}×${d.size.height})`;
    el.selectDisplay.appendChild(opt);
  });

  if (prevVal && displays.some((d) => String(d.id) === prevVal)) {
    el.selectDisplay.value = prevVal;
  } else if (defaultExternal) {
    el.selectDisplay.value = String(defaultExternal.id);
  } else if (displays[0]) {
    el.selectDisplay.value = String(displays[0].id);
  }

  state.selectedDisplayId = Number(el.selectDisplay.value) || null;

  el.btnAudienceFullscreen.classList.toggle('live', status.isOpen);
  el.btnAudienceLabel.textContent = status.isOpen
    ? (status.isFullscreen ? '聴衆出力中（閉じる）' : '聴衆画面を閉じる')
    : '全画面で出力';
}

el.selectDisplay.addEventListener('change', async () => {
  state.selectedDisplayId = Number(el.selectDisplay.value) || null;
  // 聴衆ウィンドウがすでに開いていれば、選択したディスプレイ（無線拡張含む）へ即座に移動
  if (state.audienceOpen && state.selectedDisplayId) {
    await window.electronAPI.openAudience({
      displayId: state.selectedDisplayId,
      fullscreen: state.audienceFullscreen
    });
  }
});

el.btnRefreshDisplays.addEventListener('click', async () => {
  const status = await window.electronAPI.getAudienceStatus();
  renderAudienceStatus(status);
});

el.btnDisplaySettings.addEventListener('click', () => {
  window.electronAPI.openDisplaySettings();
});

el.btnAudienceFullscreen.addEventListener('click', async () => {
  if (state.audienceOpen) {
    await window.electronAPI.closeAudience();
  } else {
    await window.electronAPI.openAudience({
      displayId: state.selectedDisplayId,
      fullscreen: true
    });
  }
});

el.btnAudienceWindow.addEventListener('click', async () => {
  await window.electronAPI.openAudience({
    displayId: state.selectedDisplayId,
    fullscreen: false
  });
});

// 聴衆ウィンドウが開いた時に全状態を同期
window.electronAPI.onRequestFullState(() => {
  window.electronAPI.sendToAudience({
    type: 'sync:full',
    audienceDocPath: state.audienceDocPath,
    audienceDocName: state.audienceDocName,
    audienceZoom: audienceViewer.zoom,
    audienceFitMode: audienceViewer.fitMode,
    scrollState: audienceViewer.getScrollSyncState(),
    mode: state.activeMode,
    videoUrl: state.currentVideoUrl,
    videoTime: el.presenterVideo.currentTime || 0,
    videoPaused: el.presenterVideo.paused,
    videoVolume: Number(el.vidVolume.value),
    videoMuted: isAudienceMuted,
    videoLoop: el.chkVidLoop.checked,
    webUrl: state.currentWebUrl,
    windowSourceId: state.currentWindowSourceId,
    windowTitle: state.currentWindowTitle,
    blackout: state.blackout
  });
});

window.electronAPI.onAudienceStatus((status) => renderAudienceStatus(status));

// ================= PDFボタン・ページ移動・ズーム =================
async function triggerOpenAudiencePdf() {
  const file = await window.electronAPI.openPdfDialog('聴衆に見せるPDF資料を選択');
  if (file) await loadAudiencePdf(file.path, file.name);
}

async function triggerOpenPresenterPdf() {
  const file = await window.electronAPI.openPdfDialog('発表者専用のPDF資料を選択');
  if (file) await loadPresenterPdf(file.path, file.name);
}

el.btnOpenAudiencePdf.addEventListener('click', triggerOpenAudiencePdf);
el.btnEmptyOpenAudience.addEventListener('click', triggerOpenAudiencePdf);
el.btnOpenPresenterPdf.addEventListener('click', triggerOpenPresenterPdf);
el.btnEmptyOpenPresenter.addEventListener('click', triggerOpenPresenterPdf);

function syncAudienceZoom() {
  el.audZoomInfo.textContent = `${Math.round(audienceViewer.zoom * 100)}%`;
  el.btnAudFitPage.classList.toggle('active', audienceViewer.fitMode === 'page');
  window.electronAPI.sendToAudience({
    type: 'doc:zoom',
    zoom: audienceViewer.zoom,
    fitMode: audienceViewer.fitMode
  });
}

el.btnAudPrev.addEventListener('click', () => audienceViewer.goToPage(audienceViewer.currentPage - 1));
el.btnAudNext.addEventListener('click', () => audienceViewer.goToPage(audienceViewer.currentPage + 1));
el.btnAudFitPage.addEventListener('click', () => {
  const next = audienceViewer.fitMode === 'page' ? 'width' : 'page';
  audienceViewer.setFitMode(next, true);
  syncAudienceZoom();
});
el.btnAudZoomOut.addEventListener('click', () => {
  audienceViewer.setZoom(audienceViewer.zoom - 0.1);
  syncAudienceZoom();
});
el.btnAudZoomIn.addEventListener('click', () => {
  audienceViewer.setZoom(audienceViewer.zoom + 0.1);
  syncAudienceZoom();
});
el.audZoomInfo.addEventListener('click', () => {
  audienceViewer.setZoom(1.0);
  syncAudienceZoom();
});

el.btnPresPrev.addEventListener('click', () => presenterViewer.goToPage(presenterViewer.currentPage - 1));
el.btnPresNext.addEventListener('click', () => presenterViewer.goToPage(presenterViewer.currentPage + 1));
el.btnPresFitPage.addEventListener('click', () => {
  const next = presenterViewer.fitMode === 'page' ? 'width' : 'page';
  presenterViewer.setFitMode(next, true);
  el.btnPresFitPage.classList.toggle('active', presenterViewer.fitMode === 'page');
  el.presZoomInfo.textContent = `${Math.round(presenterViewer.zoom * 100)}%`;
});
el.btnPresZoomOut.addEventListener('click', () => {
  presenterViewer.setZoom(presenterViewer.zoom - 0.1);
  el.presZoomInfo.textContent = `${Math.round(presenterViewer.zoom * 100)}%`;
});
el.btnPresZoomIn.addEventListener('click', () => {
  presenterViewer.setZoom(presenterViewer.zoom + 0.1);
  el.presZoomInfo.textContent = `${Math.round(presenterViewer.zoom * 100)}%`;
});
el.presZoomInfo.addEventListener('click', () => {
  presenterViewer.setZoom(1.0);
  el.presZoomInfo.textContent = `${Math.round(presenterViewer.zoom * 100)}%`;
});

el.chkSyncNotes.addEventListener('change', () => {
  state.syncNotesScroll = el.chkSyncNotes.checked;
});

// ================= ドラッグ＆ドロップ読み込み =================
function setupDropZone(container, onFilesDropped) {
  container.addEventListener('dragover', (e) => {
    e.preventDefault();
    container.classList.add('drag-over');
  });
  container.addEventListener('dragleave', (e) => {
    if (!container.contains(e.relatedTarget)) {
      container.classList.remove('drag-over');
    }
  });
  container.addEventListener('drop', async (e) => {
    e.preventDefault();
    container.classList.remove('drag-over');
    const files = Array.from(e.dataTransfer.files || []);
    if (files.length) await onFilesDropped(files);
  });
}

setupDropZone(el.audienceStage, async (files) => {
  for (const file of files) {
    const filePath = window.electronAPI.getPathForFile(file);
    if (!filePath) continue;
    const lower = file.name.toLowerCase();
    if (lower.endsWith('.pdf')) {
      await loadAudiencePdf(filePath, file.name);
      return;
    } else if (/\.(mp4|webm|mov|m4v|ogg|mkv)$/.test(lower)) {
      const url = await window.electronAPI.fileToUrl(filePath);
      const item = {
        id: `vid-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        type: 'video',
        title: file.name,
        url,
        path: filePath
      };
      state.mediaItems.push(item);
      renderMediaQueue();
      switchToVideoItem(item);
      return;
    }
  }
});

setupDropZone(el.presenterNotesStage, async (files) => {
  const pdf = files.find((f) => f.name.toLowerCase().endsWith('.pdf'));
  if (!pdf) return;
  const filePath = window.electronAPI.getPathForFile(pdf);
  if (filePath) await loadPresenterPdf(filePath, pdf.name);
});

// ================= スプリッター（左右ペイン幅リサイズ） =================
let isDraggingSplitter = false;
el.splitter.addEventListener('mousedown', () => {
  isDraggingSplitter = true;
  el.splitter.classList.add('dragging');
  document.body.style.cursor = 'col-resize';
});
window.addEventListener('mousemove', (e) => {
  if (!isDraggingSplitter) return;
  const totalWidth = document.body.clientWidth;
  const ratio = Math.max(0.28, Math.min(0.72, e.clientX / totalWidth));
  el.paneAudience.style.flex = `1 1 ${(ratio * 100).toFixed(2)}%`;
  el.panePresenter.style.flex = `1 1 ${((1 - ratio) * 100).toFixed(2)}%`;
});
window.addEventListener('mouseup', () => {
  if (!isDraggingSplitter) return;
  isDraggingSplitter = false;
  el.splitter.classList.remove('dragging');
  document.body.style.cursor = '';
});

// ================= プレゼンタイマー =================
let timerSeconds = 0;
let timerInterval = null;

function renderTimer() {
  const m = Math.floor(timerSeconds / 60);
  const s = timerSeconds % 60;
  el.timerDisplay.textContent = `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

el.btnTimerToggle.addEventListener('click', () => {
  if (timerInterval) {
    clearInterval(timerInterval);
    timerInterval = null;
    el.btnTimerToggle.textContent = '▶';
  } else {
    timerInterval = setInterval(() => {
      timerSeconds += 1;
      renderTimer();
    }, 1000);
    el.btnTimerToggle.textContent = '⏸';
  }
});

el.btnTimerReset.addEventListener('click', () => {
  if (timerInterval) {
    clearInterval(timerInterval);
    timerInterval = null;
    el.btnTimerToggle.textContent = '▶';
  }
  timerSeconds = 0;
  renderTimer();
});

// ================= キーボードショートカット =================
window.addEventListener('keydown', (e) => {
  const tag = document.activeElement?.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

  if (e.key === 'l' || e.key === 'L') {
    setLaserEnabled(!state.laser.enabled);
  } else if (e.key === 'b' || e.key === 'B') {
    setBlackout(!state.blackout);
  } else if (e.key === ' ' && state.activeMode === 'video') {
    e.preventDefault();
    el.btnVidPlay.click();
  }
});

// ================= 初期化 =================
async function init() {
  const status = await window.electronAPI.getAudienceStatus();
  renderAudienceStatus(status);

  const samples = await window.electronAPI.checkSamples();
  if (samples.exists) {
    el.btnLoadSamples.classList.remove('hidden');
    el.btnLoadSamples.addEventListener('click', async () => {
      await loadAudiencePdf(samples.audiencePath, 'audience-doc.pdf');
      await loadPresenterPdf(samples.presenterPath, 'presenter-notes.pdf');
    });
  }
}

init();
