/*!
 * track/data/cliff-hairpin.js — 赛道数据：断崖发卡（高难度，需解锁，按需加载）
 * ---------------------------------------------------------------------------
 * 数据格式见 track/tracks.js 顶部注释。首点即起终点线位置。
 * 本文件由 TrackRegistry.load() 在玩家选中该赛道时才注入。
 *
 * 设计取向：窄路 + 断崖式发卡弯（上层走廊尽头向北折返），
 *           发卡两段几乎平行，进弯前必须提前收油，出弯才有机会补油。
 */
(function (root) {
  'use strict';

  var Kart = root.Kart || (root.Kart = {});
  Kart.Tracks = Kart.Tracks || {};

  Kart.Tracks['cliff-hairpin'] = {
    id: 'cliff-hairpin',
    name: '断崖发卡',
    laps: 3,
    roadWidth: 15.5,
    theme: 'cliff',
    points: [
      [175, 230], [250, 230], [295, 220], [322, 190], [332, 152],
      [330, 118], [312, 100], [270, 98], [210, 101],
      [197, 96], [190, 86], [187, 72], [182, 66], [170, 66], [162, 78], [160, 98],
      [140, 116], [104, 122], [60, 136], [34, 164], [34, 200],
      [58, 220], [96, 228]
    ],
    obstacles: [
      { at: 0.0627, lane: -2.4, type: 'tire' },
      { at: 0.2291, lane: 2.6, type: 'cone' },
      { at: 0.3759, lane: -2.3, type: 'tire' },
      { at: 0.5686, lane: 2.2, type: 'tire' },
      { at: 0.6386, lane: 2.4, type: 'tire' },
      { at: 0.7888, lane: 2.6, type: 'cone' },
      { at: 0.8740, lane: -2.3, type: 'tire' }
    ]
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
