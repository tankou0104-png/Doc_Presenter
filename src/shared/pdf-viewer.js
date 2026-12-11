let pdfjsLibPromise = null;
let cachedPaths = null;

async function getPdfJs() {
  if (!pdfjsLibPromise) {
    pdfjsLibPromise = (async () => {
      cachedPaths = await window.electronAPI.getAppPaths();
      const lib = await import(cachedPaths.pdfModuleUrl);
      lib.GlobalWorkerOptions.workerSrc = cachedPaths.pdfWorkerUrl;
      return lib;
    })();
  }
  return pdfjsLibPromise;
}

export class PdfDocumentViewer {
  /**
   * @param {HTMLElement} scrollContainer - スクロール可能なコンテナ要素
   * @param {Object} options
   * @param {number} [options.padding=24] - 左右パディング合計の目安
   * @param {function} [options.onScrollSync] - スクロール時に同期データを通知するコールバック
   * @param {function} [options.onPageChange] - 現在ページが変わった時のコールバック (currentPage, totalPages)
   */
  constructor(scrollContainer, options = {}) {
    this.container = scrollContainer;
    this.padding = options.padding ?? 32;
    this.onScrollSync = options.onScrollSync || null;
    this.onPageChange = options.onPageChange || null;

    this.pagesWrapper = document.createElement('div');
    this.pagesWrapper.className = 'pdf-pages-wrapper';
    this.container.appendChild(this.pagesWrapper);

    this.pdfDoc = null;
    this.pageCount = 0;
    this.pageMeta = []; // { width, height, wrapper, canvas, renderedScale, renderTask }
    this.fitMode = 'width'; // 'width' (幅基準) | 'page' (1ページ全体収まる高さ基準)
    this.zoom = 1.0; // 0.2 ~ 3.0
    this.filePath = null;
    this.fileName = null;
    this.currentPage = 1;
    this._isApplyingSync = false;
    this._observer = null;
    this._resizeTimer = null;

    this._bindEvents();
  }

  _bindEvents() {
    this.container.addEventListener('scroll', () => {
      if (!this.pdfDoc) return;
      const syncState = this.getScrollSyncState();
      if (syncState) {
        const newPage = syncState.pageIndex + 1;
        if (newPage !== this.currentPage) {
          this.currentPage = newPage;
          if (this.onPageChange) this.onPageChange(this.currentPage, this.pageCount);
        }
        if (!this._isApplyingSync && this.onScrollSync) {
          this.onScrollSync(syncState);
        }
      }
    }, { passive: true });

    const ro = new ResizeObserver(() => {
      if (!this.pdfDoc) return;
      clearTimeout(this._resizeTimer);
      this._resizeTimer = setTimeout(() => {
        const prevState = this.getScrollSyncState();
        this._updatePageBoxSizes();
        this._renderVisiblePages();
        if (prevState) {
          this.applyScrollSyncState(prevState);
        }
      }, 80);
    });
    ro.observe(this.container);
    this._resizeObserver = ro;
  }

  async loadFromFilePath(filePath, fileName) {
    const buffer = await window.electronAPI.readFileBuffer(filePath);
    this.filePath = filePath;
    this.fileName = fileName || filePath.split(/[\\/]/).pop();
    await this.loadFromBuffer(buffer);
  }

  async loadFromBuffer(uint8Array) {
    const pdfjsLib = await getPdfJs();

    // 既存ドキュメントの破棄
    this.clear();

    const loadingTask = pdfjsLib.getDocument({
      data: uint8Array,
      cMapUrl: cachedPaths.cMapUrl,
      cMapPacked: true,
      standardFontDataUrl: cachedPaths.standardFontDataUrl
    });

    this.pdfDoc = await loadingTask.promise;
    this.pageCount = this.pdfDoc.numPages;
    this.currentPage = 1;

    // 各ページの基準サイズを取得してプレースホルダーを構築
    for (let i = 1; i <= this.pageCount; i++) {
      const page = await this.pdfDoc.getPage(i);
      const viewport = page.getViewport({ scale: 1.0 });
      const aspect = viewport.height / viewport.width;

      const pageBox = document.createElement('div');
      pageBox.className = 'pdf-page-box';
      pageBox.dataset.pageIndex = String(i - 1);

      const { width: displayW, height: displayH } = this._computePageDisplaySize(aspect);
      pageBox.style.width = `${displayW}px`;
      pageBox.style.height = `${displayH}px`;

      const canvas = document.createElement('canvas');
      canvas.className = 'pdf-page-canvas';
      pageBox.appendChild(canvas);

      const pageNumBadge = document.createElement('div');
      pageNumBadge.className = 'pdf-page-number';
      pageNumBadge.textContent = `${i}`;
      pageBox.appendChild(pageNumBadge);

      this.pagesWrapper.appendChild(pageBox);

      this.pageMeta.push({
        pageNumber: i,
        origWidth: viewport.width,
        origHeight: viewport.height,
        aspect,
        wrapper: pageBox,
        canvas,
        renderedWidth: 0,
        renderTask: null
      });
    }

    this.container.scrollTop = 0;
    this._setupObserver();
    this._renderVisiblePages();

    if (this.onPageChange) {
      this.onPageChange(1, this.pageCount);
    }
  }

