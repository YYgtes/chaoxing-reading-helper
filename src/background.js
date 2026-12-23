// 后台 Service Worker：汇总各 frame 状态、初始化默认配置、保活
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
});

// 接收内容脚本状态
chrome.runtime.onMessage.addListener(function (msg, sender, sendResponse) {
  if (msg && msg.__mxReader) {
    var tabId = sender.tab ? sender.tab.id : 'unknown';
    var frameId = sender.frameId;
    if (!tabState[tabId]) tabState[tabId] = { frames: {}, updatedAt: 0 };
    tabState[tabId].frames[frameId] = msg;
    tabState[tabId].updatedAt = Date.now();
    return;
  }

  // popup 请求聚合状态
  if (msg && msg.cmd === 'getState') {
    sendResponse(tabState);
    return;
  }
});

// 周期性保活，避免 service worker 长时间休眠
chrome.alarms.create('keepalive', { periodInMinutes: 0.5 });
chrome.alarms.onAlarm.addListener(function (alarm) {
  if (alarm.name === 'keepalive') {
    return true;
  }
});
