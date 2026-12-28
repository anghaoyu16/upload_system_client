// 作业上传系统 小工具 - 发送系统通知
(function () {
  'use strict';
  var page = null;
  var picked = { path: '', name: '', dataUrl: '' };

  function $(id) { return document.getElementById(id); }
  function sfx(n) {
    try { if (window.playSoundFx) window.playSoundFx(n); } catch (e) {}
  }
  function setImgPreview(url, name) {
    var img = $('notify-img-preview');
    if (img) img.src = url || 'file_icon.ico';
    var nm = $('notify-img-name');
    if (nm) nm.textContent = name || '默认图标 file_icon';
  }

  window.openNotifyTool = function () {
    page = document.getElementById('page-widgets');
    if (!page) return;
    sfx('dialogIn');
    picked = { path: '', name: '', dataUrl: '' };
    page.innerHTML =
      '<div class="widget-view open notify-view">' +
        '<div class="widget-view-head"><span class="back" id="notify-back"><i class="fa-solid fa-arrow-left"></i></span>' +
          '<span class="title"><i class="fa-solid fa-bell"></i> 发送系统通知</span></div>' +
        '<div class="widget-view-body notify-body">' +
          '<div class="notify-card">' +
            '<div class="notify-row">' +
              '<label class="notify-label" for="notify-title">通知标题</label>' +
              '<input id="notify-title" class="notify-input" maxlength="60" value="作业上传系统" autocomplete="off" spellcheck="false">' +
            '</div>' +
            '<div class="notify-row">' +
              '<label class="notify-label" for="notify-content">通知内容 <span class="notify-sub">发送多条时，内容中的 {i} 会替换为序号</span></label>' +
              '<textarea id="notify-content" class="notify-textarea" rows="4" maxlength="800" placeholder="输入要显示的通知内容…"></textarea>' +
            '</div>' +
            '<div class="notify-grid">' +
              '<div class="notify-row">' +
                '<label class="notify-label" for="notify-count">发送数量</label>' +
                '<div class="notify-count">' +
                  '<button type="button" class="notify-step" id="notify-dec" title="减少">−</button>' +
                  '<input id="notify-count" class="notify-count-input" type="number" min="1" max="100" value="1">' +
                  '<button type="button" class="notify-step" id="notify-inc" title="增加">+</button>' +
                '</div>' +
              '</div>' +
              '<div class="notify-row">' +
                '<label class="notify-label">通知图片</label>' +
                '<div class="notify-img-line">' +
                  '<div class="notify-img-box"><img id="notify-img-preview" src="file_icon.ico" alt="通知图片"></div>' +
                  '<div class="notify-img-btns">' +
                    '<button type="button" class="notify-mini" id="notify-img-pick"><i class="fa-solid fa-image"></i> 选择图片</button>' +
                    '<button type="button" class="notify-mini" id="notify-img-reset">恢复默认</button>' +
                    '<span class="notify-img-name" id="notify-img-name">默认图标 file_icon</span>' +
                  '</div>' +
                '</div>' +
              '</div>' +
            '</div>' +
            '<div class="notify-actions">' +
              '<button type="button" class="notify-send-btn" id="notify-send"><i class="fa-solid fa-paper-plane"></i> 发送通知</button>' +
            '</div>' +
            '<div class="notify-msg" id="notify-msg"></div>' +
          '</div>' +
        '</div>' +
      '</div>';

    var countEl = $('notify-count'), msgEl = $('notify-msg'), sendBtn = $('notify-send');

    function clampCount() {
      var v = parseInt(countEl.value, 10);
      if (!isFinite(v) || v < 1) v = 1;
      if (v > 100) v = 100;
      countEl.value = String(v);
      return v;
    }
    function say(text, type) {
      msgEl.textContent = text || '';
      msgEl.className = 'notify-msg' + (type ? ' ' + type : '');
    }
    function setSending(on) {
      sendBtn.disabled = !!on;
      sendBtn.innerHTML = on
        ? '<i class="fa-solid fa-spinner fa-spin"></i> 发送中…'
        : '<i class="fa-solid fa-paper-plane"></i> 发送通知';
    }

    $('notify-dec').onclick = function () {
      sfx('click');
      countEl.value = String(Math.max(1, (parseInt(countEl.value, 10) || 1) - 1));
    };
    $('notify-inc').onclick = function () {
      sfx('click');
      countEl.value = String(Math.min(100, (parseInt(countEl.value, 10) || 0) + 1));
    };
    countEl.addEventListener('change', function () { clampCount(); });
    countEl.addEventListener('blur', function () { clampCount(); });

    $('notify-img-pick').onclick = function () {
      sfx('click');
      if (!window.electronAPI || !window.electronAPI.pickNotifyImage) { say('当前环境不支持选择图片', 'err'); return; }
      window.electronAPI.pickNotifyImage().then(function (res) {
        if (!res || res.canceled) return;
        if (!res.ok) { say(res.error || '选择图片失败', 'err'); return; }
        picked = { path: res.path || '', name: res.name || '自定义图片', dataUrl: res.dataUrl || '' };
        setImgPreview(picked.dataUrl || 'file_icon.ico', picked.name);
        say('');
      }).catch(function (e) {
        say((e && e.message) || '选择图片失败', 'err');
      });
    };
    $('notify-img-reset').onclick = function () {
      sfx('click');
      picked = { path: '', name: '', dataUrl: '' };
      setImgPreview('file_icon.ico', '');
      say('');
    };

    sendBtn.onclick = function () {
      if (sendBtn.disabled) return;
      sfx('click');
      var count = clampCount();
      var content = $('notify-content').value || '';
      var title = ($('notify-title').value || '').trim() || '作业上传系统';
      if (!content.trim()) {
        say('请填写通知内容', 'err');
        try { $('notify-content').focus(); } catch (e) {}
        return;
      }
      if (!window.electronAPI || !window.electronAPI.sendSystemNotify) { say('当前环境不支持发送系统通知', 'err'); return; }
      setSending(true);
      say(count > 1 ? ('正在发送 ' + count + ' 条通知…') : '正在发送通知…');
      window.electronAPI.sendSystemNotify({
        title: title,
        content: content,
        count: count,
        iconPath: picked.path || ''
      }).then(function (res) {
        setSending(false);
        if (res && res.ok) say('已发送 ' + (res.count || count) + ' 条系统通知', 'ok');
        else say((res && res.error) || '发送失败', 'err');
      }).catch(function (e) {
        setSending(false);
        say((e && e.message) || '发送失败', 'err');
      });
    };

    $('notify-back').addEventListener('click', function () {
      sfx('dialogOut');
      if (typeof window.__widgetsBuildGrid === 'function') window.__widgetsBuildGrid();
    });
  };
})();
