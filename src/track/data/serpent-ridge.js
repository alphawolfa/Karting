/*!
 * track/data/serpent-ridge.js — 赛道数据：蛇脊山道（高难度，需解锁，按需加载）
 * ---------------------------------------------------------------------------
 * 数据格式见 track/tracks.js 顶部注释。首点即起终点线位置。
 * 本文件由 TrackRegistry.load() 在玩家选中该赛道时才注入。
 *
 * 设计取向：窄路 + 连续 S 弯（蛇脊），节奏完全被打散，
 *           急弯一个接一个，漂移接漂移，几乎没有喘息直道。
 */
(function (root) {
  'use strict';

  var Kart = root.Kart || (root.Kart = {});
  Kart.Tracks = Kart.Tracks || {};

  Kart.Tracks['serpent-ridge'] = {
    id: 'serpent-ridge',
    name: '蛇脊山道',
    laps: 3,
    roadWidth: 15,
    theme: 'ridge',
    points: [
      [165, 228], [240, 228], [288, 218], [314, 190], [322, 155],
      [318, 124], [298, 103], [272, 92], [238, 111], [204, 92],
      [170, 111], [136, 95], [100, 106], [62, 130], [34, 160],
      [34, 194], [54, 216], [92, 228]
    ],
    obstacles: [
      { at: 0.0467, lane: -2.3, type: 'tire' },
      { at: 0.3861, lane: 2.4, type: 'cone' },
      { at: 0.4389, lane: -2.3, type: 'tire' },
      { at: 0.4919, lane: 2.3, type: 'tire' },
      { at: 0.5448, lane: -2.4, type: 'cone' },
      { at: 0.6777, lane: 2.3, type: 'tire' },
      { at: 0.7865, lane: 2.5, type: 'cone' },
      { at: 0.8718, lane: -2.2, type: 'tire' }
    ]
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
