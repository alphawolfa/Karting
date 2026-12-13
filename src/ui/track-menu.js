/*!
 * ui/track-menu.js — 赛道选择面板（覆盖层）
 * ---------------------------------------------------------------------------
 * 卡片布局同时供绘制与命中判定使用，避免"看到的"和"点到的不一致"。
 * 解锁状态与最佳成绩来自 ProgressStore。
 */
(function (root) {
  'use strict';

  var Kart = root.Kart || (root.Kart = {});

  var FONT = '-apple-system,"PingFang SC","Microsoft YaHei",sans-serif';
  var roundRect = Kart.Draw.roundRect;

  function layout(scene, info) {
    var list = Kart.TrackRegistry.list;
    var scale = Kart.Draw.uiScale(info);
    var gap = Math.round(14 * scale);

    // 标题 + 模式页签占用的顶部高度
    var titleY = Math.round(20 * scale);
    var tabH = Math.round(30 * scale);
    var tabW = Math.round(92 * scale);
    var tabGap = Math.round(8 * scale);
    var tabY = titleY + Math.round(22 * scale);
    var contentTop = tabY + tabH + Math.round(12 * scale);

    // 列数：优先一行放下全部卡片；屏幕过窄时自动换行，保证卡片仍有可读宽度
    var minCardW = Math.round(110 * scale);
    var maxCols = Math.max(1, Math.min(list.length,
      Math.floor((info.width - gap) / (minCardW + gap))));
    // 需要换行时：行数尽量少，且每行数量尽量均衡（避免末行只剩一张卡片）
    var minRows = Math.ceil(list.length / maxCols);
    var cols = maxCols;
    for (var c = 1; c <= maxCols; c++) {
      if (Math.ceil(list.length / c) === minRows) {
        cols = c;
        break;
      }
    }
    var rows = Math.ceil(list.length / cols);

    var cardW = Math.min(
      Math.round(210 * scale),
      Math.floor((info.width - gap * (cols + 1)) / cols)
    );
    // 多行时按行数压缩卡高，保证整组卡片完整可见
    var availH = info.height - contentTop - Math.round(34 * scale);
    var cardH = Math.max(Math.round(60 * scale), Math.min(
      Math.round(196 * scale),
      Math.floor((availH - gap * (rows - 1)) / rows)
    ));

    var totalH = cardH * rows + gap * (rows - 1);
    var startY = contentTop + Math.max(0, Math.round((availH - totalH) * 0.5));

    var tabX = Math.round((info.width - tabW * 2 - tabGap) * 0.5);
    var tabs = [
      { mode: 'race', label: '竞速赛', x: tabX, y: tabY, w: tabW, h: tabH },
      {
        mode: 'time', label: '计时赛',
        x: tabX + tabW + tabGap, y: tabY, w: tabW, h: tabH
      }
    ];

    var cards = [];
    for (var i = 0; i < list.length; i++) {
      var row = Math.floor(i / cols);
      var col = i % cols;
      var inRow = Math.min(cols, list.length - row * cols);
      var rowW = cardW * inRow + gap * (inRow - 1);
      var rowX = Math.round((info.width - rowW) * 0.5);   // 末行不足时居中
      cards.push({
        meta: list[i],
        index: i,
        x: rowX + col * (cardW + gap),
        y: startY + row * (cardH + gap),
        w: cardW,
        h: cardH
      });
    }

    return {
      cards: cards,
      tabs: tabs,
      scale: scale,
      titleY: titleY,
      hintY: startY + totalH + Math.round(24 * scale)
    };
  }

  function medalLabel(rank) {
    if (rank === 1) return '金牌';
    if (rank === 2) return '银牌';
    if (rank === 3) return '铜牌';
    return '--';
  }

  function drawModeTabs(ctx, scene, l) {
    var active = scene.menuMode || scene.mode || 'race';
    var scale = l.scale;

    for (var i = 0; i < l.tabs.length; i++) {
      var tab = l.tabs[i];
      var on = tab.mode === active;
      roundRect(ctx, tab.x, tab.y, tab.w, tab.h, tab.h * 0.5);
      ctx.fillStyle = on ? '#7be0a8' : 'rgba(233,245,238,0.08)';
      ctx.fill();
      if (!on) {
        ctx.strokeStyle = 'rgba(233,245,238,0.22)';
        ctx.lineWidth = 1;
        ctx.stroke();
      }
      ctx.textAlign = 'center';
      ctx.fillStyle = on ? '#062018' : 'rgba(233,245,238,0.72)';
      ctx.font = '700 ' + Math.round(12 * scale) + 'px ' + FONT;
      ctx.fillText(tab.label, tab.x + tab.w * 0.5, tab.y + tab.h * 0.5 + 0.5);
    }
  }

  function drawLock(ctx, cx, cy, size) {
    ctx.save();
    ctx.strokeStyle = 'rgba(233,245,238,0.32)';
    ctx.lineWidth = size * 0.11;
    ctx.beginPath();
    ctx.arc(cx, cy - size * 0.1, size * 0.26, Math.PI, 0);
    ctx.stroke();

    ctx.fillStyle = 'rgba(233,245,238,0.3)';
    roundRect(ctx, cx - size * 0.36, cy - size * 0.04,
      size * 0.72, size * 0.5, size * 0.1);
    ctx.fill();
    ctx.restore();
  }

  function drawRecordRow(ctx, x, rightX, y, label, value, font) {
    ctx.textAlign = 'left';
    ctx.fillStyle = 'rgba(233,245,238,0.45)';
    ctx.fillText(label, x, y);
    ctx.textAlign = 'right';
    ctx.fillStyle = 'rgba(233,245,238,0.85)';
    ctx.fillText(value, rightX, y);
  }

  function drawCard(ctx, scene, card, scale, focused) {
    var progress = scene.progress;
    var meta = card.meta;
    var mode = scene.menuMode || scene.mode || 'race';
    var unlocked = progress.isUnlocked(meta.id);
    var rec = progress.getModeRecord(meta.id, mode);
    var isCurrent = scene.track && scene.track.id === meta.id;

    ctx.save();

    roundRect(ctx, card.x, card.y, card.w, card.h, Math.round(14 * scale));
    ctx.fillStyle = unlocked ? 'rgba(9,22,16,0.96)' : 'rgba(9,14,11,0.92)';
    ctx.fill();
    ctx.strokeStyle = isCurrent
      ? '#7be0a8'
      : (unlocked ? 'rgba(123,224,168,0.32)' : 'rgba(255,255,255,0.10)');
    ctx.lineWidth = isCurrent ? 2 : 1.2;
    ctx.stroke();

    // 键盘焦点：卡片外圈浅色描边（与「当前赛道」的绿色内描边区分）
    if (focused) {
      var ringOff = Math.round(3 * scale);
      roundRect(ctx, card.x - ringOff, card.y - ringOff,
        card.w + ringOff * 2, card.h + ringOff * 2, Math.round(17 * scale));
      ctx.strokeStyle = 'rgba(242,247,244,0.92)';
      ctx.lineWidth = Math.max(1.5, Math.round(2 * scale));
      ctx.stroke();
    }

    var cx = card.x + card.w * 0.5;
    // 卡片被压缩时同步缩小字号与行距，避免矮屏上标题和副标题叠在一起
    var nameSize = Math.round(Math.min(16 * scale, card.h * 0.20));
    var small = Math.round(Math.max(7, Math.min(10 * scale, card.h * 0.14)));
    var compact = card.w < Math.round(120 * scale);   // 窄卡片用短标签，避免左右文字重叠
    var nameY = card.y + Math.min(Math.round(28 * scale), Math.round(card.h * 0.14));
    var subY = card.y + Math.min(Math.round(48 * scale), Math.round(card.h * 0.30));

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '700 ' + nameSize + 'px ' + FONT;
    ctx.fillStyle = unlocked ? '#f2f7f4' : 'rgba(233,245,238,0.35)';
    ctx.fillText(meta.name, cx, nameY);

    // 「当前」角标只在赛道名右侧放得下时才画：窄卡片上会压住赛道名。
    // 名字居中，角标右对齐，因此按两者的实际边缘判断（而非卡片宽度阈值）。
    var tagW = Math.round(38 * scale);
    var tagFits = cx + ctx.measureText(meta.name).width * 0.5 +
      Math.round(6 * scale) <= card.x + card.w - tagW - Math.round(8 * scale);

    ctx.font = '500 ' + small + 'px ' + FONT;
    ctx.fillStyle = 'rgba(233,245,238,0.42)';
    ctx.fillText((meta.difficulty ? meta.difficulty + ' · ' : '') + meta.laps + ' 圈', cx, subY);

    if (unlocked) {
      ctx.font = '500 ' + small + 'px ' + FONT;
      var left = card.x + Math.round(14 * scale);
      var right = card.x + card.w - Math.round(14 * scale);
      var rowY = card.y + Math.min(Math.round(78 * scale), Math.round(card.h * 0.42));
      var rowGap = Math.min(Math.round(19 * scale), Math.round(card.h * 0.15));

      drawRecordRow(ctx, left, right, rowY, compact ? '单圈' : '最佳单圈',
        Kart.formatTime(rec ? rec.bestLap : null), small);
      drawRecordRow(ctx, left, right, rowY + rowGap, compact ? '总成绩' : '最佳总成绩',
        Kart.formatTime(rec ? rec.bestTotal : null), small);

      // 计时赛没有名次，第三行改为展示最佳奖牌
      if (mode === 'time') {
        drawRecordRow(ctx, left, right, rowY + rowGap * 2, '奖牌',
          medalLabel(rec ? rec.bestMedal : null), small);
      } else {
        drawRecordRow(ctx, left, right, rowY + rowGap * 2, compact ? '名次' : '最佳名次',
          rec && rec.bestPlace ? '第 ' + rec.bestPlace + ' 名' : '--', small);
      }

      // 窄卡片上「当前」标签会压住赛道名，改由绿色描边表示
      if (isCurrent && !compact && tagFits) {
        var tagH = Math.round(18 * scale);
        var tagX = card.x + card.w - tagW - Math.round(8 * scale);
        var tagY = card.y + Math.round(8 * scale);
        roundRect(ctx, tagX, tagY, tagW, tagH, tagH * 0.5);
        ctx.fillStyle = 'rgba(123,224,168,0.18)';
        ctx.fill();
        ctx.fillStyle = '#7be0a8';
        ctx.font = '600 ' + Math.round(9 * scale) + 'px ' + FONT;
        ctx.fillText('当前', tagX + tagW * 0.5, tagY + tagH * 0.5 + 0.5);
      }
    } else {
      drawLock(ctx, cx, card.y + card.h * 0.48, Math.round(34 * scale));
      var prev = Kart.TrackRegistry.list[card.index - 1];
      var lockText = '完成「' + (prev ? prev.name : '上一关') + '」' + (compact ? '' : '解锁');
      ctx.font = '500 ' + small + 'px ' + FONT;
      ctx.fillStyle = 'rgba(233,245,238,0.42)';
      ctx.fillText(lockText, cx, card.y + card.h -
        Math.min(Math.round(20 * scale), Math.round(card.h * 0.16)));
    }

    ctx.restore();
  }

  var TrackMenu = {
    layout: layout,

    draw: function (ctx, scene, info) {
      var l = layout(scene, info);
      var width = info.width;
      var height = info.height;
      var scale = l.scale;

      ctx.save();
      ctx.fillStyle = 'rgba(4,10,8,0.78)';
      ctx.fillRect(0, 0, width, height);

      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = '700 ' + Math.round(16 * scale) + 'px ' + FONT;
      ctx.fillStyle = '#f2f7f4';
      ctx.fillText('选择赛道', width * 0.5, l.titleY);

      drawModeTabs(ctx, scene, l);

      for (var i = 0; i < l.cards.length; i++) {
        drawCard(ctx, scene, l.cards[i], scale, i === scene.menuFocus);
      }

      var active = scene.menuMode || scene.mode || 'race';
      ctx.textAlign = 'center';
      ctx.font = '500 ' + Math.round(10 * scale) + 'px ' + FONT;
      ctx.fillStyle = 'rgba(233,245,238,0.4)';
      ctx.fillText((active === 'time'
        ? '单人计时 · 最佳圈幽灵领跑'
        : '与 3 台 AI 同场竞速') + ' · 方向键选赛道 · Enter 开赛 · 点空白返回',
      width * 0.5, l.hintY);

      ctx.restore();
    },

    /**
     * 命中判定
     * @returns {{type:'mode',mode:string}|{type:'track',id:string}|null}
     */
    hitTest: function (scene, info, x, y) {
      var l = layout(scene, info);
      for (var t = 0; t < l.tabs.length; t++) {
        var tab = l.tabs[t];
        if (x >= tab.x && x <= tab.x + tab.w &&
          y >= tab.y && y <= tab.y + tab.h) {
          return { type: 'mode', mode: tab.mode };
        }
      }
      for (var i = 0; i < l.cards.length; i++) {
        var card = l.cards[i];
        if (x >= card.x && x <= card.x + card.w &&
          y >= card.y && y <= card.y + card.h) {
          return { type: 'track', id: card.meta.id };
        }
      }
      return null;
    }
  };

  Kart.TrackMenu = TrackMenu;
})(typeof globalThis !== 'undefined' ? globalThis : this);
