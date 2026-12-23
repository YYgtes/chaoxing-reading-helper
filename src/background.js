// 后台 Service Worker：alarm 硬心跳驱动、状态汇总、初始化
var tabState = {};

var DEFAULT_CONFIG = {
  enabled: true,
  scrollStep: 160,
  scrollInterval: 8,
  activityInterval: 22,
  autoSwitch: true,
  switchDelay: 25,
  targetMinutes: 1080
};

chrome.runtime.onInstalled.addListener(function () {
  chrome.storage.sync.get(DEFAULT_CONFIG, function (stored) {
    var merged = Object.assign({}, DEFAULT_CONFIG, stored);
    chrome.storage.sync.set(merged);
  });
  startDriver();
});

// 30 秒硬心跳：alarm 由扩展系统调度，不受页面最小化/定时器节流影响
function startDriver() {
  chrome.alarms.create('driver', { periodInMinutes: 0.5 });
}

chrome.alarms.onAlarm.addListener(function (alarm) {
  if (alarm.name !== 'driver') return;
  // 向所有学习通标签的每个 frame 广播驱动心跳
  chrome.tabs.query({}, function (tabs) {
    tabs.forEach(function (tab) {
      if (!tab.url || /chaoxing\.com|edu\.cn/.test(tab.url) === false) return;
      try {
        chrome.tabs.sendMessage(tab.id, { cmd: 'driverTick' }, function () {
          // 忽略无内容脚本时的 lastError
          void chrome.runtime.lastError;
        });
      } catch (e) {}
    });
  });
});

chrome.runtime.onMessage.addListener(function (msg, sender, sendResponse) {
  if (msg && msg.__mxReader) {
    var tabId = sender.tab ? sender.tab.id : 'unknown';
    var frameId = sender.frameId;
    if (!tabState[tabId]) tabState[tabId] = { frames: {}, updatedAt: 0 };
    tabState[tabId].frames[frameId] = msg;
    tabState[tabId].updatedAt = Date.now();
    return;
  }

  if (msg && msg.cmd === 'getState') {
    sendResponse(tabState);
    return;
  }
});

// service worker 重新启动时确保 alarm 存在
startDriver();