  clear() {
    if (this._observer) {
      this._observer.disconnect();
      this._observer = null;
    }
    for (const meta of this.pageMeta) {
      if (meta.renderTask) {
        try { meta.renderTask.cancel(); } catch (_) {}
      }
    }
    if (this.pdfDoc) {
      try { this.pdfDoc.destroy(); } catch (_) {}
      this.pdfDoc = null;
    }
    this.pageMeta = [];
    this.pageCount = 0;
    this.pagesWrapper.innerHTML = '';
  }

  _getTargetPageWidth() {
    const avail = this.container.clientWidth - this.padding;
    return Math.max(160, avail);
  }

  _computePageDisplaySize(aspect) {
    const availW = this._getTargetPageWidth();
    let baseW = availW;

    if (this.fitMode === 'page') {
      const availH = Math.max(160, this.container.clientHeight - this.padding);
      const widthForHeight = availH / Math.max(0.05, aspect);
      baseW = Math.min(availW, widthForHeight);
    }

    const displayW = Math.max(80, Math.floor(baseW * this.zoom));
    const displayH = Math.max(80, Math.floor(displayW * aspect));
    return { width: displayW, height: displayH };
  }

  setFitMode(mode, resetZoom = true) {
    const next = mode === 'page' ? 'page' : 'width';
    const prevState = this.getScrollSyncState();
    this.fitMode = next;
    if (resetZoom) this.zoom = 1.0;
    this._updatePageBoxSizes();
    this._renderVisiblePages();
    if (prevState) {
      this.applyScrollSyncState(prevState);
    }
  }

  setZoom(zoom) {
    const clamped = Math.max(0.2, Math.min(3.0, Math.round(zoom * 100) / 100));
    if (Math.abs(clamped - this.zoom) < 0.001) return;
    const prevState = this.getScrollSyncState();
    this.zoom = clamped;
    this._updatePageBoxSizes();
    this._renderVisiblePages();
    if (prevState) {
      this.applyScrollSyncState(prevState);
    }
  }

  _updatePageBoxSizes() {
    for (const meta of this.pageMeta) {
      const { width: displayW, height: displayH } = this._computePageDisplaySize(meta.aspect);
      meta.wrapper.style.width = `${displayW}px`;
      meta.wrapper.style.height = `${displayH}px`;
    }
  }

