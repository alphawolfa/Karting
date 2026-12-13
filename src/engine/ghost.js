/*!
 * engine/ghost.js — 计时赛幽灵：最佳圈轨迹采样与回放（纯逻辑）
 * ---------------------------------------------------------------------------
 * 记录：每 sampleInterval 秒写入一个 [t, x, y, angle] 采样点，圈末强制补点。
 * 回放：按时间二分查找相邻两点并线性插值，角度走最短弧。
 * 存档只保留「最快的一圈」，数据由 ProgressStore 负责持久化。
 */
(function (root) {
  'use strict';

  var Kart = root.Kart || (root.Kart = {});

  function round(value, digits) {
    var k = Math.pow(10, digits);
    return Math.round(value * k) / k;
  }

  /**
   * @constructor
   * @param {Object} config
   */
  function GhostRecorder(config) {
    var cfg = config.race.ghost;
    this.interval = cfg.sampleInterval;
    this.maxSamples = cfg.maxSamples;
    this.reset();
  }

  GhostRecorder.prototype.reset = function () {
    this.samples = [];
    this._nextTime = 0;
  };

  /**
   * 采样一个点：未到间隔时跳过，force=true 时强制写入（圈末补点）
   * @param {number} t 圈内时间（秒）
   * @param {number} x
   * @param {number} y
   * @param {number} angle
   * @param {boolean} [force]
   */
  GhostRecorder.prototype.sample = function (t, x, y, angle, force) {
    if (!isFinite(t) || t < 0) return;
    if (this.samples.length >= this.maxSamples) return;
    if (!force && this.samples.length && t < this._nextTime) return;

    this.samples.push([
      round(t, 2),
      round(x, 2),
      round(y, 2),
      round(angle, 3)
    ]);
    this._nextTime = t + this.interval;
  };

  /** 当前采样快照（浅拷贝，供存档使用） */
  GhostRecorder.prototype.snapshot = function () {
    return this.samples.slice();
  };

  GhostRecorder.prototype.count = function () {
    return this.samples.length;
  };

  /**
   * @constructor
   * @param {{time?:number,samples?:Array}|null} data
   * @param {Object} [track] 传入赛道时额外计算每个采样点的弧长，
   *                         用于「与个人最佳实时差分」（timeAtProgress）
   */
  function GhostPlayer(data, track) {
    this.samples = [];
    this.s = [];          // 与 samples 一一对应的赛道弧长
    this.track = track || null;
    this.time = 0;
    if (!data || !Array.isArray(data.samples)) return;

    for (var i = 0; i < data.samples.length; i++) {
      var s = data.samples[i];
      if (!s || s.length < 4) continue;
      if (!isFinite(s[0]) || !isFinite(s[1]) ||
        !isFinite(s[2]) || !isFinite(s[3])) continue;
      this.samples.push([s[0], s[1], s[2], s[3]]);
    }
    if (this.samples.length < 2) {
      this.samples = [];
      return;
    }

    if (this.track && typeof this.track.nearest === 'function') {
      this._buildProgress();
    }

    var last = this.samples[this.samples.length - 1];
    this.time = typeof data.time === 'number' && isFinite(data.time) && data.time > 0
      ? Math.max(data.time, last[0])
      : last[0];
  }

  /** 采样点 → 赛道弧长；强制单调递增，避免贴线采样抖动 */
  GhostPlayer.prototype._buildProgress = function () {
    var out = { s: 0 };
    var prev = 0;
    for (var i = 0; i < this.samples.length; i++) {
      this.track.nearest(this.samples[i][1], this.samples[i][2], out);
      var value = out.s;
      if (i > 0 && value < prev) value = prev;   // 起步线附近回绕：不倒退
      out.s = value;
      prev = value;
      this.s.push(value);
    }
  };

  /**
   * 幽灵跑过某个赛道弧长时的圈内时间（线性插值）
   * @param {number} s 赛道弧长（米）
   * @returns {number|null} 未记录赛道或轨迹不足时返回 null
   */
  GhostPlayer.prototype.timeAtProgress = function (s) {
    if (!this.track || this.s.length < 2) return null;
    if (!isFinite(s)) return null;

    var n = this.s.length;
    if (s <= this.s[0]) return this.samples[0][0];
    if (s >= this.s[n - 1]) return this.samples[n - 1][0];

    var lo = 0;
    var hi = n - 1;
    while (lo + 1 < hi) {
      var mid = (lo + hi) >> 1;
      if (this.s[mid] <= s) lo = mid;
      else hi = mid;
    }

    var span = this.s[hi] - this.s[lo];
    var f = span > 1e-6 ? (s - this.s[lo]) / span : 0;
    return this.samples[lo][0] +
      (this.samples[hi][0] - this.samples[lo][0]) * f;
  };

  GhostPlayer.prototype.hasData = function () {
    return this.samples.length >= 2;
  };

  /**
   * 取 t 时刻的插值位置；无数据返回 null
   * @param {number} t
   * @param {{x:number,y:number,angle:number}} [out]
   */
  GhostPlayer.prototype.sampleAt = function (t, out) {
    var n = this.samples.length;
    if (!n) return null;

    var target = out || {};
    if (t <= this.samples[0][0]) {
      target.x = this.samples[0][1];
      target.y = this.samples[0][2];
      target.angle = this.samples[0][3];
      return target;
    }

    var last = this.samples[n - 1];
    if (t >= last[0]) {
      target.x = last[1];
      target.y = last[2];
      target.angle = last[3];
      return target;
    }

    var lo = 0;
    var hi = n - 1;
    while (lo + 1 < hi) {
      var mid = (lo + hi) >> 1;
      if (this.samples[mid][0] <= t) lo = mid;
      else hi = mid;
    }

    var a = this.samples[lo];
    var b = this.samples[hi];
    var span = b[0] - a[0];
    var f = span > 0 ? (t - a[0]) / span : 0;

    target.x = a[1] + (b[1] - a[1]) * f;
    target.y = a[2] + (b[2] - a[2]) * f;

    var da = b[3] - a[3];
    while (da > Math.PI) da -= Math.PI * 2;
    while (da < -Math.PI) da += Math.PI * 2;
    target.angle = a[3] + da * f;
    return target;
  };

  Kart.GhostRecorder = GhostRecorder;
  Kart.GhostPlayer = GhostPlayer;
})(typeof globalThis !== 'undefined' ? globalThis : this);
