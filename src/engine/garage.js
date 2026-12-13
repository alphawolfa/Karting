/*!
 * engine/garage.js — 车库与车辆属性（纯逻辑）
 * ---------------------------------------------------------------------------
 * 职责：
 *   1) 从 config.garage 读取车辆清单（属性倍率 / 配色 / 解锁条件）
 *   2) 根据存档统计判断车辆是否解锁
 *   3) 把车辆倍率应用到一份 physics 副本上，供玩家车辆单独使用
 *
 * 不修改全局 config.physics，AI 与玩家可以各自使用不同的物理参数。
 */
(function (root) {
  'use strict';

  var Kart = root.Kart || (root.Kart = {});

  function kartList() {
    var garage = Kart.CONFIG && Kart.CONFIG.garage;
    return (garage && garage.karts) || [];
  }

  function defaultKart() {
    var garage = Kart.CONFIG && Kart.CONFIG.garage;
    var list = kartList();
    var id = garage && garage.defaultId;
    for (var i = 0; i < list.length; i++) {
      if (list[i].id === id) return list[i];
    }
    return list[0] || null;
  }

  function get(id) {
    var list = kartList();
    for (var i = 0; i < list.length; i++) {
      if (list[i].id === id) return list[i];
    }
    return null;
  }

  function indexOf(id) {
    var list = kartList();
    for (var i = 0; i < list.length; i++) {
      if (list[i].id === id) return i;
    }
    return -1;
  }

  function trackUnlockedCount(data) {
    var tracks = data && data.tracks;
    if (!tracks) return 0;
    var count = 0;
    for (var id in tracks) {
      if (!Object.prototype.hasOwnProperty.call(tracks, id)) continue;
      if (tracks[id].unlocked) count += 1;
    }
    return count;
  }

  /** 车辆是否已解锁（data 为 ProgressStore.data） */
  function isUnlocked(data, id) {
    var kart = get(id);
    if (!kart) return false;
    var unlock = kart.unlock || { type: 'default' };
    var stats = (data && data.stats) || {};
    var need = unlock.count || 0;

    if (unlock.type === 'default') return true;
    if (unlock.type === 'golds') return (stats.golds || 0) >= need;
    if (unlock.type === 'wins') return (stats.wins || 0) >= need;
    if (unlock.type === 'races') return (stats.races || 0) >= need;
    if (unlock.type === 'tracks') return trackUnlockedCount(data) >= need;
    return false;
  }

  /** 未解锁时的提示文案（已解锁返回空串） */
  function unlockHint(kart) {
    if (!kart) return '';
    var unlock = kart.unlock || { type: 'default' };
    var need = unlock.count || 1;
    if (unlock.type === 'default') return '默认解锁';
    if (unlock.type === 'golds') return '获得 ' + need + ' 枚金牌解锁';
    if (unlock.type === 'wins') return '赢得 ' + need + ' 场竞速赛解锁';
    if (unlock.type === 'races') return '完成 ' + need + ' 场比赛解锁';
    if (unlock.type === 'tracks') return '解锁 ' + need + ' 条赛道解锁';
    return '暂未解锁';
  }

  function copyObject(source) {
    var out = {};
    for (var key in source) {
      if (!Object.prototype.hasOwnProperty.call(source, key)) continue;
      out[key] = source[key];
    }
    return out;
  }

  /**
   * 生成一辆车的 physics 副本（不修改全局配置）
   * 氮气倍率只放大“超出 1 的部分”，避免 1.00 基准时改变原有手感
   */
  function physicsFor(base, kart) {
    var t = (kart && kart.tuning) || {};
    var speed = typeof t.speed === 'number' ? t.speed : 1;
    var accel = typeof t.accel === 'number' ? t.accel : 1;
    var grip = typeof t.grip === 'number' ? t.grip : 1;
    var nitro = typeof t.nitro === 'number' ? t.nitro : 1;

    var physics = copyObject(base);
    physics.maxSpeed = base.maxSpeed * speed;
    physics.accel = base.accel * accel;
    physics.grip = base.grip * grip;
    physics.nitro = copyObject(base.nitro);
    physics.nitro.speedMul = 1 + (base.nitro.speedMul - 1) * nitro;
    physics.nitro.accelMul = 1 + (base.nitro.accelMul - 1) * nitro;
    return physics;
  }

  var Garage = {
    get list() {
      return kartList();
    },
    defaultKart: defaultKart,
    get: get,
    indexOf: indexOf,
    isUnlocked: isUnlocked,
    unlockHint: unlockHint,
    physicsFor: physicsFor
  };

  Kart.Garage = Garage;
})(typeof globalThis !== 'undefined' ? globalThis : this);
