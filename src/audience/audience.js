import { PdfDocumentViewer } from '../shared/pdf-viewer.js';
import { LaserOverlay } from '../shared/laser-overlay.js';

const el = {
  root: document.getElementById('audience-root'),
  layerDoc: document.getElementById('layer-doc'),
  layerVideo: document.getElementById('layer-video'),
  layerWeb: document.getElementById('layer-web'),
  layerWindow: document.getElementById('layer-window'),
  pdfScroll: document.getElementById('audience-pdf-scroll'),
  standby: document.getElementById('standby-screen'),
  video: document.getElementById('audience-video'),
  webview: document.getElementById('audience-webview'),
  windowVideo: document.getElementById('audience-window-video'),
  blackout: document.getElementById('blackout-screen'),
  laserCanvas: document.getElementById('audience-laser-canvas')
};

let currentMode = 'doc';
let loadedDocPath = null;
let loadedVideoUrl = null;
let activeWindowStream = null;
let webviewReady = false;
let pendingWebScroll = null;

const pdfViewer = new PdfDocumentViewer(el.pdfScroll, {
  padding: 40
});

const laserOverlay = new LaserOverlay(el.laserCanvas);

function stopWindowStream() {
  if (activeWindowStream) {
    activeWindowStream.getTracks().forEach((t) => t.stop());
    activeWindowStream = null;
  }
  el.windowVideo.srcObject = null;
}

async function startWindowCapture(sourceId) {
  stopWindowStream();
  if (!sourceId) return;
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
    el.windowVideo.srcObject = stream;
    await el.windowVideo.play().catch(() => {});
  } catch (err) {
    console.error('Audience window capture failed:', err);
  }
}

function setMode(mode) {
  currentMode = mode;
  el.layerDoc.classList.toggle('active', mode === 'doc');
  el.layerVideo.classList.toggle('active', mode === 'video');
  el.layerWeb.classList.toggle('active', mode === 'web');
  el.layerWindow.classList.toggle('active', mode === 'window');

  if (mode !== 'video' && !el.video.paused) {
    el.video.pause();
  }
  if (mode !== 'window') {
    stopWindowStream();
  }
}

async function loadDocument(filePath, fileName, zoom, fitMode, scrollState) {
  if (!filePath) return;
  if (loadedDocPath !== filePath) {
    loadedDocPath = filePath;
    if (fitMode) pdfViewer.fitMode = fitMode;
    if (zoom) pdfViewer.zoom = zoom;
    await pdfViewer.loadFromFilePath(filePath, fileName);
    el.standby.classList.add('hidden');
  } else {
    if (fitMode && pdfViewer.fitMode !== fitMode) {
      pdfViewer.setFitMode(fitMode, false);
    }
    if (zoom) pdfViewer.setZoom(zoom);
  }
  if (scrollState) {
    pdfViewer.applyScrollSyncState(scrollState);
  }
}

function loadVideo(videoUrl, { currentTime = 0, paused = true, volume = 1, muted = false, loop = false } = {}) {
  if (!videoUrl) return;
  if (loadedVideoUrl !== videoUrl) {
    loadedVideoUrl = videoUrl;
    el.video.src = videoUrl;
    el.video.load();
  }
  el.video.volume = volume;
  el.video.muted = muted;
  el.video.loop = loop;
  if (Number.isFinite(currentTime) && Math.abs((el.video.currentTime || 0) - currentTime) > 0.25) {
    el.video.currentTime = currentTime;
  }
  if (!paused) {
    el.video.play().catch(() => {});
  } else {
    el.video.pause();
  }
}

function loadWeb(url) {
  if (!url) return;
  if (el.webview.getAttribute('src') !== url) {
    webviewReady = false;
    el.webview.setAttribute('src', url);
  }
}

function applyWebScroll(rx, ry) {
  if (!webviewReady) {
    pendingWebScroll = { rx, ry };
    return;
  }
  el.webview.executeJavaScript(`
    (function() {
      const doc = document.documentElement;
      const body = document.body;
      const maxY = Math.max(0, (doc.scrollHeight || body.scrollHeight) - window.innerHeight);
      const maxX = Math.max(0, (doc.scrollWidth || body.scrollWidth) - window.innerWidth);
      window.scrollTo(maxX * ${Number(rx)}, maxY * ${Number(ry)});
    })();
  `).catch(() => {});
}

el.webview.addEventListener('dom-ready', () => {
  webviewReady = true;
  if (pendingWebScroll) {
    const { rx, ry } = pendingWebScroll;
    pendingWebScroll = null;
    applyWebScroll(rx, ry);
  }
});

