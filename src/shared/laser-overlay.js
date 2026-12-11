const COLOR_PRESETS = {
  red: { core: '#ffffff', main: '#ff2a4b', glow: 'rgba(255, 42, 75, 0.85)' },
  green: { core: '#ffffff', main: '#00f57a', glow: 'rgba(0, 245, 122, 0.85)' },
  blue: { core: '#ffffff', main: '#38bdf8', glow: 'rgba(56, 189, 248, 0.85)' },
  yellow: { core: '#ffffff', main: '#facc15', glow: 'rgba(250, 204, 21, 0.85)' }
};

const SIZE_PRESETS = {
  sm: 6,
  md: 9,
  lg: 14
};

export class LaserOverlay {
  /**
   * @param {HTMLCanvasElement} canvas
   */
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.active = false;
    this.pointer = null; // { x, y, updatedAt }
    this.color = 'red';
    this.size = 'md';
    this.mode = 'dot'; // 'dot' | 'trail'
    this.trails = []; // [{ points: [{ x, y, t }], color, size }]
    this.currentStroke = null;
    this.shortTail = []; // dotモード用の短い光の尾
    this.width = 0;
    this.height = 0;
    this.dpr = 1;
    this._rafId = null;

    this._resize();
    this._ro = new ResizeObserver(() => this._resize());
    if (canvas.parentElement) {
      this._ro.observe(canvas.parentElement);
    }
  }

  _resize() {
    const parent = this.canvas.parentElement;
    if (!parent) return;
    const rect = parent.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (
      Math.abs(this.width - rect.width) < 1 &&
      Math.abs(this.height - rect.height) < 1 &&
      this.dpr === dpr
    ) {
      return;
    }
    this.width = rect.width;
    this.height = rect.height;
    this.dpr = dpr;
    this.canvas.width = Math.max(1, Math.floor(rect.width * dpr));
    this.canvas.height = Math.max(1, Math.floor(rect.height * dpr));
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  setStyle({ color, size, mode } = {}) {
    if (color && COLOR_PRESETS[color]) this.color = color;
    if (size && SIZE_PRESETS[size]) this.size = size;
    if (mode) this.mode = mode;
  }

  updatePoint(x, y, { isDrawing = false, color, size, mode } = {}) {
    this._resize();
    if (color) this.color = color;
    if (size) this.size = size;
    if (mode) this.mode = mode;

    const now = performance.now();
    this.active = true;
    this.pointer = { x, y, updatedAt: now };

    if (this.mode === 'dot') {
      this.shortTail.push({ x, y, t: now });
      if (this.shortTail.length > 12) this.shortTail.shift();
    }

    if (isDrawing) {
      if (!this.currentStroke) {
        this.currentStroke = {
          color: this.color,
          size: this.size,
          points: []
        };
        this.trails.push(this.currentStroke);
      }
      this.currentStroke.points.push({ x, y, t: now });
    } else {
      this.currentStroke = null;
    }

    this._ensureLoop();
  }

  endStroke() {
    this.currentStroke = null;
  }

  hidePointer() {
    this.pointer = null;
    this.currentStroke = null;
    this.shortTail = [];
    this._ensureLoop();
  }

  clearAll() {
    this.pointer = null;
    this.currentStroke = null;
    this.shortTail = [];
    this.trails = [];
    this.ctx.clearRect(0, 0, this.width, this.height);
  }

  _ensureLoop() {
    if (!this._rafId) {
      this._rafId = requestAnimationFrame(() => this._render());
    }
  }

  _render() {
    this._rafId = null;
    const ctx = this.ctx;
    const now = performance.now();

    ctx.clearRect(0, 0, this.width, this.height);

    let needsMoreFrames = false;

    // 1. トレイル（光る軌跡ペン）の描画とフェードアウト
    const TRAIL_LIFETIME = 2000;
    for (let s = this.trails.length - 1; s >= 0; s--) {
      const stroke = this.trails[s];
      stroke.points = stroke.points.filter((p) => now - p.t < TRAIL_LIFETIME);
      if (stroke.points.length < 2) {
        if (stroke !== this.currentStroke) {
          this.trails.splice(s, 1);
        }
        continue;
      }
      needsMoreFrames = true;
      const preset = COLOR_PRESETS[stroke.color] || COLOR_PRESETS.red;
      const radius = SIZE_PRESETS[stroke.size] || SIZE_PRESETS.md;

      for (let i = 1; i < stroke.points.length; i++) {
        const p0 = stroke.points[i - 1];
        const p1 = stroke.points[i];
        const age = (now - p1.t) / TRAIL_LIFETIME;
        const alpha = Math.max(0, 1 - age * age);

        ctx.save();
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.globalAlpha = alpha;
        ctx.shadowColor = preset.main;
        ctx.shadowBlur = radius * 1.8;
        ctx.strokeStyle = preset.main;
        ctx.lineWidth = radius * 0.85;
        ctx.beginPath();
        ctx.moveTo(p0.x, p0.y);
        ctx.lineTo(p1.x, p1.y);
        ctx.stroke();

        // 中心の明るい芯
        ctx.shadowBlur = 0;
        ctx.strokeStyle = preset.core;
        ctx.lineWidth = Math.max(1.5, radius * 0.28);
        ctx.beginPath();
        ctx.moveTo(p0.x, p0.y);
        ctx.lineTo(p1.x, p1.y);
        ctx.stroke();
        ctx.restore();
      }
    }

    // 2. dotモード時の短い光の残像
    const TAIL_LIFETIME = 160;
    this.shortTail = this.shortTail.filter((p) => now - p.t < TAIL_LIFETIME);
    if (this.shortTail.length > 1) {
      needsMoreFrames = true;
      const preset = COLOR_PRESETS[this.color] || COLOR_PRESETS.red;
      const radius = SIZE_PRESETS[this.size] || SIZE_PRESETS.md;
      for (let i = 1; i < this.shortTail.length; i++) {
        const p0 = this.shortTail[i - 1];
        const p1 = this.shortTail[i];
        const alpha = Math.max(0, (1 - (now - p1.t) / TAIL_LIFETIME) * 0.45);
        ctx.save();
        ctx.lineCap = 'round';
        ctx.globalAlpha = alpha;
        ctx.strokeStyle = preset.main;
        ctx.lineWidth = radius * 0.7 * (i / this.shortTail.length);
        ctx.beginPath();
        ctx.moveTo(p0.x, p0.y);
        ctx.lineTo(p1.x, p1.y);
        ctx.stroke();
        ctx.restore();
      }
    }

    // 3. レーザーポインター本体（ドット）
    if (this.pointer) {
      const preset = COLOR_PRESETS[this.color] || COLOR_PRESETS.red;
      const radius = SIZE_PRESETS[this.size] || SIZE_PRESETS.md;
      const { x, y } = this.pointer;

      // 外側グロー
      const grad = ctx.createRadialGradient(x, y, 0, x, y, radius * 2.8);
      grad.addColorStop(0, preset.core);
      grad.addColorStop(0.28, preset.main);
      grad.addColorStop(0.6, preset.glow);
      grad.addColorStop(1, 'rgba(0,0,0,0)');

      ctx.save();
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(x, y, radius * 2.8, 0, Math.PI * 2);
      ctx.fill();

      // 中心の高輝度コア
      ctx.fillStyle = preset.core;
      ctx.beginPath();
      ctx.arc(x, y, radius * 0.48, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    if (needsMoreFrames) {
      this._rafId = requestAnimationFrame(() => this._render());
    }
  }
}
