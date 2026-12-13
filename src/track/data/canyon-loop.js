/*!
 * track/data/canyon-loop.js — 赛道数据：峡谷回环（按需加载，不随首屏加载）
 * ---------------------------------------------------------------------------
 * 数据格式见 track/tracks.js 顶部注释。首点即起终点线位置。
 * 本文件由 TrackRegistry.load() 在玩家选中该赛道时才注入。
 */
(function (root) {
  'use strict';

  var Kart = root.Kart || (root.Kart = {});
  Kart.Tracks = Kart.Tracks || {};

  Kart.Tracks['canyon-loop'] = {
    id: 'canyon-loop',
    name: '峡谷回环',
    laps: 2,
    roadWidth: 18,
    theme: 'canyon',
    points: [
      [50, 90], [76, 40], [140, 30], [172, 56], [204, 32], [250, 44],
      [268, 100], [240, 156], [182, 168], [150, 144], [116, 170], [56, 156], [30, 124]
    ],
    obstacles: [
      { at: 0.14, lane: 2.6, type: 'tire' },
      { at: 0.28, lane: -2.8, type: 'tire' },
      { at: 0.42, lane: 2.2, type: 'cone' },
      { at: 0.56, lane: -2.4, type: 'tire' },
      { at: 0.70, lane: 2.8, type: 'tire' },
      { at: 0.86, lane: -2.2, type: 'cone' }
    ]
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
