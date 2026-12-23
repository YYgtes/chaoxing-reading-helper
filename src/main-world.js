// 主世界运行：劫持“离开/失焦/隐藏”检测，让页面始终认为自己可见且处于聚焦状态
(function () {
  if (window.__mxReaderMain) return;
  window.__mxReaderMain = true;

  var blockedEvents = [
    'visibilitychange',
    'webkitvisibilitychange',
    'mozvisibilitychange',
    'msvisibilitychange',
    'blur',
    'pagehide',
    'freeze'
  ];

  // 捕获阶段最高优先级拦截，阻止页面自身的“离开”处理函数执行
  function block(target) {
    try {
      blockedEvents.forEach(function (type) {
        target.addEventListener(
          type,
          function (e) {
            e.stopImmediatePropagation();
            e.stopPropagation();
          },
          true
        );
      });
    } catch (err) {}
  }
  block(window);
  block(document);

  // 劫持 Page Visibility 相关属性，永远返回可见
  function defineVisible(obj, hiddenKey, stateKey) {
    try {
      Object.defineProperty(obj, hiddenKey, {
        configurable: true,
        get: function () {
          return false;
        }
      });
      Object.defineProperty(obj, stateKey, {
        configurable: true,
        get: function () {
          return 'visible';
        }
      });
    } catch (err) {}
  }
  defineVisible(document, 'hidden', 'visibilityState');
  defineVisible(document, 'webkitHidden', 'webkitVisibilityState');
  defineVisible(document, 'mozHidden', 'mozVisibilityState');
  defineVisible(document, 'msHidden', 'msVisibilityState');

  // hasFocus 永远为真
  try {
    document.hasFocus = function () {
      return true;
    };
  } catch (err) {}

  // 吞掉通过 onblur / onpagehide 属性赋值的处理函数
  try {
    Object.defineProperty(window, 'onblur', {
      configurable: true,
      set: function () {},
      get: function () {
        return null;
      }
    });
    Object.defineProperty(window, 'onpagehide', {
      configurable: true,
      set: function () {},
      get: function () {
        return null;
      }
    });
  } catch (err) {}

  // 页面主动调用 window.blur() 时忽略
  try {
    window.blur = function () {};
  } catch (err) {}

  // ---------- 自动切换下一个文档（仅顶层） ----------
  if (window.top === window) {
    var switching = false;

    function switchNextDocument() {
      if (switching) return;
      try {
        var listFrame = document.getElementById('frame_content-zl');
        if (!listFrame || !listFrame.contentDocument) return;
        var listDoc = listFrame.contentDocument;

        var pdfFrame = listDoc.querySelector(
          'iframe.insertdoc-online-pdf, iframe[src*="mooc2-resource-index"]'
        );
        var currentId = pdfFrame ? pdfFrame.getAttribute('dataid') : null;

        var rows = Array.prototype.slice.call(
          listDoc.querySelectorAll('ul.dataBody_td')
        );
        if (!rows.length) return;

        var idx = rows.findIndex(function (r) {
          return r.id === currentId;
        });
        var nextIdx;
        if (idx === -1) nextIdx = 0;
        else nextIdx = (idx + 1) % rows.length;

        var nextRow = rows[nextIdx];
        var link = nextRow.querySelector('a');
        if (!link) return;

        switching = true;
        link.click();
        setTimeout(function () {
          switching = false;
        }, 4000);
      } catch (err) {
        switching = false;
      }
    }

    window.addEventListener('message', function (event) {
      var d = event.data;
      if (d && d.__mxReader && d.cmd === 'switchNext') {
        switchNextDocument();
      }
    });
  }
})();
