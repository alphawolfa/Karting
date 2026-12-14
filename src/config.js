/*!
 * config.js — 全局配置（唯一数值入口）
 * ---------------------------------------------------------------------------
 * 约定：
 *   1) 距离单位 = 米(m)，时间 = 秒(s)，角度 = 弧度(rad)
 *   2) 逻辑层（engine / track / entities / scenes）不得写死任何可调数值
 *   3) 新增赛道只改 track 数据文件 + 这里的赛道索引，不改逻辑
 */
(function (root) {
  'use strict';

  var Kart = root.Kart || (root.Kart = {});

  Kart.CONFIG = {
    version: '1.0.0',

    /* ---------------- 运行时 / 主循环 ---------------- */
    runtime: {
      fixedStep: 1 / 60,      // 逻辑步长：固定 60Hz，物理必须走固定步长
      maxFrameTime: 0.25,     // 单帧最大补偿时间，防切后台回来物理跳帧
      maxSubSteps: 8,         // 单帧最多追帧次数，防死亡螺旋
      maxPixelRatio: 2,       // 渲染像素比上限（低端机省 fill rate）
      // 自适应画质：持续低帧时自动降低渲染分辨率，流畅后再逐步恢复
      quality: {
        evalFrames: 120,      // 评估间隔（帧）
        lowFps: 45,           // 低于该帧率视为卡顿
        highFps: 56,          // 高于该帧率视为流畅
        lowWindows: 2,        // 连续几个评估窗口后降档
        highWindows: 4,       // 连续几个评估窗口后升档
        step: 0.5,            // 每次调整的像素比步长
        minPixelRatio: 1      // 像素比下限
      },
      defaultTrackId: 'sunset-ring',
      storageKey: 'kart.progress.v1'  // 进度存档键名
    },

    /* ---------------- 调试 ---------------- */
    debug: {
      showFps: false          // 左上角帧率；排查性能时临时改 true
    },

    /* ---------------- 音效（程序化合成，无音频素材） ---------------- */
    audio: {
      masterVolume: 0.5,      // 总音量（0~1）
      engineVolume: 0.4,      // 引擎 / 胎噪 / 氮气 / 出界等持续音相对音量
      sfxVolume: 0.9          // 一次性音效相对音量
    },

    /* ---------------- 相机 ---------------- */
    camera: {
      viewHeight: 72,         // 跟随模式：纵向可见世界高度（米），越小越贴近
      followLead: 0.05,       // 前视时间（秒）：朝速度方向提前量，速度越快看得越远
      maxLead: 2,             // 前视距离上限（米）：过大会让镜头随速度方向甩动
      leadResponse: 4.5,      // 前视向量平滑（1/s）：越小前视点变化越缓，镜头越稳
      followSmoothing: 14,    // 跟随平滑系数（1/s），越大越硬跟

      // 第一视角（驾驶员平视）：单独的透视投影渲染，眼睛位于驾驶座、视线水平朝前
      firstPerson: {
        eyeHeight: 1.05,      // 驾驶员眼高（米）：决定地平线下方地面的展开速度
        horizon: 0.46,        // 地平线所在屏幕高度比例（0=顶部，1=底部）
        fovY: 70,             // 垂直视场角（度）：越大画面越开阔（16:9 下水平视场约 97°）
        near: 0.9,            // 近裁剪距离（米）：更近的几何会被裁掉（由座舱遮挡）
        far: 150,             // 最远绘制距离（米）
        propFar: 120,         // 装饰物最远绘制距离（米）
        cockpitRatio: 0.22,   // 底部座舱遮罩高度占屏幕比例（引擎盖 + 仪表台）
        minCockpit: 76        // 座舱遮罩最小高度（CSS px）
      }
    },

    /* ---------------- 车辆物理（全部可调，逻辑层不写死） ---------------- */
    physics: {
      maxSpeed: 30,           // 最高速度（m/s）≈108km/h
      accel: 16,              // 油门加速度（m/s²），自动油门恒定施力
      coastDrag: 0.6,         // 滑行阻力（1/s）：速度按指数衰减，越大越"拖"
      steerRate: 2.2,         // 最大转向角速度（rad/s）：越大转向越灵敏
      steerSpeedRef: 8,       // 转向随速度生效的参考速度（m/s），避免静止原地打转
      steerResponse: 16,      // 转向响应（1/s）：越大打舵越"脆"，越小越"肉"
      grip: 18,               // 横向抓地力（1/s）：横向速度衰减系数，越大越稳、越小越滑
      brake: 28,              // 制动减速度（m/s²），AI 弯前减速用
      bodyLength: 5.4,        // 车身长（米），渲染与碰撞用（相对初版放大 50%）
      bodyWidth: 3.0,         // 车身宽（米）

      // 倒车：按住倒车键低速后退，用于卡住/掉头后脱困
      reverse: {
        maxSpeed: 10,         // 最高倒车速度（m/s）≈36km/h
        accel: 14             // 倒车加速度（m/s²）
      },

      // 氮气：按住消耗槽量冲刺，松开/耗尽后自动回充
      nitro: {
        duration: 1.6,        // 满槽可持续时间（秒）
        rechargeTime: 7,      // 空槽充满所需时间（秒）
        speedMul: 1.28,       // 氮气期间极速倍率
        accelMul: 2.6,        // 氮气期间加速度倍率
        minActivate: 0.15     // 启动所需最低槽量（防止点按抖动）
      },

      // 车与车的圆形碰撞（避免穿模）
      collision: {
        radius: 1.45,         // 碰撞圆半径（米）
        restitution: 0.32,    // 弹性：0=完全吸收，1=完全弹开
        separation: 0.5,      // 每步位置分离比例（剩余穿透量的一半）
        impactThreshold: 2.5  // 相对接近速度超过该值（m/s）才算"撞击"：出火花 / 震屏
      },

      // 固定障碍物（轮胎堆/锥桶）：撞上会被弹开并掉速
      obstacle: {
        hitBounce: 0.35,      // 撞击后的法向反弹比例（越大弹得越远）
        keepSpeed: 0.45,      // 撞击后保留的切向速度比例（越小掉速越狠）
        hitCooldown: 0.35,    // 撞击后的免疫时间（秒）：这段时间内只滑动、不重复扣速
        separation: 1.0,      // 位置分离比例（1=一步推出，避免卡进障碍物）
        minImpactSpeed: 3     // 低于该撞击速度（m/s）不扣速度，只做位置分离
      },

      // 漂移：降低横向抓地 + 提高转向 + 额外减速；松开按蓄力等级给加速
      drift: {
        gripFactor: 0.38,     // 漂移时横向抓地力倍率，越小滑得越狠
        steerBoost: 1.35,     // 漂移时转向角速度倍率
        extraDrag: 0.50,      // 漂移时额外阻力（1/s），漂移要付出速度代价
        minSpeed: 8,          // 低于该速度（m/s）不进入漂移
        minHold: 0.30,        // 最短漂移时长（秒），太短不给加速
        boostDuration: 0.50,  // 未达到第一级时的基础加速时长（秒）
        // 蓄力分级：连续漂移达到 time 秒进入下一级，松手后按对应 duration 加速
        // 视觉反馈：车尾火花依次为 蓝 → 橙 → 紫
        tiers: [
          { time: 0.80, duration: 0.85 },   // 1 级：蓝火花
          { time: 1.70, duration: 1.25 },   // 2 级：橙火花
          { time: 2.80, duration: 1.70 }    // 3 级：紫火花
        ],
        maxBoostDuration: 1.70, // 加速时长上限（同时用于漂移键进度弧）
        boostSpeedMul: 1.25,  // 加速时最高速倍率
        boostAccelMul: 2.2    // 加速时加速度倍率
      },

      // 出界（车辆中心离开赛道边界）
      offTrack: {
        maxSpeedFactor: 0.55, // 出界时最高速比例
        extraDrag: 3.0,       // 出界额外阻力（1/s）
        speedResponse: 6,     // 超速收回的收敛速度（1/s）
        pullStrength: 11,     // 朝中心线的回拉加速度（m/s²）
        resetAfter: 2.0,      // 持续出界多少秒后复位
        resetInvincible: 0.5, // 复位后无敌时间（秒）
        resetSpeedFactor: 0.35 // 复位后初速 = maxSpeed * 该比例
      }
    },

    /* ---------------- 道具系统 ---------------- */
    items: {
      box: {
        radius: 1.05,         // 道具箱碰撞/绘制半径（米）
        respawn: 5,           // 被拾取后重新出现所需时间（秒）
        rows: [0.16, 0.44, 0.72], // 道具箱排布位置（赛道进度比例）
        lanes: [-3.2, 0, 3.2],    // 同一排的横向车道（米，左正右负）
        obstacleGap: 0.6      // 与固定障碍物的最小额外间距（米），避免叠在一起
      },
      pickupRadius: 2.6,      // 拾取判定距离（米，车中心到箱中心）
      // 随机权重：加速蘑菇 / 追踪导弹 / 护盾 / 香蕉皮 / 氮气罐
      weights: { mushroom: 0.30, missile: 0.24, shield: 0.16, banana: 0.18, nitroCan: 0.12 },
      mushroom: {
        boostDuration: 1.2    // 加速时长（秒），与漂移加速共用 boostTime
      },
      missile: {
        speed: 38,            // 飞行速度（m/s）
        turnRate: 3.4,        // 最大转向角速度（rad/s），越大追踪越紧
        life: 6,              // 最长飞行时间（秒）
        radius: 1.0,          // 弹体碰撞半径（米）
        armTime: 0.25,        // 发射后的安全期（秒），期间不会命中发射者
        spawnAhead: 2.4,      // 出生点距车头的距离（米）
        stunTime: 1.1,        // 命中后的失控时间（秒）
        spinRate: 7.5,        // 失控时的自转角速度（rad/s）
        speedKeep: 0.25,      // 命中瞬间保留的速度比例
        trailInterval: 0.035  // 尾迹粒子发射间隔（秒）
      },
      shield: {
        duration: 10          // 护盾持续时间（秒），可抵挡一次导弹
      },
      // 香蕉皮：丢在车尾后方的静态陷阱，后车压到会打转
      banana: {
        dropBehind: 2.8,      // 掉落点距车中心的距离（米），沿车尾方向
        radius: 0.8,          // 陷阱视觉半径（米），命中判定再加车辆碰撞圆
        armTime: 0.35,        // 落地安全期（秒）：期间只有投掷者免疫
        life: 25,             // 存在时间（秒），超时自动消失
        stunTime: 0.75,       // 命中后的失控时间（秒）
        spinRate: 6.5,        // 失控时的自转角速度（rad/s）
        speedKeep: 0.45       // 命中瞬间保留的速度比例
      },
      // 氮气罐：瞬间补满氮气槽，并解除"耗尽后需松手"的锁定
      nitroCan: {
        fill: 1               // 补充的氮气槽比例（0~1）
      },
      ai: {
        shieldDelay: 0.15,    // AI 拿到护盾后的使用延迟（秒）
        useDelayMin: 0.4,     // AI 拿到加速/导弹/香蕉皮/氮气罐后的使用延迟范围（秒）
        useDelayMax: 1.4
      }
    },

    /* ---------------- 比赛规则 ---------------- */
    race: {
      countdown: 3,           // 开赛倒计时（秒）：进入即 3-2-1 开跑，无菜单无加载
      goFlash: 0.9,           // "GO!" 停留时间（秒）
      lineOverhang: 12,       // 起终点检测线在路宽之外额外延伸的长度（米），
                              // 防止贴边/轻微出界过线时漏判
      grid: {
        rowStart: 4.5,        // 第一排距起终点线（米）
        rowGap: 4.2,          // 排间距（米）
        laneGap: 3.2,         // 左右车道偏移（米）：车身加宽后同步拉开，避免发车网格重叠
        columnStagger: 0.9    // 同一排左右车的错位（米），避免并排造成名次抖动
      },
      // 起步加速（Rocket Start）：倒计时最后一段时间内按下漂移键，GO 瞬间获得加速
      startBoost: {
        window: 0.9,          // 倒计时剩余 ≤ 该值（秒，即显示"1"时）按下漂移键才有效
        duration: 1.1,        // GO 时获得的加速时长（秒）
        flash: 1.2            // "起步加速!" 提示停留时间（秒）
      },
      // 奖牌目标：按「总里程 ÷ 平均速度」换算，无需给每条赛道逐条标定
      medals: {
        gold: 27,             // 金牌平均速度（m/s），越大越难
        silver: 24.5,         // 银牌平均速度
        bronze: 21.5          // 铜牌平均速度
      },
      // 计时赛幽灵：最佳圈轨迹采样与回放（纯逻辑）
      ghost: {
        sampleInterval: 0.08, // 轨迹采样间隔（秒）
        maxSamples: 2400,     // 单圈采样上限（约 190 秒）
        minLap: 5             // 低于该时长（秒）的圈不记录，过滤异常数据
      }
    },

    /* ---------------- AI 对手 ---------------- */
    ai: {
      lookAhead: { base: 7, perSpeed: 0.55 },  // 前视距离 = base + 速度 × perSpeed（米）
      steerGain: 2.1,                          // 转向 P 增益（1/rad）
      scan: { start: 0.3, end: 1.5, extra: 8 },// 弯道曲率扫描区间（秒 × 速度 + 米）
      avoid: {
        range: 32,            // 障碍物感知距离（米）
        clearance: 2.2,       // 绕行目标与障碍物边缘的横向余量（米）
        detect: 4.5           // 判定"挡路"的额外余量（米）：覆盖弯中横向漂移量
      },
      noise: {
        intervalMin: 1.0,     // 扰动刷新间隔下限（秒）
        intervalMax: 2.4,     // 扰动刷新间隔上限（秒）
        speed: 0.06,          // 目标速度扰动幅度（比例 ±6%）
        steer: 0.08           // 转向扰动幅度
      },
      // 难度档案：speedScale=极速比例，cornerAccel=过弯允许的横向加速度（越大越敢快）
      profiles: [
        { name: '蓝鲨', speedScale: 1.00, cornerAccel: 56, lane: -2.2, palette: 0 },
        { name: '金雀', speedScale: 0.96, cornerAccel: 50, lane: 2.2, palette: 1 },
        { name: '紫电', speedScale: 0.93, cornerAccel: 45, lane: 0.0, palette: 2 }
      ],
      // 难度档位：叠乘到 profiles 上，设置面板可切换
      // speedScale 缩放极速，cornerAccel 缩放过弯胆量，noise 缩放随机扰动
      difficulty: {
        easy: { label: '简单', speedScale: 0.90, cornerAccel: 0.84, noise: 1.35 },
        normal: { label: '普通', speedScale: 1.00, cornerAccel: 1.00, noise: 1.00 },
        hard: { label: '困难', speedScale: 1.08, cornerAccel: 1.12, noise: 0.55 }
      },
      difficultyOrder: ['easy', 'normal', 'hard'],
      // 完赛后的巡航：AI 跑完自己的圈数后不再按比赛速度跑，
      // 而是靠向路肩一侧慢速巡航，避免挡住仍在比赛的车
      cruise: {
        speedFactor: 0.30,    // 巡航目标速度 = maxSpeed × 该比例
        laneInset: 1.8        // 巡航车道距路缘的横向余量（米）
      }
    },

    /* ---------------- 车库（可解锁车辆） ---------------- */
    garage: {
      defaultId: 'ember',       // 默认车辆（未选择 / 存档无效时使用）
      // tuning 为属性倍率：极速 / 加速 / 抓地 / 氮气，1.00 为基准
      // unlock.type：default 默认解锁 / golds 金牌数 / wins 竞速赛夺冠数 / races 总场次
      karts: [
        {
          id: 'ember',
          name: '赤焰',
          tag: '均衡',
          desc: '转向与速度均衡，适合熟悉赛道',
          palette: {
            body: '#e8503a',
            bodyDark: '#a8342a',
            trim: '#f2efe6',
            helmet: '#f7f3ea'
          },
          tuning: { speed: 1.00, accel: 1.00, grip: 1.00, nitro: 1.00 },
          unlock: { type: 'default' }
        },
        {
          id: 'jade',
          name: '青蜂',
          tag: '加速',
          desc: '起步与出弯更快，极速略低',
          palette: {
            body: '#3fbf7f',
            bodyDark: '#2a7f54',
            trim: '#e9fff4',
            helmet: '#f7f3ea'
          },
          tuning: { speed: 0.97, accel: 1.12, grip: 1.05, nitro: 0.95 },
          unlock: { type: 'golds', count: 1 }
        },
        {
          id: 'silver',
          name: '银翼',
          tag: '极速',
          desc: '直道更快，抓地稍弱',
          palette: {
            body: '#c9d4e0',
            bodyDark: '#8794a3',
            trim: '#2b3038',
            helmet: '#f7f3ea'
          },
          tuning: { speed: 1.07, accel: 0.96, grip: 0.93, nitro: 1.04 },
          unlock: { type: 'wins', count: 1 }
        },
        {
          id: 'violet',
          name: '紫曜',
          tag: '综合',
          desc: '各方面小幅度强化，跑够场次解锁',
          palette: {
            body: '#d24fd0',
            bodyDark: '#8f2f8f',
            trim: '#ffe9ff',
            helmet: '#f7f3ea'
          },
          tuning: { speed: 1.03, accel: 1.03, grip: 1.02, nitro: 1.06 },
          unlock: { type: 'races', count: 10 }
        }
      ]
    },

    /* ---------------- 特效 ---------------- */
    effects: {
      skidLife: 2.4,          // 胎痕存活时间（秒）
      skidWidth: 0.42,        // 胎痕宽度（米）
      skidMax: 260,           // 胎痕段数上限（环形缓冲，超出覆盖最旧）
      skidAlpha: 0.45,        // 胎痕初始不透明度
      skidMinSlip: 2.2,       // 横向滑移超过该值（m/s）才留痕
      slowMoScale: 0.25,      // 冲线慢动作时间倍率
      slowMoDuration: 1.3,    // 慢动作持续时长（秒，真实时间）

      // 粒子：固定容量池，超出覆盖最旧的一个（永不增长，不分配内存）
      particles: {
        max: 260,             // 粒子池上限
        // 漂移火花：索引 = 蓄力等级（1~3），rate 为每秒发射数
        drift: {
          rate: [0, 14, 24, 36],
          speed: [2.5, 6.5],  // 初速范围（m/s）
          size: [0.12, 0.22], // 线宽（米）
          life: [0.16, 0.32], // 寿命（秒）
          drag: 3.0           // 速度衰减（1/s）
        },
        // 出界扬尘
        dust: {
          rate: 24,
          speed: [1.2, 3.6],
          size: [0.30, 0.60], // 尘团半径（米）
          life: [0.35, 0.70],
          drag: 2.2
        },
        // 碰撞迸溅
        impact: {
          count: 9,           // 每次撞击的粒子数
          speed: [4, 9],
          size: [0.10, 0.18],
          life: [0.12, 0.28],
          drag: 4.0
        }
      },

      // 屏幕震动：trauma 累积模型，偏移 = maxOffset × trauma²（单位 CSS px）
      // 振幅刻意压低：俯视角下整屏位移过大会直接引起眩晕
      shake: {
        decay: 3.2,           // trauma 每秒衰减量（0~1）
        maxOffset: 7,         // 最大屏幕偏移（CSS px）
        kartHit: 0.30,        // 撞车基础震动量
        obstacleHit: 0.55,    // 撞障碍物基础震动量
        startBoost: 0.25      // 起步加速震动量
      }
    },

    /* ---------------- 键盘默认键位（可在 设置 → 按键 中自定义） ---------------- */
    input: {
      // 每个动作的默认按键集合（KeyboardEvent.code）；自定义后该动作只使用自定义键
      defaults: {
        left: ['ArrowLeft', 'KeyA'],
        right: ['ArrowRight', 'KeyD'],
        drift: ['ArrowDown'],
        nitro: ['Space', 'ArrowUp', 'KeyW'],
        reverse: ['KeyS'],
        item: ['KeyE']
      },
      // 设置面板按键页签的展示顺序与名称
      actions: [
        { id: 'left', name: '左转' },
        { id: 'right', name: '右转' },
        { id: 'drift', name: '漂移' },
        { id: 'nitro', name: '氮气' },
        { id: 'reverse', name: '倒车' },
        { id: 'item', name: '道具' }
      ]
    },

    /* ---------------- 触控 UI ---------------- */
    ui: {
      steerButton: {
        radiusRatio: 0.1,     // 按钮半径 = 屏幕高度 * 该比例
        minRadius: 34,        // 半径下限（CSS px）
        maxRadius: 62,        // 半径上限
        margin: 20,           // 左右边距
        bottom: 18            // 底部边距
      },
      driftButton: {
        radiusRatio: 0.085,   // 漂移键半径比例
        minRadius: 30,
        maxRadius: 52,
        gap: 12               // 与底部速度表之间的间距（CSS px）
      },
      // 辅助键：倒车在左侧转向键上方，氮气在右侧转向键上方
      reverseButton: {
        radiusRatio: 0.075,
        minRadius: 28,
        maxRadius: 46,
        gap: 10
      },
      nitroButton: {
        radiusRatio: 0.085,
        minRadius: 30,
        maxRadius: 52,
        gap: 10
      },
      // 道具键：漂移键右侧，拾取道具后点击使用；空手时淡显
      itemButton: {
        radiusRatio: 0.075,
        minRadius: 26,
        maxRadius: 44,
        gap: 18
      },
      // 小地图：右上角，显示赛道全貌与全部车辆位置
      minimap: {
        sizeRatio: 0.20,      // 尺寸 = 屏幕高度 × 该比例（正方形）
        minSize: 76,          // 尺寸下限（CSS px）
        maxSize: 150,         // 尺寸上限（CSS px）
        margin: 12,           // 距屏幕右边缘的间距（CSS px）
        topGap: 46            // 距顶部的额外偏移（CSS px）：让开右上角用时面板
      }
    },

    /* ---------------- 渲染 ---------------- */
    render: {
      colors: {
        stage: '#080d0b',       // 画布底色（草地未覆盖处）
        grass: '#1b3a28',       // 草地基色
        grassAlt: '#193724',    // 草地条纹色（对比度刻意压低）
        road: '#363d45',        // 沥青
        kerbA: '#d9463a',       // 路肩红
        kerbB: '#f0ece3',       // 路肩白
        centerDash: 'rgba(255,255,255,0.09)',
        startLight: '#f0ece3',  // 起终点格子亮色
        startDark: '#161b21'    // 起终点格子暗色
      },
      // 第一视角天空（按赛道主题）：[顶部色, 地平线雾色]
      fpSky: {
        default: ['#3f637d', '#a9c0c8'],
        sunset: ['#3a4a63', '#d99a6c'],
        canyon: ['#4a6d8c', '#c7a77e'],
        neon: ['#0b1020', '#2a3350'],
        cliff: ['#4a6a80', '#9fb8c4'],
        ridge: ['#4d6a78', '#aebfb4'],
        lava: ['#1a0f0e', '#5a2a1e'],
        yard: ['#5d7484', '#b9c2c4'],
        meadow: ['#4f7aa0', '#c3d8cf'],
        snow: ['#8fb3d1', '#e9f2f8'],
        flame: ['#241311', '#6b2f1c']
      },
      // 粒子配色（与 effects.particles 对应）
      effects: {
        driftSpark: ['#a9dcff', '#ffbe7a', '#e2a8ff'], // 漂移 1/2/3 级火花
        dust: '#c9b692',                               // 出界扬尘
        impact: '#ffd9a0'                              // 碰撞迸溅
      },
      grass: {
        stripeWidth: 34         // 草地明暗条纹宽度（米）
      },
      kart: {
        shadow: 'rgba(0,0,0,0.32)',
        body: '#e8503a',        // 车身主色（玩家）
        bodyDark: '#a8342a',    // 车身暗部（侧箱/后保险杠）
        trim: '#f2efe6',        // 车头板/涂装点缀
        wheel: '#1b1f24',       // 轮胎
        rim: '#77828e',         // 轮毂亮带
        helmet: '#f7f3ea',      // 头盔
        visor: '#2b3038',       // 面罩（同时用于座舱底色）
        engine: '#333b45',      // 发动机块
        exhaust: '#9daab8'      // 排气管
      },
      // AI 车身配色，索引与 ai.profiles[].palette 对应
      kartPalettes: [
        { body: '#3f8fe0', bodyDark: '#26639f', trim: '#e9f2ff', helmet: '#f7f3ea' },
        { body: '#f2c14e', bodyDark: '#b58a2b', trim: '#fff6dd', helmet: '#2b3038' },
        { body: '#9a6bdc', bodyDark: '#6b46a3', trim: '#f3eaff', helmet: '#f7f3ea' }
      ],
      // 计时赛幽灵车配色（透明与淡入淡出由绘制层控制）
      ghost: {
        body: '#9fe8ff',
        bodyDark: '#4f93b5',
        trim: '#eafcff',
        wheel: '#233a42',
        rim: '#8fc7dd',
        helmet: '#eafcff',
        visor: '#1d3840',
        engine: '#2a4650',
        exhaust: '#a8d6e6'
      },
      // 小地图配色
      minimap: {
        panel: 'rgba(6,14,11,0.55)',        // 底板
        border: 'rgba(233,245,238,0.18)',   // 底板描边
        road: '#3c4650',                    // 路面
        roadEdge: 'rgba(233,245,238,0.45)', // 路缘
        start: '#f0ece3',                   // 起终点线
        ai: 'rgba(233,245,238,0.75)',       // AI 车点（车辆无配色时兜底）
        playerEdge: '#f7f3ea'               // 玩家箭头描边
      },
      // 道具配色（道具箱 / 导弹 / 护盾 / 特效）
      items: {
        box: {
          fill: 'rgba(28,70,88,0.82)',
          border: 'rgba(159,232,255,0.92)',
          mark: '#eafcff'
        },
        missile: {
          body: '#ffb37a',
          flame: '#ff7a3c'
        },
        shield: 'rgba(110,205,255,0.9)',
        banana: {
          body: '#ffd94f',
          tip: '#8a5a22',
          shadow: 'rgba(0,0,0,0.30)'
        },
        nitro: '#8fe8ff',
        stun: '#ffd166',
        pickup: '#9fe8ff',
        explosion: '#ffcf8a',
        trail: '#ffd9a0'
      },
      // 障碍物配色
      obstacle: {
        shadow: 'rgba(0,0,0,0.30)',
        tire: '#20252b',        // 轮胎堆主色
        tireRim: '#8b96a3',     // 轮胎内圈
        cone: '#e8892f',        // 锥桶主色
        coneBand: '#f4efe4'     // 锥桶反光带
      },
      // 场景背景：每条赛道用 theme 选一套「地面 + 装饰物」配方
      // 说明：这里只放美术资源（颜色 / 数量 / 尺寸），绘制逻辑在 engine/scenery-painter.js
      scenery: {
        margin: 60,             // 场景生成范围 = 赛道包围盒向外扩展（米）
        clearance: 2.4,         // 装饰物与路缘的最小净距（米）
        cullMargin: 16,         // 视口裁剪外扩（米），避免边缘突兀出现
        shadow: 'rgba(0,0,0,0.26)',
        shadowOffset: [2.0, 2.6], // 阴影偏移（米）：统一光照方向
        themes: {
          // 兜底主题：未知赛道沿用最初的草地条纹
          grass: {
            ground: {
              base: '#1b3a28',
              stripes: { color: '#193724', width: 12 }
            },
            props: []
          },

          // 黄昏环道：暮色下的郊野赛车场（看台 / 广告牌 / 灯柱 / 树）
          sunset: {
            road: '#3b3c41',
            grade: 'rgba(255,150,70,0.04)',
            shadow: 'rgba(0,0,0,0.20)',
            shadowOffset: [2.4, 2.9],
            ground: {
              base: '#22351d',
              stripes: { color: '#263a20', width: 9 },
              patches: {
                count: 50, radius: [3, 9],
                colors: ['rgba(120,150,60,0.10)', 'rgba(16,36,20,0.16)']
              },
              speckles: {
                count: 150, size: [0.10, 0.24],
                colors: ['rgba(240,225,160,0.30)', 'rgba(255,255,255,0.10)']
              }
            },
            props: [
              { kind: 'tree', count: 40, mode: 'scatter', size: [2.6, 4.2], palette: ['#2f4726', '#3a5429', '#4c6430', '#6d6431'] },
              { kind: 'tree', count: 50, mode: 'along', offset: [12, 24], size: [2.6, 4.2], minGap: 8, palette: ['#2f4726', '#3a5429', '#4c6430', '#6d6431'] },
              { kind: 'palm', count: 10, mode: 'scatter', size: [2.2, 3.2], palette: ['#33502a', '#3d5c2e'] },
              { kind: 'bush', count: 20, mode: 'scatter', size: [0.9, 1.6], palette: ['#32471f', '#3d5527'] },
              { kind: 'rock', count: 6, mode: 'scatter', size: [0.8, 1.6], palette: ['#6f6b5e', '#7d7666'] },
              {
                kind: 'grandstand', count: 3, mode: 'along', offset: [13.5, 16],
                length: [18, 26], depth: [6, 8], minGap: 70,
                palette: ['#c8c2b4', '#8b8579'],
                crowd: ['#e8d9c0', '#d9534f', '#4a90d9', '#f0c14b', '#9b59b6', '#ffffff', '#5cb85c']
              },
              {
                kind: 'adboard', count: 12, mode: 'along', offset: [9.8, 10.8],
                length: [5, 7.5], depth: [0.6, 0.85], minGap: 14,
                palette: ['#d8452f', '#2f6fbe', '#e9e5da', '#f0b53c', '#2fa37c']
              },
              {
                kind: 'lamp', count: 12, mode: 'along', offset: [10, 11.5],
                size: [0.85, 1.1], minGap: 26, palette: ['#ffd9a0']
              }
            ]
          },

          // 峡谷回环：红岩沙地（台地 / 巨石 / 仙人掌 / 枯灌木）
          canyon: {
            road: '#43403a',
            grade: 'rgba(255,170,80,0.05)',
            ground: {
              base: '#6a563c',
              bands: { color: 'rgba(70,45,26,0.08)', period: 22, height: 5 },
              patches: {
                count: 44, radius: [5, 14],
                colors: ['rgba(190,140,80,0.12)', 'rgba(88,58,34,0.16)']
              },
              speckles: {
                count: 220, size: [0.12, 0.30],
                colors: ['rgba(255,220,160,0.22)', 'rgba(60,40,25,0.22)']
              }
            },
            props: [
              { kind: 'mesa', count: 12, mode: 'scatter', size: [7, 13], palette: ['#8a5a33', '#9c6b3e', '#7b4d2b'] },
              { kind: 'mesa', count: 9, mode: 'along', offset: [22, 34], size: [6, 11], minGap: 45, palette: ['#8a5a33', '#9c6b3e', '#7b4d2b'] },
              { kind: 'rock', count: 24, mode: 'scatter', size: [1.2, 3.2], palette: ['#7a5334', '#8f6740', '#6b462c'] },
              { kind: 'rock', count: 30, mode: 'along', offset: [12, 22], size: [1.0, 2.6], minGap: 10, palette: ['#7a5334', '#8f6740', '#6b462c'] },
              { kind: 'cactus', count: 14, mode: 'scatter', size: [1.0, 1.8], palette: ['#4c6b3a', '#5d7c44'] },
              { kind: 'cactus', count: 20, mode: 'along', offset: [9.5, 16], size: [1.0, 1.8], minGap: 12, palette: ['#4c6b3a', '#5d7c44'] },
              { kind: 'bush', count: 16, mode: 'scatter', size: [0.7, 1.3], palette: ['#8a7448', '#6f5c3a'] }
            ]
          },

          // 霓虹街区：夜晚城市街道（楼顶霓虹 / 路灯 / 路面网格）
          neon: {
            road: '#252831',
            grade: 'rgba(50,80,170,0.10)',
            shadow: 'rgba(0,0,0,0.42)',
            shadowOffset: [1.4, 1.8],
            ground: {
              base: '#14161d',
              grid: { step: 26, width: 0.16, color: 'rgba(120,150,200,0.10)' },
              patches: {
                count: 42, radius: [3, 8],
                colors: ['rgba(40,60,110,0.20)', 'rgba(90,40,120,0.12)']
              },
              speckles: {
                count: 170, size: [0.08, 0.20],
                colors: ['rgba(160,200,255,0.18)', 'rgba(255,120,220,0.12)']
              }
            },
            props: [
              {
                kind: 'building', count: 26, mode: 'scatter', grid: 28,
                width: [9, 16], depth: [8, 14],
                palette: ['#2b2f3d', '#343a4c', '#242732'],
                accent: ['#39d6ff', '#ff4fd8', '#8f6bff', '#57ff9a', '#ffd34f']
              },
              {
                kind: 'building', count: 12, mode: 'along', offset: [16, 26],
                length: [12, 20], depth: [8, 12], minGap: 24,
                palette: ['#2b2f3d', '#343a4c', '#242732'],
                accent: ['#39d6ff', '#ff4fd8', '#8f6bff', '#57ff9a', '#ffd34f']
              },
              {
                kind: 'adboard', count: 16, mode: 'along', offset: [9.6, 11],
                length: [6, 9], depth: [0.5, 0.7], minGap: 16,
                palette: ['#39d6ff', '#ff4fd8', '#8f6bff', '#57ff9a', '#ffd34f']
              },
              {
                kind: 'lamp', count: 16, mode: 'along', offset: [9.3, 10.5],
                size: [0.8, 1.05], minGap: 18, palette: ['#9fe8ff', '#ffd9a0']
              }
            ]
          },

          // 断崖发卡：海边断崖（礁石 / 枯树 / 潮汐浪花 / 海面）
          cliff: {
            road: '#3f4145',
            grade: 'rgba(120,170,200,0.055)',
            propMargin: 20,
            ground: {
              base: '#1f3d4a',
              waves: { count: 260, color: 'rgba(190,225,235,0.18)', length: [1.2, 3.4] },
              land: {
                expand: 30,
                color: '#575348',
                rim: [
                  { color: 'rgba(170,205,210,0.5)', width: 1.6 },
                  { color: 'rgba(20,26,26,0.5)', width: 0.5 }
                ]
              },
              patches: {
                count: 40, radius: [3, 10],
                colors: ['rgba(150,145,125,0.12)', 'rgba(70,90,65,0.10)', 'rgba(28,30,28,0.18)']
              },
              speckles: {
                count: 150, size: [0.10, 0.24],
                colors: ['rgba(190,190,170,0.20)']
              },
              cracks: {
                count: 12, segments: [3, 6], step: [6, 14],
                colors: [
                  { width: 2.6, color: 'rgba(15,15,15,0.16)' },
                  { width: 1.1, color: 'rgba(12,12,12,0.42)' },
                  { width: 0.35, color: 'rgba(190,200,195,0.14)' }
                ]
              }
            },
            props: [
              { kind: 'rock', count: 30, mode: 'scatter', size: [1.4, 3.6], palette: ['#5d5b52', '#6b685c', '#7a7669'] },
              { kind: 'rock', count: 24, mode: 'along', offset: [10.5, 18], size: [1.2, 3.0], minGap: 12, palette: ['#5d5b52', '#6b685c', '#7a7669'] },
              { kind: 'deadTree', count: 9, mode: 'scatter', size: [1.6, 2.6], palette: ['#4a3b2c'] },
              { kind: 'deadTree', count: 8, mode: 'along', offset: [12, 22], size: [1.6, 2.6], minGap: 24, palette: ['#4a3b2c'] },
              { kind: 'bush', count: 10, mode: 'scatter', size: [0.6, 1.1], palette: ['#4f5a3a', '#5d6842'] }
            ]
          },

          // 蛇脊山道：高山针叶林（松树 / 山雾 / 碎石）
          ridge: {
            road: '#3b3e3a',
            grade: 'rgba(120,180,150,0.04)',
            ground: {
              base: '#1f2e24',
              stripes: { color: '#233429', width: 8 },
              patches: {
                count: 46, radius: [3, 9],
                colors: ['rgba(80,110,70,0.10)', 'rgba(18,36,28,0.20)']
              },
              speckles: {
                count: 150, size: [0.10, 0.22],
                colors: ['rgba(150,190,130,0.16)', 'rgba(230,240,220,0.08)']
              },
              haze: { count: 16, radius: [16, 34], color: 'rgba(200,220,215,0.045)' }
            },
            props: [
              { kind: 'pine', count: 80, mode: 'scatter', size: [2.6, 4.6], palette: ['#223c2b', '#2b4a33', '#33553a', '#1d3325'] },
              { kind: 'pine', count: 140, mode: 'along', offset: [11.5, 24], size: [2.6, 4.6], minGap: 4, palette: ['#223c2b', '#2b4a33', '#33553a', '#1d3325'] },
              { kind: 'tree', count: 20, mode: 'scatter', size: [2.2, 3.4], palette: ['#33502e', '#3f5f36'] },
              { kind: 'tree', count: 20, mode: 'along', offset: [14, 26], size: [2.2, 3.4], minGap: 12, palette: ['#33502e', '#3f5f36'] },
              { kind: 'rock', count: 12, mode: 'scatter', size: [0.9, 2.2], palette: ['#5b5f58', '#6a6e64'] },
              { kind: 'bush', count: 12, mode: 'scatter', size: [0.7, 1.2], palette: ['#2e472c'] }
            ]
          },

          // 熔岩深渊：火山岩台（熔岩池 / 发光裂缝 / 黑曜石）
          lava: {
            road: '#33302e',
            grade: 'rgba(190,50,20,0.09)',
            shadow: 'rgba(0,0,0,0.40)',
            ground: {
              base: '#241d19',
              patches: {
                count: 40, radius: [3, 9],
                colors: ['rgba(80,45,30,0.22)', 'rgba(130,60,30,0.10)']
              },
              speckles: {
                count: 220, size: [0.08, 0.22],
                colors: ['rgba(255,120,40,0.25)', 'rgba(255,220,150,0.16)']
              },
              cracks: {
                count: 20, segments: [4, 7], step: [7, 16],
                colors: [
                  { width: 2.8, color: 'rgba(255,90,20,0.14)' },
                  { width: 1.3, color: 'rgba(255,120,30,0.45)' },
                  { width: 0.4, color: 'rgba(255,210,120,0.85)' }
                ]
              },
              pools: {
                count: 10, radius: [4, 9],
                glow: 'rgba(255,100,30,0.12)',
                colors: { crust: '#2a1a15', deep: '#c22f0e', mid: '#ff7a1c', core: '#ffd166' }
              }
            },
            props: [
              { kind: 'rock', count: 30, mode: 'scatter', size: [1.2, 3.4], palette: ['#3b342e', '#473d35', '#55483e'] },
              { kind: 'rock', count: 20, mode: 'along', offset: [11, 20], size: [1.2, 3.0], minGap: 12, palette: ['#3b342e', '#473d35', '#55483e'] },
              { kind: 'lavaSeep', count: 20, mode: 'along', offset: [9.5, 15], size: [1.2, 2.4], minGap: 12, palette: ['#ff7a1c'] },
              { kind: 'deadTree', count: 6, mode: 'scatter', size: [1.4, 2.2], palette: ['#3a2b22'] },
              { kind: 'deadTree', count: 6, mode: 'along', offset: [12, 20], size: [1.4, 2.2], minGap: 24, palette: ['#3a2b22'] }
            ]
          },

          // 新手训练场：水泥硬化场地（集装箱 / 托盘 / 油桶 / 轮胎墙）
          yard: {
            road: '#3b3f45',
            grade: 'rgba(255,240,200,0.03)',
            ground: {
              base: '#71746f',
              grid: { step: 22, width: 0.14, color: 'rgba(40,45,45,0.16)' },
              patches: {
                count: 46, radius: [3, 8],
                colors: ['rgba(50,55,55,0.10)', 'rgba(220,220,210,0.08)']
              },
              speckles: {
                count: 160, size: [0.08, 0.20],
                colors: ['rgba(255,255,255,0.12)', 'rgba(40,40,40,0.12)']
              },
              zones: {
                count: 7, width: [7, 12], height: [5, 9],
                color: 'rgba(240,228,170,0.30)', lineWidth: 0.22
              }
            },
            props: [
              {
                kind: 'container', count: 10, mode: 'scatter',
                length: [10, 13], depth: [2.4, 2.8],
                palette: ['#b8452f', '#2f6f9e', '#3f7a4f', '#c9a23a', '#8a8f96']
              },
              {
                kind: 'container', count: 8, mode: 'along', offset: [14, 21],
                length: [10, 13], depth: [2.4, 2.8], minGap: 24,
                palette: ['#b8452f', '#2f6f9e', '#3f7a4f', '#c9a23a', '#8a8f96']
              },
              { kind: 'pallet', count: 8, mode: 'scatter', length: [2.6, 3.4], depth: [2.0, 2.6], palette: ['#9a7a4a'] },
              { kind: 'pallet', count: 6, mode: 'along', offset: [12, 17], length: [2.6, 3.4], depth: [2.0, 2.6], minGap: 20, palette: ['#9a7a4a'] },
              { kind: 'barrel', count: 12, mode: 'scatter', size: [0.5, 0.7], palette: ['#d06a2a', '#3f6fa8', '#7a7f85'] },
              { kind: 'barrel', count: 10, mode: 'along', offset: [11, 14], size: [0.5, 0.7], minGap: 14, palette: ['#d06a2a', '#3f6fa8', '#7a7f85'] },
              { kind: 'tireStack', count: 14, mode: 'scatter', size: [1.0, 1.4], palette: ['#22262b'] },
              { kind: 'tireStack', count: 8, mode: 'along', offset: [11.5, 14], size: [1.0, 1.4], minGap: 20, palette: ['#22262b'] },
              {
                kind: 'lamp', count: 8, mode: 'along', offset: [11, 12.5],
                size: [0.8, 1.0], minGap: 30, palette: ['#ffe3b0']
              }
            ]
          },

          // 清风环道：草原公园（阔叶树 / 花丛 / 池塘）
          meadow: {
            road: '#363d45',
            ground: {
              base: '#2c4429',
              stripes: { color: '#304a2a', width: 10 },
              patches: {
                count: 50, radius: [3, 10],
                colors: ['rgba(140,180,90,0.12)', 'rgba(30,55,35,0.16)']
              },
              speckles: {
                count: 150, size: [0.10, 0.24],
                colors: ['rgba(240,235,170,0.25)', 'rgba(255,255,255,0.10)']
              },
              ponds: {
                count: 2, radius: [4, 7],
                colors: { water: '#33657a', shallow: '#4f8ba0', rim: 'rgba(200,230,220,0.35)' }
              }
            },
            props: [
              { kind: 'tree', count: 40, mode: 'scatter', size: [2.4, 4.2], palette: ['#2f4f28', '#3a5e2c', '#4a6f33', '#5d7f3a'] },
              { kind: 'tree', count: 40, mode: 'along', offset: [12, 24], size: [2.4, 4.2], minGap: 10, palette: ['#2f4f28', '#3a5e2c', '#4a6f33', '#5d7f3a'] },
              { kind: 'bush', count: 24, mode: 'scatter', size: [0.8, 1.5], palette: ['#35502a', '#415c2f'] },
              { kind: 'flower', count: 28, mode: 'scatter', size: [0.8, 1.6], palette: ['#f2d14e', '#e86a6a', '#e7e7f0', '#b07ae0'] },
              { kind: 'rock', count: 6, mode: 'scatter', size: [0.7, 1.4], palette: ['#6f6e62', '#7e7c6c'] }
            ]
          },

          // 冰雪世界：雪原冰湖（雪松 / 冰岩 / 冻湖 / 飘雪薄雾）
          snow: {
            road: '#4a525c',
            grade: 'rgba(160,200,255,0.07)',
            shadow: 'rgba(40,60,90,0.20)',
            shadowOffset: [1.6, 2.0],
            ground: {
              base: '#d9e5ef',
              stripes: { color: '#d2dfea', width: 14 },
              patches: {
                count: 46, radius: [4, 11],
                colors: ['rgba(178,203,229,0.32)', 'rgba(255,255,255,0.45)']
              },
              speckles: {
                count: 180, size: [0.08, 0.22],
                colors: ['rgba(255,255,255,0.70)', 'rgba(150,180,210,0.35)']
              },
              haze: { count: 14, radius: [18, 40], color: 'rgba(255,255,255,0.10)' },
              ponds: {
                count: 3, radius: [5, 9],
                colors: { water: '#a6cfe2', shallow: '#d2ebf5', rim: 'rgba(255,255,255,0.6)' }
              }
            },
            props: [
              { kind: 'pine', count: 70, mode: 'scatter', size: [2.4, 4.4], palette: ['#254236', '#2e5142', '#375f4b'] },
              { kind: 'pine', count: 110, mode: 'along', offset: [11.5, 24], size: [2.4, 4.4], minGap: 5, palette: ['#254236', '#2e5142', '#375f4b'] },
              { kind: 'rock', count: 24, mode: 'scatter', size: [1.0, 2.8], palette: ['#8fa2b4', '#a4b6c6', '#7d8fa1'] },
              { kind: 'rock', count: 20, mode: 'along', offset: [10.5, 18], size: [1.0, 2.6], minGap: 12, palette: ['#8fa2b4', '#a4b6c6', '#7d8fa1'] },
              { kind: 'mesa', count: 8, mode: 'scatter', size: [5, 10], palette: ['#b7c9d8', '#c6d6e2'] },
              { kind: 'bush', count: 16, mode: 'scatter', size: [0.8, 1.4], palette: ['#9db4c6', '#b3c7d6'] }
            ]
          },

          // 火焰山：焦黑火山岩（熔岩池 / 发光裂缝 / 枯木 / 熔岩渗流）
          flame: {
            road: '#2f2724',
            grade: 'rgba(255,90,30,0.08)',
            shadow: 'rgba(0,0,0,0.42)',
            shadowOffset: [1.5, 2.0],
            ground: {
              base: '#2a1d18',
              patches: {
                count: 44, radius: [3, 9],
                colors: ['rgba(120,50,25,0.25)', 'rgba(255,110,30,0.08)']
              },
              speckles: {
                count: 240, size: [0.08, 0.22],
                colors: ['rgba(255,120,40,0.30)', 'rgba(255,220,150,0.18)']
              },
              cracks: {
                count: 26, segments: [4, 8], step: [7, 17],
                colors: [
                  { width: 3.0, color: 'rgba(255,80,20,0.16)' },
                  { width: 1.4, color: 'rgba(255,120,30,0.50)' },
                  { width: 0.4, color: 'rgba(255,220,140,0.90)' }
                ]
              },
              pools: {
                count: 8, radius: [4, 8],
                glow: 'rgba(255,110,30,0.15)',
                colors: { crust: '#241411', deep: '#d43a10', mid: '#ff8a2a', core: '#ffd97a' }
              }
            },
            props: [
              { kind: 'rock', count: 34, mode: 'scatter', size: [1.2, 3.4], palette: ['#3a2f29', '#483a31', '#5a463a'] },
              { kind: 'rock', count: 24, mode: 'along', offset: [11, 20], size: [1.2, 3.0], minGap: 12, palette: ['#3a2f29', '#483a31', '#5a463a'] },
              { kind: 'lavaSeep', count: 24, mode: 'along', offset: [9.5, 15], size: [1.4, 2.8], minGap: 10, palette: ['#ff7a1c'] },
              { kind: 'deadTree', count: 10, mode: 'scatter', size: [1.4, 2.4], palette: ['#3a2b22'] },
              { kind: 'deadTree', count: 8, mode: 'along', offset: [12, 22], size: [1.4, 2.4], minGap: 20, palette: ['#3a2b22'] }
            ]
          }
        }
      }
    },

    /* ---------------- 赛道（通用几何参数） ---------------- */
    track: {
      lengthScale: 1.5,         // 赛道整体缩放：控制点围绕形心等比放大，1.5 = 单圈长度 +50%
      sampleStep: 2.5,          // 中心线均匀重采样间距（米）：出界/AI 精度由此决定
      kerbWidth: 1.25,          // 路肩宽度（米）
      kerbBlockLength: 4.5,     // 路肩红白块长度（米）
      edgeLineWidth: 0.3,       // 白色边线宽度（米）
      centerDash: [1.8, 6.0],   // 中心虚线 [实, 虚]（米）
      startColumns: 10          // 起终点格子列数（格子深度 = 路宽 / 列数 × 2）
    }
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
