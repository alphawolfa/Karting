/*!
 * adapter/h5.js — 浏览器 / 微信内置浏览器实现
 * ---------------------------------------------------------------------------
 * 这是唯一允许接触 DOM、localStorage、Image、rAF、事件监听的层。
 * 与 WxAdapter 的签名完全一致，便于整体替换。
 */
(function (root) {
  'use strict';

  var Kart = root.Kart || (root.Kart = {});
  var PlatformAdapter = Kart.PlatformAdapter;

  var STYLE_ID = 'kart-h5-style';
  var CSS = [
    'html,body{margin:0;padding:0;height:100%;overflow:hidden;background:#080d0b;',
    '-webkit-user-select:none;user-select:none;-webkit-tap-highlight-color:transparent;',
    '-webkit-touch-callout:none;overscroll-behavior:none;}',
    '#kart-stage{position:fixed;left:0;top:0;right:0;bottom:0;overflow:hidden;}',
    // 安全区：viewport-fit=cover 下把游戏区域收进刘海 / 圆角 / Home Indicator 之内，
    // 否则横屏时左上入口会被刘海压住、底部转向键会落在系统手势区里。
    // 第一条规则是兜底，不支持 env() 的旧浏览器忽略第二条，行为与之前一致。
    '#kart-stage{left:env(safe-area-inset-left,0px);top:env(safe-area-inset-top,0px);',
    'right:env(safe-area-inset-right,0px);bottom:env(safe-area-inset-bottom,0px);}',
    '#kart-canvas{display:block;width:100%;height:100%;touch-action:none;}',
    '#kart-orientation{position:fixed;left:0;top:0;right:0;bottom:0;z-index:100;display:none;',
    'flex-direction:column;align-items:center;justify-content:center;gap:22px;background:#080d0b;',
    'color:#e9f5ee;font-family:-apple-system,"PingFang SC","Microsoft YaHei",sans-serif;}',
    '#kart-orientation.kart-on{display:flex;}',
    '#kart-orientation .kart-phone{width:50px;height:88px;border:2px solid #4fa87c;border-radius:10px;',
    'animation:kart-rotate 2.6s ease-in-out infinite;}',
    '@keyframes kart-rotate{0%,30%{transform:rotate(0)}70%,100%{transform:rotate(90deg)}}',
    '#kart-orientation .kart-title{font-size:17px;font-weight:600;letter-spacing:1px;}',
    '#kart-orientation .kart-sub{font-size:12px;color:#7fa793;}',
    '#kart-toast{position:fixed;left:50%;bottom:18%;transform:translateX(-50%);z-index:101;',
    'max-width:78%;padding:9px 16px;border-radius:18px;background:rgba(8,18,14,.92);color:#e9f5ee;',
    'font:13px/1.5 -apple-system,"PingFang SC",sans-serif;opacity:0;transition:opacity .18s;',
    'pointer-events:none;white-space:pre-wrap;}',
    '#kart-toast.kart-on{opacity:1;}'
  ].join('');

  var PREVENT_KEYS = {
    ArrowUp: 1, ArrowDown: 1, ArrowLeft: 1, ArrowRight: 1, Space: 1
  };

  /**
   * @constructor
   */
  function H5Adapter() {
    this._canvas = null;
    this._ctx = null;
    this._mask = null;
    this._toast = null;
    this._toastTimer = 0;
    this._hideFired = false;

    this._touchHandlers = { start: [], move: [], end: [] };
    this._keyHandlers = { down: [], up: [] };
    this._resizeHandlers = [];
    this._hideHandlers = [];
    this._showHandlers = [];
    this._blurHandlers = [];
    this._focusHandlers = [];
    this._blurFired = false;
    this._lastTouchAt = 0;   // 最近一次触摸时间：抑制触摸后的兼容鼠标事件

    // 程序化音效：WebAudio 上下文在首次用户手势时才创建（自动播放策略）
    this._audio = (Kart.H5AudioEngine && Kart.CONFIG)
      ? new Kart.H5AudioEngine(Kart.CONFIG.audio)
      : null;

    var self = this;

    // 存储（同步）
    this.storage = {
      get: function (key, fallback) {
        try {
          var raw = window.localStorage.getItem(key);
          return raw === null ? fallback : JSON.parse(raw);
        } catch (e) {
          return fallback;
        }
      },
      set: function (key, value) {
        try {
          window.localStorage.setItem(key, JSON.stringify(value));
          return true;
        } catch (e) {
          return false;
        }
      }
    };

    this._onWindowResize = function () {
      self._syncOrientationMask();
      var info = self.getSystemInfo();
      for (var i = 0; i < self._resizeHandlers.length; i++) {
        self._resizeHandlers[i](info);
      }
    };

    this._onVisibilityChange = function () {
      if (document.hidden) self._fireHide();
      else self._fireShow();
    };
    this._onPageHide = function () { self._fireHide(); };
    this._onPageShow = function () { self._fireShow(); };
  }

  H5Adapter.prototype = Object.create(PlatformAdapter.prototype);
  H5Adapter.prototype.constructor = H5Adapter;

  /* ============================ 画布 ============================ */

  H5Adapter.prototype.createCanvas = function () {
    if (this._canvas) return;

    if (!document.getElementById(STYLE_ID)) {
      var style = document.createElement('style');
      style.id = STYLE_ID;
      style.textContent = CSS;
      document.head.appendChild(style);
    }
    // 布局用 fixed + inset 而非 100vh，规避移动端地址栏高度抖动
    var stage = document.createElement('div');
    stage.id = 'kart-stage';
    var canvas = document.createElement('canvas');
    canvas.id = 'kart-canvas';
    stage.appendChild(canvas);
    document.body.appendChild(stage);

    var mask = document.createElement('div');
    mask.id = 'kart-orientation';
    mask.innerHTML = '<div class="kart-phone"></div>' +
      '<div class="kart-title">请横屏游玩</div>' +
      '<div class="kart-sub">旋转设备以获得更宽的赛道视野</div>';
    document.body.appendChild(mask);

    this._canvas = canvas;
    this._mask = mask;

    window.addEventListener('resize', this._onWindowResize);
    window.addEventListener('orientationchange', this._onWindowResize);
    document.addEventListener('visibilitychange', this._onVisibilityChange);
    window.addEventListener('pagehide', this._onPageHide);
    window.addEventListener('pageshow', this._onPageShow);

    // 桌面端 Alt-Tab / 点击其他窗口：失焦即暂停，回焦恢复
    var self = this;
    window.addEventListener('blur', function () {
      if (document.hidden || self._blurFired) return;
      self._blurFired = true;
      for (var i = 0; i < self._blurHandlers.length; i++) self._blurHandlers[i]();
    });
    window.addEventListener('focus', function () {
      if (!self._blurFired) return;
      self._blurFired = false;
      for (var i = 0; i < self._focusHandlers.length; i++) self._focusHandlers[i]();
    });

    this._syncOrientationMask();
  };

  H5Adapter.prototype.getContext = function (type) {
    if (!this._canvas) throw new Error('createCanvas() 尚未调用');
    if (!this._ctx) {
      this._ctx = this._canvas.getContext(type || '2d', { alpha: false });
    }
    return this._ctx;
  };

  H5Adapter.prototype.setCanvasSize = function (pixelWidth, pixelHeight) {
    if (!this._canvas) return;
    if (this._canvas.width !== pixelWidth) this._canvas.width = pixelWidth;
    if (this._canvas.height !== pixelHeight) this._canvas.height = pixelHeight;
  };

  H5Adapter.prototype.getSystemInfo = function () {
    // 以画布 CSS 尺寸为准：画布已按安全区内缩，窗口尺寸在刘海屏上与画布不一致，
    // 若继续用 innerWidth/innerHeight，UI 布局会与触摸坐标（相对画布）错位。
    var w = this._canvas ? this._canvas.clientWidth : 0;
    var h = this._canvas ? this._canvas.clientHeight : 0;
    if (!w || !h) {
      w = window.innerWidth;
      h = window.innerHeight;
    }
    return {
      width: w,
      height: h,
      pixelRatio: window.devicePixelRatio || 1,
      orientation: h > w ? 'portrait' : 'landscape'
    };
  };

  H5Adapter.prototype._syncOrientationMask = function () {
    if (!this._mask) return;
    var portrait = window.innerHeight > window.innerWidth;
    if (portrait) this._mask.classList.add('kart-on');
    else this._mask.classList.remove('kart-on');
  };

  /* ============================ 时间 ============================ */

  H5Adapter.prototype.requestAnimationFrame = function (callback) {
    return window.requestAnimationFrame(callback);
  };

  H5Adapter.prototype.cancelAnimationFrame = function (handle) {
    window.cancelAnimationFrame(handle);
  };

  H5Adapter.prototype.now = function () {
    return window.performance && window.performance.now
      ? window.performance.now()
      : Date.now();
  };

  /* ============================ 输入 ============================ */

  function collectTouches(canvas, list) {
    var rect = canvas.getBoundingClientRect();
    var points = [];
    for (var i = 0; i < list.length; i++) {
      points.push({
        id: list[i].identifier,
        x: list[i].clientX - rect.left,
        y: list[i].clientY - rect.top
      });
    }
    return points;
  }

  H5Adapter.prototype._bindTouch = function () {
    if (this._touchBound) return;
    this._touchBound = true;
    var self = this;
    var canvas = this._canvas;

    function dispatch(kind, points, event, changed) {
      var handlers = self._touchHandlers[kind];
      for (var i = 0; i < handlers.length; i++) handlers[i](points, event, changed);
    }

    function emit(kind) {
      return function (event) {
        event.preventDefault();
        if (kind === 'start') self._unlockAudio();
        self._lastTouchAt = self.now();
        // changed 只对 touchstart 有意义：UI 点击坐标必须取本次新按下的手指，
        // 否则"一根手指按住转向、另一根手指点按钮"会命中转向手指的位置
        var changed = kind === 'start' && event.changedTouches
          ? collectTouches(canvas, event.changedTouches)
          : null;
        dispatch(kind, collectTouches(canvas, event.touches), event, changed);
      };
    }

    canvas.addEventListener('touchstart', emit('start'), { passive: false });
    canvas.addEventListener('touchmove', emit('move'), { passive: false });
    canvas.addEventListener('touchend', emit('end'), { passive: false });
    canvas.addEventListener('touchcancel', emit('end'), { passive: false });

    /* ---- 鼠标兜底：桌面浏览器没有触摸事件，把左键映射成单指 ---- */
    var MOUSE_ID = -1000;
    var mouseDown = false;

    function mousePoint(event) {
      var rect = canvas.getBoundingClientRect();
      return [{ id: MOUSE_ID, x: event.clientX - rect.left, y: event.clientY - rect.top }];
    }

    function mouseAllowed() {
      return self.now() - self._lastTouchAt > 800;
    }

    canvas.addEventListener('mousedown', function (event) {
      if (event.button !== 0 || !mouseAllowed()) return;
      event.preventDefault();
      self._unlockAudio();
      mouseDown = true;
      var point = mousePoint(event);
      dispatch('start', point, event, point);
    });

    window.addEventListener('mousemove', function (event) {
      if (!mouseDown) return;
      dispatch('move', mousePoint(event), event);
    });

    window.addEventListener('mouseup', function (event) {
      if (!mouseDown) return;
      mouseDown = false;
      dispatch('end', [], event);
    });

    // 拖到窗口外松手时不会触发 mouseup，失焦时兜底清空，避免"按住不放"
    window.addEventListener('blur', function () {
      if (!mouseDown) return;
      mouseDown = false;
      dispatch('end', [], null);
    });
  };

  H5Adapter.prototype.onTouchStart = function (handler) {
    this._bindTouch();
    this._touchHandlers.start.push(handler);
  };

  H5Adapter.prototype.onTouchMove = function (handler) {
    this._bindTouch();
    this._touchHandlers.move.push(handler);
  };

  H5Adapter.prototype.onTouchEnd = function (handler) {
    this._bindTouch();
    this._touchHandlers.end.push(handler);
  };

  H5Adapter.prototype._bindKeys = function () {
    if (this._keyBound) return;
    this._keyBound = true;
    var self = this;
    var canvas = this._canvas;

    function emit(kind) {
      return function (event) {
        if (PREVENT_KEYS[event.code] && canvas) event.preventDefault();
        if (kind === 'down') self._unlockAudio();
        var payload = { code: event.code, key: event.key, repeat: !!event.repeat };
        var handlers = self._keyHandlers[kind];
        for (var i = 0; i < handlers.length; i++) handlers[i](payload);
      };
    }

    window.addEventListener('keydown', emit('down'));
    window.addEventListener('keyup', emit('up'));
  };

  H5Adapter.prototype.onKeyDown = function (handler) {
    this._bindKeys();
    this._keyHandlers.down.push(handler);
  };

  H5Adapter.prototype.onKeyUp = function (handler) {
    this._bindKeys();
    this._keyHandlers.up.push(handler);
  };

  /* ======================= 生命周期 / 尺寸 ======================= */

  H5Adapter.prototype.onResize = function (handler) {
    this._resizeHandlers.push(handler);
  };

  H5Adapter.prototype._fireHide = function () {
    if (this._hideFired) return;
    this._hideFired = true;
    for (var i = 0; i < this._hideHandlers.length; i++) this._hideHandlers[i]();
  };

  H5Adapter.prototype._fireShow = function () {
    if (!this._hideFired) return;
    this._hideFired = false;
    for (var i = 0; i < this._showHandlers.length; i++) this._showHandlers[i]();
  };

  H5Adapter.prototype.onHide = function (handler) {
    this._hideHandlers.push(handler);
  };

  H5Adapter.prototype.onShow = function (handler) {
    this._showHandlers.push(handler);
  };

  H5Adapter.prototype.onBlur = function (handler) {
    this._blurHandlers.push(handler);
  };

  H5Adapter.prototype.onFocus = function (handler) {
    this._focusHandlers.push(handler);
  };

  /* ============================ 资源 ============================ */

  H5Adapter.prototype.loadImage = function (src, onLoad, onError) {
    var img = new Image();
    img.onload = function () {
      onLoad({ source: img, width: img.naturalWidth, height: img.naturalHeight });
    };
    img.onerror = function (event) {
      if (onError) onError(event);
    };
    img.src = src;
    return img;
  };

  /** 动态注入脚本：按需加载赛道数据，不阻塞首屏 */
  H5Adapter.prototype.loadScript = function (src, onLoad, onError) {
    var script = document.createElement('script');
    script.src = src;
    script.async = true;
    script.onload = function () { onLoad(); };
    script.onerror = function (event) {
      if (onError) onError(event);
    };
    document.head.appendChild(script);
    return script;
  };

  /**
   * 预留：音效播放
   * H5 实现示例（本期不启用，避免自动播放策略报错）：
   *   var audio = new Audio(src); audio.loop = !!options.loop;
   *   audio.volume = options.volume == null ? 1 : options.volume;
   *   audio.play();
   *   return audio;
   */
  H5Adapter.prototype.playAudio = function (src, options) {
    return null;
  };

  /* ======================= 程序化音效 ======================= */

  H5Adapter.prototype._unlockAudio = function () {
    if (this._audio) this._audio.unlock();
  };

  H5Adapter.prototype.audioUnlock = function () {
    this._unlockAudio();
  };

  /**
   * 首次手势前 AudioContext 尚未创建，此时任何音效都会被浏览器丢弃。
   * 用于开赛前等待用户手势，保证倒计时 3/2/1 与 GO 完整发声。
   */
  H5Adapter.prototype.isAudioLocked = function () {
    if (!this._audio || this._audio.ctx || this._audio.unavailable) return false;
    return !!(root.AudioContext || root.webkitAudioContext);
  };

  H5Adapter.prototype.audioSetEnabled = function (enabled) {
    if (this._audio) this._audio.setEnabled(enabled);
  };

  H5Adapter.prototype.audioSetVolume = function (volume) {
    if (this._audio) this._audio.setMasterVolume(volume);
  };

  H5Adapter.prototype.audioSfx = function (name, opts) {
    if (this._audio) this._audio.sfx(name, opts);
  };

  H5Adapter.prototype.audioEngine = function (state) {
    if (this._audio) this._audio.engine(state);
  };

  H5Adapter.prototype.audioSuspend = function () {
    if (this._audio) this._audio.suspend();
  };

  H5Adapter.prototype.audioResume = function () {
    if (this._audio) this._audio.resume();
  };

  H5Adapter.prototype.showToast = function (message, durationMs) {
    if (!document.body) return;
    if (!this._toast) {
      this._toast = document.createElement('div');
      this._toast.id = 'kart-toast';
      document.body.appendChild(this._toast);
    }
    var toast = this._toast;
    toast.textContent = String(message);
    toast.classList.add('kart-on');
    if (this._toastTimer) clearTimeout(this._toastTimer);
    this._toastTimer = setTimeout(function () {
      toast.classList.remove('kart-on');
    }, durationMs || 1800);
  };

  /** 短振动：不支持的浏览器（如 iOS Safari）静默忽略 */
  H5Adapter.prototype.vibrate = function (durationMs) {
    if (!root.navigator || typeof root.navigator.vibrate !== 'function') return;
    try {
      root.navigator.vibrate(Math.max(1, Math.round(durationMs || 30)));
    } catch (e) {
      // 忽略权限 / 平台限制
    }
  };

  Kart.H5Adapter = H5Adapter;
})(typeof globalThis !== 'undefined' ? globalThis : this);
