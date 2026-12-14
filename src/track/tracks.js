/*!
 * track/tracks.js — 赛道元数据 + 数据注册表（首条赛道内联，其余按需加载）
 * ---------------------------------------------------------------------------
 * 赛道数据格式：
 *   {
 *     id:        '唯一 id',
 *     name:      '显示名',
 *     laps:      2~3,                  // 圈数
 *     roadWidth: 17,                   // 路宽（米）
 *     points:    [[x, y], ...],        // 中心线控制点（闭合，Catmull-Rom 自动平滑）
 *     obstacles: [                     // 可选：固定障碍物
 *       { at: 0.12, lane: -2.2, type: 'tire' }
 *       // at   = 赛道进度比例（0~1，起点线为 0）
 *       // lane = 横向偏移（米，沿法线方向，左正右负）
 *       // type = 'tire'（轮胎堆，半径 1.3）| 'cone'（锥桶，半径 0.75）
 *     ]
 *   }
 *
 * 渲染、出界判定、AI 循迹全部由 points + roadWidth 推导，新增赛道只加数据。
 *
 * 加载策略：
 *   - 首条赛道数据内联在本文件，保证首屏 3 秒内可玩、无需任何请求
 *   - 其余赛道各自一个 js 文件，玩家选中时才通过 adapter.loadScript 注入
 *   - 赛道面板打开时 preload() 预载全部未加载数据，供卡片缩略图预览
 */
