/*!
 * main.js — 启动入口（唯一的组装点）
 * ---------------------------------------------------------------------------
 * 这里只做「接线」：创建适配器 → 渲染器 → 存档 → 赛道（按需加载）→ 场景 → 主循环。
 * 不包含任何浏览器全局调用，迁移微信小游戏时把 H5Adapter 换成 WxAdapter 即可。
 */
(function (root) {
  'use strict';

  var Kart = root.Kart;

  function boot() {
    var config = Kart.CONFIG;

    /* ---------- 1. 平台适配（迁移点） ---------- */
    var adapter = new Kart.H5Adapter(); // 微信小游戏：new Kart.WxAdapter()
    adapter.createCanvas();
    var ctx = adapter.getContext('2d');

    /* ---------- 2. 渲染宿主 ---------- */
    var renderer = new Kart.Renderer(adapter, ctx, config);
    renderer.syncSize();

    /* ---------- 3. 存档：读上次选择的赛道 ---------- */
    var progress = new Kart.ProgressStore(adapter, config);
    var initialId = progress.data.currentTrack;
    if (!initialId || !progress.isUnlocked(initialId)) {
      initialId = Kart.TrackRegistry.list[0].id;
    }

    /* ---------- 4. 赛道按需加载（首条已内联，同步完成） ---------- */
    Kart.TrackRegistry.load(initialId, adapter, function (err, track) {
      if (err || !track) {
        // 兜底：第一条赛道数据内联，一定能构建
        track = Kart.TrackRegistry.build(Kart.TrackRegistry.list[0].id, config);
      }
      if (progress.data.currentTrack !== track.id) {
        progress.setCurrentTrack(track.id);
      }
      start(track);
    });

    function start(track) {
      var scene = new Kart.RaceScene({
        config: config,
        renderer: renderer,
        adapter: adapter,
        track: track,
        progress: progress
      });
      scene.onResize();

      /* ---------- 5. 主循环 ---------- */
      var loop = new Kart.FixedStepLoop({
        adapter: adapter,
        step: config.runtime.fixedStep,
        maxFrameTime: config.runtime.maxFrameTime,
        maxSubSteps: config.runtime.maxSubSteps,
        update: function (dt) { scene.update(dt); },
        render: function (alpha, fps) { scene.draw(alpha, fps); }
      });

      /* ---------- 6. 暂停策略：竖屏 / 切后台 ---------- */
      // 任一原因成立即停掉主循环：既省电，也防止计时与物理在后台偷偷推进
      var pauseReasons = {};

      function applyPause() {
        if (Object.keys(pauseReasons).length > 0) {
          loop.pause();
          adapter.audioSuspend();
        } else {
          loop.resume();
          adapter.audioResume();
        }
      }

      function syncOrientation(info) {
        if (info.orientation === 'portrait') pauseReasons.portrait = true;
        else delete pauseReasons.portrait;
        applyPause();
      }

      adapter.onResize(function (info) {
        renderer.syncSize();
        scene.onResize();
        syncOrientation(info);
      });

      adapter.onHide(function () {
        scene.onPause();
        pauseReasons.hidden = true;
        applyPause();
      });

      adapter.onShow(function () {
        delete pauseReasons.hidden;
        renderer.syncSize();
        scene.onResize();
        applyPause();
      });

      // 桌面端失焦（Alt-Tab / 点击其他窗口）：同样冻结比赛，回焦恢复
      adapter.onBlur(function () {
        scene.onPause();
        pauseReasons.blur = true;
        applyPause();
      });

      adapter.onFocus(function () {
        delete pauseReasons.blur;
        renderer.syncSize();
        scene.onResize();
        applyPause();
      });

      /* ---------- 7. 开跑 ---------- */
      loop.start();
      syncOrientation(adapter.getSystemInfo());

      // 便于调试与验收
      Kart.app = {
        adapter: adapter,
        renderer: renderer,
        progress: progress,
        scene: scene,
        loop: loop,
        track: track
      };
    }
  }

  try {
    boot();
  } catch (err) {
    if (root.console && root.console.error) {
      root.console.error('[卡丁车] 启动失败：', err);
    }
    throw err;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
