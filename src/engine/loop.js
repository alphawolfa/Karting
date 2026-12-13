/*!
 * engine/loop.js — 固定步长主循环（逻辑 60Hz + 渲染插值）
 * ---------------------------------------------------------------------------
 * 为什么固定步长：车辆物理在高速下对 dt 敏感，变步长会穿模 / 手感漂移。
 *   - 逻辑：accumulator 累积真实时间，按固定 step 追赶，最多 maxSubSteps 次
 *   - 渲染：每帧一次，拿到 alpha（0~1 的步内插值系数）做平滑显示
 *   - 暂停：直接停掉帧请求，恢复时重置时间基准，避免累积时间造成跳帧
 *
 * 本文件只依赖 adapter，不接触任何宿主全局。
 */
(function (root) {
  'use strict';

  var Kart = root.Kart || (root.Kart = {});

  /**
   * @constructor
   * @param {Object} opts
   * @param {Object} opts.adapter PlatformAdapter
   * @param {number} opts.step 固定逻辑步长（秒）
   * @param {number} opts.maxFrameTime 单帧最大补偿时间（秒）
   * @param {number} opts.maxSubSteps 单帧最大追帧次数
   * @param {(dt:number)=>void} opts.update 逻辑步
   * @param {(alpha:number, fps:number)=>void} opts.render 渲染帧
   */
  function FixedStepLoop(opts) {
    this._adapter = opts.adapter;
    this._step = opts.step || 1 / 60;
    this._maxFrameTime = opts.maxFrameTime || 0.25;
    this._maxSubSteps = opts.maxSubSteps || 8;
    this._update = opts.update;
    this._render = opts.render;

    this._acc = 0;
    this._last = 0;
    this._handle = 0;
    this._running = false;
    this._paused = false;

    this.fps = 0;

    var self = this;
    this._frame = function () { self._tick(); };
  }

  FixedStepLoop.prototype.start = function () {
    if (this._running) return;
    this._running = true;
    this._paused = false;
    this._last = this._adapter.now();
    this._acc = 0;
    this._handle = this._adapter.requestAnimationFrame(this._frame);
  };

  FixedStepLoop.prototype.stop = function () {
    this._running = false;
    this._paused = false;
    if (this._handle) {
      this._adapter.cancelAnimationFrame(this._handle);
      this._handle = 0;
    }
  };

  FixedStepLoop.prototype.pause = function () {
    if (!this._running || this._paused) return;
    this._paused = true;
    if (this._handle) {
      this._adapter.cancelAnimationFrame(this._handle);
      this._handle = 0;
    }
  };

  FixedStepLoop.prototype.resume = function () {
    if (!this._running || !this._paused) return;
    this._paused = false;
    this._last = this._adapter.now();
    this._acc = 0;
    this._handle = this._adapter.requestAnimationFrame(this._frame);
  };

  FixedStepLoop.prototype.isPaused = function () {
    return this._paused;
  };

  FixedStepLoop.prototype._tick = function () {
    if (!this._running || this._paused) return;

    var now = this._adapter.now();
    var dt = (now - this._last) / 1000;
    this._last = now;

    if (dt < 0) dt = 0;
    if (dt > this._maxFrameTime) dt = this._maxFrameTime;

    // 帧率统计（指数平滑），低帧率下仍能反映真实帧间隔
    if (dt > 0) {
      var inst = 1 / dt;
      this.fps = this.fps > 0 ? this.fps + (inst - this.fps) * 0.1 : inst;
    }

    this._acc += dt;
    var steps = 0;
    while (this._acc >= this._step && steps < this._maxSubSteps) {
      this._update(this._step);
      this._acc -= this._step;
      steps++;
    }
    // 追不上就丢弃积压，宁可慢放也不要死亡螺旋
    if (steps >= this._maxSubSteps && this._acc > this._step) {
      this._acc = 0;
    }

    this._render(this._acc / this._step, this.fps);

    this._handle = this._adapter.requestAnimationFrame(this._frame);
  };

  Kart.FixedStepLoop = FixedStepLoop;
})(typeof globalThis !== 'undefined' ? globalThis : this);
