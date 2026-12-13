/*!
 * engine/renderer.js — 画布宿主（尺寸 / DPR / 每帧清屏）
 * ---------------------------------------------------------------------------
 * 只持有 2D 上下文与视口尺寸，不持有 canvas 元素，也不做任何游戏逻辑。
 * 逻辑层（scenes）通过它拿 ctx 绘制，避免直接依赖平台。
 */
(function (root) {
  'use strict';

  var Kart = root.Kart || (root.Kart = {});

  /**
   * @constructor
   * @param {Object} adapter PlatformAdapter
   * @param {CanvasRenderingContext2D} ctx
   * @param {Object} config 全局配置
   */
  function Renderer(adapter, ctx, config) {
    this.adapter = adapter;
    this.ctx = ctx;
    this.config = config;
    this.width = 0;      // CSS 像素
    this.height = 0;
    this.dpr = 1;
    this.maxPixelRatio = config.runtime.maxPixelRatio; // 可动态下调（低帧降分辨率）
    this._pixelWidth = 0;
    this._pixelHeight = 0;
  }

  /**
   * 与平台尺寸对齐（每帧调用，内部做变更检测，几乎零开销）
   * @returns {boolean} 尺寸是否发生变化
   */
  Renderer.prototype.syncSize = function () {
    var info = this.adapter.getSystemInfo();
    var dpr = Math.min(info.pixelRatio || 1, this.maxPixelRatio);
    var width = Math.max(1, Math.round(info.width));
    var height = Math.max(1, Math.round(info.height));
    var pixelWidth = Math.max(1, Math.round(width * dpr));
    var pixelHeight = Math.max(1, Math.round(height * dpr));

    var changed = pixelWidth !== this._pixelWidth || pixelHeight !== this._pixelHeight;
    this.width = width;
    this.height = height;
    this.dpr = dpr;

    if (changed) {
      // 只改后备缓冲尺寸，CSS 尺寸由适配层保证 100%
      this.adapter.setCanvasSize(pixelWidth, pixelHeight);
      this._pixelWidth = pixelWidth;
      this._pixelHeight = pixelHeight;
    }
    return changed;
  };

  /** 调整渲染像素比上限（自适应画质用），返回实际是否发生变化 */
  Renderer.prototype.setMaxPixelRatio = function (value) {
    this.maxPixelRatio = Math.max(1, value);
    return this.syncSize();
  };

  /** 帧开始：重置上下文状态并铺底色 */
  Renderer.prototype.beginFrame = function () {
    var ctx = this.ctx;
    // setCanvasSize 会重置上下文，因此每帧都重新设置 DPR 变换
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    ctx.setLineDash([]);
    ctx.lineDashOffset = 0;
    ctx.fillStyle = this.config.render.colors.stage;
    ctx.fillRect(0, 0, this.width, this.height);
  };

  Kart.Renderer = Renderer;
})(typeof globalThis !== 'undefined' ? globalThis : this);
