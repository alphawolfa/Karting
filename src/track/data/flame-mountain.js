/*!
 * track/data/flame-mountain.js — 赛道数据：火焰山（极限难度，需解锁，按需加载）
 * ---------------------------------------------------------------------------
 * 数据格式见 track/tracks.js 顶部注释。首点即起终点线位置。
 * 本文件由 TrackRegistry.load() 在玩家选中该赛道时才注入。
 *
 * 设计取向：底部长直道接右侧高速弯，随后一段深谷发卡弯掉头，
 *           再沿左侧长弯回到直道；路面偏窄，障碍物交错摆成绕桩。
 */
(function (root) {
  'use strict';

  var Kart = root.Kart || (root.Kart = {});
  Kart.Tracks = Kart.Tracks || {};

  Kart.Tracks['flame-mountain'] = {
    id: 'flame-mountain',
    name: '火焰山',
    laps: 3,
    roadWidth: 15.5,
    theme: 'flame',
    points: [
      [140, 214], [200, 214], [252, 200], [286, 168], [296, 128],
      [288, 92], [262, 68], [228, 60], [200, 74], [186, 104], [172, 130],
      [150, 144], [124, 138], [108, 116], [104, 88], [84, 66], [52, 74],
      [34, 106], [38, 146], [58, 178], [92, 200], [114, 210]
    ],
    obstacles: [
      { at: 0.08, lane: -2.2, type: 'tire' },
      { at: 0.16, lane: 2.2, type: 'tire' },
      { at: 0.26, lane: 2.4, type: 'cone' },
      { at: 0.36, lane: -2.2, type: 'tire' },
      { at: 0.46, lane: 2.3, type: 'cone' },
      { at: 0.55, lane: -2.3, type: 'tire' },
      { at: 0.63, lane: 2.2, type: 'tire' },
      { at: 0.72, lane: -2.4, type: 'cone' },
      { at: 0.81, lane: 2.3, type: 'tire' },
      { at: 0.90, lane: -2.2, type: 'cone' }
    ]
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
