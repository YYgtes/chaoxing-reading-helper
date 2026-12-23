var DEFAULTS = {
  enabled: true,
  scrollStep: 160,
  scrollInterval: 8,
  activityInterval: 22,
  autoSwitch: true,
  switchDelay: 25,
  targetMinutes: 1080
};

var numberFields = [
  'scrollStep',
  'scrollInterval',
  'activityInterval',
  'switchDelay',
  'targetMinutes'
];

function $(id) {
  return document.getElementById(id);
}

function pad(n) {
  return n < 10 ? '0' + n : '' + n;
}

function formatDuration(ms) {
  var s = Math.floor(ms / 1000);
  var h = Math.floor(s / 3600);
  var m = Math.floor((s % 3600) / 60);
  var sec = s % 60;
  return pad(h) + ':' + pad(m) + ':' + pad(sec);
}

// 加载配置
chrome.storage.sync.get(DEFAULTS, function (cfg) {
  $('enabled').checked = !!cfg.enabled;
  $('autoSwitch').checked = cfg.autoSwitch !== false;
  numberFields.forEach(function (k) {
    $(k).value = cfg[k];
  });
  renderEnabled(!!cfg.enabled);
});

function saveConfig() {
  var cfg = {
    enabled: $('enabled').checked,
    autoSwitch: $('autoSwitch').checked
  };
  numberFields.forEach(function (k) {
    cfg[k] = Number($(k).value) || DEFAULTS[k];
  });
  chrome.storage.sync.set(cfg);
  notifyTabs(cfg);
  renderEnabled(cfg.enabled);
}

// 通知当前所有标签的内容脚本
function notifyTabs(cfg) {
  chrome.tabs.query({}, function (tabs) {
    tabs.forEach(function (tab) {
      try {
        chrome.tabs.sendMessage(tab.id, {
          cmd: 'toggle',
          enabled: cfg.enabled
        });
      } catch (e) {}
    });
  });
}

function renderEnabled(enabled) {
  var st = $('statusText');
  st.textContent = enabled ? '运行中' : '已停止';
  st.classList.toggle('off', !enabled);
}

['enabled', 'autoSwitch'].forEach(function (id) {
  $(id).addEventListener('change', saveConfig);
});
numberFields.forEach(function (id) {
  $(id).addEventListener('change', saveConfig);
});

// 聚合状态：取运行时间最长的 frame
function refreshState() {
  chrome.runtime.sendMessage({ cmd: 'getState' }, function (all) {
    if (!all) return;
    var frames = [];
    Object.keys(all).forEach(function (tabId) {
      frames = frames.concat(Object.values(all[tabId].frames));
    });
    if (!frames.length) return;

    var main = frames.reduce(function (a, b) {
      return (a.runningMs || 0) >= (b.runningMs || 0) ? a : b;
    });

    $('activeCount').textContent = main.activeEvents || 0;
    $('scrollCount').textContent = main.scrolls || 0;
    $('switchCount').textContent = main.switched || 0;
    $('pageProgress').textContent = (main.progress || 0) + '%';
    $('runTime').textContent = formatDuration(main.runningMs || 0);

    var target = main.targetMinutes || DEFAULTS.targetMinutes;
    $('targetMinutes').textContent = target;
    var percent = Math.min(
      100,
      Math.round(((main.runningMs || 0) / 1000 / 60 / target) * 100)
    );
    $('progressFill').style.width = percent + '%';
    $('progressPercent').textContent = percent + '%';
  });
}

refreshState();
setInterval(refreshState, 2000);
