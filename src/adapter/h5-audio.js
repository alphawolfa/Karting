/*!
 * adapter/h5-audio.js — WebAudio 程序化音效（H5 专用）
 * ---------------------------------------------------------------------------
 * 不加载任何音频文件：引擎、胎噪、氮气、碰撞、提示音全部由振荡器 + 噪声实时合成。
 *
 * 自动播放策略：
 *   AudioContext 只在用户手势（触摸 / 鼠标 / 键盘）里创建或恢复，
 *   因此本文件的方法只能由 H5Adapter 的事件回调与逻辑层间接调用。
 *
 * 对外接口（H5Adapter 原样转发）：
 *   unlock()            用户手势后解锁 / 恢复
 *   setEnabled(bool)    总开关（同时静音引擎与一次性音效）
 *   sfx(name, opts)     一次性音效：countdown / go / lap / finish / impact /
 *                       obstacle / boost / nitro / tier / ui / alert /
 *                       pickup / launch / shieldUp / itemHit / shieldBlock /
 *                       drop / nitroFill / bananaHit
 *   engine(state)       每逻辑步更新持续音：单缸引擎 / 排气 / 胎噪 / 氮气 / 出界
 *   suspend()/resume()  切后台 / 竖屏时挂起与恢复
 *
 * 音量：config.audio 只放三段总音量（master / engine / sfx），
 *       具体音色与包络属于表现层，写在本文件里。
 */
