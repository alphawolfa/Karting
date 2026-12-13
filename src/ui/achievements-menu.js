/*!
 * ui/achievements-menu.js — 成就与统计面板（覆盖层）
 * ---------------------------------------------------------------------------
 * 数据全部来自 ProgressStore：累计场次 / 用时 / 解锁赛道，以及成就解锁状态。
 * 布局同时供绘制与命中判定使用。
 */
(function (root) {
  'use strict';

  var Kart = root.Kart || (root.Kart = {});

  var FONT = '-apple-system,"PingFang SC","Microsoft YaHei",sans-serif';
  var roundRect = Kart.Draw.roundRect;

  function formatDuration(seconds) {
    var total = Math.max(0, Math.floor(seconds || 0));
    var minutes = Math.floor(total / 60);
    if (minutes < 60) {
      return minutes + ' 分 ' + (total % 60) + ' 秒';
    }
    var hours = Math.floor(minutes / 60);
    return hours + ' 时 ' + (minutes % 60) + ' 分';
  }

  function layout(info, count) {
    var scale = Kart.Draw.uiScale(info);
    var cols = 2;
    var cells = Math.ceil(count / cols);
    var cardW = Math.min(info.width - Math.round(32 * scale), Math.round(410 * scale));
    var inset = Math.round(18 * scale);
    var btnW = Math.round(120 * scale);
    var btnH = Math.round(32 * scale);
    var gap = Math.round(8 * scale);
    var headerH = Math.round(108 * scale);
    var fixedH = headerH + Math.round(10 * scale) + btnH + Math.round(16 * scale);
    var availH = info.height - Math.round(16 * scale) - fixedH;
    var rowH = Math.max(Math.round(22 * scale),
      Math.min(Math.round(42 * scale), Math.floor(availH / Math.max(1, cells))));
    var cardH = fixedH + cells * rowH;
    var x = Math.round((info.width - cardW) * 0.5);
    var y = Math.round((info.height - cardH) * 0.5);

    var cellW = Math.floor((cardW - inset * 2 - gap) / cols);
    var list = [];
    for (var i = 0; i < count; i++) {
      var row = Math.floor(i / cols);
      var col = i % cols;
      list.push({
        index: i,
        x: x + inset + col * (cellW + gap),
        y: y + headerH + row * rowH,
        w: cellW,
        h: rowH - Math.round(2 * scale)
      });
    }

    return {
      scale: scale,
      x: x,
      y: y,
      cardW: cardW,
      cardH: cardH,
      inset: inset,
      headerH: headerH,
      rowH: rowH,
      rows: cells,
      cells: list,
      hintY: y + headerH + cells * rowH + Math.round(5 * scale),
      close: {
        x: Math.round((info.width - btnW) * 0.5),
        y: y + cardH - btnH - Math.round(16 * scale),
        w: btnW,
        h: btnH
      }
    };
  }

  var AchievementsMenu = {
    layout: layout,

    draw: function (ctx, scene, info) {
      var list = Kart.Achievements.list;
      var progress = scene.progress;
      var l = layout(info, list.length);
      var scale = l.scale;
      var stats = (progress && progress.data && progress.data.stats) || {};
      var unlockedCount = progress ? progress.achievementCount() : 0;
      var unlockedTracks = 0;
      var totalTracks = 0;
      if (progress && progress.data && progress.data.tracks) {
        for (var id in progress.data.tracks) {
          if (!Object.prototype.hasOwnProperty.call(progress.data.tracks, id)) continue;
          totalTracks += 1;
          if (progress.data.tracks[id].unlocked) unlockedTracks += 1;
        }
      }

      ctx.save();
      ctx.fillStyle = 'rgba(4,10,8,0.78)';
      ctx.fillRect(0, 0, info.width, info.height);

      roundRect(ctx, l.x, l.y, l.cardW, l.cardH, Math.round(16 * scale));
      ctx.fillStyle = 'rgba(8,18,14,0.96)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(123,224,168,0.32)';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#f2f7f4';
      ctx.font = '700 ' + Math.round(16 * scale) + 'px ' + FONT;
      ctx.fillText('成就与统计', info.width * 0.5, l.y + Math.round(26 * scale));

      ctx.fillStyle = 'rgba(233,245,238,0.48)';
      ctx.font = '500 ' + Math.round(10 * scale) + 'px ' + FONT;
      ctx.fillText('已解锁 ' + unlockedCount + ' / ' + list.length,
        info.width * 0.5, l.y + Math.round(46 * scale));

      // 统计两行
      ctx.fillStyle = 'rgba(233,245,238,0.72)';
      ctx.font = '500 ' + Math.round(10 * scale) + 'px ' + FONT;
      ctx.fillText('完赛 ' + (stats.races || 0) + ' 场（竞速 ' +
        (stats.raceRaces || 0) + ' · 计时 ' + (stats.ttRaces || 0) + '）',
      info.width * 0.5, l.y + Math.round(68 * scale));
      ctx.fillText('累计用时 ' + formatDuration(stats.totalTime) +
        ' · 解锁赛道 ' + unlockedTracks + '/' + totalTracks,
      info.width * 0.5, l.y + Math.round(86 * scale));

      var nameFont = '600 ' + Math.round(11 * scale) + 'px ' + FONT;
      var descFont = '500 ' + Math.round(9 * scale) + 'px ' + FONT;
      for (var i = 0; i < list.length; i++) {
        var item = list[i];
        var cell = l.cells[i];
        var unlocked = progress
          ? progress.isAchievementUnlocked(item.id)
          : false;

        roundRect(ctx, cell.x, cell.y, cell.w, cell.h,
          Math.round(8 * scale));
        ctx.fillStyle = unlocked
          ? 'rgba(123,224,168,0.10)'
          : 'rgba(233,245,238,0.04)';
        ctx.fill();
        ctx.strokeStyle = unlocked
          ? 'rgba(123,224,168,0.36)'
          : 'rgba(255,255,255,0.08)';
        ctx.lineWidth = 1;
        ctx.stroke();

        // 解锁状态圆点
        var dotR = Math.round(3 * scale);
        ctx.beginPath();
        ctx.arc(cell.x + Math.round(12 * scale),
          cell.y + Math.round(12 * scale), dotR, 0, Math.PI * 2);
        ctx.fillStyle = unlocked ? '#7be0a8' : 'rgba(233,245,238,0.18)';
        ctx.fill();

        ctx.textAlign = 'left';
        ctx.fillStyle = unlocked ? '#e9f5ee' : 'rgba(233,245,238,0.42)';
        ctx.font = nameFont;
        var nameY = cell.h < Math.round(30 * scale)
          ? cell.y + cell.h * 0.5
          : cell.y + Math.round(13 * scale);
        ctx.fillText(item.name, cell.x + Math.round(22 * scale), nameY);

        // 矮屏上只保留成就名，避免两行文字重叠
        if (cell.h >= Math.round(30 * scale)) {
          ctx.fillStyle = unlocked
            ? 'rgba(233,245,238,0.50)'
            : 'rgba(233,245,238,0.28)';
          ctx.font = descFont;
          ctx.fillText(item.desc, cell.x + Math.round(10 * scale),
            cell.y + Math.round(cell.h - 10 * scale));
        }
      }

      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(233,245,238,0.42)';
      ctx.font = '500 ' + Math.round(10 * scale) + 'px ' + FONT;
      ctx.fillText('完成比赛即可逐步解锁 · 点击空白处关闭',
        info.width * 0.5, l.hintY);

      roundRect(ctx, l.close.x, l.close.y, l.close.w, l.close.h,
        l.close.h * 0.5);
      ctx.fillStyle = '#7be0a8';
      ctx.fill();
      ctx.fillStyle = '#062018';
      ctx.font = '700 ' + Math.round(12 * scale) + 'px ' + FONT;
      ctx.fillText('知道了', l.close.x + l.close.w * 0.5,
        l.close.y + l.close.h * 0.5 + 0.5);

      ctx.restore();
    },

    /** @returns {{close:boolean}|null} */
    hitTest: function (info, count, x, y) {
      var l = layout(info, count);
      var c = l.close;
      if (x >= c.x && x <= c.x + c.w && y >= c.y && y <= c.y + c.h) {
        return { close: true };
      }
      return null;
    }
  };

  Kart.AchievementsMenu = AchievementsMenu;
})(typeof globalThis !== 'undefined' ? globalThis : this);
