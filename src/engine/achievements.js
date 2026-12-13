/*!
 * engine/achievements.js — 成就定义与判定（纯逻辑）
 * ---------------------------------------------------------------------------
 * 只做「当前存档 + 本场结果」到「新解锁成就 id 列表」的映射，
 * 是否已解锁、加成就算持久化由 ProgressStore 负责。
 */
(function (root) {
  'use strict';

  var Kart = root.Kart || (root.Kart = {});

  var LIST = [
    { id: 'first_finish', name: '初次冲线', desc: '完成第一场比赛' },
    { id: 'first_win', name: '冠军之路', desc: '在竞速赛中拿到第 1 名' },
    { id: 'first_gold', name: '金牌车手', desc: '首次达到金牌目标' },
    { id: 'clean_race', name: '零失误', desc: '全程未出界完成一场比赛' },
    { id: 'double_record', name: '双喜临门', desc: '同一场刷新总成绩与最佳单圈' },
    { id: 'all_tracks', name: '全图征服', desc: '解锁全部赛道' },
    { id: 'veteran', name: '老司机', desc: '累计完成 10 场比赛' }
  ];

  function allTracksUnlocked(data) {
    var tracks = data && data.tracks;
    if (!tracks) return false;
    var total = 0;
    for (var id in tracks) {
      if (!Object.prototype.hasOwnProperty.call(tracks, id)) continue;
      total += 1;
      if (!tracks[id].unlocked) return false;
    }
    return total > 0;
  }

  var Achievements = {
    list: LIST,

    /** @param {string} id @returns {Object|null} */
    get: function (id) {
      for (var i = 0; i < LIST.length; i++) {
        if (LIST[i].id === id) return LIST[i];
      }
      return null;
    },

    isUnlocked: function (data, id) {
      return !!(data && data.achievements && data.achievements[id]);
    },

    /**
     * 本场结束后可解锁的成就 id（不含已解锁的）
     * @param {Object} data ProgressStore.data（stats 已累加本场）
     * @param {{newBestLap?:boolean,newBestTotal?:boolean}} [result]
     * @returns {string[]}
     */
    check: function (data, result) {
      var stats = (data && data.stats) || {};
      var ids = [];

      function add(id, ok) {
        if (ok && !Achievements.isUnlocked(data, id)) ids.push(id);
      }

      add('first_finish', stats.races >= 1);
      add('first_win', stats.wins >= 1);
      add('first_gold', stats.golds >= 1);
      add('clean_race', stats.cleanRaces >= 1);
      add('double_record', !!(result && result.newBestLap && result.newBestTotal));
      add('all_tracks', allTracksUnlocked(data));
      add('veteran', stats.races >= 10);

      return ids;
    }
  };

  Kart.Achievements = Achievements;
})(typeof globalThis !== 'undefined' ? globalThis : this);
