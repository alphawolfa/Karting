/*!
 * adapter/platform.js — 平台适配层接口定义
 * ---------------------------------------------------------------------------
 * 这是逻辑层与宿主环境之间的唯一契约。
 *
 * 硬性约束：
 *   - engine / track / entities / scenes 里不允许出现任何宿主全局
 *     （DOM、localStorage、Image、Audio、rAF、事件监听等），只能通过本接口。
 *   - 渲染层不持有 canvas 元素，只持有 getContext() 返回的 2D 上下文。
 *   - 资源路径与音频句柄一律由调用方（main / config）传入，适配层不写死路径。
 *
 * 迁移微信小游戏时：H5Adapter 换成 WxAdapter，逻辑层零改动。
 */
(function (root) {
  'use strict';

  var Kart = root.Kart || (root.Kart = {});

  function notImplemented(name) {
    return new Error('PlatformAdapter.' + name + '() 未实现');
  }

  /**
   * @constructor
   * 抽象基类：子类必须实现所有方法，签名保持一致。
   */
  function PlatformAdapter() {}

  /* ---------------- 画布 ---------------- */

  /** 创建并挂载主画布（H5: 插入 DOM；微信: wx.createCanvas('game')） */
  PlatformAdapter.prototype.createCanvas = function () {
    throw notImplemented('createCanvas');
  };

  /**
   * 取 2D 上下文
   * @param {string} type 默认 '2d'
   * @returns {CanvasRenderingContext2D}
   */
  PlatformAdapter.prototype.getContext = function (type) {
    throw notImplemented('getContext');
  };

  /**
   * 设置画布后备缓冲尺寸（物理像素）
   * 注意：调用后 2D 上下文状态会被重置，渲染层需在每帧重新设置变换
   */
  PlatformAdapter.prototype.setCanvasSize = function (pixelWidth, pixelHeight) {
    throw notImplemented('setCanvasSize');
  };

  /**
   * 系统信息
   * @returns {{width:number,height:number,pixelRatio:number,
   *            orientation:'portrait'|'landscape'}}
   *          width/height 为 CSS 像素（逻辑像素）尺寸
   */
  PlatformAdapter.prototype.getSystemInfo = function () {
    throw notImplemented('getSystemInfo');
  };

  /* ---------------- 存储 ---------------- */

  /**
   * 同步读取（微信只提供同步存储，故接口设计为同步）
   * @param {string} key
   * @param {*} [fallback] 不存在或解析失败时返回
   */
  PlatformAdapter.prototype.storage = {
    get: function (key, fallback) {
      throw notImplemented('storage.get');
    },
    set: function (key, value) {
      throw notImplemented('storage.set');
    }
  };

  /* ---------------- 时间 ---------------- */

  /** @param {Function} callback @returns {number} 帧句柄 */
  PlatformAdapter.prototype.requestAnimationFrame = function (callback) {
    throw notImplemented('requestAnimationFrame');
  };

  /** @param {number} handle */
  PlatformAdapter.prototype.cancelAnimationFrame = function (handle) {
    throw notImplemented('cancelAnimationFrame');
  };

  /** @returns {number} 毫秒级单调时间 */
  PlatformAdapter.prototype.now = function () {
    throw notImplemented('now');
  };

  /* ---------------- 输入 ---------------- */

  /**
   * 触摸开始
   * @param {(points: Array<{id:number,x:number,y:number}>, event:*,
   *          changed?: Array<{id:number,x:number,y:number}>) => void} handler
   *        points 坐标为相对画布左上角的 CSS 像素；
   *        changed 为本次事件新按下的触点（UI 点击坐标应优先使用它，
   *        多指时 points[0] 可能是早已按住的手指）
   */
  PlatformAdapter.prototype.onTouchStart = function (handler) {
    throw notImplemented('onTouchStart');
  };

  /** 触摸移动，签名同 onTouchStart */
  PlatformAdapter.prototype.onTouchMove = function (handler) {
    throw notImplemented('onTouchMove');
  };

  /** 触摸结束/取消，签名同 onTouchStart（points 为剩余触点） */
  PlatformAdapter.prototype.onTouchEnd = function (handler) {
    throw notImplemented('onTouchEnd');
  };

  /**
   * 按键按下
   * @param {(key:{code:string,key:string,repeat:boolean}) => void} handler
   *        code 采用 KeyboardEvent.code 命名（ArrowUp / Space / KeyA ...）
   */
  PlatformAdapter.prototype.onKeyDown = function (handler) {
    throw notImplemented('onKeyDown');
  };

  /** 按键抬起，签名同 onKeyDown */
  PlatformAdapter.prototype.onKeyUp = function (handler) {
    throw notImplemented('onKeyUp');
  };

  /* ---------------- 生命周期 / 画布尺寸变化 ---------------- */

  /**
   * 尺寸或方向变化
   * @param {(info:{width:number,height:number,pixelRatio:number,
   *                 orientation:string}) => void} handler
   */
  PlatformAdapter.prototype.onResize = function (handler) {
    throw notImplemented('onResize');
  };

  /** 切后台（微信: wx.onHide；H5: visibilitychange/pagehide） */
  PlatformAdapter.prototype.onHide = function (handler) {
    throw notImplemented('onHide');
  };

  /** 回前台（微信: wx.onShow；H5: visibilitychange/pageshow） */
  PlatformAdapter.prototype.onShow = function (handler) {
    throw notImplemented('onShow');
  };

  /**
   * 窗口失焦（H5: window blur；可选能力，默认不处理）
   * 用于桌面端 Alt-Tab 时自动暂停，移动端由 onHide 覆盖。
   */
  PlatformAdapter.prototype.onBlur = function (handler) {};

  /** 窗口重新获得焦点（与 onBlur 成对） */
  PlatformAdapter.prototype.onFocus = function (handler) {};

  /* ---------------- 资源 ---------------- */

  /**
   * 加载图片
   * @param {string} src
   * @param {(res:{source:*,width:number,height:number}) => void} onLoad
   * @param {(err:*) => void} [onError]
   * @returns {*} 可传给 cancelLoadImage 的句柄
   */
  PlatformAdapter.prototype.loadImage = function (src, onLoad, onError) {
    throw notImplemented('loadImage');
  };

  /**
   * 动态加载脚本（按需加载赛道数据用）
   * H5: 注入 <script>；微信: require() 或小程序分包
   * @param {string} src
   * @param {() => void} onLoad
   * @param {(err:*) => void} [onError]
   * @returns {*} 句柄
   */
  PlatformAdapter.prototype.loadScript = function (src, onLoad, onError) {
    throw notImplemented('loadScript');
  };

  /**
   * 播放音效（早期预留接口；程序化音效请用下面的 audioSfx）
   * @param {string} src
   * @param {{loop?:boolean,volume?:number}} [options]
   * @returns {*} 音频句柄（预留）
   */
  PlatformAdapter.prototype.playAudio = function (src, options) {
    return null;
  };

  /* ---------------- 程序化音效（可选能力，默认静音） ---------------- */

  /** 用户手势后解锁音频（浏览器自动播放策略要求） */
  PlatformAdapter.prototype.audioUnlock = function () {};

  /** 音频是否仍被自动播放策略锁定（默认不支持/不阻塞） */
  PlatformAdapter.prototype.isAudioLocked = function () {
    return false;
  };

  /** 总开关：关闭后引擎与一次性音效全部静音 */
  PlatformAdapter.prototype.audioSetEnabled = function (enabled) {};

  /** 总音量（0~1）：设置面板滑杆调节 */
  PlatformAdapter.prototype.audioSetVolume = function (volume) {};

  /**
   * 一次性音效
   * @param {string} name countdown|go|lap|finish|impact|obstacle|boost|nitro|tier|ui|alert
   *                     |pickup|launch|shieldUp|itemHit|shieldBlock|drop|nitroFill|bananaHit
   * @param {{volume?:number,level?:number}} [opts] volume 为 0~1 相对强度
   */
  PlatformAdapter.prototype.audioSfx = function (name, opts) {};

  /**
   * 引擎与持续音，每个逻辑步调用一次
   * @param {{on:boolean,speed:number,drift:number,nitro:boolean,
   *          boost:boolean,offTrack:boolean}} state
   *        speed / drift 为 0~1 归一化量；on=false 时平滑静音
   */
  PlatformAdapter.prototype.audioEngine = function (state) {};

  /** 切后台 / 竖屏冻结时挂起音频 */
  PlatformAdapter.prototype.audioSuspend = function () {};

  /** 恢复音频（回到前台 / 横屏） */
  PlatformAdapter.prototype.audioResume = function () {};

  /* ---------------- 可选能力 ---------------- */

  /** 轻提示（可选，调试用） */
  PlatformAdapter.prototype.showToast = function (message, durationMs) {};

  /**
   * 短振动（可选能力，默认无操作）
   * @param {number} durationMs 毫秒；H5 走 navigator.vibrate，微信走 wx.vibrateShort
   */
  PlatformAdapter.prototype.vibrate = function (durationMs) {};

  Kart.PlatformAdapter = PlatformAdapter;
})(typeof globalThis !== 'undefined' ? globalThis : this);