// ================= レーザー座標の受信と変換 =================
function resolveLaserPoint(coord) {
  if (!coord) return null;
  const overlayRect = el.laserCanvas.getBoundingClientRect();

  if (coord.kind === 'pdf' && currentMode === 'doc' && pdfViewer.pageCount > 0) {
    const pt = pdfViewer.pdfCoordToOverlayPoint(
      coord.pageIndex,
      coord.relX,
      coord.relY,
      overlayRect
    );
    if (pt) return pt;
  }

  let refEl = el.root;
  if (currentMode === 'video') refEl = el.video;
  else if (currentMode === 'web') refEl = el.webview;
  else if (currentMode === 'window') refEl = el.windowVideo;
  const refRect = refEl.getBoundingClientRect();

  return {
    x: refRect.left + (coord.normX ?? 0) * refRect.width - overlayRect.left,
    y: refRect.top + (coord.normY ?? 0) * refRect.height - overlayRect.top
  };
}

// ================= 発表者からの同期メッセージ処理 =================
window.electronAPI.onFromPresenter(async (msg) => {
  if (!msg || !msg.type) return;

  switch (msg.type) {
    case 'sync:full': {
      el.blackout.classList.toggle('active', !!msg.blackout);
      if (msg.audienceDocPath) {
        await loadDocument(
          msg.audienceDocPath,
          msg.audienceDocName,
          msg.audienceZoom,
          msg.audienceFitMode,
          msg.scrollState
        );
      }
      setMode(msg.mode || 'doc');
      if (msg.mode === 'video' && msg.videoUrl) {
        loadVideo(msg.videoUrl, {
          currentTime: msg.videoTime,
          paused: msg.videoPaused,
          volume: msg.videoVolume,
          muted: msg.videoMuted,
          loop: msg.videoLoop
        });
      } else if (msg.mode === 'web' && msg.webUrl) {
        loadWeb(msg.webUrl);
      } else if (msg.mode === 'window' && msg.windowSourceId) {
        await startWindowCapture(msg.windowSourceId);
      }
      break;
    }

    case 'doc:load': {
      await loadDocument(
        msg.filePath,
        msg.fileName,
        msg.zoom,
        msg.fitMode,
        msg.scrollState || null
      );
      break;
    }

    case 'doc:scroll': {
      pdfViewer.applyScrollSyncState(msg.state);
      break;
    }

    case 'doc:zoom': {
      if (msg.fitMode && pdfViewer.fitMode !== msg.fitMode) {
        pdfViewer.setFitMode(msg.fitMode, false);
      }
      if (typeof msg.zoom === 'number') {
        pdfViewer.setZoom(msg.zoom);
      }
      break;
    }

    case 'mode:set': {
      setMode(msg.mode);
      if (msg.mode === 'video' && msg.videoUrl) {
        loadVideo(msg.videoUrl, {
          volume: msg.volume,
          muted: msg.muted,
          loop: msg.loop,
          paused: true
        });
      } else if (msg.mode === 'web' && msg.webUrl) {
        loadWeb(msg.webUrl);
      } else if (msg.mode === 'window' && msg.sourceId) {
        await startWindowCapture(msg.sourceId);
      }
      break;
    }

    case 'video:control': {
      if (typeof msg.volume === 'number') el.video.volume = msg.volume;
      if (typeof msg.muted === 'boolean') el.video.muted = msg.muted;
      if (typeof msg.loop === 'boolean') el.video.loop = msg.loop;

      if (msg.action === 'seek') {
        el.video.currentTime = msg.currentTime;
      } else if (msg.action === 'play') {
        if (Math.abs((el.video.currentTime || 0) - msg.currentTime) > 0.35) {
          el.video.currentTime = msg.currentTime;
        }
        el.video.play().catch(() => {});
      } else if (msg.action === 'pause') {
        el.video.pause();
        if (Math.abs((el.video.currentTime || 0) - msg.currentTime) > 0.35) {
          el.video.currentTime = msg.currentTime;
        }
      }
      break;
    }

    case 'web:navigate': {
      loadWeb(msg.url);
      break;
    }

    case 'web:reload': {
      if (webviewReady) el.webview.reload();
      break;
    }

    case 'web:scroll': {
      applyWebScroll(msg.rx, msg.ry);
      break;
    }

    case 'blackout:set': {
      el.blackout.classList.toggle('active', !!msg.active);
      break;
    }

    case 'laser:move': {
      const pt = resolveLaserPoint(msg.coord);
      if (pt) {
        laserOverlay.updatePoint(pt.x, pt.y, {
          isDrawing: msg.isDrawing,
          color: msg.color,
          size: msg.size,
          mode: msg.mode
        });
      }
      break;
    }

    case 'laser:stroke-end': {
      laserOverlay.endStroke();
      break;
    }

    case 'laser:hide': {
      if (msg.clearTrails) {
        laserOverlay.clearAll();
      } else {
        laserOverlay.hidePointer();
      }
      break;
    }
  }
});

// 聴衆画面をダブルクリックでフルスクリーン切替
el.root.addEventListener('dblclick', () => {
  window.electronAPI.toggleAudienceFullscreen();
});
