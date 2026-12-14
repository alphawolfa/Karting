/*!
 * engine/progress.js — 进度存档（纯逻辑，存储走 PlatformAdapter.storage）
 * ---------------------------------------------------------------------------
 * 存档内容：每条赛道的最佳单圈 / 总成绩 / 名次 / 奖牌 / 完赛场次 / 解锁状态，
 *          计时赛成绩（tt 子记录）、最佳圈幽灵轨迹、上次选择的赛道、
 *          设置项（音效 / 音量 / 障碍物 / 道具 / 无限氮气 / 辅助选项 / 模式 / AI 难度）、
 *          累计统计与已解锁成就。
 * - 读取时与默认值合并，新增赛道能自动补齐
 * - 完赛即解锁解锁链上的下一条赛道
 * - 所有写入立即持久化（具体落到哪种平台存储由适配层决定）
 */
(function (root) {
  'use strict';

  var Kart = root.Kart || (root.Kart = {});

  function ProgressStore(adapter, config) {
    this.adapter = adapter;
    this.key = config.runtime.storageKey;
    this.maxGhostSamples = config.race.ghost.maxSamples;
    this.data = this._load();
  }

  ProgressStore.prototype._defaults = function () {
    var tracks = {};
    var list = Kart.TrackRegistry.list;
    for (var i = 0; i < list.length; i++) {
      tracks[list[i].id] = {
        unlocked: i === 0 || !!list[i].free,   // 第一条与简单赛道默认解锁
        bestLap: null,
        bestTotal: null,
        bestPlace: null,
        bestMedal: null,      // 竞速赛最佳奖牌：1 金 / 2 银 / 3 铜
        races: 0,
        // 计时赛单独记账：单人无 AI，成绩不与竞速赛混在一起
        tt: {
          bestLap: null,
          bestTotal: null,
          bestMedal: null,
          races: 0
        },
        // 最佳圈幽灵轨迹：{ time, samples: [[t,x,y,angle], ...] }
        ghost: null
      };
    }
    return {
      version: 1,
      currentTrack: list.length ? list[0].id : null,
      tracks: tracks,
      settings: {
        sound: true,          // 程序化音效总开关
        volume: 0.5,          // 音效总体音量（0~1）
        obstacles: true,      // 地图障碍物（轮胎堆 / 锥桶）
        items: true,          // 赛道道具箱（加速 / 导弹 / 护盾）
        infiniteNitro: false, // 无限氮气：不消耗，可持续加速
        haptics: true,        // 手机振动反馈（支持设备）
        reducedMotion: false, // 减少动态效果：关闭震屏 / 慢动作 / 出界暗角
        leftHanded: false,    // 左手布局：所有触控按钮左右镜像
        mode: 'race',         // 比赛模式：race=竞速赛 / time=计时赛
        difficulty: 'easy',   // AI 难度：新档默认简单，熟悉后再调高
        kart: 'ember',        // 当前选中的车辆（见 config.garage）
        view: 'follow',       // 视角：follow=跟随俯视 / first=第一视角
        keymap: {}            // 自定义键位：动作 id → KeyboardEvent.code（空 = 默认）
      },
      // 累计统计（成就与统计页使用）
      stats: {
        races: 0,
        raceRaces: 0,
        ttRaces: 0,
        wins: 0,
        golds: 0,
        cleanRaces: 0,
        totalTime: 0
      },
      achievements: {}
    };
  };

  ProgressStore.prototype._load = function () {
    var data = this._defaults();
    var saved = this.adapter.storage.get(this.key, null);
    if (!saved || typeof saved !== 'object') return data;

    if (typeof saved.currentTrack === 'string') {
      data.currentTrack = saved.currentTrack;
    }
    if (saved.tracks) {
      for (var id in data.tracks) {
        if (!Object.prototype.hasOwnProperty.call(data.tracks, id)) continue;
        var rec = saved.tracks[id];
        if (!rec) continue;
        var target = data.tracks[id];
        target.unlocked = target.unlocked || !!rec.unlocked;
        if (typeof rec.bestLap === 'number') target.bestLap = rec.bestLap;
        if (typeof rec.bestTotal === 'number') target.bestTotal = rec.bestTotal;
        if (typeof rec.bestPlace === 'number') target.bestPlace = rec.bestPlace;
        if (typeof rec.bestMedal === 'number') target.bestMedal = rec.bestMedal;
        if (typeof rec.races === 'number') target.races = rec.races;

        if (rec.tt && typeof rec.tt === 'object') {
          if (typeof rec.tt.bestLap === 'number') target.tt.bestLap = rec.tt.bestLap;
          if (typeof rec.tt.bestTotal === 'number') target.tt.bestTotal = rec.tt.bestTotal;
          if (typeof rec.tt.bestMedal === 'number') target.tt.bestMedal = rec.tt.bestMedal;
          if (typeof rec.tt.races === 'number') target.tt.races = rec.tt.races;
        }

        if (rec.ghost && typeof rec.ghost === 'object' &&
          Array.isArray(rec.ghost.samples) && rec.ghost.samples.length >= 2) {
          target.ghost = {
            time: typeof rec.ghost.time === 'number' ? rec.ghost.time : 0,
            samples: rec.ghost.samples.slice(0, this.maxGhostSamples)
          };
        }
      }
    }
    if (saved.settings) {
      if (typeof saved.settings.sound === 'boolean') {
        data.settings.sound = saved.settings.sound;
      }
      if (typeof saved.settings.volume === 'number' &&
        isFinite(saved.settings.volume)) {
        data.settings.volume = Math.max(0, Math.min(1, saved.settings.volume));
      }
      if (typeof saved.settings.obstacles === 'boolean') {
        data.settings.obstacles = saved.settings.obstacles;
      }
      if (typeof saved.settings.items === 'boolean') {
        data.settings.items = saved.settings.items;
      }
      if (typeof saved.settings.infiniteNitro === 'boolean') {
        data.settings.infiniteNitro = saved.settings.infiniteNitro;
      }
      if (typeof saved.settings.haptics === 'boolean') {
        data.settings.haptics = saved.settings.haptics;
      }
      if (typeof saved.settings.reducedMotion === 'boolean') {
        data.settings.reducedMotion = saved.settings.reducedMotion;
      }
      if (typeof saved.settings.leftHanded === 'boolean') {
        data.settings.leftHanded = saved.settings.leftHanded;
      }
      if (saved.settings.mode === 'race' || saved.settings.mode === 'time') {
        data.settings.mode = saved.settings.mode;
      }
      if (saved.settings.difficulty === 'easy' ||
        saved.settings.difficulty === 'normal' ||
        saved.settings.difficulty === 'hard') {
        data.settings.difficulty = saved.settings.difficulty;
      }
      if (typeof saved.settings.kart === 'string' &&
        Kart.Garage.get(saved.settings.kart)) {
        data.settings.kart = saved.settings.kart;
      }
      if (saved.settings.view === 'follow' || saved.settings.view === 'first') {
        data.settings.view = saved.settings.view;
      }
      // 自定义键位：只接受合法动作与可绑定按键，脏数据直接丢弃
      if (saved.settings.keymap && typeof saved.settings.keymap === 'object') {
        var defaults = Kart.CONFIG.input.defaults;
        for (var ka in saved.settings.keymap) {
          if (!Object.prototype.hasOwnProperty.call(saved.settings.keymap, ka)) continue;
          if (!Object.prototype.hasOwnProperty.call(defaults, ka)) continue;
          if (Kart.InputController.isBindableCode(saved.settings.keymap[ka])) {
            data.settings.keymap[ka] = saved.settings.keymap[ka];
          }
        }
      }
    }
    if (saved.stats) {
      for (var statKey in data.stats) {
        if (!Object.prototype.hasOwnProperty.call(data.stats, statKey)) continue;
        if (typeof saved.stats[statKey] === 'number' && isFinite(saved.stats[statKey])) {
          data.stats[statKey] = saved.stats[statKey];
        }
      }
    }
    if (saved.achievements && typeof saved.achievements === 'object') {
      for (var achKey in saved.achievements) {
        if (!Object.prototype.hasOwnProperty.call(saved.achievements, achKey)) continue;
        if (saved.achievements[achKey] && Kart.Achievements.get(achKey)) {
          data.achievements[achKey] = true;
        }
      }
    }
    // 旧存档没有统计字段：用每条赛道的记录回填可推导的部分
    if (!saved.stats) {
      var raceRaces = 0;
      var ttRaces = 0;
      var wins = 0;
      var golds = 0;
      for (var tid in data.tracks) {
        if (!Object.prototype.hasOwnProperty.call(data.tracks, tid)) continue;
        var trackRec = data.tracks[tid];
        raceRaces += trackRec.races || 0;
        ttRaces += trackRec.tt.races || 0;
        if (trackRec.bestPlace === 1) wins = 1;
        if (trackRec.bestMedal === 1 || trackRec.tt.bestMedal === 1) golds = 1;
      }
      data.stats.raceRaces = raceRaces;
      data.stats.ttRaces = ttRaces;
      data.stats.races = raceRaces + ttRaces;
      data.stats.wins = wins;
      data.stats.golds = golds;
    }
    // 车辆解锁依赖 stats，必须在统计合并完成后再校验一次；
    // 存档里的车辆已失效 / 未解锁时回退到默认车，避免车库里显示「使用中」但开的是另一台
    if (!Kart.Garage.isUnlocked(data, data.settings.kart)) {
      var defaultKart = Kart.Garage.defaultKart();
      if (defaultKart) data.settings.kart = defaultKart.id;
    }
    return data;
  };

  ProgressStore.prototype.save = function () {
    return this.adapter.storage.set(this.key, this.data);
  };

  ProgressStore.prototype.getRecord = function (trackId) {
    return this.data.tracks[trackId] || null;
  };

  /**
   * 按模式取成绩：竞速赛直接返回原记录，计时赛返回 tt 子记录
   * @param {string} trackId
   * @param {'race'|'time'} mode
   */
  ProgressStore.prototype.getModeRecord = function (trackId, mode) {
    var rec = this.data.tracks[trackId];
    if (!rec) return null;
    if (mode !== 'time') return rec;
    return {
      bestLap: rec.tt.bestLap,
      bestTotal: rec.tt.bestTotal,
      bestPlace: null,
      bestMedal: rec.tt.bestMedal,
      races: rec.tt.races
    };
  };

  /** 最佳圈幽灵轨迹（没有则返回 null） */
  ProgressStore.prototype.getGhost = function (trackId) {
    var rec = this.data.tracks[trackId];
    return (rec && rec.ghost) || null;
  };

  /**
   * 保存更快的幽灵轨迹（只保留最快的一圈）
   * @param {string} trackId
   * @param {{time:number,samples:Array}} ghost
   * @returns {boolean} 是否写入
   */
  ProgressStore.prototype.setGhost = function (trackId, ghost) {
    var rec = this.data.tracks[trackId];
    if (!rec || !ghost || !Array.isArray(ghost.samples)) return false;
    if (ghost.samples.length < 2) return false;
    if (typeof ghost.time !== 'number' || !isFinite(ghost.time) || ghost.time <= 0) {
      return false;
    }
    // 已有更快的幽灵时不再覆盖
    if (rec.ghost && rec.ghost.time > 0 && rec.ghost.time <= ghost.time) return false;

    rec.ghost = {
      time: ghost.time,
      samples: ghost.samples.slice(0, this.maxGhostSamples)
    };
    this.save();
    return true;
  };

  ProgressStore.prototype.isUnlocked = function (trackId) {
    var rec = this.data.tracks[trackId];
    return !!(rec && rec.unlocked);
  };

  ProgressStore.prototype.setCurrentTrack = function (trackId) {
    this.data.currentTrack = trackId;
    this.save();
  };

  /** 修改设置项并立即持久化（key 必须是已有设置项，防止写入脏数据） */
  ProgressStore.prototype.setSetting = function (key, value) {
    if (!Object.prototype.hasOwnProperty.call(this.data.settings, key)) return;
    this.data.settings[key] = value;
    this.save();
  };

  /**
   * 记录一场完赛成绩（竞速赛 / 计时赛分开记账）
   * @param {string} trackId
   * @param {{bestLap:number,total:number,place:number,medalRank:number|null}} result
   * @param {'race'|'time'} [mode]
   * @returns {{newBestLap:boolean,newBestTotal:boolean,newMedal:boolean,
   *            medalRank:number|null,bestMedalRank:number|null,
   *            unlockedTrack:string|null}}
   */
  ProgressStore.prototype.recordRace = function (trackId, result, mode) {
    var rec = this.data.tracks[trackId];
    var isTime = mode === 'time';
    var flags = {
      newBestLap: false,
      newBestTotal: false,
      newMedal: false,
      medalRank: null,
      bestMedalRank: null,
      unlockedTrack: null,
      achievements: []
    };
    if (!rec) return flags;

    var target = isTime ? rec.tt : rec;
    if (result.bestLap && (target.bestLap === null || result.bestLap < target.bestLap)) {
      target.bestLap = result.bestLap;
      flags.newBestLap = true;
    }
    if (result.total && (target.bestTotal === null || result.total < target.bestTotal)) {
      target.bestTotal = result.total;
      flags.newBestTotal = true;
    }
    // 名次只对竞速赛有意义（计时赛永远只有自己）
    if (!isTime && result.place &&
      (target.bestPlace === null || result.place < target.bestPlace)) {
      target.bestPlace = result.place;
    }
    // 奖牌等级数值越小越好：1 金 / 2 银 / 3 铜
    if (result.medalRank &&
      (target.bestMedal === null || result.medalRank < target.bestMedal)) {
      target.bestMedal = result.medalRank;
      flags.newMedal = true;
    }
    flags.medalRank = result.medalRank || null;   // 本场奖牌，不是历史最佳
    flags.bestMedalRank = target.bestMedal;
    target.races += 1;

    // 完赛即解锁下一条赛道（计时赛不解锁，避免跳过竞速挑战）
    if (!isTime) {
      var next = Kart.TrackRegistry.nextId(trackId);
      if (next) {
        var nextRec = this.data.tracks[next];
        if (nextRec && !nextRec.unlocked) {
          nextRec.unlocked = true;
          flags.unlockedTrack = next;
        }
      }
    }

    // 累计统计（成就判定依赖这些计数）
    var stats = this.data.stats;
    stats.races += 1;
    if (isTime) stats.ttRaces += 1;
    else stats.raceRaces += 1;
    if (!isTime && result.place === 1) stats.wins += 1;
    if (result.medalRank === 1) stats.golds += 1;
    if (result.clean) stats.cleanRaces += 1;
    if (result.total) stats.totalTime += result.total;

    // 成就：判定 → 写入存档 → 返回给结算提示
    var unlocked = Kart.Achievements.check(this.data, flags);
    for (var a = 0; a < unlocked.length; a++) {
      this.data.achievements[unlocked[a]] = true;
    }
    flags.achievements = unlocked;

    this.save();
    return flags;
  };

  /** 某项成就是否已解锁 */
  ProgressStore.prototype.isAchievementUnlocked = function (id) {
    return Kart.Achievements.isUnlocked(this.data, id);
  };

  /** 已解锁成就数量 */
  ProgressStore.prototype.achievementCount = function () {
    var count = 0;
    var list = Kart.Achievements.list;
    for (var i = 0; i < list.length; i++) {
      if (this.isAchievementUnlocked(list[i].id)) count += 1;
    }
    return count;
  };

  Kart.ProgressStore = ProgressStore;
})(typeof globalThis !== 'undefined' ? globalThis : this);
