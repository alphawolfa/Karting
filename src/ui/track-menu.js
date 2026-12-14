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
    var list = Kart.TrackRegistry.menuList();
    var scale = Kart.Draw.uiScale(info);
    var gap = Math.round(14 * scale);

    // 标题 + 模式页签占用的顶部高度
    var titleY = Math.round(20 * scale);
    var tabH = Math.round(30 * scale);
    var tabW = Math.round(92 * scale);
    var garageW = Math.round(72 * scale);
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
    // 多行时按行数压缩卡高，保证整组卡片完整可见；
    // 10 条赛道在矮屏上会排到 3 行，下限同步收紧避免压住底部提示
    var availH = info.height - contentTop - Math.round(34 * scale);
    var minCardH = rows > 2 ? Math.round(54 * scale) : Math.round(60 * scale);
    var cardH = Math.max(minCardH, Math.min(
      Math.round(196 * scale),
      Math.floor((availH - gap * (rows - 1)) / rows)
    ));

    var totalH = cardH * rows + gap * (rows - 1);
    var startY = contentTop + Math.max(0, Math.round((availH - totalH) * 0.5));

    var tabX = Math.round((info.width - tabW * 2 - garageW - tabGap * 2) * 0.5);
    var tabs = [
      { mode: 'race', label: '竞速赛', x: tabX, y: tabY, w: tabW, h: tabH },
      {
        mode: 'time', label: '计时赛',
        x: tabX + tabW + tabGap, y: tabY, w: tabW, h: tabH
      }
    ];
    var garage = {
      x: tabX + (tabW + tabGap) * 2,
      y: tabY,
      w: garageW,
      h: tabH
    };

    var cards = [];
    for (var i = 0; i < list.length; i++) {
      var row = Math.floor(i / cols);
      var col = i % cols;
      var inRow = Math.min(cols, list.length - row * cols);
      var rowW = cardW * inRow + gap * (inRow - 1);
      var rowX = Math.round((info.width - rowW) * 0.5);   // 末行不足时居中
      cards.push({
        meta: list[i],
        x: rowX + col * (cardW + gap),
        y: startY + row * (cardH + gap),
        w: cardW,
        h: cardH
      });
    }

    return {
      cards: cards,
      tabs: tabs,
      garage: garage,
      scale: scale,
      titleY: titleY,
      // 底部提示不能在极矮屏上被推出画面
      hintY: Math.min(startY + totalH + Math.round(24 * scale),
        info.height - Math.round(10 * scale))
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
    ctx.fillStyle = 'rgba(233,245,238,0.55)';
    ctx.fillText(label, x, y);
    ctx.textAlign = 'right';
    ctx.fillStyle = 'rgba(233,245,238,0.85)';
    ctx.fillText(value, rightX, y);
  }

  // 缩略图几何缓存：赛道 id → 归一化中心线（包围盒中心为原点，长边跨度为 1）
  var shapeCache = {};

  function previewShape(track) {
    var cached = shapeCache[track.id];
    if (cached) return cached;

    var path = track.path;
    var b = track.bounds;
    var cx = (b.minX + b.maxX) * 0.5;
    var cy = (b.minY + b.maxY) * 0.5;
    var bw = Math.max(1e-3, b.maxX - b.minX);
    var bh = Math.max(1e-3, b.maxY - b.minY);
    var span = Math.max(bw, bh);
    // 缩略图不需要全部采样点，抽稀到约 56 个即可保持形状
    var stride = Math.max(1, Math.ceil(path.length / 56));

    var points = [];
    for (var i = 0; i < path.length; i += stride) {
      points.push({ x: (path[i].x - cx) / span, y: (path[i].y - cy) / span });
    }

    var start = track.start;
    var half = track.halfWidth;
    var shape = {
      w: bw / span,
      h: bh / span,
      points: points,
      // 起终点线两端点（同样归一化）
      start: [
        (start.point.x + start.normal.x * half - cx) / span,
        (start.point.y + start.normal.y * half - cy) / span,
        (start.point.x - start.normal.x * half - cx) / span,
        (start.point.y - start.normal.y * half - cy) / span
      ]
    };
    shapeCache[track.id] = shape;
    return shape;
  }

  /**
   * 卡片缩略图：主题地面底色 + 环形路面 + 起终点线
   * 数据未加载时只画空底板，预载完成后由场景重绘补齐
   */
  function drawPreview(ctx, scene, meta, box, dim) {
    var radius = Math.max(4, Math.round(Math.min(box.w, box.h) * 0.18));
    var track = Kart.TrackRegistry.isLoaded(meta.id)
      ? Kart.TrackRegistry.build(meta.id, scene.config)
      : null;

    ctx.save();

    roundRect(ctx, box.x, box.y, box.w, box.h, radius);
    ctx.fillStyle = 'rgba(233,245,238,0.05)';
    ctx.fill();

    if (track) {
      var theme = track.theme && scene.config.render.scenery.themes[track.theme];
      var ground = theme && theme.ground && theme.ground.base;
      if (ground) {
        ctx.globalAlpha = dim ? 0.22 : 0.5;
        ctx.fillStyle = ground;
        ctx.fill();
        ctx.globalAlpha = 1;
      }

      var shape = previewShape(track);
      // 等比缩放并居中：按赛道自身长宽比铺满卡片里的预览框
      var k = Math.min(box.w * 0.86 / shape.w, box.h * 0.86 / shape.h);
      var cx = box.x + box.w * 0.5;
      var cy = box.y + box.h * 0.5;
      var points = shape.points;
      var i;

      ctx.globalAlpha = dim ? 0.5 : 1;
      ctx.beginPath();
      ctx.moveTo(cx + points[0].x * k, cy + points[0].y * k);
      for (i = 1; i < points.length; i++) {
        ctx.lineTo(cx + points[i].x * k, cy + points[i].y * k);
      }
      ctx.closePath();
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';

      // 先粗后细：外圈亮色路缘 + 内圈主题路面，缩略图里也能看清赛道走向
      ctx.lineWidth = Math.max(2.4, k * 0.10);
      ctx.strokeStyle = 'rgba(233,245,238,0.42)';
      ctx.stroke();
      ctx.lineWidth = Math.max(1.4, k * 0.062);
      ctx.strokeStyle = (theme && theme.road) || '#3c4650';
      ctx.stroke();

      var s = shape.start;
      ctx.beginPath();
      ctx.moveTo(cx + s[0] * k, cy + s[1] * k);
      ctx.lineTo(cx + s[2] * k, cy + s[3] * k);
      ctx.lineWidth = Math.max(1.4, k * 0.045);
      ctx.strokeStyle = '#f0ece3';
      ctx.stroke();
      ctx.globalAlpha = 1;
    }

    roundRect(ctx, box.x, box.y, box.w, box.h, radius);
    ctx.strokeStyle = 'rgba(233,245,238,0.12)';
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.restore();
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

    var pad = Math.round(10 * scale);
    // 缩略图只在卡片够宽够高时出现：小卡片优先保证文字可读
    var previewW = 0;
    var previewH = 0;
    if (card.w >= Math.round(128 * scale) &&
      card.h >= Math.round(96 * scale)) {
      previewH = Math.max(Math.round(24 * scale),
        Math.min(Math.round(52 * scale), Math.round(card.h * 0.32)));
      previewW = Math.round(Math.min(previewH * 1.75, card.w * 0.34));
      previewH = Math.max(1, Math.round(previewW / 1.75));
    }

    // 卡片被压缩时同步缩小字号，避免矮屏上标题和副标题叠在一起
    var nameSize = Math.round(Math.min(16 * scale, card.h * 0.20));
    var small = Math.round(Math.max(7, Math.min(10 * scale, card.h * 0.14)));
    var compact = card.w < Math.round(120 * scale);   // 窄卡片用短标签，避免左右文字重叠
    var nameX = card.x + pad + (previewW ? previewW + Math.round(9 * scale) : 0);
    var blockH = nameSize + Math.round(3 * scale) + small;
    var blockTop = card.y + pad;
    if (previewH > blockH) blockTop += Math.round((previewH - blockH) * 0.5);
    var nameY = blockTop + nameSize * 0.5;
    var subY = blockTop + nameSize + Math.round(3 * scale) + small * 0.5;
    var headerBottom = card.y + pad + Math.max(previewH, blockH);

    if (previewW) {
      drawPreview(ctx, scene, meta, {
        x: card.x + pad,
        y: card.y + pad,
        w: previewW,
        h: previewH
      }, !unlocked);
    }

    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.font = '700 ' + nameSize + 'px ' + FONT;
    ctx.fillStyle = unlocked ? '#f2f7f4' : 'rgba(233,245,238,0.35)';
    ctx.fillText(meta.name, nameX, nameY);
    var nameW = ctx.measureText(meta.name).width;

    ctx.font = '500 ' + small + 'px ' + FONT;
    ctx.fillStyle = 'rgba(233,245,238,0.55)';
    var subText = (meta.difficulty ? meta.difficulty + ' · ' : '') + meta.laps + ' 圈';
    ctx.fillText(subText, nameX, subY);
    var subW = ctx.measureText(subText).width;

    if (unlocked) {
      ctx.font = '500 ' + small + 'px ' + FONT;
      var left = card.x + pad;
      var right = card.x + card.w - pad;
      var rowsTop = headerBottom + Math.round(6 * scale);
      var rowsBottom = card.y + card.h - pad;
      // 三行记录在剩余高度里均匀分布，矮卡片自动压缩行距
      var rowStep = Math.max(small, Math.min(Math.round(24 * scale),
        (rowsBottom - rowsTop) / 3));
      var rowY = rowsTop + ((rowsBottom - rowsTop) - rowStep * 3) * 0.5 + rowStep * 0.5;

      drawRecordRow(ctx, left, right, rowY, compact ? '单圈' : '最佳单圈',
        Kart.formatTime(rec ? rec.bestLap : null), small);
      drawRecordRow(ctx, left, right, rowY + rowStep, compact ? '总成绩' : '最佳总成绩',
        Kart.formatTime(rec ? rec.bestTotal : null), small);

      // 计时赛没有名次，第三行改为展示最佳奖牌
      if (mode === 'time') {
        drawRecordRow(ctx, left, right, rowY + rowStep * 2, '奖牌',
          medalLabel(rec ? rec.bestMedal : null), small);
      } else {
        drawRecordRow(ctx, left, right, rowY + rowStep * 2, compact ? '名次' : '最佳名次',
          rec && rec.bestPlace ? '第 ' + rec.bestPlace + ' 名' : '--', small);
      }

      // 「当前」角标：优先放右上角，被缩略图挤掉时紧跟赛道名，
      // 长赛道名两种位置都放不下时移到标题区右下角，最后由绿色描边兜底
      var tagW = Math.round(38 * scale);
      var tagH = Math.round(18 * scale);
      var tagX = null;
      var tagY = card.y + Math.round(8 * scale);
      if (isCurrent && !compact) {
        var tagRight = card.x + card.w - tagW - Math.round(8 * scale);
        if (nameX + nameW + Math.round(6 * scale) <= tagRight) {
          tagX = tagRight;
        } else if (nameX + nameW + Math.round(6 * scale) + tagW <=
          card.x + card.w - pad) {
          tagX = nameX + nameW + Math.round(6 * scale);
          tagY = nameY - tagH * 0.5;
        } else if (nameX + subW + Math.round(6 * scale) <= tagRight) {
          tagX = tagRight;
          tagY = card.y + pad + Math.max(0, previewH - tagH);
        }
      }
      if (tagX !== null) {
        roundRect(ctx, tagX, tagY, tagW, tagH, tagH * 0.5);
        ctx.fillStyle = 'rgba(123,224,168,0.18)';
        ctx.fill();
        ctx.fillStyle = '#7be0a8';
        ctx.font = '600 ' + Math.round(9 * scale) + 'px ' + FONT;
        ctx.textAlign = 'center';
        ctx.fillText('当前', tagX + tagW * 0.5, tagY + tagH * 0.5 + 0.5);
      }
    } else {
      if (previewW) {
        drawLock(ctx,
          card.x + pad + previewW * 0.5,
          card.y + pad + previewH * 0.5,
          Math.min(previewW, previewH) * 0.62);
      } else {
        drawLock(ctx, card.x + card.w * 0.5,
          card.y + card.h * 0.48, Math.round(34 * scale));
      }
      // 解锁链上一条：按 TRACK_LIST 顺序取，与面板展示顺序无关
      var chainIndex = Kart.TrackRegistry.indexOf(meta.id);
      var prev = Kart.TrackRegistry.list[chainIndex - 1];
      // 计时赛不解锁：明确写「竞速赛」，避免玩家反复刷计时赛却等不到解锁
      // 窄卡片放不下完整句子时用短文案，避免文字溢出卡片
      var lockText = card.w < Math.round(150 * scale)
        ? '竞速赛完赛解锁'
        : '竞速赛完成「' + (prev ? prev.name : '上一关') + '」解锁';
      ctx.textAlign = 'center';
      ctx.font = '500 ' + small + 'px ' + FONT;
      ctx.fillStyle = 'rgba(233,245,238,0.55)';
      ctx.fillText(lockText, card.x + card.w * 0.5, card.y + card.h -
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

      // 车库入口：与模式页签同一行，点击后覆盖在其上
      var g = l.garage;
      roundRect(ctx, g.x, g.y, g.w, g.h, g.h * 0.5);
      ctx.fillStyle = 'rgba(233,245,238,0.08)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(123,224,168,0.42)';
      ctx.lineWidth = 1.2;
      ctx.stroke();
      ctx.textAlign = 'center';
      ctx.fillStyle = '#7be0a8';
      ctx.font = '700 ' + Math.round(12 * scale) + 'px ' + FONT;
      ctx.fillText('车库', g.x + g.w * 0.5, g.y + g.h * 0.5 + 0.5);

      for (var i = 0; i < l.cards.length; i++) {
        drawCard(ctx, scene, l.cards[i], scale, i === scene.menuFocus);
      }

      var active = scene.menuMode || scene.mode || 'race';
      ctx.textAlign = 'center';
      ctx.font = '500 ' + Math.round(10 * scale) + 'px ' + FONT;
      ctx.fillStyle = 'rgba(233,245,238,0.6)';
      ctx.fillText((active === 'time'
        ? '单人计时 · 最佳圈幽灵领跑'
        : '与 3 台 AI 同场竞速') +
        ' · 点卡片或方向键选择 · Enter 开赛 · 点空白返回',
      width * 0.5, l.hintY);

      ctx.restore();
    },

    /**
     * 命中判定
     * @returns {{type:'mode',mode:string}|{type:'track',id:string}|
     *           {type:'garage'}|null}
     */
    hitTest: function (scene, info, x, y) {
      var l = layout(scene, info);
      var g = l.garage;
      if (x >= g.x && x <= g.x + g.w && y >= g.y && y <= g.y + g.h) {
        return { type: 'garage' };
      }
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
