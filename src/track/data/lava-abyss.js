/*!
 * track/data/lava-abyss.js — 赛道数据：熔岩深渊（极限难度，需解锁，按需加载）
 * ---------------------------------------------------------------------------
 * 数据格式见 track/tracks.js 顶部注释。首点即起终点线位置。
 * 本文件由 TrackRegistry.load() 在玩家选中该赛道时才注入。
 *
 * 设计取向：全游戏最窄路面 + 长直道接发卡弯 + 三段连续水蛇腰，
 *           障碍物在行车线上交错摆成绕桩，容错空间极小。
 */
(function (root) {
  'use strict';

  var Kart = root.Kart || (root.Kart = {});
  Kart.Tracks = Kart.Tracks || {};

  Kart.Tracks['lava-abyss'] = {
    id: 'lava-abyss',
    name: '熔岩深渊',
    laps: 3,
    roadWidth: 14.5,
    theme: 'lava',
    points: [
      [156, 245], [192, 245], [228, 245], [278, 234], [306, 206], [320, 176],
      [320, 142], [320, 110], [319, 91], [317, 75], [306, 65],
      [294, 63], [286, 70], [282, 86], [281, 110], [280, 134],
      [276, 152], [262, 164], [236, 164], [194, 154], [158, 164],
      [122, 156], [92, 162], [64, 178], [52, 204], [52, 222],
      [68, 238], [102, 243]
    ],
    obstacles: [
      { at: 0.0621, lane: -2.2, type: 'tire' },
      { at: 0.1119, lane: 2.2, type: 'tire' },
      { at: 0.2318, lane: 2.4, type: 'cone' },
      { at: 0.3091, lane: -2.2, type: 'tire' },
      { at: 0.4056, lane: 2.4, type: 'cone' },
      { at: 0.4884, lane: 2.2, type: 'tire' },
      { at: 0.5849, lane: -2.2, type: 'tire' },
      { at: 0.6386, lane: 2.3, type: 'cone' },
      { at: 0.6853, lane: -2.3, type: 'tire' },
      { at: 0.7313, lane: 2.3, type: 'cone' },
      { at: 0.8558, lane: 2.2, type: 'tire' },
      { at: 0.9189, lane: -2.4, type: 'cone' }
    ]
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
