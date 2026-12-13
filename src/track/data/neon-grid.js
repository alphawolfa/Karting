/*!
 * track/data/neon-grid.js — 赛道数据：霓虹街区（按需加载，不随首屏加载）
 * ---------------------------------------------------------------------------
 * 数据格式见 track/tracks.js 顶部注释。首点即起终点线位置。
 * 本文件由 TrackRegistry.load() 在玩家选中该赛道时才注入。
 */
(function (root) {
  'use strict';

  var Kart = root.Kart || (root.Kart = {});
  Kart.Tracks = Kart.Tracks || {};

  Kart.Tracks['neon-grid'] = {
    id: 'neon-grid',
    name: '霓虹街区',
    laps: 3,
    roadWidth: 10,
    theme: 'neon',
    points: [
      [40, 46], [110, 30], [150, 62], [196, 34], [250, 58],
      [262, 116], [228, 160], [170, 152], [130, 176], [74, 164], [34, 118]
    ],
    obstacles: [
      { at: 0.10, lane: -1.8, type: 'cone' },
      { at: 0.20, lane: 2.0, type: 'tire' },
      { at: 0.32, lane: -2.2, type: 'tire' },
      { at: 0.44, lane: 1.8, type: 'cone' },
      { at: 0.56, lane: -2.0, type: 'tire' },
      { at: 0.68, lane: 2.2, type: 'tire' },
      { at: 0.80, lane: -1.8, type: 'cone' },
      { at: 0.92, lane: 2.0, type: 'tire' }
    ]
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
