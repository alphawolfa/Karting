/*!
 * engine/audio.js — 音效调度（纯逻辑，不接触 WebAudio / 宿主 API）
 * ---------------------------------------------------------------------------
 * 把游戏状态翻译成音效事件，全部通过 PlatformAdapter 的 audio* 接口发声：
 *   - audioEngine(state)：每逻辑步更新一次引擎 / 胎噪 / 氮气 / 出界持续音
 *   - audioSfx(name)：倒计时、GO、过圈、完赛、碰撞、加速、蓄力升级、UI 点击、
 *                     道具拾取 / 发射 / 命中 / 护盾
 *
 * 调度规则（边沿检测，避免每帧重复触发）：
 *   倒计时数字变化 → 嘀声；倒计时结束 → GO
 *   已完成圈数增加 → 过圈提示（最后一圈冲线改为完赛音）
 *   氮气从未激活→激活 → 点火声；boostTime 突然增加 → 漂移/起步加速声
 *   蓄力等级上升 → 对应音高的火花提示
 * 暂停 / 面板打开 / 切后台时由场景调用 pause() 或适配器 suspend() 静音。
 */
(function (root) {
  'use strict';

  var Kart = root.Kart || (root.Kart = {});

  function clamp01(v) {
    if (!(v > 0)) return 0;
    return v > 1 ? 1 : v;
  }

  /**
   * @constructor
   * @param {Object} adapter PlatformAdapter
   * @param {Object} config
   */
  function SoundDirector(adapter, config) {
    this.adapter = adapter;
    this.config = config;
    this.enabled = true;
    this._active = false;     // 持续音是否在响（避免重复发 on:false）

    this._lastCount = null;   // 上一次显示的倒计时数字
    this._lastLap = 0;        // 上一次已完成圈数
    this._lastNitro = false;  // 上一逻辑步氮气是否激活
    this._lastBoost = 0;      // 上一逻辑步剩余加速时长
    this._lastTier = 0;       // 上一次漂移蓄力等级
  }

  /** 音效总开关（设置项），立即生效 */
  SoundDirector.prototype.setEnabled = function (enabled) {
    this.enabled = !!enabled;
    if (this.adapter.audioSetEnabled) {
      this.adapter.audioSetEnabled(this.enabled);
    }
    if (!this.enabled) this.pause();
  };

  /** 总音量（0~1）：设置面板滑杆实时调用 */
  SoundDirector.prototype.setVolume = function (volume) {
    if (!isFinite(volume)) return;
    if (this.adapter.audioSetVolume) {
      this.adapter.audioSetVolume(Math.max(0, Math.min(1, volume)));
    }
  };

  /** 新一局：清空边沿检测状态并停掉持续音 */
  SoundDirector.prototype.reset = function () {
    this._lastCount = null;
    this._lastLap = 0;
    this._lastNitro = false;
    this._lastBoost = 0;
    this._lastTier = 0;
    this._active = false;
    if (this.adapter.audioEngine) this.adapter.audioEngine({ on: false });
  };

  /** 冻结世界（暂停 / 面板 / 结算）：平滑停掉引擎与持续音，一次性音效不受影响 */
  SoundDirector.prototype.pause = function () {
    if (!this._active) return;
    this._active = false;
    if (this.adapter.audioEngine) this.adapter.audioEngine({ on: false });
  };

  /**
   * 每个逻辑步调用一次
   * @param {Object} scene RaceScene（读取 race / player / playerRacer）
   */
  SoundDirector.prototype.update = function (scene) {
    if (!this.enabled) {
      this.pause();
      return;
    }

    var race = scene.race;
    var player = scene.player;
    if (!race || !player) return;

    var physics = this.config.physics;
    var speed = clamp01(Math.abs(player.forwardSpeed) / physics.maxSpeed);
    var drift = player.drifting ? clamp01(player.slip / 7) : 0;

    this._active = true;
    if (this.adapter.audioEngine) {
      this.adapter.audioEngine({
        on: true,
        speed: speed,
        drift: drift,
        nitro: !!player.nitroActive,
        boost: player.boostTime > 0,
        offTrack: !!player.offTrack
      });
    }

    if (!this.adapter.audioSfx) return;

    /* ---- 倒计时 / GO ---- */
    if (race.isCountdown()) {
      var count = Math.ceil(race.countdown);
      if (count > 0 && count !== this._lastCount) {
        this._lastCount = count;
        this.adapter.audioSfx('countdown');
      }
    } else if (this._lastCount !== 0) {
      this._lastCount = 0;
      this.adapter.audioSfx('go');
    }

    /* ---- 过圈 / 完赛 ---- */
    var racer = scene.playerRacer;
    if (racer && racer.lap > this._lastLap) {
      this._lastLap = racer.lap;
      this.adapter.audioSfx(racer.finished ? 'finish' : 'lap');
    }

    /* ---- 氮气点火 ---- */
    if (player.nitroActive && !this._lastNitro) {
      this.adapter.audioSfx('nitro');
    }
    this._lastNitro = !!player.nitroActive;

    /* ---- 漂移 / 起步加速：boostTime 突然变长 ---- */
    if (player.boostTime > this._lastBoost + 0.02) {
      this.adapter.audioSfx('boost');
    }
    this._lastBoost = player.boostTime;

    /* ---- 蓄力等级上升：音高随等级升高 ---- */
    if (player.driftLevel > this._lastTier) {
      this.adapter.audioSfx('tier', {
        level: player.driftLevel,
        volume: Math.min(1, 0.6 + player.driftLevel * 0.15)
      });
    }
    this._lastTier = player.driftLevel;
  };

  /**
   * 碰撞音效（仅玩家参与时由场景调用）
   * @param {string} kind 'kart' | 'obstacle'
   * @param {number} impact 沿法线的接近速度（m/s）
   */
  SoundDirector.prototype.impact = function (kind, impact) {
    if (!this.enabled || !this.adapter.audioSfx) return;
    var volume = Math.max(0.25, clamp01(impact / 20));
    this.adapter.audioSfx(kind === 'obstacle' ? 'obstacle' : 'impact', {
      volume: volume
    });
  };

  /** UI 点击声 */
  SoundDirector.prototype.ui = function () {
    if (!this.enabled || !this.adapter.audioSfx) return;
    this.adapter.audioSfx('ui');
  };

  /** 导弹来袭警告音 */
  SoundDirector.prototype.alert = function () {
    if (!this.enabled || !this.adapter.audioSfx) return;
    this.adapter.audioSfx('alert');
  };

  /**
   * 道具相关一次性音效
   * @param {string} name 'pickup' | 'launch' | 'shieldUp' | 'itemHit' | 'shieldBlock' |
   *                      'drop' | 'nitroFill' | 'bananaHit'
   * @param {{volume?:number}} [opts]
   */
  SoundDirector.prototype.item = function (name, opts) {
    if (!this.enabled || !this.adapter.audioSfx) return;
    this.adapter.audioSfx(name, opts);
  };

  Kart.SoundDirector = SoundDirector;
})(typeof globalThis !== 'undefined' ? globalThis : this);
