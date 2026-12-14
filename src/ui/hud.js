/*!
 * ui/hud.js — 屏幕空间 UI（不参与世界变换）
 * ---------------------------------------------------------------------------
 * 圈数 / 名次 / 计时 / 速度 / 出界提示 / 3-2-1 倒计时 / 冲线慢动作 / 结算面板。
 */
(function (root) {
  'use strict';

  var Kart = root.Kart || (root.Kart = {});

  var FONT = '-apple-system,"PingFang SC","Microsoft YaHei",sans-serif';

  // 轻提示配色：默认成就绿，道具提示用各自的主题色
  var TOAST_TONES = {
    banana: {
      bg: 'rgba(46,34,8,0.92)',
      border: 'rgba(255,217,79,0.55)',
      text: '#ffd94f'
    },
    nitro: {
      bg: 'rgba(8,30,34,0.92)',
      border: 'rgba(143,232,255,0.55)',
      text: '#8fe8ff'
    }
  };

  function pad2(n) {
    return n < 10 ? '0' + n : String(n);
  }

  /** 秒 → mm:ss.SS */
  function formatTime(seconds) {
    if (seconds === null || seconds === undefined || !isFinite(seconds)) {
      return '--:--.--';
    }
    var total = Math.max(0, seconds);
    var minutes = Math.floor(total / 60);
    var rest = total - minutes * 60;
    var whole = Math.floor(rest);
    var centis = Math.floor((rest - whole) * 100);
    return pad2(minutes) + ':' + pad2(whole) + '.' + pad2(centis);
  }

  var roundRect = Kart.Draw.roundRect;

  function panel(ctx, x, y, w, h) {
    roundRect(ctx, x, y, w, h, Math.min(h * 0.5, 14));
    ctx.fillStyle = 'rgba(6,14,11,0.55)';
    ctx.fill();
  }

  // 出界暗角（按尺寸缓存，避免每帧重建渐变）
  var vignette = { w: 0, h: 0, gradient: null };

  // 第一视角座舱渐变（按尺寸缓存，避免每帧重建）
  var cockpitGradient = { w: 0, h: 0, y: 0, gradient: null };

  function drawOffTrackVignette(ctx, w, h, intensity) {
    if (vignette.w !== w || vignette.h !== h) {
      var cx = w * 0.5;
      var cy = h * 0.5;
      var g = ctx.createRadialGradient(
        cx, cy, Math.min(w, h) * 0.30,
        cx, cy, Math.max(w, h) * 0.70
      );
      g.addColorStop(0, 'rgba(214,64,52,0)');
      g.addColorStop(1, 'rgba(214,64,52,0.45)');
      vignette.w = w;
      vignette.h = h;
      vignette.gradient = g;
    }
    ctx.save();
    ctx.globalAlpha = intensity;
    ctx.fillStyle = vignette.gradient;
    ctx.fillRect(0, 0, w, h);
    ctx.restore();
  }

  function easeOutCubic(t) {
    var p = 1 - t;
    return 1 - p * p * p;
  }

  /**
   * 左上四连按钮的统一尺寸：窄屏 / 近方屏改用紧凑宽度，
   * 避免按钮组与顶部中央的计时面板重叠（如 568×320、900×800）。
   */
  function topButtonMetrics(info, config) {
    var scale = Kart.Draw.uiScale(info);
    var compact = info.width < Math.round(620 * scale);
    return {
      scale: scale,
      width: Math.round((compact ? 40 : 52) * scale),
      gap: Math.round((compact ? 4 : 6) * scale),
      margin: Math.round(12 * scale),
      offset: config.debug.showFps ? Math.round(26 * scale) : 0
    };
  }

  /** 操作说明入口按钮（左上角最左，帧率下方），绘制与命中判定共用 */
  function helpButtonRect(info, config) {
    var m = topButtonMetrics(info, config);
    return {
      x: m.margin,
      y: m.margin + m.offset,
      w: m.width,
      h: Math.round(22 * m.scale)
    };
  }

  /** 设置入口按钮（紧挨操作按钮右侧），绘制与命中判定共用 */
  function settingsButtonRect(info, config) {
    var m = topButtonMetrics(info, config);
    var help = helpButtonRect(info, config);
    return {
      x: help.x + help.w + m.gap,
      y: help.y,
      w: m.width,
      h: help.h
    };
  }

  /** 赛道选择入口按钮（紧挨设置按钮右侧），绘制与命中判定共用 */
  function trackButtonRect(info, config) {
    var m = topButtonMetrics(info, config);
    var settings = settingsButtonRect(info, config);
    return {
      x: settings.x + settings.w + m.gap,
      y: settings.y,
      w: m.width,
      h: settings.h
    };
  }

  /** 暂停入口按钮（左上按钮组最右），绘制与命中判定共用 */
  function pauseButtonRect(info, config) {
    var m = topButtonMetrics(info, config);
    var track = trackButtonRect(info, config);
    return {
      x: track.x + track.w + m.gap,
      y: track.y,
      w: m.width,
      h: track.h
    };
  }

  /**
   * 顶部入口的实际命中区：视觉高度只有 22px，上下各扩 11px，
   * 达到约 44px 的触控推荐高度；横向保持原宽，避免相邻按钮命中区互相覆盖。
   */
  function topHitRect(rect, info) {
    var pad = Math.round(11 * Kart.Draw.uiScale(info));
    return {
      x: rect.x,
      y: rect.y - pad,
      w: rect.w,
      h: rect.h + pad * 2
    };
  }

  /** 顶部入口命中判定：which = help | settings | track | pause */
  function topButtonHit(which, info, config, x, y) {
    var rect;
    if (which === 'help') rect = helpButtonRect(info, config);
    else if (which === 'settings') rect = settingsButtonRect(info, config);
    else if (which === 'track') rect = trackButtonRect(info, config);
    else rect = pauseButtonRect(info, config);
    return hit(topHitRect(rect, info), x, y);
  }

  /** 操作说明内容：[操作, 手机 / 桌面按键]（桌面按键按当前自定义键位动态生成） */
  var HELP_ROW_COUNT = 12;

  function actionLabel(scene, action) {
    var keymap = (scene && scene.settings && scene.settings.keymap) || {};
    if (keymap[action]) return Kart.InputController.keyName(keymap[action]);
    var defaults = (Kart.CONFIG.input.defaults || {})[action] || [];
    var names = [];
    for (var i = 0; i < defaults.length; i++) {
      names.push(Kart.InputController.keyName(defaults[i]));
    }
    return names.join(' / ') || '--';
  }

  function helpRows(scene) {
    return [
      ['转向', '屏幕左/右半区　·　' + actionLabel(scene, 'left') +
        ' / ' + actionLabel(scene, 'right')],
      ['自动油门', '无需按住加速键 · 车辆持续给油'],
      ['漂移', '按住底部「漂移」　·　' + actionLabel(scene, 'drift') +
        '（越久越强，松手加速）'],
      ['起步加速', '倒计时最后 1 秒按住漂移键'],
      ['氮气', '按住右下「氮气」　·　' + actionLabel(scene, 'nitro')],
      ['倒车', '按住左下「倒车」　·　' + actionLabel(scene, 'reverse') +
        '（可减速 / 掉头）'],
      ['道具', '拾取后点「道具」　·　' + actionLabel(scene, 'item') +
        '（最多存 2 个）'],
      ['视角 / 设置', '设置面板：视角（跟随 / 第一视角）、按键、音效与难度'],
      ['暂停', '左上「暂停」　·　Esc / P'],
      ['重开', '暂停菜单「重来」　·　R（随时重开）'],
      ['换赛道', '左上「赛道」　·　面板内方向键选择、Enter 开赛'],
      ['车库', '赛道面板「车库」　·　暂停菜单「车库」']
    ];
  }

  // 奖牌等级：1 金 / 2 银 / 3 铜
  var MEDALS = {
    1: { name: '金牌', color: '#f0c86a' },
    2: { name: '银牌', color: '#cfd8e3' },
    3: { name: '铜牌', color: '#d08a5a' }
  };

  /** 操作说明遮罩几何：卡片 + 关闭按钮 */
  function helpLayout(info) {
    var scale = Kart.Draw.uiScale(info);
    var inset = Math.round(18 * scale);
    // 行高自适应：行数较多或屏幕较矮时压缩，保证整张卡片始终完整可见
    var fitRowH = Math.floor((info.height - Math.round(170 * scale)) /
      HELP_ROW_COUNT);
    var rowH = Math.max(Math.round(14 * scale),
      Math.min(Math.round(25 * scale), fitRowH));
    var btnW = Math.round(120 * scale);
    var btnH = Math.round(32 * scale);
    var cardW = Math.min(info.width - Math.round(32 * scale), Math.round(430 * scale));
    var cardH = Math.round(54 * scale) + HELP_ROW_COUNT * rowH +
      Math.round(44 * scale) + btnH + Math.round(18 * scale);
    var x = Math.round((info.width - cardW) * 0.5);
    var y = Math.round((info.height - cardH) * 0.5);
    var firstRowY = y + Math.round(76 * scale);

    return {
      scale: scale,
      x: x,
      y: y,
      cardW: cardW,
      cardH: cardH,
      inset: inset,
      rowH: rowH,
      firstRowY: firstRowY,
      labelW: Math.round(54 * scale),
      hintY: firstRowY + HELP_ROW_COUNT * rowH + Math.round(12 * scale),
      close: {
        x: Math.round((info.width - btnW) * 0.5),
        y: y + cardH - btnH - Math.round(16 * scale),
        w: btnW,
        h: btnH
      }
    };
  }

  /** 暂停菜单几何：标题卡片 + 2×2 按钮 + 成就 / 车库入口（绘制与命中判定共用） */
  function pauseLayout(info) {
    var scale = Kart.Draw.uiScale(info);
    var inset = Math.round(18 * scale);
    var gap = Math.round(10 * scale);
    var btnH = Math.round(34 * scale);
    var cardW = Math.min(info.width - Math.round(32 * scale), Math.round(320 * scale));
    var cardH = Math.round(86 * scale) + btnH * 3 + gap * 2 + inset;
    var x = Math.round((info.width - cardW) * 0.5);
    var y = Math.round((info.height - cardH) * 0.5);
    var btnW = Math.round((cardW - inset * 2 - gap) * 0.5);
    var rowY = y + Math.round(72 * scale);

    return {
      scale: scale,
      x: x,
      y: y,
      cardW: cardW,
      cardH: cardH,
      cont: {
        x: x + inset,
        y: rowY,
        w: btnW,
        h: btnH
      },
      restart: {
        x: x + inset + btnW + gap,
        y: rowY,
        w: btnW,
        h: btnH
      },
      tracks: {
        x: x + inset,
        y: rowY + btnH + gap,
        w: btnW,
        h: btnH
      },
      settings: {
        x: x + inset + btnW + gap,
        y: rowY + btnH + gap,
        w: btnW,
        h: btnH
      },
      achievements: {
        x: x + inset,
        y: rowY + (btnH + gap) * 2,
        w: btnW,
        h: btnH
      },
      garage: {
        x: x + inset + btnW + gap,
        y: rowY + (btnH + gap) * 2,
        w: btnW,
        h: btnH
      }
    };
  }

  /** 结算面板几何：卡片与按钮（有幽灵时多一个「回放」），绘制与命中判定共用 */
  function resultsLayout(scene, info) {
    var racer = scene.playerRacer;
    var scale = Kart.Draw.uiScale(info);
    var rows = 4 + racer.lapTimes.length;   // 奖牌 + 总用时 + 最佳单圈 + 目标差距 + 各圈
    var unlocked = !!(scene.lastResult && scene.lastResult.unlockedTrack);
    var cardW = Math.min(info.width - Math.round(32 * scale), Math.round(300 * scale));
    var btnH = Math.round(32 * scale);
    var inset = Math.round(16 * scale);
    var gap = Math.round(10 * scale);
    var replay = !!scene.canReplay;
    var count = replay ? 3 : 2;

    // 行高按可用高度自适应，矮屏上保证整张结算卡完整可见
    var baseH = Math.round(78 * scale) +
      (unlocked ? Math.round(22 * scale) : 0) + btnH + Math.round(30 * scale);
    var maxRowsH = info.height - Math.round(16 * scale) - baseH;
    var rowH = Math.max(Math.round(14 * scale),
      Math.min(Math.round(21 * scale),
        Math.floor(maxRowsH / Math.max(1, rows))));

    var cardH = baseH + rows * rowH;
    var x = Math.round((info.width - cardW) * 0.5);
    var y = Math.round((info.height - cardH) * 0.5);
    var btnW = Math.round((cardW - inset * 2 - gap * (count - 1)) / count);
    var btnY = y + cardH - inset - btnH;

    return {
      scale: scale,
      rowH: rowH,
      inset: inset,
      cardW: cardW,
      cardH: cardH,
      x: x,
      y: y,
      card: { x: x, y: y, w: cardW, h: cardH },
      restart: { x: x + inset, y: btnY, w: btnW, h: btnH },
      tracks: { x: x + inset + btnW + gap, y: btnY, w: btnW, h: btnH },
      replay: replay
        ? { x: x + inset + (btnW + gap) * 2, y: btnY, w: btnW, h: btnH }
        : null
    };
  }

  function hit(rect, x, y, pad) {
    var p = pad || 0;
    return x >= rect.x - p && x <= rect.x + rect.w + p &&
      y >= rect.y - p && y <= rect.y + rect.h + p;
  }

  /** 面板按钮命中：在视觉矩形外扩 4px，32~34px 高的按钮也能更好点中 */
  function hitButton(rect, info, x, y) {
    return hit(rect, x, y, Math.round(4 * Kart.Draw.uiScale(info)));
  }

  function drawButton(ctx, rect, label, primary, scale) {
    roundRect(ctx, rect.x, rect.y, rect.w, rect.h, rect.h * 0.5);
    if (primary) {
      ctx.fillStyle = '#7be0a8';
      ctx.fill();
      ctx.fillStyle = '#062018';
    } else {
      ctx.fillStyle = 'rgba(233,245,238,0.08)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(233,245,238,0.28)';
      ctx.lineWidth = 1.2;
      ctx.stroke();
      ctx.fillStyle = 'rgba(233,245,238,0.85)';
    }
    ctx.textAlign = 'center';
    ctx.font = '700 ' + Math.round(12 * scale) + 'px ' + FONT;
    ctx.fillText(label, rect.x + rect.w * 0.5, rect.y + rect.h * 0.5 + 0.5);
  }

  var HUD = {
    draw: function (ctx, scene, info) {
      var config = scene.config;
      var width = info.width;
      var height = info.height;
      var player = scene.player;
      var race = scene.race;
      var racer = scene.playerRacer;

      // 小屏保持 1 倍，大屏适度放大，避免桌面端字太小
      var scale = Kart.Draw.uiScale(info);
      var fontSize = Math.round(12 * scale);
      var pillH = Math.round(22 * scale);
      var padX = Math.round(10 * scale);
      var margin = Math.round(12 * scale);
      var topPanelBottom = margin + Math.round(56 * scale);

      ctx.save();
      ctx.textBaseline = 'middle';

      /* ---- 出界：屏幕边缘泛红，提示"正在被惩罚"（减少动态效果时关闭暗角） ---- */
      if (player && player.offTrack &&
        !(scene.settings && scene.settings.reducedMotion)) {
        drawOffTrackVignette(ctx, width, height,
          Math.min(0.75, 0.4 + player.offTrackTime * 0.7));
      }

      /* ---- 顶部中央：名次 + 圈数 + 当前圈计时 ---- */
      if (race && racer) {
        var lapLabel = (scene.mode === 'time'
          ? '计时赛'
          : '第 ' + (racer.place || 1) + ' 名') + ' · LAP ' +
          Math.min(racer.lap + 1, race.totalLaps) + '/' + race.totalLaps;
        var lapTime = race.currentLapTime(racer);
        var lapFont = Math.round(10 * scale);
        var timeFont = Math.round(19 * scale);

        ctx.font = '600 ' + lapFont + 'px ' + FONT;
        var lapLabelW = ctx.measureText(lapLabel).width;
        ctx.font = '700 ' + timeFont + 'px ' + FONT;
        var lapTimeW = ctx.measureText(formatTime(lapTime)).width;
        var panelW = Math.max(lapLabelW, lapTimeW) + padX * 2.6;
        var panelH = Math.round(48 * scale);
        var panelX = width * 0.5 - panelW * 0.5;

        panel(ctx, panelX, margin, panelW, panelH);
        ctx.textAlign = 'center';
        ctx.fillStyle = 'rgba(233,245,238,0.55)';
        ctx.font = '600 ' + lapFont + 'px ' + FONT;
        ctx.fillText(lapLabel, width * 0.5, margin + panelH * 0.3);
        ctx.fillStyle = '#f2f7f4';
        ctx.font = '700 ' + timeFont + 'px ' + FONT;
        ctx.fillText(formatTime(lapTime), width * 0.5, margin + panelH * 0.72);

        topPanelBottom = margin + panelH;

        /* ---- 右上：总用时 / 最佳单圈 / 计时赛 PB 差分 ---- */
        var rowFont = Math.round(11 * scale);
        var rowH = Math.round(15 * scale);
        var rows = [
          { text: '总 ' + formatTime(race.totalTime(racer)) },
          { text: '最佳 ' + formatTime(racer.bestLap) }
        ];
        if (scene.mode === 'time' && typeof scene.pbDelta === 'number' &&
          isFinite(scene.pbDelta)) {
          var delta = scene.pbDelta;
          rows.push({
            text: 'PB ' + (delta <= 0 ? '-' : '+') +
              Math.abs(delta).toFixed(2) + 's',
            color: delta <= 0 ? '#7be0a8' : '#ef7b6a'
          });
        }
        ctx.font = '500 ' + rowFont + 'px ' + FONT;
        var rowW = 0;
        for (var r = 0; r < rows.length; r++) {
          rowW = Math.max(rowW, ctx.measureText(rows[r].text).width);
        }
        var infoW = rowW + padX * 2;
        var infoH = rowH * rows.length + Math.round(8 * scale);
        var infoX = width - infoW - margin;
        panel(ctx, infoX, margin, infoW, infoH);
        scene._topRightPanelBottom = margin + infoH;
        ctx.textAlign = 'left';
        for (var i = 0; i < rows.length; i++) {
          ctx.fillStyle = rows[i].color || 'rgba(233,245,238,0.82)';
          ctx.fillText(rows[i].text, infoX + padX,
            margin + Math.round(4 * scale) + rowH * (i + 0.5));
        }
      }

      /* ---- 左上：帧率（调试） ---- */
      if (config.debug.showFps) {
        var fps = Math.round(info.fps || 0);
        var fpsText = 'FPS ' + fps;
        ctx.font = '600 ' + Math.round(10 * scale) + 'px ' + FONT;
        var fpsW = ctx.measureText(fpsText).width + padX * 1.6;
        var fpsH = Math.round(20 * scale);
        panel(ctx, margin, margin, fpsW, fpsH);
        ctx.fillStyle = fps >= 50 ? '#7be0a8' : (fps >= 30 ? '#f0c86a' : '#ef7b6a');
        ctx.textAlign = 'left';
        ctx.fillText(fpsText, margin + padX * 0.8, margin + fpsH * 0.5 + 0.5);
      }

      /* ---- 左上：操作说明入口 ---- */
      var helpBtn = helpButtonRect(info, config);
      roundRect(ctx, helpBtn.x, helpBtn.y, helpBtn.w, helpBtn.h, helpBtn.h * 0.5);
      ctx.fillStyle = 'rgba(6,14,11,0.55)';
      ctx.fill();
      ctx.fillStyle = 'rgba(233,245,238,0.72)';
      ctx.font = '600 ' + Math.round(11 * scale) + 'px ' + FONT;
      ctx.textAlign = 'center';
      ctx.fillText('操作', helpBtn.x + helpBtn.w * 0.5,
        helpBtn.y + helpBtn.h * 0.5 + 0.5);

      /* ---- 左上：设置入口 ---- */
      var settingsBtn = settingsButtonRect(info, config);
      roundRect(ctx, settingsBtn.x, settingsBtn.y, settingsBtn.w, settingsBtn.h,
        settingsBtn.h * 0.5);
      ctx.fillStyle = 'rgba(6,14,11,0.55)';
      ctx.fill();
      ctx.fillStyle = 'rgba(233,245,238,0.72)';
      ctx.font = '600 ' + Math.round(11 * scale) + 'px ' + FONT;
      ctx.textAlign = 'center';
      ctx.fillText('设置', settingsBtn.x + settingsBtn.w * 0.5,
        settingsBtn.y + settingsBtn.h * 0.5 + 0.5);

      /* ---- 左上：赛道选择入口 ---- */
      var trackBtn = trackButtonRect(info, config);
      roundRect(ctx, trackBtn.x, trackBtn.y, trackBtn.w, trackBtn.h, trackBtn.h * 0.5);
      ctx.fillStyle = 'rgba(6,14,11,0.55)';
      ctx.fill();
      ctx.fillStyle = 'rgba(233,245,238,0.72)';
      ctx.font = '600 ' + Math.round(11 * scale) + 'px ' + FONT;
      ctx.textAlign = 'center';
      ctx.fillText('赛道', trackBtn.x + trackBtn.w * 0.5,
        trackBtn.y + trackBtn.h * 0.5 + 0.5);

      /* ---- 左上：暂停入口 ---- */
      var pauseBtn = pauseButtonRect(info, config);
      roundRect(ctx, pauseBtn.x, pauseBtn.y, pauseBtn.w, pauseBtn.h, pauseBtn.h * 0.5);
      ctx.fillStyle = 'rgba(6,14,11,0.55)';
      ctx.fill();
      ctx.fillStyle = 'rgba(233,245,238,0.72)';
      ctx.font = '600 ' + Math.round(11 * scale) + 'px ' + FONT;
      ctx.textAlign = 'center';
      ctx.fillText('暂停', pauseBtn.x + pauseBtn.w * 0.5,
        pauseBtn.y + pauseBtn.h * 0.5 + 0.5);

      /* ---- 最后一圈横幅 ---- */
      if (scene.lastLapFlash > 0) {
        var lapTotal = 2.2;
        var lapProgress = 1 - scene.lastLapFlash / lapTotal;
        var lapAlpha = lapProgress < 0.08
          ? lapProgress / 0.08
          : (lapProgress > 0.7 ? (1 - lapProgress) / 0.3 : 1);
        var lapSize = Math.round(30 * scale *
          (0.92 + 0.08 * easeOutCubic(Math.min(1, lapProgress / 0.2))));

        ctx.save();
        ctx.globalAlpha = Math.max(0, lapAlpha);
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = '800 ' + lapSize + 'px ' + FONT;
        ctx.lineWidth = Math.max(3, lapSize * 0.09);
        ctx.lineJoin = 'round';
        ctx.strokeStyle = 'rgba(5,13,10,0.62)';
        ctx.strokeText('最后一圈', width * 0.5, height * 0.21);
        ctx.fillStyle = '#f0c86a';
        ctx.fillText('最后一圈', width * 0.5, height * 0.21);
        ctx.restore();
      }

      /* ---- 名次变化提示 ---- */
      if (scene.placeFlash && scene.placeFlash.t > 0) {
        var pfTotal = scene.placeFlash.total || 1.2;
        var pfProgress = 1 - scene.placeFlash.t / pfTotal;
        var pfAlpha = pfProgress < 0.1
          ? pfProgress / 0.1
          : (1 - Math.max(0, pfProgress - 0.55) / 0.45);
        var overtake = scene.placeFlash.dir > 0;

        ctx.save();
        ctx.globalAlpha = Math.max(0, pfAlpha);
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = '700 ' + Math.round(16 * scale) + 'px ' + FONT;
        ctx.lineWidth = Math.max(2, 3 * scale);
        ctx.lineJoin = 'round';
        ctx.strokeStyle = 'rgba(5,13,10,0.6)';
        ctx.strokeText(overtake ? '↑ 超越' : '↓ 被超越',
          width * 0.5, height * 0.28);
        ctx.fillStyle = overtake ? '#7be0a8' : '#ef7b6a';
        ctx.fillText(overtake ? '↑ 超越' : '↓ 被超越',
          width * 0.5, height * 0.28);
        ctx.restore();
      }

      /* ---- 导弹来袭：玩家周围红色方向箭头 + 顶部提示 ---- */
      if (scene.missileWarning && player) {
        var warn = scene.missileWarning;
        var nowMs = scene.adapter ? scene.adapter.now() : 0;
        var pulse = 0.6 + 0.4 * Math.abs(Math.sin(nowMs * 0.011));
        var firstPerson = scene._isFirstPerson && scene._isFirstPerson();
        var playerScreen = firstPerson
          ? { x: width * 0.5, y: height * 0.62 }
          : scene.camera.worldToScreen(player.x, player.y, {});
        var ringR = Math.min(width, height) * (firstPerson ? 0.14 : 0.17);
        // 跟随视角按相机旋转修正；驾驶员视角按「导弹相对车头的方位」换算到屏幕
        var warnAngle = firstPerson
          ? warn.angle - player.angle - Math.PI * 0.5
          : warn.angle + (scene.camera ? (scene.camera.rotation || 0) : 0);
        var arrowX = playerScreen.x + Math.cos(warnAngle) * ringR;
        var arrowY = playerScreen.y + Math.sin(warnAngle) * ringR;

        ctx.save();
        ctx.globalAlpha = pulse * 0.55;
        ctx.beginPath();
        ctx.arc(playerScreen.x, playerScreen.y, ringR, 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(239,90,70,0.55)';
        ctx.lineWidth = 2;
        ctx.stroke();

        ctx.globalAlpha = pulse;
        ctx.translate(arrowX, arrowY);
        ctx.rotate(warnAngle);
        ctx.beginPath();
        ctx.moveTo(9 * scale, 0);
        ctx.lineTo(-6 * scale, -7 * scale);
        ctx.lineTo(-6 * scale, 7 * scale);
        ctx.closePath();
        ctx.fillStyle = '#ff5f4a';
        ctx.fill();
        ctx.restore();

        var warnLabel = '导弹来袭 · ' + Math.max(1, Math.round(warn.dist)) + 'm';
        ctx.font = '700 ' + Math.round(12 * scale) + 'px ' + FONT;
        var warnW = ctx.measureText(warnLabel).width + padX * 2.2;
        var warnBoxH = Math.round(24 * scale);
        var warnY = height * 0.35;
        roundRect(ctx, width * 0.5 - warnW * 0.5, warnY - warnBoxH * 0.5,
          warnW, warnBoxH, warnBoxH * 0.5);
        ctx.fillStyle = 'rgba(130,28,22,0.82)';
        ctx.fill();
        ctx.fillStyle = '#ffd9cc';
        ctx.textAlign = 'center';
        ctx.fillText(warnLabel, width * 0.5, warnY + 0.5);
      }

      /* ---- 出界提示：放在顶部面板下方，避开底部漂移键 ---- */
      if (player && player.offTrack) {
        var warnSize = Math.round(12 * scale);
        var warnText = '出界 · 减速中';
        var warnH = Math.round(22 * scale);
        ctx.font = '600 ' + warnSize + 'px ' + FONT;
        var warnW = ctx.measureText(warnText).width + padX * 2;
        var warnY = topPanelBottom + Math.round(8 * scale);
        roundRect(ctx, width * 0.5 - warnW * 0.5, warnY, warnW, warnH, warnH * 0.5);
        ctx.fillStyle = 'rgba(120,28,22,0.78)';
        ctx.fill();
        ctx.fillStyle = '#ffd9cc';
        ctx.textAlign = 'center';
        ctx.fillText(warnText, width * 0.5, warnY + warnH * 0.5 + 0.5);
      }

      /* ---- 底部中央：速度 ---- */
      if (player) {
        var kmh = Math.round(Math.abs(player.forwardSpeed) * 3.6);
        var bigSize = Math.round(26 * scale);
        var speedText = String(kmh);
        ctx.font = '700 ' + bigSize + 'px ' + FONT;
        var numW = ctx.measureText(speedText).width;
        ctx.font = '500 ' + Math.round(10 * scale) + 'px ' + FONT;
        var unitW = ctx.measureText('km/h').width;
        var boxW = numW + unitW + padX * 3;
        var boxH = Math.round(40 * scale);
        var boxX = width * 0.5 - boxW * 0.5;
        var boxY = height - margin - boxH;

        roundRect(ctx, boxX, boxY, boxW, boxH, boxH * 0.5);
        ctx.fillStyle = 'rgba(6,14,11,0.5)';
        ctx.fill();

        ctx.textAlign = 'left';
        ctx.fillStyle = player.nitroActive
          ? '#9ee8ff'
          : (player.boostTime > 0
            ? '#7be0a8'
            : (player.offTrack ? '#f0a26a' : '#e9f5ee'));
        ctx.font = '700 ' + bigSize + 'px ' + FONT;
        ctx.fillText(speedText, boxX + padX * 1.4, boxY + boxH * 0.5 + 1);
        ctx.fillStyle = 'rgba(233,245,238,0.55)';
        ctx.font = '500 ' + Math.round(10 * scale) + 'px ' + FONT;
        var unitText = player.forwardSpeed < -0.5 ? '倒车' : 'km/h';
        ctx.fillText(unitText, boxX + padX * 1.4 + numW + 4, boxY + boxH * 0.5 + 2);
      }

      ctx.restore();
    },

    /** 3-2-1 + GO! 覆盖层 */
    drawCountdown: function (ctx, scene, info) {
      var race = scene.race;
      if (!race) return;
      var showingGo = race.state === 'racing' && race.goTimer > 0;
      if (race.state !== 'countdown' && !showingGo) return;

      var width = info.width;
      var height = info.height;
      var cx = width * 0.5;
      var cy = height * 0.32;
      var baseSize = Math.min(width * 0.13, height * 0.26);
      // 首次进入：音频尚未解锁，倒计时先停在「准备」，等手势后再完整播放 3/2/1
      var waiting = race.state === 'countdown' && !!scene.waitingStart;

      var label, progress, color;
      if (race.state === 'countdown') {
        label = waiting ? '准备' : String(Math.max(1, Math.ceil(race.countdown)));
        progress = waiting ? 0.5 : 1 - (race.countdown - Math.floor(race.countdown));
        color = waiting ? '#7be0a8' : '#f2f7f4';
      } else {
        label = 'GO!';
        progress = 1 - race.goTimer / scene.config.race.goFlash;
        color = '#7be0a8';
      }
      progress = Math.max(0, Math.min(1, progress));

      var textScale = waiting ? 1 : (race.state === 'countdown'
        ? 1.35 - 0.35 * easeOutCubic(progress)
        : 1 + 0.4 * progress);
      var alpha = waiting ? 1 : (race.state === 'countdown'
        ? (progress < 0.12
          ? progress / 0.12                       // 出现：快速淡入
          : (progress > 0.85 ? (1 - progress) / 0.15 : 1)) // 消失：最后 15% 淡出
        : 1 - progress);
      var fontSizePx = Math.round(baseSize * textScale);

      ctx.save();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.globalAlpha = Math.max(0, alpha);

      // 描边字：不遮挡赛道细节，同时保证任何背景下可读
      ctx.font = '800 ' + fontSizePx + 'px ' + FONT;
      ctx.lineWidth = Math.max(3, fontSizePx * 0.09);
      ctx.strokeStyle = 'rgba(5,13,10,0.62)';
      ctx.lineJoin = 'round';
      ctx.strokeText(label, cx, cy);
      ctx.fillStyle = color;
      ctx.fillText(label, cx, cy);

      var subScale = Kart.Draw.uiScale(info);
      var subSize = Math.round(12 * subScale);

      if (race.state === 'countdown') {
        // 按触控按钮的实际位置收拢文字：手机横屏高度较矮时，
        // 固定比例坐标会压到漂移键上
        var controlLayout = Kart.ControlLayout.compute(
          scene.config, width, height,
          !!(scene.settings && scene.settings.leftHanded)
        );
        var driftTop = controlLayout.drift.y - controlLayout.driftRadius;
        var promptY = Math.min(height * 0.66, driftTop - Math.round(12 * subScale));
        var hintY = Math.min(height * 0.59, promptY - Math.round(22 * subScale));
        var modeY = Math.min(height * 0.53, hintY - Math.round(22 * subScale));

        // 放在倒计时数字下方、底部按钮上方，避免压住漂移键
        ctx.globalAlpha = 0.8;
        ctx.fillStyle = '#cfe8da';
        ctx.font = '600 ' + subSize + 'px ' + FONT;
        ctx.fillText(scene.track.name + '  ·  ' +
          (scene.mode === 'time' ? '计时赛' : '竞速赛') + '  ·  ' +
          race.totalLaps + ' 圈', cx, modeY);

        ctx.globalAlpha = 0.62;
        ctx.font = '500 ' + subSize + 'px ' + FONT;
        ctx.fillText('左右转向 · 底部漂移 / 道具 · 两侧倒车 / 氮气', cx, hintY);

        // 首次进入：提示先给一次手势，解锁音频后倒计时才会完整发声
        if (waiting) {
          ctx.globalAlpha = 0.95;
          ctx.fillStyle = '#7be0a8';
          ctx.font = '700 ' + subSize + 'px ' + FONT;
          ctx.fillText('点击屏幕 / 按任意键发车', cx, promptY);
        } else if (race.countdown <= scene.config.race.startBoost.window) {
          // 起步加速窗口：最后 1 秒提示按住漂移键
          var boostReady = scene.rocketArmed && scene.input.drift;
          ctx.globalAlpha = 0.95;
          ctx.fillStyle = boostReady ? '#7be0a8' : '#ffd9a0';
          ctx.font = '700 ' + subSize + 'px ' + FONT;
          ctx.fillText(boostReady
            ? '起步加速已就绪'
            : '按住漂移键 · 起步加速', cx, promptY);
        }
      }

      ctx.restore();
    },

    /** 起步成功的短暂提示（GO 后淡出） */
    drawStartBoostFlash: function (ctx, scene, info) {
      if (!(scene.startBoostFlash > 0)) return;

      var total = scene.config.race.startBoost.flash;
      var progress = 1 - scene.startBoostFlash / total;
      var alpha = progress < 0.12
        ? progress / 0.12
        : (1 - Math.max(0, progress - 0.55) / 0.45);
      var scale = Kart.Draw.uiScale(info);
      var size = Math.round(18 * scale);

      ctx.save();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.globalAlpha = Math.max(0, alpha);
      ctx.font = '700 ' + size + 'px ' + FONT;
      ctx.lineWidth = Math.max(2, size * 0.16);
      ctx.lineJoin = 'round';
      ctx.strokeStyle = 'rgba(5,13,10,0.6)';
      ctx.strokeText('起步加速!', info.width * 0.5, info.height * 0.44);
      ctx.fillStyle = '#7be0a8';
      ctx.fillText('起步加速!', info.width * 0.5, info.height * 0.44);
      ctx.restore();
    },

    /** 冲线慢动作期间的 FINISH 字样 */
    drawFinishFlash: function (ctx, scene, info) {
      if (!scene.slowMo || scene.slowMo <= 0) return;
      var total = scene.config.effects.slowMoDuration;
      var progress = 1 - scene.slowMo / total;

      var width = info.width;
      var height = info.height;
      var size = Math.min(width * 0.16, height * 0.22);

      ctx.save();
      ctx.globalAlpha = Math.min(1, progress * 3) * (1 - Math.max(0, progress - 0.7) / 0.3 * 0.5);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = '800 ' + Math.round(size) + 'px ' + FONT;
      ctx.lineWidth = Math.max(3, size * 0.08);
      ctx.lineJoin = 'round';
      ctx.strokeStyle = 'rgba(5,13,10,0.6)';
      ctx.strokeText('FINISH', width * 0.5, height * 0.3);
      ctx.fillStyle = '#7be0a8';
      ctx.fillText('FINISH', width * 0.5, height * 0.3);
      ctx.restore();
    },

    /** 轻提示（赛道按需加载时显示，避免白屏观感） */
    drawLoading: function (ctx, info, text) {
      var scale = Kart.Draw.uiScale(info);
      var font = '600 ' + Math.round(12 * scale) + 'px ' + FONT;
      ctx.save();
      ctx.font = font;
      ctx.textBaseline = 'middle';
      var w = ctx.measureText(text).width + Math.round(30 * scale);
      var h = Math.round(32 * scale);
      var x = (info.width - w) * 0.5;
      var y = (info.height - h) * 0.5;
      roundRect(ctx, x, y, w, h, h * 0.5);
      ctx.fillStyle = 'rgba(4,10,8,0.74)';
      ctx.fill();
      ctx.fillStyle = 'rgba(233,245,238,0.85)';
      ctx.textAlign = 'center';
      ctx.fillText(text, info.width * 0.5, y + h * 0.5 + 0.5);
      ctx.restore();
    },

    /** 暂停菜单：继续 / 重来 / 换赛道 / 设置（Esc / P 也可继续） */
    drawPauseOverlay: function (ctx, scene, info) {
      var width = info.width;
      var height = info.height;
      var l = pauseLayout(info);
      var scale = l.scale;

      ctx.save();
      ctx.fillStyle = 'rgba(4,10,8,0.66)';
      ctx.fillRect(0, 0, width, height);

      roundRect(ctx, l.x, l.y, l.cardW, l.cardH, Math.round(16 * scale));
      ctx.fillStyle = 'rgba(8,18,14,0.96)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(123,224,168,0.32)';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = '800 ' + Math.round(22 * scale) + 'px ' + FONT;
      ctx.fillStyle = '#f2f7f4';
      ctx.fillText('已暂停', width * 0.5, l.y + Math.round(26 * scale));

      ctx.font = '500 ' + Math.round(10 * scale) + 'px ' + FONT;
      ctx.fillStyle = 'rgba(233,245,238,0.55)';
      ctx.fillText('Esc / P 继续 · 当前模式：' +
        (scene.mode === 'time' ? '计时赛' : '竞速赛'),
      width * 0.5, l.y + Math.round(50 * scale));

      drawButton(ctx, l.cont, '继续', true, scale);
      drawButton(ctx, l.restart, '重来', false, scale);
      drawButton(ctx, l.tracks, '换赛道', false, scale);
      drawButton(ctx, l.settings, '设置', false, scale);
      drawButton(ctx, l.achievements, '成就与统计', false, scale);
      drawButton(ctx, l.garage, '车库', false, scale);
      ctx.restore();
    },

    /** 操作说明遮罩：手机 / 桌面按键对照（点击任意处关闭） */
    drawHelpOverlay: function (ctx, info, scene) {
      var l = helpLayout(info);
      var scale = l.scale;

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
      ctx.fillText('操作说明', info.width * 0.5, l.y + Math.round(28 * scale));

      // 分隔线
      var lineY = l.y + Math.round(48 * scale);
      ctx.strokeStyle = 'rgba(255,255,255,0.08)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(l.x + l.inset, lineY);
      ctx.lineTo(l.x + l.cardW - l.inset, lineY);
      ctx.stroke();

      // 行：操作名 | 手机 / 桌面按键
      var labelFont = '600 ' + Math.round(11 * scale) + 'px ' + FONT;
      var valueFont = '500 ' + Math.round(11 * scale) + 'px ' + FONT;
      ctx.textAlign = 'left';
      var rows = helpRows(scene);
      for (var i = 0; i < rows.length; i++) {
        var rowY = l.firstRowY + i * l.rowH;
        ctx.fillStyle = 'rgba(233,245,238,0.55)';
        ctx.font = labelFont;
        ctx.fillText(rows[i][0], l.x + l.inset, rowY);
        ctx.fillStyle = '#e9f5ee';
        ctx.font = valueFont;
        ctx.fillText(rows[i][1], l.x + l.inset + l.labelW, rowY);
      }

      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(233,245,238,0.6)';
      ctx.font = '500 ' + Math.round(11 * scale) + 'px ' + FONT;
      var hint = '点击任意处关闭';
      if (scene && scene.settings && scene.settings.leftHanded) {
        hint = '左手布局：按钮已镜像 · 点击任意处关闭';
      }
      ctx.fillText(hint, info.width * 0.5, l.hintY);

      drawButton(ctx, l.close, '知道了', true, scale);
      ctx.restore();
    },

    /** 驾驶员视角：引擎盖 + 仪表台 + 方向盘（屏幕空间，绘制在 HUD 与触控键之下） */
    drawCockpit: function (ctx, scene, info) {
      var scale = Kart.Draw.uiScale(info);
      var cfg = scene.config.camera.firstPerson;
      var h = Math.max(Math.round(cfg.minCockpit * scale),
        Math.round(info.height * cfg.cockpitRatio));
      var w = info.width;
      var bottom = info.height;
      var y = bottom - h;          // 座舱遮罩顶部（引擎盖上缘附近）
      var dashTop = y + h * 0.50;  // 仪表台前缘

      var palette = (scene.player && scene.player.palette) || {};
      var body = palette.body || scene.config.render.kart.body;
      var bodyDark = palette.bodyDark || scene.config.render.kart.bodyDark;

      ctx.save();

      /* 1) 引擎盖：从驾驶员前方展开，中心略高出两侧，形成车头脊线 */
      ctx.beginPath();
      ctx.moveTo(-w * 0.05, bottom);
      ctx.lineTo(w * 0.09, y + h * 0.20);
      ctx.quadraticCurveTo(w * 0.5, y - h * 0.06, w * 0.91, y + h * 0.20);
      ctx.lineTo(w * 1.05, bottom);
      ctx.closePath();
      ctx.fillStyle = body;
      ctx.fill();

      // 两侧翼子板暗部：让引擎盖有向前方延伸的弧度
      ctx.fillStyle = 'rgba(0,0,0,0.20)';
      ctx.beginPath();
      ctx.moveTo(0, bottom);
      ctx.lineTo(w * 0.09, y + h * 0.20);
      ctx.quadraticCurveTo(w * 0.13, y + h * 0.30, w * 0.20, bottom);
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(w, bottom);
      ctx.lineTo(w * 0.91, y + h * 0.20);
      ctx.quadraticCurveTo(w * 0.87, y + h * 0.30, w * 0.80, bottom);
      ctx.closePath();
      ctx.fill();

      // 车头脊线高光
      ctx.strokeStyle = 'rgba(255,255,255,0.22)';
      ctx.lineWidth = Math.max(1, 2.2 * scale);
      ctx.beginPath();
      ctx.moveTo(w * 0.09, y + h * 0.20);
      ctx.quadraticCurveTo(w * 0.5, y - h * 0.06, w * 0.91, y + h * 0.20);
      ctx.stroke();

      /* 2) 仪表台：遮罩下半部分，深色面板（挡风下沿之内） */
      ctx.beginPath();
      ctx.moveTo(0, bottom);
      ctx.lineTo(0, dashTop + h * 0.10);
      ctx.quadraticCurveTo(w * 0.5, dashTop - h * 0.14, w, dashTop + h * 0.10);
      ctx.lineTo(w, bottom);
      ctx.closePath();
      if (cockpitGradient.w !== w || cockpitGradient.h !== bottom ||
        cockpitGradient.y !== dashTop) {
        var g = ctx.createLinearGradient(0, dashTop, 0, bottom);
        g.addColorStop(0, 'rgba(14,20,18,0.88)');
        g.addColorStop(0.45, 'rgba(8,13,11,0.94)');
        g.addColorStop(1, 'rgba(3,7,6,0.98)');
        cockpitGradient.w = w;
        cockpitGradient.h = bottom;
        cockpitGradient.y = dashTop;
        cockpitGradient.gradient = g;
      }
      ctx.fillStyle = cockpitGradient.gradient;
      ctx.fill();

      // 引擎盖上缘包边：让车头轮廓从路面中分离出来
      ctx.strokeStyle = 'rgba(6,10,12,0.92)';
      ctx.lineWidth = Math.max(2, h * 0.05);
      ctx.beginPath();
      ctx.moveTo(w * 0.09, y + h * 0.20);
      ctx.quadraticCurveTo(w * 0.5, y - h * 0.06, w * 0.91, y + h * 0.20);
      ctx.stroke();

      /* 3) 方向盘：位于驾驶员正前方，上缘露出仪表台，随转向摆动 */
      var steer = scene.input ? scene.input.steer : 0;
      var R = Math.min(w * 0.115, h * 0.78);
      var cx = w * 0.5;
      var cy = bottom + h * 0.22;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(steer * 0.42);

      // 轮圈
      ctx.strokeStyle = 'rgba(16,20,24,0.97)';
      ctx.lineWidth = Math.max(5, R * 0.19);
      ctx.beginPath();
      ctx.arc(0, 0, R, Math.PI * 1.04, Math.PI * 1.96);
      ctx.stroke();

      // 左右轮辐 + 中心毂（毂用车身暗色，与车辆涂装呼应）
      ctx.lineWidth = Math.max(3, R * 0.11);
      ctx.beginPath();
      ctx.moveTo(-R * 0.86, -R * 0.22);
      ctx.lineTo(-R * 0.24, -R * 0.22);
      ctx.moveTo(R * 0.24, -R * 0.22);
      ctx.lineTo(R * 0.86, -R * 0.22);
      ctx.stroke();

      ctx.fillStyle = bodyDark;
      ctx.beginPath();
      ctx.arc(0, -R * 0.22, R * 0.20, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.16)';
      ctx.lineWidth = Math.max(1, R * 0.03);
      ctx.stroke();
      ctx.restore();

      ctx.restore();
    },

    /** 结算面板：名次、总用时、最佳单圈、各圈用时 */
    drawResults: function (ctx, scene, info) {
      var race = scene.race;
      var racer = scene.playerRacer;
      if (!race || !racer || !scene.showResults || !race.isFinished()) return;

      var width = info.width;
      var height = info.height;
      var l = resultsLayout(scene, info);
      var scale = l.scale;
      var rowFont = Math.min(Math.round(12 * scale),
        Math.max(9, Math.round(l.rowH * 0.72)));
      var noteSize = Math.round(10 * scale);
      var result = scene.lastResult || {};
      var unlockedTrack = result.unlockedTrack
        ? Kart.TrackRegistry.getMeta(result.unlockedTrack)
        : null;
      var isTime = scene.mode === 'time';

      // 奖牌：优先用存档返回的最新等级（兼容没有存档的调试场景）
      var medalRank = typeof result.medalRank === 'number'
        ? result.medalRank
        : race.medalForTime(racer.finishTime);
      var medal = MEDALS[medalRank] || null;

      var rows = [
        {
          label: '奖牌',
          value: medal ? medal.name : '未达标',
          isNew: !!result.newMedal,
          tag: '新奖牌',
          color: medal ? medal.color : 'rgba(233,245,238,0.45)'
        },
        { label: '总用时', value: formatTime(racer.finishTime), isNew: result.newBestTotal },
        { label: '最佳单圈', value: formatTime(racer.bestLap), isNew: result.newBestLap }
      ];

      // 目标差距：告诉玩家离下一档奖牌还差多少
      var targets = race.medalTargets();
      var gapValue;
      var gapColor;
      if (!medalRank) {
        gapValue = '距铜牌 ' + Math.max(0, racer.finishTime - targets.bronze).toFixed(2) + 's';
        gapColor = MEDALS[3].color;
      } else if (medalRank === 3) {
        gapValue = '距银牌 ' + Math.max(0, racer.finishTime - targets.silver).toFixed(2) + 's';
        gapColor = MEDALS[2].color;
      } else if (medalRank === 2) {
        gapValue = '距金牌 ' + Math.max(0, racer.finishTime - targets.gold).toFixed(2) + 's';
        gapColor = MEDALS[1].color;
      } else {
        gapValue = '已达标';
        gapColor = MEDALS[1].color;
      }
      rows.push({ label: '目标差距', value: gapValue, color: gapColor });

      for (var i = 0; i < racer.lapTimes.length; i++) {
        rows.push({
          label: '第 ' + (i + 1) + ' 圈',
          value: formatTime(racer.lapTimes[i]),
          isNew: false
        });
      }

      ctx.save();
      ctx.textBaseline = 'middle';

      // 背景压暗，突出结算
      ctx.fillStyle = 'rgba(4,10,8,0.55)';
      ctx.fillRect(0, 0, width, height);

      roundRect(ctx, l.x, l.y, l.cardW, l.cardH, Math.round(16 * scale));
      ctx.fillStyle = 'rgba(8,18,14,0.95)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(123,224,168,0.32)';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      // 名次（计时赛显示模式名，并用奖牌色突出）
      ctx.textAlign = 'center';
      ctx.fillStyle = isTime && medal ? medal.color : '#7be0a8';
      ctx.font = '800 ' + Math.round(24 * scale) + 'px ' + FONT;
      ctx.fillText(isTime ? '计时赛' : '第 ' + racer.place + ' 名',
        width * 0.5, l.y + Math.round(28 * scale));

      ctx.fillStyle = 'rgba(233,245,238,0.5)';
      ctx.font = '500 ' + noteSize + 'px ' + FONT;
      ctx.fillText(isTime
        ? '单人计时 · ' + race.totalLaps + ' 圈'
        : '共 ' + race.racers.length + ' 台车 · ' + race.totalLaps + ' 圈',
      width * 0.5, l.y + Math.round(50 * scale));

      // 分隔线
      var lineY = l.y + Math.round(64 * scale);
      ctx.strokeStyle = 'rgba(255,255,255,0.08)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(l.x + Math.round(20 * scale), lineY);
      ctx.lineTo(l.x + l.cardW - Math.round(20 * scale), lineY);
      ctx.stroke();

      // 数据行（新纪录用绿色 + 小标签标出）
      var rowY = l.y + Math.round(72 * scale) + l.rowH * 0.5;
      var inset = Math.round(22 * scale);
      for (var k = 0; k < rows.length; k++) {
        var row = rows[k];
        ctx.textAlign = 'left';
        ctx.fillStyle = 'rgba(233,245,238,0.55)';
        ctx.font = '500 ' + rowFont + 'px ' + FONT;
        ctx.fillText(row.label, l.x + inset, rowY);

        if (row.isNew) {
          var labelW = ctx.measureText(row.label).width;
          var tagX = l.x + inset + labelW + Math.round(6 * scale);
          var tagW = Math.round(34 * scale);
          var tagH = Math.round(14 * scale);
          roundRect(ctx, tagX, rowY - tagH * 0.5, tagW, tagH, tagH * 0.5);
          ctx.fillStyle = 'rgba(123,224,168,0.18)';
          ctx.fill();
          ctx.fillStyle = '#7be0a8';
          ctx.font = '600 ' + Math.round(8 * scale) + 'px ' + FONT;
          ctx.textAlign = 'center';
          ctx.fillText(row.tag || '新纪录', tagX + tagW * 0.5, rowY + 0.5);
        }

        ctx.textAlign = 'right';
        ctx.fillStyle = row.color || (row.isNew ? '#7be0a8' : '#e9f5ee');
        ctx.font = '600 ' + rowFont + 'px ' + FONT;
        ctx.fillText(row.value, l.x + l.cardW - inset, rowY);

        rowY += l.rowH;
      }

      // 解锁提示
      if (unlockedTrack) {
        ctx.textAlign = 'center';
        ctx.fillStyle = '#7be0a8';
        ctx.font = '600 ' + Math.round(10 * scale) + 'px ' + FONT;
        ctx.fillText('解锁新赛道：' + unlockedTrack.name, width * 0.5,
          rowY + Math.round(2 * scale));
      }

      // 按钮
      drawButton(ctx, l.restart, '再来一局', true, scale);
      drawButton(ctx, l.tracks, '换赛道', false, scale);
      if (l.replay) drawButton(ctx, l.replay, '回放', false, scale);

      ctx.restore();
    },

    /** 点击波纹：任何 UI 命中后给一个短促的按压反馈 */
    drawTapFx: function (ctx, scene, info) {
      var fx = scene.tapFx;
      if (!fx || !scene.adapter) return;
      var age = (scene.adapter.now() - fx.start) / 1000;
      if (age < 0 || age > 0.32) return;

      var progress = age / 0.32;
      ctx.save();
      ctx.globalAlpha = (1 - progress) * 0.55;
      ctx.strokeStyle = '#7be0a8';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(fx.x, fx.y, 6 + 34 * progress, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = (1 - progress) * 0.16;
      ctx.fillStyle = '#7be0a8';
      ctx.fill();
      ctx.restore();
    },

    /** 成就解锁等轻提示 */
    drawToast: function (ctx, scene, info) {
      var toast = scene.toast;
      if (!toast || toast.t <= 0) return;

      var total = toast.total || 3;
      var elapsed = total - toast.t;
      var alpha = elapsed < 0.18
        ? elapsed / 0.18
        : (toast.t < 0.45 ? toast.t / 0.45 : 1);
      var tone = TOAST_TONES[toast.tone] || {
        bg: 'rgba(8,22,16,0.92)',
        border: 'rgba(123,224,168,0.45)',
        text: '#7be0a8'
      };
      var scale = Kart.Draw.uiScale(info);

      ctx.save();
      ctx.globalAlpha = Math.max(0, alpha);
      ctx.font = '600 ' + Math.round(12 * scale) + 'px ' + FONT;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      // 极端情况下（一次解锁很多成就）按可用宽度截断，避免文字超出提示条
      var text = String(toast.text);
      var maxTextW = Math.max(1, info.width - Math.round(64 * scale));
      if (ctx.measureText(text).width > maxTextW) {
        while (text.length > 1 &&
          ctx.measureText(text + '…').width > maxTextW) {
          text = text.slice(0, -1);
        }
        text += '…';
      }
      var w = Math.min(info.width - 32, ctx.measureText(text).width +
        Math.round(30 * scale));
      var h = Math.round(30 * scale);
      var x = (info.width - w) * 0.5;
      var y = Math.round(64 * scale);

      roundRect(ctx, x, y, w, h, h * 0.5);
      ctx.fillStyle = tone.bg;
      ctx.fill();
      ctx.strokeStyle = tone.border;
      ctx.lineWidth = 1.2;
      ctx.stroke();
      ctx.fillStyle = tone.text;
      ctx.fillText(text, info.width * 0.5, y + h * 0.5 + 0.5);
      ctx.restore();
    },

    /** 最佳圈回放：顶部标题 + 底部进度条与退出提示 */
    drawReplayOverlay: function (ctx, scene, info) {
      var replay = scene.replay;
      if (!replay) return;

      var width = info.width;
      var height = info.height;
      var scale = Kart.Draw.uiScale(info);
      var ratio = replay.duration > 0
        ? Math.max(0, Math.min(1, replay.time / replay.duration))
        : 0;

      ctx.save();
      ctx.fillStyle = 'rgba(4,10,8,0.30)';
      ctx.fillRect(0, 0, width, Math.round(52 * scale));
      ctx.fillRect(0, height - Math.round(58 * scale), width,
        Math.round(58 * scale));

      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = 'rgba(233,245,238,0.92)';
      ctx.font = '700 ' + Math.round(13 * scale) + 'px ' + FONT;
      ctx.fillText('最佳圈回放 · ' + formatTime(replay.duration),
        width * 0.5, Math.round(22 * scale));

      var barW = Math.min(width * 0.55, Math.round(320 * scale));
      var barX = (width - barW) * 0.5;
      var barY = height - Math.round(36 * scale);
      var barH = Math.max(3, Math.round(4 * scale));
      roundRect(ctx, barX, barY - barH * 0.5, barW, barH, barH * 0.5);
      ctx.fillStyle = 'rgba(233,245,238,0.18)';
      ctx.fill();
      if (ratio > 0) {
        roundRect(ctx, barX, barY - barH * 0.5, Math.max(barH, barW * ratio),
          barH, barH * 0.5);
        ctx.fillStyle = '#7be0a8';
        ctx.fill();
      }

      ctx.fillStyle = 'rgba(233,245,238,0.55)';
      ctx.font = '500 ' + Math.round(10 * scale) + 'px ' + FONT;
      ctx.fillText('点击任意处退出回放', width * 0.5,
        height - Math.round(16 * scale));
      ctx.restore();
    }
  };

  Kart.formatTime = formatTime;
  HUD.roundRect = roundRect;
  HUD.trackButtonRect = trackButtonRect;
  HUD.pauseButtonRect = pauseButtonRect;
  HUD.pauseLayout = pauseLayout;
  HUD.helpLayout = helpLayout;
  HUD.helpButtonRect = helpButtonRect;
  HUD.settingsButtonRect = settingsButtonRect;
  HUD.topButtonHit = topButtonHit;
  HUD.resultsLayout = resultsLayout;
  HUD.hitRect = hit;
  HUD.hitButtonRect = hitButton;
  Kart.HUD = HUD;
})(typeof globalThis !== 'undefined' ? globalThis : this);
