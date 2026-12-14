/*!
 * track/data/snow-peak.js — 赛道数据：冰雪世界（专家难度，需解锁，按需加载）
 * ---------------------------------------------------------------------------
 * 数据格式见 track/tracks.js 顶部注释。首点即起终点线位置。
 * 本文件由 TrackRegistry.load() 在玩家选中该赛道时才注入。
 *
 * 设计取向：宽路 + 大半径高速弯，只在底边放一段很缓的 S 弯，
 *           障碍物全部贴外侧摆放，适合在第一视角下高速走线。
 */
(function (root) {
  'use strict';

  var Kart = root.Kart || (root.Kart = {});
  Kart.Tracks = Kart.Tracks || {};

  Kart.Tracks['snow-peak'] = {
    id: 'snow-peak',
    name: '冰雪世界',
    laps: 2,
    roadWidth: 18.5,
    theme: 'snow',
    points: [
      [150, 40], [220, 34], [272, 62], [296, 112], [280, 158],
      [238, 184], [190, 176], [156, 152], [118, 172], [74, 182],
      [34, 150], [26, 96], [52, 54], [100, 38]
    ],
    obstacles: [
      { at: 0.14, lane: 4.6, type: 'tire' },
      { at: 0.30, lane: -4.4, type: 'cone' },
      { at: 0.46, lane: 4.4, type: 'tire' },
      { at: 0.62, lane: -4.6, type: 'tire' },
      { at: 0.78, lane: 4.2, type: 'cone' },
      { at: 0.90, lane: -4.2, type: 'tire' }
    ]
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
