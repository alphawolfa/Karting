/*!
 * engine/camera.js — 世界 ↔ 屏幕坐标变换（纯数学，不持有画布）
 * ---------------------------------------------------------------------------
 * 世界单位 = 米。zoom = 像素/米。
 * 相机始终跟随玩家车，视角高度由 config.camera.viewHeight 决定。
 * 渲染插值：每步记录 prev 状态，渲染时按 alpha 插值，避免高刷屏抖动。
 */
(function (root) {
  'use strict';

  var Kart = root.Kart || (root.Kart = {});

  function Camera() {
    this.x = 0;         // 相机中心（世界坐标）
    this.y = 0;
    this.zoom = 1;      // 像素 / 米
    this.rotation = 0;  // 视角旋转（弧度）：第一视角时世界随车头旋转
    this.viewWidth = 0; // CSS 像素
    this.viewHeight = 0;

    this.prevX = 0;
    this.prevY = 0;
    this.prevZoom = 1;
    this.prevRotation = 0;

    // 屏幕震动（trauma 累积模型）：场景负责 addShake / updateShake
    this.trauma = 0;        // 0~1，震感强度
    this.shakeMaxOffset = 0; // 最大屏幕偏移（CSS px），由场景从 config 注入
    this._shakeTime = 0;    // 震动相位时间（秒）：按时间推进，避免震动频率随帧率变化

    this._visible = { x: 0, y: 0, w: 0, h: 0 };
    this._render = { x: 0, y: 0, zoom: 1, rot: 0 };
    this._shake = { x: 0, y: 0 };
  }

  /** 两角之间的最短旋转差（-π ~ π），避免平滑时绕远路 */
  function shortestDelta(from, to) {
    var d = (to - from) % (Math.PI * 2);
    if (d > Math.PI) d -= Math.PI * 2;
    if (d < -Math.PI) d += Math.PI * 2;
    return d;
  }

  Camera.prototype.setViewport = function (width, height) {
    this.viewWidth = Math.max(1, width);
    this.viewHeight = Math.max(1, height);
  };

  /** 视角高度（纵向可见世界高度，米）→ zoom */
  Camera.prototype.setViewHeight = function (worldHeight) {
    this.zoom = this.viewHeight / Math.max(1, worldHeight);
    this.prevZoom = this.zoom;
  };

  /** 立即定位（初始化/复位用，不做平滑） */
  Camera.prototype.snapTo = function (x, y) {
    this.x = x;
    this.y = y;
    this.snap();
  };

  Camera.prototype.snap = function () {
    this.prevX = this.x;
    this.prevY = this.y;
    this.prevZoom = this.zoom;
    this.prevRotation = this.rotation;
  };

  /** 立即设置视角旋转（复位用，不做平滑） */
  Camera.prototype.snapRotation = function (rotation) {
    this.rotation = rotation || 0;
    this.prevRotation = this.rotation;
  };

  /** 固定步长开始时记录上一状态，供渲染插值 */
  Camera.prototype.beginStep = function () {
    this.prevX = this.x;
    this.prevY = this.y;
    this.prevZoom = this.zoom;
    this.prevRotation = this.rotation;
  };

  /** 叠加震动强度（0~1），多次撞击可累积 */
  Camera.prototype.addShake = function (amount) {
    if (!(amount > 0)) return;
    this.trauma = Math.min(1, this.trauma + amount);
  };

  /** 每固定步长衰减一次，让震动自然收敛 */
  Camera.prototype.updateShake = function (dt, decay) {
    this._shakeTime += dt;
    if (this.trauma > 0) {
      this.trauma = Math.max(0, this.trauma - decay * dt);
    }
  };

  /** 当前抖动偏移（CSS px）：两极正弦叠加，比逐帧随机更平滑 */
  Camera.prototype._shakeOffset = function (out) {
    out.x = 0;
    out.y = 0;
    if (this.trauma <= 0 || this.shakeMaxOffset <= 0) return out;

    var amp = this.shakeMaxOffset * this.trauma * this.trauma;
    // 频率按真实时间取值（约 4~7Hz），与帧率解耦：高刷屏上不会抖成高频闪烁
    var t = this._shakeTime;
    out.x = (Math.sin(t * 26 + 1.7) * 0.65 + Math.sin(t * 43) * 0.35) * amp;
    out.y = (Math.cos(t * 31) * 0.65 + Math.sin(t * 47 + 1.1) * 0.35) * amp;
    return out;
  };

  /**
   * 平滑跟随
   * @param {number} x @param {number} y 目标点（世界坐标）
   * @param {number} dt 固定步长
   * @param {number} smoothing 平滑系数（1/s），越大越硬跟
   */
  Camera.prototype.follow = function (x, y, dt, smoothing) {
    var k = 1 - Math.exp(-smoothing * dt);
    this.x += (x - this.x) * k;
    this.y += (y - this.y) * k;
  };

  Camera.prototype._resolve = function (alpha) {
    var a = alpha === undefined ? 1 : alpha;
    var r = this._render;
    r.x = this.prevX + (this.x - this.prevX) * a;
    r.y = this.prevY + (this.y - this.prevY) * a;
    r.zoom = this.prevZoom + (this.zoom - this.prevZoom) * a;
    r.rot = this.prevRotation + shortestDelta(this.prevRotation, this.rotation) * a;
    return r;
  };

  /** 渲染插值后的缩放（像素/米），供需要精确线宽的绘制层使用 */
  Camera.prototype.getRenderZoom = function (alpha) {
    return this._resolve(alpha).zoom;
  };

  /**
   * 屏幕震动会让整个世界整体偏移，最大偏移为 shakeMaxOffset（CSS 像素）。
   * 返回铺地面 / 剔除时需要额外覆盖的世界距离（米），保证震动时屏幕边缘不露出底色。
   * @param {number} [alpha] 渲染插值系数
   */
  Camera.prototype.getShakeMargin = function (alpha) {
    if (!(this.shakeMaxOffset > 0)) return 0;
    var zoom = this.getRenderZoom(alpha);
    if (!(zoom > 0)) return 0;
    return this.shakeMaxOffset / zoom + 1; // +1 米缓冲，吸收取整误差
  };

  /** 应用相机变换（调用方负责 save/restore） */
  Camera.prototype.applyTransform = function (ctx, alpha) {
    var r = this._resolve(alpha);
    var shake = this._shakeOffset(this._shake);
    ctx.translate(this.viewWidth * 0.5 + shake.x, this.viewHeight * 0.5 + shake.y);
    if (r.rot) ctx.rotate(r.rot);
    ctx.scale(r.zoom, r.zoom);
    ctx.translate(-r.x, -r.y);
  };

  Camera.prototype.worldToScreen = function (x, y, out) {
    var o = out || {};
    var dx = (x - this.x) * this.zoom;
    var dy = (y - this.y) * this.zoom;
    var c = Math.cos(this.rotation);
    var s = Math.sin(this.rotation);
    o.x = dx * c - dy * s + this.viewWidth * 0.5;
    o.y = dx * s + dy * c + this.viewHeight * 0.5;
    return o;
  };

  Camera.prototype.screenToWorld = function (sx, sy, out) {
    var o = out || {};
    var px = (sx - this.viewWidth * 0.5) / this.zoom;
    var py = (sy - this.viewHeight * 0.5) / this.zoom;
    var c = Math.cos(this.rotation);
    var s = Math.sin(this.rotation);
    o.x = px * c + py * s + this.x;
    o.y = -px * s + py * c + this.y;
    return o;
  };

  /**
   * 当前可见的世界矩形（用于铺草地 / 剔除）
   * @param {number} [alpha] 渲染插值系数
   * @param {number} [margin] 额外外扩的世界距离（米），屏幕震动时用来覆盖偏移后的边缘
   */
  Camera.prototype.getVisibleRect = function (alpha, margin) {
    var r = this._resolve(alpha);
    var m = margin > 0 ? margin : 0;
    var halfW, halfH;
    if (Math.abs(r.rot) > 1e-4) {
      // 旋转视角：可见区域是旋转后的矩形，用外接圆半径覆盖，保证边缘不露底色
      var radius = Math.sqrt(
        this.viewWidth * this.viewWidth + this.viewHeight * this.viewHeight
      ) * 0.5 / r.zoom + m;
      halfW = radius;
      halfH = radius;
    } else {
      halfW = this.viewWidth * 0.5 / r.zoom + m;
      halfH = this.viewHeight * 0.5 / r.zoom + m;
    }
    var v = this._visible;
    v.x = r.x - halfW;
    v.y = r.y - halfH;
    v.w = halfW * 2;
    v.h = halfH * 2;
    return v;
  };

  Kart.Camera = Camera;
})(typeof globalThis !== 'undefined' ? globalThis : this);
