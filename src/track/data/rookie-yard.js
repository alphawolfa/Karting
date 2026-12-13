/*!
 * track/data/rookie-yard.js — 赛道数据：新手训练场（简单，默认解锁，按需加载）
 * ---------------------------------------------------------------------------
 * 数据格式见 track/tracks.js 顶部注释。首点即起终点线位置。
 * 本文件由 TrackRegistry.load() 在玩家选中该赛道时才注入。
 *
 * 设计取向：宽路 + 大圆角 + 极少量贴边锥桶，几乎没有出界压力，
 *           适合第一次上手时熟悉转向、漂移与氮气。
 */
(function (root) {
  'use strict';

  var Kart = root.Kart || (root.Kart = {});
  Kart.Tracks = Kart.Tracks || {};

  Kart.Tracks['rookie-yard'] = {
    id: 'rookie-yard',
    name: '新手训练场',
    laps: 2,
    roadWidth: 20,
    theme: 'yard',
    points: [
      [150, 34], [240, 30], [285, 52], [302, 100], [292, 150],
      [250, 178], [170, 190], [90, 186], [40, 160], [26, 110], [38, 62], [84, 38]
    ],
    obstacles: [
      { at: 0.16, lane: 4.6, type: 'cone' },
      { at: 0.46, lane: -4.8, type: 'cone' },
      { at: 0.74, lane: 4.6, type: 'cone' }
    ]
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