  _setupObserver() {
    if (this._observer) this._observer.disconnect();
    this._observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            const idx = Number(entry.target.dataset.pageIndex);
            this._renderPage(idx);
          }
        }
      },
      {
        root: this.container,
        rootMargin: '800px 0px 800px 0px',
        threshold: 0.01
      }
    );
    for (const meta of this.pageMeta) {
      this._observer.observe(meta.wrapper);
    }
  }

  _renderVisiblePages() {
    const cRect = this.container.getBoundingClientRect();
    for (let i = 0; i < this.pageMeta.length; i++) {
      const rect = this.pageMeta[i].wrapper.getBoundingClientRect();
      if (rect.bottom >= cRect.top - 800 && rect.top <= cRect.bottom + 800) {
        this._renderPage(i);
      }
    }
  }

  async _renderPage(index) {
    const meta = this.pageMeta[index];
    if (!meta || !this.pdfDoc) return;

    const targetWidth = meta.wrapper.clientWidth;
    if (targetWidth <= 0) return;

    // すでに十分近い解像度で描画済みならスキップ
    if (Math.abs(meta.renderedWidth - targetWidth) < 2) return;

    if (meta.renderTask) {
      try { meta.renderTask.cancel(); } catch (_) {}
      meta.renderTask = null;
    }

    try {
      const page = await this.pdfDoc.getPage(meta.pageNumber);
      const dpr = Math.min(window.devicePixelRatio || 1, 2.25);
      const scale = (targetWidth / meta.origWidth) * dpr;
      const viewport = page.getViewport({ scale });

      const canvas = meta.canvas;
      const ctx = canvas.getContext('2d', { alpha: false });
      canvas.width = Math.floor(viewport.width);
      canvas.height = Math.floor(viewport.height);
      canvas.style.width = '100%';
      canvas.style.height = '100%';

      const renderTask = page.render({
        canvasContext: ctx,
        viewport
      });
      meta.renderTask = renderTask;
      await renderTask.promise;
      meta.renderedWidth = targetWidth;
      meta.renderTask = null;
    } catch (err) {
      if (err?.name !== 'RenderingCancelledException') {
        console.error('PDF page render error:', err);
      }
    }
  }

  goToPage(pageNumber) {
    const idx = Math.max(0, Math.min(this.pageCount - 1, pageNumber - 1));
    const meta = this.pageMeta[idx];
    if (!meta) return;
    this.container.scrollTop = Math.max(0, meta.wrapper.offsetTop - 12);
  }

  /**
   * 現在のスクロール位置を「ページ番号＋ページ内相対オフセット」で返す
   */
  getScrollSyncState() {
    if (!this.pageMeta.length) return null;
    const scrollTop = this.container.scrollTop;
    const maxScroll = Math.max(1, this.container.scrollHeight - this.container.clientHeight);
    const globalRatio = Math.max(0, Math.min(1, scrollTop / maxScroll));

    // スクロール上端が位置しているページを探す
    let activeIdx = 0;
    for (let i = 0; i < this.pageMeta.length; i++) {
      const box = this.pageMeta[i].wrapper;
      if (box.offsetTop + box.offsetHeight > scrollTop + 4) {
        activeIdx = i;
        break;
      }
      activeIdx = i;
    }

    const activeBox = this.pageMeta[activeIdx].wrapper;
    const offsetInPage = scrollTop - activeBox.offsetTop;
    const offsetRatio = offsetInPage / Math.max(1, activeBox.offsetHeight);

    return {
      pageIndex: activeIdx,
      offsetRatio,
      globalRatio
    };
  }

  /**
   * 発表者側からの同期状態を反映する
   */
  applyScrollSyncState(state) {
    if (!state || !this.pageMeta.length) return;
    const idx = Math.max(0, Math.min(this.pageMeta.length - 1, state.pageIndex ?? 0));
    const box = this.pageMeta[idx].wrapper;
    if (!box) return;

    this._isApplyingSync = true;
    const maxScroll = Math.max(0, this.container.scrollHeight - this.container.clientHeight);
    let targetScrollTop = box.offsetTop + (state.offsetRatio ?? 0) * box.offsetHeight;

    // 一番下付近までスクロールした時、聴衆側の縦横比が異なっても最終ページ末尾が確実に見えるよう補正
    if ((state.globalRatio ?? 0) > 0.92) {
      const t = Math.min(1, ((state.globalRatio ?? 0) - 0.92) / 0.08);
      const lastBox = this.pageMeta[this.pageMeta.length - 1].wrapper;
      const bottomRevealTop = Math.max(
        0,
        lastBox.offsetTop + lastBox.offsetHeight - this.container.clientHeight + 48
      );
      if (bottomRevealTop > targetScrollTop) {
        targetScrollTop = targetScrollTop + (bottomRevealTop - targetScrollTop) * t;
      }
    }

    this.container.scrollTop = Math.max(0, Math.min(maxScroll, targetScrollTop));
    requestAnimationFrame(() => {
      this._isApplyingSync = false;
    });
  }

  /**
   * マウスのクライアント座標をPDFページ内の相対座標に変換（レーザーポインター精密同期用）
   */
  clientPointToPdfCoord(clientX, clientY) {
    for (let i = 0; i < this.pageMeta.length; i++) {
      const rect = this.pageMeta[i].wrapper.getBoundingClientRect();
      if (
        clientX >= rect.left &&
        clientX <= rect.right &&
        clientY >= rect.top &&
        clientY <= rect.bottom
      ) {
        return {
          kind: 'pdf',
          pageIndex: i,
          relX: (clientX - rect.left) / Math.max(1, rect.width),
          relY: (clientY - rect.top) / Math.max(1, rect.height)
        };
      }
    }
    return null;
  }

  /**
   * PDFページ内相対座標を、指定のオーバーレイ矩形内のキャンバス座標に変換
   */
  pdfCoordToOverlayPoint(pageIndex, relX, relY, overlayRect) {
    const meta = this.pageMeta[pageIndex];
    if (!meta) return null;
    const rect = meta.wrapper.getBoundingClientRect();
    return {
      x: rect.left + relX * rect.width - overlayRect.left,
      y: rect.top + relY * rect.height - overlayRect.top
    };
  }
}