(function (root) {
  'use strict';

  var Kart = root.Kart || (root.Kart = {});

  function clamp01(v) {
    if (!(v > 0)) return 0;
    return v > 1 ? 1 : v;
  }

  /**
   * 软削波曲线：tanh 饱和，峰值归一化到 ±1。
   * 小幅信号近似线性通过，大幅信号被削平，产生单缸排气那种粗糙的爆音谐波。
   * @param {number} drive 驱动量（越大越粗暴）
   */
  function makeDriveCurve(drive) {
    var samples = 1024;
    var curve = new Float32Array(samples);
    var norm = Math.tanh(drive);
    for (var i = 0; i < samples; i++) {
      var x = (i * 2) / samples - 1;
      curve[i] = Math.tanh(drive * x) / norm;
    }
    return curve;
  }

  /**
   * @constructor
   * @param {{masterVolume?:number,engineVolume?:number,sfxVolume?:number}} [config]
   */
  function H5AudioEngine(config) {
    this.config = config || {};
    this.ctx = null;          // AudioContext（首次用户手势后创建）
    this.master = null;       // 总音量
    this.engineBus = null;    // 持续音总线（受 engineVolume 控制）
    this.noiseBuffer = null;  // 复用的白噪声缓冲
    this.enabled = true;
    this.unavailable = false; // AudioContext 创建失败：永久降级为静音，不再拦截开赛
    this._engine = null;      // 持续音节点集合
  }

  H5AudioEngine.prototype._masterVolume = function () {
    return this.config.masterVolume == null ? 0.5 : this.config.masterVolume;
  };

  H5AudioEngine.prototype._engineVolume = function () {
    return this.config.engineVolume == null ? 0.4 : this.config.engineVolume;
  };

  H5AudioEngine.prototype._sfxVolume = function () {
    return this.config.sfxVolume == null ? 0.9 : this.config.sfxVolume;
  };

  /** 创建 1.5 秒白噪声，供胎噪 / 氮气 / 出界等循环音复用 */
  H5AudioEngine.prototype._buildNoise = function (ctx) {
    var length = Math.floor(ctx.sampleRate * 1.5);
    var buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    var data = buffer.getChannelData(0);
    for (var i = 0; i < length; i++) data[i] = Math.random() * 2 - 1;
    return buffer;
  };

  /** 用户手势内调用：创建上下文或从挂起恢复 */
  H5AudioEngine.prototype.unlock = function () {
    if (!this.ctx) {
      var Ctx = root.AudioContext || root.webkitAudioContext;
      if (!Ctx) return;

      try {
        this.ctx = new Ctx();
      } catch (e) {
        this.ctx = null;
        this.unavailable = true;
        return;
      }

      var ctx = this.ctx;
      this.master = ctx.createGain();
      this.master.gain.value = this.enabled ? this._masterVolume() : 0;
      this.master.connect(ctx.destination);

      this.engineBus = ctx.createGain();
      this.engineBus.gain.value = this._engineVolume();
      this.engineBus.connect(this.master);

      this.noiseBuffer = this._buildNoise(ctx);
    }

    if (this.ctx.state !== 'running' && this.ctx.resume) {
      var promise = this.ctx.resume();
      if (promise && promise.catch) promise.catch(function () {});
    }
  };

  H5AudioEngine.prototype.setEnabled = function (enabled) {
    this.enabled = !!enabled;
    if (!this.ctx) return;

    var t = this.ctx.currentTime;
    var target = this.enabled ? this._masterVolume() : 0;
    this.master.gain.setTargetAtTime(target, t, 0.02);
    if (!this.enabled) this._silenceEngine(t);
  };

  /** 设置面板音量滑杆：0~1，立即作用于总音量 */
  H5AudioEngine.prototype.setMasterVolume = function (volume) {
    var value = clamp01(volume);
    this.config.masterVolume = value;
    if (!this.ctx || !this.master) return;
    this.master.gain.setTargetAtTime(
      this.enabled ? value : 0, this.ctx.currentTime, 0.02
    );
  };

  H5AudioEngine.prototype.suspend = function () {
    if (!this.ctx || this.ctx.state !== 'running' || !this.ctx.suspend) return;
    var promise = this.ctx.suspend();
    if (promise && promise.catch) promise.catch(function () {});
  };

  H5AudioEngine.prototype.resume = function () {
    if (!this.ctx || this.ctx.state === 'running' || !this.ctx.resume) return;
    var promise = this.ctx.resume();
    if (promise && promise.catch) promise.catch(function () {});
  };

  /* ============================ 一次性音效 ============================ */

  /** 单音：频率可滑动，指数包络避免爆音 */
  H5AudioEngine.prototype._tone = function (opts) {
    var ctx = this.ctx;
    var t0 = ctx.currentTime + (opts.delay || 0);
    var duration = opts.duration || 0.15;
    var volume = Math.max(0.001, (opts.volume == null ? 0.15 : opts.volume) *
      this._sfxVolume());

    var osc = ctx.createOscillator();
    var gain = ctx.createGain();
    osc.type = opts.type || 'sine';
    osc.frequency.setValueAtTime(Math.max(1, opts.freq), t0);
    if (opts.endFreq) {
      osc.frequency.exponentialRampToValueAtTime(
        Math.max(1, opts.endFreq), t0 + duration
      );
    }

    var attack = Math.min(duration * 0.3, opts.attack || 0.012);
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.exponentialRampToValueAtTime(volume, t0 + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);

    osc.connect(gain);
    gain.connect(this.master);
    osc.start(t0);
    osc.stop(t0 + duration + 0.03);
  };

  /** 噪声爆发：滤波扫频，用于撞击 / 加速气流 */
  H5AudioEngine.prototype._noise = function (opts) {
    var ctx = this.ctx;
    var t0 = ctx.currentTime + (opts.delay || 0);
    var duration = opts.duration || 0.2;
    var volume = Math.max(0.001, (opts.volume == null ? 0.2 : opts.volume) *
      this._sfxVolume());

    var source = ctx.createBufferSource();
    source.buffer = this.noiseBuffer;
    source.loop = true;

    var filter = ctx.createBiquadFilter();
    filter.type = opts.filter || 'bandpass';
    filter.frequency.setValueAtTime(Math.max(20, opts.freq || 1000), t0);
    if (opts.endFreq) {
      filter.frequency.exponentialRampToValueAtTime(
        Math.max(20, opts.endFreq), t0 + duration
      );
    }
    filter.Q.value = opts.q == null ? 1 : opts.q;

    var gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.exponentialRampToValueAtTime(volume, t0 + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);

    source.connect(filter);
    filter.connect(gain);
    gain.connect(this.master);
    source.start(t0);
    source.stop(t0 + duration + 0.03);
  };

  H5AudioEngine.prototype.sfx = function (name, opts) {
    if (!this.ctx || !this.enabled) return;

    var intensity = opts && typeof opts.volume === 'number'
      ? Math.max(0.05, Math.min(1, opts.volume))
      : 1;

    switch (name) {
      case 'countdown':
        this._tone({ freq: 620, type: 'square', duration: 0.12, volume: 0.16 });
        break;

      case 'go':
        this._tone({
          freq: 780, endFreq: 1560, type: 'square',
          duration: 0.30, volume: 0.18
        });
        break;

      case 'lap':
        this._tone({ freq: 880, type: 'triangle', duration: 0.12, volume: 0.16 });
        this._tone({
          freq: 1175, type: 'triangle', duration: 0.18,
          volume: 0.16, delay: 0.11
        });
        break;

      case 'finish':
        var notes = [523, 659, 784, 1046];
        for (var i = 0; i < notes.length; i++) {
          this._tone({
            freq: notes[i], type: 'triangle', duration: 0.22,
            volume: 0.17, delay: i * 0.10
          });
        }
        break;

      case 'impact':
        this._tone({
          freq: 150, endFreq: 55, type: 'sine',
          duration: 0.20, volume: 0.35 * intensity
        });
        this._noise({
          filter: 'lowpass', freq: 900, endFreq: 300,
          duration: 0.14, volume: 0.22 * intensity
        });
        break;

      case 'obstacle':
        this._tone({
          freq: 110, endFreq: 40, type: 'sine',
          duration: 0.24, volume: 0.40 * intensity
        });
        this._noise({
          filter: 'lowpass', freq: 700, endFreq: 200,
          duration: 0.18, volume: 0.28 * intensity
        });
        break;

      case 'boost':
        this._noise({
          filter: 'bandpass', freq: 420, endFreq: 2400, q: 0.7,
          duration: 0.34, volume: 0.18
        });
        this._tone({
          freq: 190, endFreq: 430, type: 'sawtooth',
          duration: 0.30, volume: 0.09
        });
        break;

      case 'nitro':
        this._noise({
          filter: 'highpass', freq: 1400, endFreq: 4200, q: 0.6,
          duration: 0.42, volume: 0.18
        });
        this._tone({
          freq: 130, endFreq: 320, type: 'sawtooth',
          duration: 0.38, volume: 0.10
        });
        break;

      case 'tier':
        var level = opts && opts.level ? opts.level : 1;
        var base = 880 + level * 110;
        this._tone({
          freq: base, type: 'triangle', duration: 0.10,
          volume: 0.12 * intensity
        });
        this._tone({
          freq: base * 1.5, type: 'triangle', duration: 0.10,
          volume: 0.10 * intensity, delay: 0.06
        });
        break;

      case 'ui':
        this._tone({ freq: 900, type: 'triangle', duration: 0.05, volume: 0.07 });
        break;

      case 'alert':
        // 导弹来袭：两声急促的高音提示
        this._tone({
          freq: 1240, type: 'square', duration: 0.08, volume: 0.12
        });
        this._tone({
          freq: 1240, type: 'square', duration: 0.08,
          volume: 0.10, delay: 0.14
        });
        break;

      case 'pickup':
        this._tone({ freq: 988, type: 'triangle', duration: 0.09, volume: 0.14 });
        this._tone({
          freq: 1319, type: 'triangle', duration: 0.12,
          volume: 0.13, delay: 0.07
        });
        break;

      case 'launch':
        this._noise({
          filter: 'bandpass', freq: 2600, endFreq: 700, q: 0.8,
          duration: 0.26, volume: 0.20
        });
        this._tone({
          freq: 420, endFreq: 150, type: 'sawtooth',
          duration: 0.22, volume: 0.10
        });
        break;

      case 'shieldUp':
        this._tone({
          freq: 520, endFreq: 780, type: 'sine',
          duration: 0.24, volume: 0.14
        });
        this._tone({
          freq: 1040, type: 'triangle', duration: 0.18,
          volume: 0.08, delay: 0.10
        });
        break;

      case 'itemHit':
        this._tone({
          freq: 190, endFreq: 50, type: 'sine',
          duration: 0.28, volume: 0.38 * intensity
        });
        this._noise({
          filter: 'lowpass', freq: 1600, endFreq: 240,
          duration: 0.22, volume: 0.26 * intensity
        });
        break;

      case 'shieldBlock':
        this._tone({
          freq: 1480, type: 'square', duration: 0.09,
          volume: 0.12 * intensity
        });
        this._tone({
          freq: 1960, type: 'square', duration: 0.12,
          volume: 0.10 * intensity, delay: 0.05
        });
        break;

      case 'drop':
        // 香蕉皮落地：低沉的"啪嗒"
        this._tone({
          freq: 320, endFreq: 120, type: 'sine',
          duration: 0.14, volume: 0.18
        });
        this._noise({
          filter: 'lowpass', freq: 800, endFreq: 220,
          duration: 0.12, volume: 0.12
        });
        break;

      case 'nitroFill':
        // 氮气罐补气：上扬提示音 + 气阀嘶声
        this._tone({
          freq: 420, endFreq: 880, type: 'triangle',
          duration: 0.18, volume: 0.12
        });
        this._tone({
          freq: 880, endFreq: 1320, type: 'sine',
          duration: 0.14, volume: 0.09, delay: 0.12
        });
        this._noise({
          filter: 'highpass', freq: 1500, endFreq: 3200,
          duration: 0.16, volume: 0.07
        });
        break;

      case 'bananaHit':
        // 踩到香蕉皮：先下坠再回弹的滑稽滑音
        this._tone({
          freq: 880, endFreq: 240, type: 'square',
          duration: 0.20, volume: 0.11 * intensity
        });
        this._tone({
          freq: 300, endFreq: 820, type: 'triangle',
          duration: 0.16, volume: 0.10 * intensity, delay: 0.12
        });
        break;
    }
  };

  /* ============================ 持续音 ============================ */

  /** 循环噪声声部：滤波后的白噪声 → 独立增益 → 持续音总线 */
  H5AudioEngine.prototype._loopNoise = function (type, freq, q) {
    var ctx = this.ctx;
    var source = ctx.createBufferSource();
    source.buffer = this.noiseBuffer;
    source.loop = true;

    var filter = ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = freq;
    filter.Q.value = q;

    var gain = ctx.createGain();
    gain.gain.value = 0.0001;

    source.connect(filter);
    filter.connect(gain);
    gain.connect(this.engineBus);
    source.start();

    return { filter: filter, gain: gain };
  };

  H5AudioEngine.prototype._createEngine = function () {
    var ctx = this.ctx;

    // 软削波：锯齿波经 tanh 饱和，补出真实排气粗糙的爆音谐波
    var shaper = ctx.createWaveShaper();
    shaper.curve = makeDriveCurve(2.6);
    shaper.oversample = '2x';

    // 点火脉冲：LFO 以点火频率调制增益，形成单缸机"突突突"的震颤
    var pulse = ctx.createGain();
    pulse.gain.value = 0.62;              // 直流偏置（1 - 调制深度）
    var pulseDepth = ctx.createGain();
    pulseDepth.gain.value = 0.38;
    var lfo = ctx.createOscillator();
    lfo.type = 'sawtooth';
    lfo.frequency.value = 60;
    lfo.connect(pulseDepth);
    pulseDepth.connect(pulse.gain);
    lfo.start();

    // 排气低通：转速越高越通透，带一点共振让声音"发吼"
    var filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 900;
    filter.Q.value = 1.1;

    var base = ctx.createGain();
    base.gain.value = 0.0001;

    pulse.connect(shaper);
    shaper.connect(filter);
    filter.connect(base);
    base.connect(this.engineBus);

    // 三层振荡：基频锯齿 + 微失谐副本（拍频增厚）+ 高八度方波（金属颗粒）
    var o1 = ctx.createOscillator();
    o1.type = 'sawtooth';
    o1.frequency.value = 60;
    var o1Gain = ctx.createGain();
    o1Gain.gain.value = 0.36;
    o1.connect(o1Gain);
    o1Gain.connect(pulse);
    o1.start();

    var o2 = ctx.createOscillator();
    o2.type = 'sawtooth';
    o2.frequency.value = 60;
    o2.detune.value = 9;
    var o2Gain = ctx.createGain();
    o2Gain.gain.value = 0.28;
    o2.connect(o2Gain);
    o2Gain.connect(pulse);
    o2.start();

    var o3 = ctx.createOscillator();
    o3.type = 'square';
    o3.frequency.value = 120;
    var o3Gain = ctx.createGain();
    o3Gain.gain.value = 0.14;
    o3.connect(o3Gain);
    o3Gain.connect(pulse);
    o3.start();

    this._engine = {
      o1: o1,
      o2: o2,
      o3: o3,
      lfo: lfo,
      pulse: pulse,
      filter: filter,
      base: base,
      exhaust: this._loopNoise('bandpass', 900, 1.2),
      drift: this._loopNoise('bandpass', 1300, 0.9),
      nitro: this._loopNoise('highpass', 2400, 0.7),
      off: this._loopNoise('lowpass', 180, 0.8)
    };
  };

  H5AudioEngine.prototype._silenceEngine = function (t) {
    if (!this._engine) return;
    var e = this._engine;
    e.base.gain.setTargetAtTime(0.0001, t, 0.03);
    e.exhaust.gain.gain.setTargetAtTime(0.0001, t, 0.03);
    e.drift.gain.gain.setTargetAtTime(0.0001, t, 0.03);
    e.nitro.gain.gain.setTargetAtTime(0.0001, t, 0.03);
    e.off.gain.gain.setTargetAtTime(0.0001, t, 0.03);
  };

  /**
   * @param {{on:boolean,speed?:number,drift?:number,nitro?:boolean,
   *          boost?:boolean,offTrack?:boolean}} state
   *        speed / drift 为 0~1 归一化量
   */
  H5AudioEngine.prototype.engine = function (state) {
    if (!this.ctx) return;
    if (!this._engine) this._createEngine();

    var ctx = this.ctx;
    var t = ctx.currentTime;
    var e = this._engine;

    var on = !!(state && state.on) && this.enabled;
    var speed = clamp01(state ? state.speed : 0);
    var drift = clamp01(state ? state.drift : 0);
    var boost = !!(state && state.boost);
    // 基频对应点火频率：怠速 ~55Hz，红线 ~230Hz（再经失真补出高频谐波）
    var freq = 55 + speed * 175 + (boost ? 14 : 0);

    e.o1.frequency.setTargetAtTime(freq, t, 0.06);
    e.o2.frequency.setTargetAtTime(freq, t, 0.06);
    e.o3.frequency.setTargetAtTime(freq * 2, t, 0.06);
    e.lfo.frequency.setTargetAtTime(freq, t, 0.06);
    e.filter.frequency.setTargetAtTime(
      500 + speed * 2600 + (boost ? 250 : 0), t, 0.08);

    e.base.gain.setTargetAtTime(on ? 0.045 + speed * 0.085 : 0.0001,
      t, on ? 0.08 : 0.04);
    // 排气嘶吼：随转速变亮、变响
    e.exhaust.filter.frequency.setTargetAtTime(700 + speed * 1500, t, 0.08);
    e.exhaust.gain.gain.setTargetAtTime(
      on ? 0.02 + speed * 0.055 : 0.0001, t, 0.06);
    e.drift.gain.gain.setTargetAtTime(on ? drift * 0.12 : 0.0001, t, 0.05);
    e.nitro.gain.gain.setTargetAtTime(
      on && state && state.nitro ? 0.07 : 0.0001, t, 0.05);
    e.off.gain.gain.setTargetAtTime(
      on && state && state.offTrack ? 0.09 : 0.0001, t, 0.06);
  };

  Kart.H5AudioEngine = H5AudioEngine;
})(typeof globalThis !== 'undefined' ? globalThis : this);
