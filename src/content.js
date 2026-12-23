// 隔离世界运行：模拟真人活动、自动滚动、处理暂停弹窗、防休眠、状态上报
(function () {
  if (window.__mxReaderContent) return;
  window.__mxReaderContent = true;

  var DEFAULTS = {
    enabled: true,
    scrollStep: 160,
    scrollInterval: 8,
    activityInterval: 22,
    autoSwitch: true,
    switchDelay: 25,
    targetMinutes: 1080
  };

  var cfg = Object.assign({}, DEFAULTS);
  var state = {
    activeEvents: 0,
    scrolls: 0,
    reachedBottom: false,
    bottomAt: 0,
    switched: 0,
    startedAt: Date.now(),
    lastActivity: 0
  };

  var isTop = window.top === window;
  var timers = [];

  function rand(min, max) {
    return min + Math.random() * (max - min);
  }

  function pick(arr) {
    return arr[Math.floor(Math.random() * arr.length)];
  }

  // ---------- 配置 ----------
  function loadConfig() {
    return new Promise(function (resolve) {
      try {
        chrome.storage.sync.get(DEFAULTS, function (stored) {
          cfg = Object.assign({}, DEFAULTS, stored);
          resolve();
        });
      } catch (e) {
        resolve();
      }
    });
  }

  try {
    chrome.storage.onChanged.addListener(function (changes) {
      Object.keys(changes).forEach(function (k) {
        cfg[k] = changes[k].newValue;
      });
      applyRunning();
    });
  } catch (e) {}

  // ---------- 活动模拟 ----------
  function simulateActivity() {
    if (!cfg.enabled) return;
    var w = window.innerWidth || document.documentElement.clientWidth;
    var h = window.innerHeight || document.documentElement.clientHeight;
    var x = rand(40, Math.max(60, w - 40));
    var y = rand(40, Math.max(60, h - 40));

    try {
      document.dispatchEvent(
        new MouseEvent('mousemove', {
          bubbles: true,
          cancelable: true,
          view: window,
          clientX: x,
          clientY: y,
          screenX: x,
          screenY: y
        })
      );
      state.activeEvents++;
      state.lastActivity = Date.now();
    } catch (e) {}

    // 偶尔触发滚轮或安全按键，丰富活动类型
    var roll = Math.random();
    try {
      if (roll < 0.4) {
        document.dispatchEvent(
          new WheelEvent('wheel', {
            bubbles: true,
            cancelable: true,
            deltaY: rand(60, 180),
            clientX: x,
            clientY: y
          })
        );
      } else if (roll < 0.55) {
        var key = pick(['ArrowDown', 'PageDown', ' ']);
        document.dispatchEvent(
          new KeyboardEvent('keydown', {
            bubbles: true,
            cancelable: true,
            key: key,
            code: key === ' ' ? 'Space' : key
          })
        );
      }
    } catch (e) {}
  }

  // ---------- 滚动容器识别 ----------
  function getScrollTarget() {
    if (window.scrollBy) {
      var se = document.scrollingElement || document.documentElement;
      if (se && se.scrollHeight > se.clientHeight + 100) {
        return { type: 'window', el: se };
      }
    }
    // 退而求其次：找页面内可纵向滚动的元素
    var candidates = document.querySelectorAll('div, section, article, ul');
    var best = null;
    for (var i = 0; i < candidates.length; i++) {
      var el = candidates[i];
      if (el.scrollHeight > el.clientHeight + 120) {
        var style = getComputedStyle(el);
        if (/(auto|scroll)/.test(style.overflowY)) {
          if (!best || el.scrollHeight > best.scrollHeight) best = el;
        }
      }
    }
    return best ? { type: 'element', el: best } : null;
  }

  function autoScroll() {
    if (!cfg.enabled) return;
    var target = getScrollTarget();
    if (!target) {
      simulateActivity();
      return;
    }
    var el = target.el;
    var atBottom = el.scrollTop + el.clientHeight >= el.scrollHeight - 80;

    if (!atBottom) {
      var step = rand(cfg.scrollStep * 0.6, cfg.scrollStep * 1.3);
      if (target.type === 'window') {
        window.scrollBy(0, step);
      } else {
        el.scrollTop += step;
      }
      state.scrolls++;
      state.reachedBottom = false;
    } else {
      state.reachedBottom = true;
      if (!state.bottomAt) state.bottomAt = Date.now();
      handleBottom();
    }
  }

  // 到底处理：等待后通知顶层切换，自己回顶继续
  function handleBottom() {
    var waited = Date.now() - state.bottomAt;
    if (waited < cfg.switchDelay * 1000) return;

    // 真正滚到底的通常是内层 frame，跨帧通知顶层执行文档切换
    if (cfg.autoSwitch && !isTop) {
      try {
        window.top.postMessage(
          { __mxReader: true, cmd: 'requestSwitch' },
          '*'
        );
      } catch (e) {}
    }

    // 无论是否切换成功，本帧回滚到顶部继续保持阅读
    var target = getScrollTarget();
    if (target) {
      if (target.type === 'window') window.scrollTo(0, 0);
      else target.el.scrollTop = 0;
    }
    state.switched++;
    state.bottomAt = 0;
    state.reachedBottom = false;
  }

  // ---------- 暂停/确认弹窗处理 ----------
  function dismissDialogs() {
    if (!cfg.enabled) return;
    var words = ['继续', '确定', '我知道了', '知道了', '确认', '开始阅读', '关闭'];
    var clickables = document.querySelectorAll('button, a, div, span, input[type=button]');
    for (var i = 0; i < clickables.length; i++) {
      var n = clickables[i];
      if (n.offsetParent === null && n.type !== 'button') continue;
      var text = (n.textContent || n.value || '').trim();
      if (text && text.length <= 8 && words.indexOf(text) > -1) {
        var r = n.getBoundingClientRect();
        if (r.width > 0 && r.height > 0) {
          try {
            n.click();
          } catch (e) {}
        }
      }
    }
  }

  // ---------- 屏幕防休眠 ----------
  var wakeLock = null;
  function requestWakeLock() {
    try {
      if (navigator.wakeLock && cfg.enabled) {
        navigator.wakeLock
          .request('screen')
          .then(function (lock) {
            wakeLock = lock;
            if (wakeLock && wakeLock.addEventListener) {
              wakeLock.addEventListener('release', function () {
                wakeLock = null;
              });
            }
          })
          .catch(function () {});
      }
    } catch (e) {}
  }

  // ---------- 防节流：静音音频 + Web Worker ----------
  // 生成 1 秒静音 WAV，播放音频的页面可豁免浏览器的后台 intensive 节流
  function silentWavBlob() {
    var rate = 8000;
    var num = rate;
    var buffer = new ArrayBuffer(44 + num);
    var view = new DataView(buffer);
    function writeStr(off, s) {
      for (var i = 0; i < s.length; i++) view.setUint8(off + i, s.charCodeAt(i));
    }
    writeStr(0, 'RIFF');
    view.setUint32(4, 36 + num, true);
    writeStr(8, 'WAVE');
    writeStr(12, 'fmt ');
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true);
    view.setUint16(22, 1, true);
    view.setUint32(24, rate, true);
    view.setUint32(28, rate, true);
    view.setUint16(32, 1, true);
    view.setUint16(34, 8, true);
    writeStr(36, 'data');
    view.setUint32(40, num, true);
    return new Blob([buffer], { type: 'audio/wav' });
  }

  var keepAudio = null;
  function setupAudio() {
    try {
      if (keepAudio) return;
      keepAudio = new Audio();
      keepAudio.src = URL.createObjectURL(silentWavBlob());
      keepAudio.loop = true;
      keepAudio.muted = true;
      keepAudio.volume = 0;
      function tryPlay() {
        if (cfg.enabled) keepAudio.play().catch(function () {});
      }
      tryPlay();
      // 静音媒体自动播放通常直接允许；真实交互后再兜底一次
      ['click', 'keydown', 'touchstart'].forEach(function (ev) {
        document.addEventListener(ev, tryPlay);
      });
    } catch (e) {}
  }

  // Worker 定时器受后台节流影响更小，作为 alarm 30 秒之间的细粒度驱动
  var keepWorker = null;
  function setupWorker() {
    try {
      if (keepWorker) return;
      var workerSrc =
        'setInterval(function(){ postMessage({tick:1}); }, 10000);';
      var blob = new Blob([workerSrc], { type: 'application/javascript' });
      keepWorker = new Worker(URL.createObjectURL(blob));
      keepWorker.onmessage = function () {
        if (cfg.enabled) simulateActivity();
      };
    } catch (e) {}
  }

  // ---------- 定时调度 ----------
  function clearAllTimers() {
    timers.forEach(clearInterval);
    timers = [];
  }

  function setupTimers() {
    clearAllTimers();
    if (!cfg.enabled) return;

    setupAudio();
    setupWorker();

    timers.push(
      setInterval(simulateActivity, Math.max(5, cfg.activityInterval) * 1000)
    );
    timers.push(
      setInterval(autoScroll, Math.max(3, cfg.scrollInterval) * 1000)
    );
    timers.push(setInterval(dismissDialogs, 6000));
    timers.push(setInterval(requestWakeLock, 60000));
    timers.push(setInterval(reportStatus, 5000));

    simulateActivity();
    requestWakeLock();
  }

  function applyRunning() {
    if (cfg.enabled) {
      setupTimers();
    } else {
      clearAllTimers();
      if (wakeLock) {
        try {
          wakeLock.release();
        } catch (e) {}
        wakeLock = null;
      }
      if (keepAudio) {
        try {
          keepAudio.pause();
        } catch (e) {}
        keepAudio = null;
      }
      if (keepWorker) {
        try {
          keepWorker.terminate();
        } catch (e) {}
        keepWorker = null;
      }
    }
    reportStatus();
  }

  function reportStatus() {
    try {
      var target = getScrollTarget();
      var progress = 0;
      if (target) {
        var el = target.el;
        progress = Math.min(
          100,
          Math.round(((el.scrollTop + el.clientHeight) / el.scrollHeight) * 100)
        );
      }
      chrome.runtime.sendMessage({
        __mxReader: true,
        frame: isTop ? 'top' : 'frame',
        url: location.href,
        enabled: cfg.enabled,
        activeEvents: state.activeEvents,
        scrolls: state.scrolls,
        progress: progress,
        reachedBottom: state.reachedBottom,
        switched: state.switched,
        runningMs: Date.now() - state.startedAt,
        targetMinutes: cfg.targetMinutes
      });
    } catch (e) {}
  }

  // 接收后台/弹窗的即时指令
  try {
    chrome.runtime.onMessage.addListener(function (msg) {
      if (msg && msg.cmd === 'toggle') {
        cfg.enabled = msg.enabled;
        applyRunning();
      }
      // alarm 硬心跳：最小化导致主线程定时器被节流时，由此可靠驱动
      if (msg && msg.cmd === 'driverTick' && cfg.enabled) {
        simulateActivity();
        autoScroll();
      }
    });
  } catch (e) {}

  // 顶层：接收内层 frame 的切换请求，转交主世界脚本操作资料列表
  if (isTop) {
    window.addEventListener('message', function (event) {
      var d = event.data;
      if (d && d.__mxReader && d.cmd === 'requestSwitch') {
        window.postMessage({ __mxReader: true, cmd: 'switchNext' }, '*');
      }
    });
  }

  // 启动
  loadConfig().then(function () {
    state.lastActivity = Date.now();
    setupTimers();
  });
})();
