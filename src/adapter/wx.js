/*!
 * adapter/wx.js — 微信小游戏适配器（本期仅预留骨架，未实现）
 * ---------------------------------------------------------------------------
 * 目的：把「平台能力」从 H5 平滑迁到微信小游戏时，逻辑层一行都不用改。
 * 方法签名与 adapter/h5.js 完全一致，继承 PlatformAdapter。
 *
 * 本期约定：所有方法直接抛出「未实现」，避免误用后得到黑屏；
 * 迁移时按每个方法上的注释替换成对应的 wx API 即可（见 README「微信小游戏迁移清单」）。
 *
 * 与 H5 的关键差异：
 *   1) 入口不是 index.html，而是 game.js + game.json（屏幕方向在 game.json 里声明）
 *   2) 画布由 wx.createCanvas() 创建，全屏且只有一块主画布
 *   3) 没有 DOM，所以「请横屏」遮罩改为 game.json 锁定横屏
 *   4) 没有 <script> 注入，按需加载赛道要用 require() 或小程序分包
 *   5) 触摸事件是全局的 wx.onTouchXxx，坐标无需减去画布偏移
 */
(function (root) {
  'use strict';

  var Kart = root.Kart || (root.Kart = {});
  var PlatformAdapter = Kart.PlatformAdapter;

  function notImplemented(name) {
    return new Error('WxAdapter.' + name + '() 未实现：请按注释替换为对应的 wx API');
  }

  function WxAdapter(options) {
    this.options = options || {};
    this._canvas = null;
    this._ctx = null;

    // 同步存储：与 H5Adapter 语义一致（微信只提供同步存储）
    // 迁移：wx.getStorageSync(key) / wx.setStorageSync(key, value)
    this.storage = {
      get: function (key, fallback) {
        void key;
        void fallback;
        throw notImplemented('storage.get');
      },
      set: function (key, value) {
        void key;
        void value;
        throw notImplemented('storage.set');
      }
    };
  }

  WxAdapter.prototype = Object.create(PlatformAdapter.prototype);
  WxAdapter.prototype.constructor = WxAdapter;

  /* ============================ 画布 ============================ */

  /**
   * 迁移：wx.createCanvas()
   * 小游戏全局只有一块主画布，返回的 canvas 默认全屏；
   * 注意必须在任何绘制之前调用，且只能调用一次。
   */
  WxAdapter.prototype.createCanvas = function () {
    throw notImplemented('createCanvas');
  };

  /**
   * 迁移：canvas.getContext('2d')
   * 返回的 ctx 与 H5 的 CanvasRenderingContext2D 基本一致；
   * 但 createRadialGradient / setLineDash 等能力在低版本基础库上需要真机验证。
   */
  WxAdapter.prototype.getContext = function (type) {
    void type;
    throw notImplemented('getContext');
  };

  /**
   * 迁移：canvas.width = pixelWidth; canvas.height = pixelHeight
   * 小游戏里改的是后备缓冲尺寸，显示尺寸由屏幕决定。
   * 调用后上下文状态会被重置，渲染层每帧都会重设变换，无需额外处理。
   */
  WxAdapter.prototype.setCanvasSize = function (pixelWidth, pixelHeight) {
    void pixelWidth;
    void pixelHeight;
    throw notImplemented('setCanvasSize');
  };

  /**
   * 迁移：wx.getSystemInfoSync()
   * 取 windowWidth / windowHeight / pixelRatio；
   * 横屏建议在 game.json 里 deviceOrientation: "landscape" 固定，
   * 这样 orientation 恒为 'landscape'，H5 的竖屏遮罩逻辑自然失效。
   */
  WxAdapter.prototype.getSystemInfo = function () {
    throw notImplemented('getSystemInfo');
  };

  /* ============================ 时间 ============================ */

  /** 迁移：小游戏全局的 requestAnimationFrame(callback) */
  WxAdapter.prototype.requestAnimationFrame = function (callback) {
    void callback;
    throw notImplemented('requestAnimationFrame');
  };

  /** 迁移：小游戏全局的 cancelAnimationFrame(handle) */
  WxAdapter.prototype.cancelAnimationFrame = function (handle) {
    void handle;
    throw notImplemented('cancelAnimationFrame');
  };

  /** 迁移：Date.now() 或 wx.getPerformance().now() */
  WxAdapter.prototype.now = function () {
    throw notImplemented('now');
  };

  /* ============================ 输入 ============================ */

  /**
   * 迁移：wx.onTouchStart(callback)
   * 回调里 e.touches = [{ identifier, clientX, clientY }]；
   * 主画布全屏，clientX/clientY 可直接当画布内坐标，无需减去 rect。
   * 返回值需要转换成 { id, x, y } 数组，签名与 H5Adapter 保持一致。
   */
  WxAdapter.prototype.onTouchStart = function (handler) {
    void handler;
    throw notImplemented('onTouchStart');
  };

  /** 迁移：wx.onTouchMove(callback)，数据格式同上 */
  WxAdapter.prototype.onTouchMove = function (handler) {
    void handler;
    throw notImplemented('onTouchMove');
  };

  /** 迁移：wx.onTouchEnd(callback) / wx.onTouchCancel(callback) */
  WxAdapter.prototype.onTouchEnd = function (handler) {
    void handler;
    throw notImplemented('onTouchEnd');
  };

  /**
   * 迁移：小游戏没有键盘输入，留空实现即可。
   * 逻辑层只在桌面浏览器场景依赖它。
   */
  WxAdapter.prototype.onKeyDown = function (handler) {
    void handler;
    throw notImplemented('onKeyDown');
  };

  /** 同 onKeyDown：小游戏无键盘 */
  WxAdapter.prototype.onKeyUp = function (handler) {
    void handler;
    throw notImplemented('onKeyUp');
  };

  /* ======================= 生命周期 / 尺寸 ======================= */

  /** 迁移：wx.onWindowResize(callback) */
  WxAdapter.prototype.onResize = function (handler) {
    void handler;
    throw notImplemented('onResize');
  };

  /** 迁移：wx.onHide(callback) —— 切后台时暂停主循环与计时 */
  WxAdapter.prototype.onHide = function (handler) {
    void handler;
    throw notImplemented('onHide');
  };

  /** 迁移：wx.onShow(callback) —— 回前台恢复，并重置时间基准 */
  WxAdapter.prototype.onShow = function (handler) {
    void handler;
    throw notImplemented('onShow');
  };

  /* ============================ 资源 ============================ */

  /**
   * 迁移：wx.createImage()（小游戏没有 DOM 的 Image 构造器）
   *   var img = wx.createImage();
   *   img.onload = function () { onLoad({ source: img, width: img.width, height: img.height }); };
   *   img.onerror = onError;
   *   img.src = src;
   * 资源需放在小游戏包内（或先 wx.downloadFile 再用本地路径）。
   */
  WxAdapter.prototype.loadImage = function (src, onLoad, onError) {
    void src;
    void onLoad;
    void onError;
    throw notImplemented('loadImage');
  };

  /**
   * 迁移：小游戏没有动态 <script>，二选一：
   *   a) 把赛道数据文件改成 CommonJS 模块，这里 require(src) 后立即 onLoad()
   *      —— 注意 require 是同步的，回调要异步触发以免破坏调用方时序
   *   b) 用 wx.loadSubpackage({ name, success, fail }) 做分包按需加载
   * 资源路径：H5 的 'src/track/data/xxx.js' 在小游戏里是包内相对路径。
   */
  WxAdapter.prototype.loadScript = function (src, onLoad, onError) {
    void src;
    void onLoad;
    void onError;
    throw notImplemented('loadScript');
  };

  /**
   * 迁移：wx.createInnerAudioContext()
   *   var audio = wx.createInnerAudioContext();
   *   audio.src = src; audio.loop = !!options.loop; audio.volume = options.volume;
   *   audio.play(); return audio;
   * 本期不启用音效，保持与 H5Adapter 相同的返回约定（null）。
   */
  WxAdapter.prototype.playAudio = function (src, options) {
    void src;
    void options;
    return null;
  };

  /** 迁移：wx.showToast({ title: message, icon: 'none', duration: durationMs }) */
  WxAdapter.prototype.showToast = function (message, durationMs) {
    void message;
    void durationMs;
  };

  Kart.WxAdapter = WxAdapter;
})(typeof globalThis !== 'undefined' ? globalThis : this);
