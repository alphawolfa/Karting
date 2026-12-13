/*!
 * track/data/breeze-loop.js — 赛道数据：清风环道（简单，默认解锁，按需加载）
 * ---------------------------------------------------------------------------
 * 数据格式见 track/tracks.js 顶部注释。首点即起终点线位置。
 * 本文件由 TrackRegistry.load() 在玩家选中该赛道时才注入。
 *
 * 设计取向：宽路 + 大弧度长弯，只在底边有一段很缓的 S 弯，
 *           障碍物全部靠外侧摆放，留给新手足够的行车线。
 */
(function (root) {
  'use strict';

  var Kart = root.Kart || (root.Kart = {});
  Kart.Tracks = Kart.Tracks || {};

  Kart.Tracks['breeze-loop'] = {
    id: 'breeze-loop',
    name: '清风环道',
    laps: 2,
    roadWidth: 19,
    theme: 'meadow',
    points: [
      [150, 44], [230, 34], [282, 60], [300, 112], [282, 164],
      [220, 186], [160, 176], [120, 190], [60, 178], [26, 132], [28, 76], [70, 44]
    ],
    obstacles: [
      { at: 0.20, lane: 4.6, type: 'tire' },
      { at: 0.50, lane: -4.8, type: 'tire' },
      { at: 0.80, lane: 4.4, type: 'cone' }
    ]
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