(function (root) {
  'use strict';

  var Kart = root.Kart || (root.Kart = {});

  var TRACKS = {
    /* 第 1 条赛道：随首屏内联，开局即玩 */
    'sunset-ring': {
      id: 'sunset-ring',
      name: '黄昏环道',
      laps: 3,
      roadWidth: 17,
      theme: 'sunset',
      // 注意：数组首点即起终点线位置，应放在直道中段，方向 = 首点指向次点
      points: [
        [150, 24],   // 起点直道中段（起终点线在此，方向向东）
        [238, 36],
        [292, 78],
        [296, 142],
        [246, 178],
        [176, 180],
        [132, 150],  // S 弯内切点
        [84, 182],
        [30, 150],
        [22, 86],
        [56, 30]
      ],
      obstacles: [
        { at: 0.12, lane: -2.2, type: 'tire' },
        { at: 0.24, lane: 2.4, type: 'tire' },
        { at: 0.36, lane: -1.6, type: 'cone' },
        { at: 0.48, lane: 3.2, type: 'tire' },
        { at: 0.62, lane: -2.6, type: 'tire' },
        { at: 0.76, lane: 1.8, type: 'cone' },
        { at: 0.90, lane: -2.0, type: 'tire' }
      ]
    }
  };

  /**
   * 赛道清单（选赛道界面用，不需要加载数据）
   * 顺序即解锁顺序：跑完上一关解锁下一条
   * free: true 表示默认解锁的简单赛道，不参与解锁链（放在链尾，避免打断顺序解锁）
   * difficulty 仅用于选赛道界面展示
   */
  var TRACK_LIST = [
    {
      id: 'sunset-ring',
      name: '黄昏环道',
      laps: 3,
      difficulty: '普通',
      file: null                     // 已内联
    },
    {
      id: 'canyon-loop',
      name: '峡谷回环',
      laps: 2,
      difficulty: '进阶',
      file: 'src/track/data/canyon-loop.js'
    },
    {
      id: 'neon-grid',
      name: '霓虹街区',
      laps: 3,
      difficulty: '挑战',
      file: 'src/track/data/neon-grid.js'
    },
    {
      id: 'cliff-hairpin',
      name: '断崖发卡',
      laps: 3,
      difficulty: '专家',
      file: 'src/track/data/cliff-hairpin.js'
    },
    {
      id: 'serpent-ridge',
      name: '蛇脊山道',
      laps: 3,
      difficulty: '大师',
      file: 'src/track/data/serpent-ridge.js'
    },
    {
      id: 'lava-abyss',
      name: '熔岩深渊',
      laps: 3,
      difficulty: '极限',
      file: 'src/track/data/lava-abyss.js'
    },
    {
      id: 'snow-peak',
      name: '冰雪世界',
      laps: 2,
      difficulty: '专家',
      free: true,
      file: 'src/track/data/snow-peak.js'
    },
    {
      id: 'flame-mountain',
      name: '火焰山',
      laps: 3,
      difficulty: '极限',
      free: true,
      file: 'src/track/data/flame-mountain.js'
    },
    {
      id: 'rookie-yard',
      name: '新手训练场',
      laps: 2,
      difficulty: '简单',
      free: true,
      file: 'src/track/data/rookie-yard.js'
    },
    {
      id: 'breeze-loop',
      name: '清风环道',
      laps: 2,
      difficulty: '简单',
      free: true,
      file: 'src/track/data/breeze-loop.js'
    }
  ];

  /**
   * 选赛道面板的展示顺序：简单赛道排前两格，新玩家先跑入门图
   * 只影响面板排版；解锁链与首屏内联赛道仍按 TRACK_LIST 顺序
   */
  var TRACK_MENU_ORDER = [
    'rookie-yard',
    'breeze-loop',
    'snow-peak',
    'flame-mountain',
    'sunset-ring',
    'canyon-loop',
    'neon-grid',
    'cliff-hairpin',
    'serpent-ridge',
    'lava-abyss'
  ];

  function menuRank(id) {
    var rank = TRACK_MENU_ORDER.indexOf(id);
    return rank < 0 ? TRACK_MENU_ORDER.length : rank;
  }

  var MENU_LIST = TRACK_LIST.slice().sort(function (a, b) {
    return menuRank(a.id) - menuRank(b.id);
  });

  var cache = {};
  var loading = {};       // 正在注入的数据文件：面板预览与点击开赛共用一次加载
  var builtVersion = 0;   // 赛道几何构建版本：覆盖层据此触发重绘（如卡片缩略图）

  Kart.Tracks = TRACKS;

  Kart.TrackRegistry = {
    list: TRACK_LIST,

    /** 选赛道面板的展示顺序（简单赛道在前，与解锁链顺序不同） */
    menuList: function () {
      return MENU_LIST;
    },

    menuIndexOf: function (id) {
      for (var i = 0; i < MENU_LIST.length; i++) {
        if (MENU_LIST[i].id === id) return i;
      }
      return -1;
    },

    /** 几何构建版本：新赛道可绘制时递增（菜单类覆盖层据此重绘） */
    version: function () {
      return builtVersion;
    },

    getMeta: function (id) {
      for (var i = 0; i < TRACK_LIST.length; i++) {
        if (TRACK_LIST[i].id === id) return TRACK_LIST[i];
      }
      return null;
    },

    indexOf: function (id) {
      for (var i = 0; i < TRACK_LIST.length; i++) {
        if (TRACK_LIST[i].id === id) return i;
      }
      return -1;
    },

    /** 解锁顺序里的下一条赛道 id，最后一条返回 null */
    nextId: function (id) {
      var index = this.indexOf(id);
      if (index < 0 || index >= TRACK_LIST.length - 1) return null;
      return TRACK_LIST[index + 1].id;
    },

    isLoaded: function (id) {
      return !!TRACKS[id];
    },

    /** 由已加载的数据构建赛道对象（几何只构建一次并缓存） */
    build: function (id, config) {
      if (cache[id]) return cache[id];
      var def = TRACKS[id];
      if (!def) throw new Error('赛道数据未加载：' + id);
      cache[id] = Kart.Geometry.buildTrack(def, config || Kart.CONFIG);
      builtVersion++;
      return cache[id];
    },

    /**
     * 按需加载并构建赛道
     * 同一文件的并发请求合并到一次脚本注入，数据到达后统一回调
     * @param {string} id
     * @param {Object} adapter PlatformAdapter
     * @param {(err:*, track:Object)=>void} callback
     */
    load: function (id, adapter, callback) {
      if (cache[id]) {
        callback(null, cache[id]);
        return;
      }
      if (TRACKS[id]) {
        callback(null, this.build(id));
        return;
      }

      var meta = this.getMeta(id);
      if (!meta || !meta.file) {
        callback(new Error('未知赛道：' + id), null);
        return;
      }

      var queue = loading[id];
      if (queue) {
        queue.push(callback);
        return;
      }
      queue = loading[id] = [callback];

      var self = this;
      adapter.loadScript(meta.file, function () {
        delete loading[id];
        if (!TRACKS[id]) {
          for (var i = 0; i < queue.length; i++) {
            queue[i](new Error('赛道数据无效：' + id), null);
          }
          return;
        }
        var track = self.build(id);
        for (var i = 0; i < queue.length; i++) queue[i](null, track);
      }, function (err) {
        delete loading[id];
        var error = err || new Error('赛道文件加载失败：' + id);
        for (var i = 0; i < queue.length; i++) queue[i](error, null);
      });
    },

    /**
     * 预载全部赛道数据（赛道面板的卡片缩略图需要几何）
     * 只注入尚未加载的文件；失败保持静默，缩略图留空，选中该赛道时仍会正常报错
     */
    preload: function (adapter) {
      if (!adapter || typeof adapter.loadScript !== 'function') return;
      for (var i = 0; i < TRACK_LIST.length; i++) {
        var meta = TRACK_LIST[i];
        if (!meta.file || TRACKS[meta.id] || loading[meta.id]) continue;
        this.load(meta.id, adapter, function () {});
      }
    }
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
