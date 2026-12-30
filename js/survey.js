// 收集表（问卷 / 信息收集）客户端逻辑：首页提示条、填写/帮填/编辑对话框、开发者管理工具
(function () {
  'use strict';

  var POLL_MS = 5000;
  var SURVEY_NAME_LABEL = '请填写你的真实姓名（确认你的名字，防止误填）';

  var tasks = [];        // 来自 /api/survey/pending：当前用户的有效任务
  var inRoster = true;   // 当前用户是否在班级名单中（不在时只显示横幅+帮他人填写）
  var dismissed = {};    // 本次会话手动关掉的任务，不再自动弹
  var activeDlg = null;  // { ov, kind, taskId, mode }
  var polling = false;
  var started = false;
  var adminTasks = [];

  function cx() { return window.__cx || {}; }
  function byId(id) { return document.getElementById(id); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function fmtDate(ms) {
    if (!ms) return '';
    var d = new Date(Number(ms));
    if (isNaN(d.getTime())) return '';
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  }
  function fmtDateTime(ms) {
    if (!ms) return '';
    var d = new Date(Number(ms));
    if (isNaN(d.getTime())) return '';
    return fmtDate(ms) + ' ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes());
  }
  function toast(title, msg, type) {
    try { if (window.showToast) window.showToast(title, msg || '', type || 'info', 4000, false); } catch (e) {}
  }
  function fx(k) { try { if (window.playSoundFx) window.playSoundFx(k); } catch (e) {} }
  function meName() {
    var u = cx().userInfo || {};
    return String(u.real_name || u.username || '').trim();
  }
  function isDev() {
    var u = cx().userInfo || {};
    return !!u.is_developer;
  }
  function findTask(id) {
    for (var i = 0; i < tasks.length; i++) if (tasks[i].id === id) return tasks[i];
    return null;
  }
  function api(path, opts) {
    opts = opts || {};
    opts.noRetry = true;
    opts.silent = true;
    return cx().apiFetch(path, opts);
  }

  /* ==================== 对话框基础 ==================== */
  function makeOverlay() {
    var ov = document.createElement('div');
    ov.className = 'modal-overlay survey-modal';
    var dlg = document.createElement('div');
    dlg.className = 'modal-content survey-dialog';
    ov.appendChild(dlg);
    document.body.appendChild(ov);
    void ov.offsetWidth;
    ov.classList.add('show');
    return { ov: ov, dlg: dlg };
  }
  function closeOverlayNode(ov) {
    if (!ov || !ov.parentNode) return;
    ov.classList.remove('show');
    setTimeout(function () { if (ov.parentNode) ov.parentNode.removeChild(ov); }, 200);
  }
  function dialogClose() {
    if (!activeDlg) return null;
    var d = activeDlg;
    activeDlg = null;
    closeOverlayNode(d.ov);
    return d;
  }
  function surveyConfirm(title, msg, okText, cancelText) {
    return new Promise(function (resolve) {
      var res = makeOverlay();
      res.dlg.classList.add('survey-confirm-dialog');
      res.dlg.innerHTML =
        '<div class="survey-dlg-head"><h3>' + esc(title) + '</h3></div>' +
        '<div class="survey-confirm-msg">' + esc(msg) + '</div>' +
        '<div class="modal-actions">' +
          '<button type="button" class="btn btn-outline" data-r="0">' + esc(cancelText || '取消') + '</button>' +
          '<button type="button" class="btn btn-primary" data-r="1">' + esc(okText || '确定') + '</button>' +
        '</div>';
      var done = false;
      function finish(v) {
        if (done) return;
        done = true;
        closeOverlayNode(res.ov);
        resolve(v);
      }
      res.dlg.querySelector('[data-r="0"]').onclick = function () { finish(false); };
      res.dlg.querySelector('[data-r="1"]').onclick = function () { finish(true); };
      res.ov.addEventListener('click', function (e) { if (e.target === res.ov) finish(false); });
    });
  }

  /* ==================== 首页提示条 ==================== */
  function renderBanner() {
    var b = byId('survey-banner');
    if (!b) return;
    if (!tasks.length) {
      b.style.display = 'none';
      b.innerHTML = '';
      return;
    }
    var unfilled = tasks.filter(function (t) { return !t.filled; });
    var txt = '当前正在收集' + esc(tasks[0].name) + (tasks.length > 1 ? ('等' + tasks.length + '个任务') : '');
    if (!inRoster) {
      b.innerHTML =
        '<div class="survey-banner-text"><i class="fa-solid fa-bullhorn"></i><span>' + txt + '</span></div>' +
        '<div class="survey-banner-actions">' +
          '<span class="survey-banner-note">班级名单没有你的信息，你只能帮他人填写</span>' +
          '<button type="button" class="survey-banner-btn" data-act="help">帮助他人填写</button>' +
        '</div>';
      b.style.display = '';
      b.querySelector('[data-act="help"]').onclick = function () { openHelpChooser(); };
      return;
    }
    var btn2 = unfilled.length ? '去填写' : '编辑我填写的内容';
    b.innerHTML =
      '<div class="survey-banner-text"><i class="fa-solid fa-bullhorn"></i><span>' + txt + '</span></div>' +
      '<div class="survey-banner-actions">' +
        '<button type="button" class="survey-banner-btn" data-act="help">帮助他人填写</button>' +
        '<button type="button" class="survey-banner-btn" data-act="fill">' + btn2 + '</button>' +
      '</div>';
    b.style.display = '';
    b.querySelector('[data-act="help"]').onclick = function () { openHelpChooser(); };
    b.querySelector('[data-act="fill"]').onclick = function () {
      openSelfChooser();
    };
  }

  function openSelfChooser() {
    if (!tasks.length) return;
    if (tasks.length === 1) {
      var only = tasks[0];
      openFillDialog(only, only.filled ? 'edit' : 'fill');
      return;
    }
    dialogClose();
    var res = makeOverlay();
    activeDlg = { ov: res.ov, kind: 'selfPick' };
    res.dlg.innerHTML =
      '<div class="survey-dlg-head"><h3>请选择收集表</h3><button type="button" class="survey-x"><i class="fa-solid fa-xmark"></i></button></div>' +
      '<div class="survey-dlg-sub">当前有 ' + tasks.length + ' 个收集表，请选择要填写或修改的那一个</div>' +
      '<div class="survey-pick-list">' +
        tasks.map(function (t) {
          return '<button type="button" class="survey-pick-item" data-tid="' + esc(t.id) + '">' +
            '<span class="survey-pick-main"><span class="survey-pick-title">' + esc(t.name) + '</span>' +
            '<span class="survey-pick-state' + (t.filled ? ' done' : '') + '">' + (t.filled ? '已填写 · 可编辑' : '未填写') + '</span></span>' +
            '<i class="fa-solid fa-chevron-right"></i></button>';
        }).join('') +
      '</div>';
    res.dlg.querySelector('.survey-x').onclick = function () { dialogClose(); };
    var items = res.dlg.querySelectorAll('.survey-pick-item');
    for (var i = 0; i < items.length; i++) (function (btn) {
      btn.onclick = function () {
        var t = findTask(btn.getAttribute('data-tid'));
        if (t) openFillDialog(t, t.filled ? 'edit' : 'fill');
      };
    })(items[i]);
  }

  /* ==================== 填写 / 编辑 / 帮填 ==================== */
  function fieldRowHtml(q, val) {
    return '<div class="survey-field">' +
      '<label class="survey-field-label">' + (q.required ? '<span class="survey-req">*</span>' : '') + esc(q.label) + '</label>' +
      '<input type="text" class="survey-inp" data-qid="' + esc(q.id) + '" maxlength="200" autocomplete="off" placeholder="请输入" value="' + esc(val || '') + '">' +
      '</div>';
  }
  function formFieldsHtml(task, prefill) {
    var qs = task.questions || [];
    var html = '';
    for (var i = 0; i < qs.length; i++) html += fieldRowHtml(qs[i], (prefill && prefill[qs[i].id]) || '');
    return html;
  }
  function collectAnswers(dlg) {
    var ans = {};
    var inps = dlg.querySelectorAll('.survey-inp[data-qid]');
    for (var i = 0; i < inps.length; i++) ans[inps[i].getAttribute('data-qid')] = String(inps[i].value || '').trim();
    return ans;
  }

  function openFillDialog(task, mode, helpTarget) {
    dialogClose();
    var isEdit = mode === 'edit';
    var isHelp = mode === 'help';
    var prefill = {};
    if (isHelp) prefill.name = helpTarget;
    else if (isEdit && task.answers) prefill = task.answers;
    else prefill.name = meName();
    var res = makeOverlay();
    activeDlg = { ov: res.ov, kind: 'fill', taskId: task.id, mode: mode };
    var title = isHelp ? '帮助他人填写' : (isEdit ? '编辑我填写的内容' : task.name);
    var sub = isHelp
      ? ('正在帮助「' + esc(helpTarget) + '」填写 · 截止 ' + esc(fmtDateTime(task.endAt)))
      : ('请填写以下信息 · 截止 ' + esc(fmtDateTime(task.endAt)));
    var helpNote = (isEdit && task.helpBy)
      ? '<div class="survey-help-note">该收集表上一次为<span class="survey-help-name">' + esc(task.helpBy) + '</span>帮你填写的</div>'
      : '';
    res.dlg.innerHTML =
      '<div class="survey-dlg-head"><h3>' + esc(title) + '</h3><button type="button" class="survey-x" title="关闭"><i class="fa-solid fa-xmark"></i></button></div>' +
      '<div class="survey-dlg-sub">' + sub + '</div>' +
      helpNote +
      '<div class="survey-form">' + formFieldsHtml(task, prefill) + '</div>' +
      '<div class="modal-actions">' +
        '<button type="button" class="btn btn-outline" data-act="close">取消</button>' +
        '<button type="button" class="btn btn-primary" data-act="submit">提交</button>' +
      '</div>';
    function dismiss() {
      dismissed[task.id] = 1;
      if (activeDlg && activeDlg.ov === res.ov) dialogClose();
      else closeOverlayNode(res.ov);
    }
    res.dlg.querySelector('.survey-x').onclick = dismiss;
    res.dlg.querySelector('[data-act="close"]').onclick = dismiss;
    res.ov.addEventListener('click', function (e) { if (e.target === res.ov) dismiss(); });
    var submitBtn = res.dlg.querySelector('[data-act="submit"]');
    var currentAnswers = null;
    submitBtn.onclick = function () {
      try { currentAnswers = collectAnswers(res.dlg); } catch (e0) { toast('提交失败', '读取表单失败', 'error'); return; }
      if (isHelp) {
        surveyConfirm('帮助他人填写', '帮助他人填写\n提交了就不能再次更改他人信息\n是否继续?', '继续', '取消').then(function (ok) {
          if (ok) doSubmit();
        });
      } else doSubmit();
    };
    function doSubmit() {
      submitBtn.disabled = true;
      try {
        var payload = { taskId: task.id, mode: isHelp ? 'help' : 'self', answers: currentAnswers || {} };
        if (isHelp) payload.targetName = helpTarget;
        api('/api/survey/submit', {
          method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload)
        }).then(function () {
          submitBtn.disabled = false;
          dismissed[task.id] = 1;
          if (activeDlg && activeDlg.ov === res.ov) dialogClose(); else closeOverlayNode(res.ov);
          toast('提交成功', isHelp ? ('已帮助 ' + helpTarget + ' 填写') : '收集表已提交', 'success');
          pollNow();
        }).catch(function (err) {
          submitBtn.disabled = false;
          toast('提交失败', (err && err.message) || '提交失败', 'error');
        });
      } catch (e) {
        submitBtn.disabled = false;
        toast('提交失败', (e && e.message) || '提交失败', 'error');
      }
    }
  }

  function openHelpChooser() {
    if (!tasks.length) { toast('提示', '当前没有正在收集的收集表', 'info'); return; }
    if (tasks.length === 1) { openHelpStep1(tasks[0]); return; }
    dialogClose();
    var res = makeOverlay();
    activeDlg = { ov: res.ov, kind: 'helpPick' };
    res.dlg.innerHTML =
      '<div class="survey-dlg-head"><h3>帮助他人填写</h3><button type="button" class="survey-x"><i class="fa-solid fa-xmark"></i></button></div>' +
      '<div class="survey-dlg-sub">请选择要帮助填写的收集表</div>' +
      '<div class="survey-pick-list">' +
        tasks.map(function (t) {
          return '<button type="button" class="survey-pick-item" data-tid="' + esc(t.id) + '"><span>' + esc(t.name) + '</span><i class="fa-solid fa-chevron-right"></i></button>';
        }).join('') +
      '</div>';
    res.dlg.querySelector('.survey-x').onclick = function () { dialogClose(); };
    var items = res.dlg.querySelectorAll('.survey-pick-item');
    for (var i = 0; i < items.length; i++) (function (btn) {
      btn.onclick = function () {
        var t = findTask(btn.getAttribute('data-tid'));
        if (t) openHelpStep1(t);
      };
    })(items[i]);
  }

  function openHelpStep1(task) {
    dialogClose();
    var res = makeOverlay();
    activeDlg = { ov: res.ov, kind: 'help1', taskId: task.id };
    res.dlg.innerHTML =
      '<div class="survey-dlg-head"><h3>帮助他人填写</h3><button type="button" class="survey-x"><i class="fa-solid fa-xmark"></i></button></div>' +
      '<div class="survey-dlg-sub">' + esc(task.name) + ' · 截止 ' + esc(fmtDateTime(task.endAt)) + '</div>' +
      '<div class="survey-form">' +
        '<div class="survey-field"><label class="survey-field-label"><span class="survey-req">*</span>帮谁填写？（输入对方真实姓名）</label>' +
        '<input type="text" class="survey-inp" id="survey-help-name" maxlength="30" autocomplete="off" placeholder="对方真实姓名"></div>' +
      '</div>' +
      '<div class="modal-actions">' +
        '<button type="button" class="btn btn-outline" data-act="close">取消</button>' +
        '<button type="button" class="btn btn-primary" data-act="next">下一步</button>' +
      '</div>';
    res.dlg.querySelector('.survey-x').onclick = function () { dialogClose(); };
    res.dlg.querySelector('[data-act="close"]').onclick = function () { dialogClose(); };
    var inp = res.dlg.querySelector('#survey-help-name');
    setTimeout(function () { try { inp.focus(); } catch (e) {} }, 60);
    function go() {
      var name = String(inp.value || '').trim();
      if (!name) { toast('提示', '请输入对方真实姓名', 'warning'); return; }
      api('/api/survey/check_name?taskId=' + encodeURIComponent(task.id) + '&name=' + encodeURIComponent(name)).then(function () {
        openFillDialog(task, 'help', name);
      }).catch(function (err) {
        toast('无法帮填', (err && err.message) || '校验失败', 'warning');
      });
    }
    res.dlg.querySelector('[data-act="next"]').onclick = go;
    inp.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); go(); } });
  }

  /* ==================== 轮询与状态同步 ==================== */
  function syncAdminEntry() {
    var dev = isDev();
    var ids = ['w-entry-survey', 'w-entry-userlist', 'w-entry-devices'];
    for (var i = 0; i < ids.length; i++) {
      var e = byId(ids[i]);
      if (e) e.style.display = dev ? '' : 'none';
    }
  }

  function onTasks(list) {
    tasks = list || [];
    renderBanner();
    syncAdminEntry();
    if (activeDlg && activeDlg.taskId) {
      var cur = findTask(activeDlg.taskId);
      if (!cur) {
        dialogClose();
        toast('收集表已结束', '该收集表已结束或已被删除', 'info');
      } else if (activeDlg.kind === 'fill' && activeDlg.mode === 'fill' && cur.filled) {
        dialogClose();
      }
    }
  }

  function pollNow() {
    if (!started) return;
    if (polling) return;
    if (!cx().apiFetch) return;
    if (!localStorage.getItem('token')) {
      if (tasks.length) onTasks([]);
      return;
    }
    polling = true;
    api('/api/survey/pending').then(function (r) {
      polling = false;
      inRoster = !(r && r.inRoster === false);
      onTasks((r && r.tasks) || []);
    }).catch(function () { polling = false; });
  }

  /* ==================== 日期选择（复用倒计日卡片的日历样式类） ==================== */
  function pickDate(cur, done) {
    var mask = document.createElement('div');
    mask.className = 'ch-cd-cal-mask';
    var panel = document.createElement('div');
    panel.className = 'ch-cd-cal-panel';
    panel.style.width = '260px';
    document.body.appendChild(mask);
    document.body.appendChild(panel);
    var today = new Date();
    var m0 = cur ? String(cur).match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/) : null;
    var sv = m0 ? { y: +m0[1], m: +m0[2] - 1, d: +m0[3] } : { y: today.getFullYear(), m: today.getMonth(), d: today.getDate() };
    var WEEKS = ['一', '二', '三', '四', '五', '六', '日'];
    function closePanel() {
      if (mask.parentNode) mask.parentNode.removeChild(mask);
      if (panel.parentNode) panel.parentNode.removeChild(panel);
    }
    function render() {
      var y = sv.y, m = sv.m;
      var days = new Date(y, m + 1, 0).getDate();
      var ws = (new Date(y, m, 1).getDay() + 6) % 7;
      var pd = new Date(y, m, 0).getDate();
      var cells = '';
      for (var i = 0; i < ws; i++) cells += '<span class="ch-cal-day other" data-d="' + (pd - ws + 1 + i) + '" data-o="-1">' + (pd - ws + 1 + i) + '</span>';
      for (var d2 = 1; d2 <= days; d2++) {
        var isT = y === today.getFullYear() && m === today.getMonth() && d2 === today.getDate();
        cells += '<span class="ch-cal-day' + (isT ? ' today' : '') + (sv.y === y && sv.m === m && sv.d === d2 ? ' selected' : '') + '" data-d="' + d2 + '">' + d2 + '</span>';
      }
      for (var nd = 1, tc = ws + days; tc % 7 !== 0; nd++, tc++) cells += '<span class="ch-cal-day other" data-d="' + nd + '" data-o="1">' + nd + '</span>';
      panel.innerHTML =
        '<div class="ch-cal-head"><button type="button" class="ch-cal-nav" data-dir="-1"><i class="fa-solid fa-chevron-left"></i></button><span class="ch-cal-title">' + y + '年' + (m + 1) + '月</span><button type="button" class="ch-cal-nav" data-dir="1"><i class="fa-solid fa-chevron-right"></i></button></div>' +
        '<div class="ch-cal-week">' + WEEKS.map(function (w) { return '<span>' + w + '</span>'; }).join('') + '</div>' +
        '<div class="ch-cal-days">' + cells + '</div>' +
        '<div class="ch-cd-cal-foot"><button type="button" class="ch-cd-cal-ok btn btn-primary btn-sm">确定</button><button type="button" class="ch-cd-cal-cancel btn btn-outline btn-sm">取消</button></div>';
      var navs = panel.querySelectorAll('.ch-cal-nav');
      for (var k = 0; k < navs.length; k++) (function (btn) {
        btn.onclick = function () {
          sv.m += parseInt(btn.getAttribute('data-dir'), 10) || 0;
          if (sv.m < 0) { sv.m = 11; sv.y--; } else if (sv.m > 11) { sv.m = 0; sv.y++; }
          render();
        };
      })(navs[k]);
      var dcs = panel.querySelectorAll('.ch-cal-day[data-d]');
      for (var j = 0; j < dcs.length; j++) (function (dayEl) {
        dayEl.onclick = function () {
          var o = parseInt(dayEl.getAttribute('data-o') || '0', 10) || 0;
          var dd = parseInt(dayEl.getAttribute('data-d'), 10) || 1;
          if (o) {
            sv.m += o;
            if (sv.m < 0) { sv.m = 11; sv.y--; } else if (sv.m > 11) { sv.m = 0; sv.y++; }
          }
          sv.d = dd;
          var out = sv.y + '-' + pad2(sv.m + 1) + '-' + pad2(sv.d);
          closePanel();
          if (typeof done === 'function') done(out);
        };
      })(dcs[j]);
      var ok = panel.querySelector('.ch-cd-cal-ok');
      var ca = panel.querySelector('.ch-cd-cal-cancel');
      if (ca) ca.onclick = closePanel;
      if (ok) ok.onclick = function () {
        var out = sv.y + '-' + pad2(sv.m + 1) + '-' + pad2(sv.d);
        closePanel();
        if (typeof done === 'function') done(out);
      };
    }
    mask.onclick = closePanel;
    render();
  }

  /* ==================== 开发者管理工具（小工具页） ==================== */
  function backToWidgets() {
    if (window.__widgetsBuildGrid) window.__widgetsBuildGrid();
    else { var p = byId('page-widgets'); if (p) p.innerHTML = ''; }
    syncAdminEntry();
  }

  window.openSurveyAdmin = function () {
    if (!isDev()) { toast('无权限', '仅开发者可使用收集表管理', 'warning'); return; }
    fx('dialogIn');
    var page = byId('page-widgets');
    if (!page) return;
    page.innerHTML =
      '<div class="widget-view open">' +
        '<div class="widget-view-head"><span class="back" id="survey-admin-back"><i class="fa-solid fa-arrow-left"></i></span>' +
        '<span class="title"><i class="fa-solid fa-clipboard-list"></i> 收集表管理</span></div>' +
        '<div class="widget-view-body survey-admin-body" id="survey-admin-body"><div class="survey-loading">加载中...</div></div>' +
      '</div>';
    byId('survey-admin-back').onclick = function () { fx('dialogOut'); backToWidgets(); };
    loadAdminList();
  };

  function loadAdminList() {
    var box = byId('survey-admin-body');
    if (!box) return;
    api('/api/survey/admin/list').then(function (r) {
      adminTasks = (r && r.tasks) || [];
      renderAdminList(box);
    }).catch(function (e) {
      box.innerHTML = '<div class="survey-empty">加载失败：' + esc((e && e.message) || '') + '</div>';
    });
  }

  function renderAdminList(box) {
    var act = [], ended = [];
    for (var i = 0; i < adminTasks.length; i++) (adminTasks[i].active ? act : ended).push(adminTasks[i]);
    function card(t) {
      var ops = '<button type="button" class="btn btn-outline btn-sm" data-op="download">下载</button>' +
        '<button type="button" class="btn btn-outline btn-sm" data-op="view">查看</button>';
      if (t.active) {
        ops += '<button type="button" class="btn btn-outline btn-sm" data-op="edit">编辑</button>' +
          '<button type="button" class="btn btn-outline btn-sm survey-danger" data-op="end">结束该收集表</button>';
      }
      return '<div class="survey-admin-card" data-id="' + esc(t.id) + '">' +
        '<div class="survey-admin-info">' +
          '<div class="survey-admin-name">' + esc(t.name) + '</div>' +
          '<div class="survey-admin-meta">创建时间 ' + esc(fmtDate(t.createdAt)) + '</div>' +
          '<div class="survey-admin-meta">' + t.filledCount + '/' + t.total + ' 人已填写' + (t.active ? (' · 截止 ' + esc(fmtDateTime(t.endAt))) : '') + '</div>' +
        '</div>' +
        '<div class="survey-admin-ops">' + ops + '</div>' +
      '</div>';
    }
    var html = '<div class="survey-admin-sec-title">当前正在收集的收集表</div>';
    html += act.length ? act.map(card).join('') : '<div class="survey-empty">暂无正在收集的收集表</div>';
    html += '<div class="survey-admin-newrow"><button type="button" class="btn btn-primary" id="survey-new-btn"><i class="fa-solid fa-plus"></i> 新建收集表</button></div>';
    if (ended.length) html += '<div class="survey-admin-sec-title" style="margin-top:20px;">已结束的收集表</div>' + ended.map(card).join('');
    box.innerHTML = html;
    box.querySelector('#survey-new-btn').onclick = function () { openSurveyEditor(null); };
    box.onclick = function (e) {
      var btn = e.target.closest ? e.target.closest('[data-op]') : null;
      if (!btn) return;
      var c = btn.closest('.survey-admin-card');
      if (!c) return;
      var id = c.getAttribute('data-id');
      var t = null;
      for (var i = 0; i < adminTasks.length; i++) if (adminTasks[i].id === id) { t = adminTasks[i]; break; }
      if (!t) return;
      var op = btn.getAttribute('data-op');
      if (op === 'download') adminDownload(t);
      else if (op === 'view') openSurveyView(t);
      else if (op === 'edit') openSurveyEditor(t);
      else if (op === 'end') adminEndTask(t);
    };
  }

  function adminDownload(task) {
    var base = String((cx().apiBase || localStorage.getItem('activeBackend') || '')).replace(/\/+$/, '');
    var tk = localStorage.getItem('token') || '';
    var url = base + '/api/survey/admin/download?taskId=' + encodeURIComponent(task.id);
    var fname = task.name + '.xlsx';
    if (window.electronAPI && window.electronAPI.downloadFile) {
      window.electronAPI.downloadFile(url, fname, tk).then(function (res) {
        if (res && res.canceled) return;
        if (res && res.error) throw new Error(res.error);
        toast('下载成功', fname, 'success');
      }).catch(function (e) { toast('下载失败', (e && e.message) || '下载失败', 'error'); });
    } else {
      var a = document.createElement('a');
      a.href = url + '&token=' + encodeURIComponent(tk);
      a.download = fname;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
    }
  }

  function adminEndTask(task) {
    surveyConfirm('结束该收集表', '结束后学生端将不再显示该收集表，且无法继续填写。\n确定结束「' + task.name + '」吗？', '结束', '取消').then(function (ok) {
      if (!ok) return;
      api('/api/survey/admin/end', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: task.id })
      }).then(function () {
        toast('已结束', task.name, 'success');
        loadAdminList();
        pollNow();
      }).catch(function (e) {
        toast('操作失败', (e && e.message) || '', 'error');
      });
    });
  }

  function openSurveyView(task) {
    fx('dialogIn');
    var page = byId('page-widgets');
    if (!page) return;
    page.innerHTML =
      '<div class="widget-view open">' +
        '<div class="widget-view-head"><span class="back" id="survey-view-back"><i class="fa-solid fa-arrow-left"></i></span>' +
        '<span class="title"><i class="fa-solid fa-table-list"></i> 查看：' + esc(task.name) + '</span></div>' +
        '<div class="widget-view-body survey-view-body" id="survey-view-body"><div class="survey-loading">加载中...</div></div>' +
      '</div>';
    byId('survey-view-back').onclick = function () { fx('dialogOut'); window.openSurveyAdmin(); };
    api('/api/survey/admin/view?taskId=' + encodeURIComponent(task.id)).then(function (r) {
      renderSurveyTable(byId('survey-view-body'), r);
    }).catch(function (e) {
      var box = byId('survey-view-body');
      if (box) box.innerHTML = '<div class="survey-empty">加载失败：' + esc((e && e.message) || '') + '</div>';
    });
  }

  function renderSurveyTable(box, r) {
    if (!box) return;
    var qs = r.questions || [];
    var rows = r.rows || [];
    var t = r.task || {};
    var html = '<div class="survey-view-summary">' +
      '<span>已填写 <b>' + r.filledCount + '/' + r.total + '</b> 人</span>' +
      '<span>创建时间 ' + esc(fmtDate(t.createdAt)) + '</span>' +
      '<span>结束时间 ' + esc(fmtDateTime(t.endAt)) + '</span>' +
      (t.ended ? '<span class="survey-view-ended">已结束</span>' : '') +
      '</div>';
    html += '<div class="survey-table-wrap"><table class="survey-table"><thead><tr><th>序号</th>';
    for (var i = 0; i < qs.length; i++) html += '<th>' + esc(qs[i].label) + '</th>';
    html += '<th>填写状态</th><th>提交时间</th></tr></thead><tbody>';
    for (var k = 0; k < rows.length; k++) {
      var row = rows[k];
      html += '<tr' + (row.filled ? '' : ' class="survey-row-unfilled"') + '><td>' + row.index + '</td>';
      for (var j = 0; j < qs.length; j++) {
        var val = (row.answers && row.answers[qs[j].id]) || '';
        html += '<td>' + esc(val) + '</td>';
      }
      html += '<td>' + (row.filled ? '<span class="survey-st filled">已填写</span>' : '<span class="survey-st">未填写</span>') + '</td>' +
        '<td>' + esc(row.updatedAtText || '') + '</td></tr>';
    }
    html += '</tbody></table></div>';
    box.innerHTML = html;
  }

  function openSurveyEditor(task) {
    fx('dialogIn');
    var isEdit = !!task;
    var orig = task || { name: '', questions: [], endAt: 0 };
    var qs = [];
    (orig.questions || []).forEach(function (q) {
      if (q && q.id !== 'name' && !q.fixed) qs.push({ id: q.id || '', label: q.label || '', required: !!q.required });
    });
    var endDate = orig.endAt ? fmtDate(orig.endAt) : '';
    var endTime = orig.endAt ? fmtDateTime(orig.endAt).slice(11, 16) : '23:59';
    dialogClose();
    var res = makeOverlay();
    activeDlg = { ov: res.ov, kind: 'editor' };
    var d = res.dlg;
    d.classList.add('survey-editor-dialog');
    function qRowsHtml() {
      var h = '<div class="survey-q-row survey-q-fixed">' +
        '<span class="survey-q-fixed-label"><span class="survey-req">*</span>' + esc(SURVEY_NAME_LABEL) + '</span>' +
        '<span class="survey-q-badge">必填</span></div>';
      for (var i = 0; i < qs.length; i++) {
        h += '<div class="survey-q-row" data-idx="' + i + '">' +
          '<input type="text" class="survey-inp survey-q-inp" maxlength="100" autocomplete="off" placeholder="请输入问题，例如：你的家庭住址" value="' + esc(qs[i].label) + '">' +
          '<button type="button" class="survey-req-toggle' + (qs[i].required ? ' active' : '') + '" data-act="req">' + (qs[i].required ? '必填' : '选填') + '</button>' +
          '<button type="button" class="survey-q-remove" title="移除该项"><i class="fa-solid fa-xmark"></i></button>' +
        '</div>';
      }
      return h;
    }
    d.innerHTML =
      '<div class="survey-dlg-head"><h3>' + (isEdit ? '编辑收集表' : '新建收集表项目') + '</h3><button type="button" class="survey-x"><i class="fa-solid fa-xmark"></i></button></div>' +
      '<div class="survey-form survey-editor-form">' +
        '<div class="survey-field"><label class="survey-field-label">收集表名称</label>' +
          '<input type="text" class="survey-inp" id="sv-edit-name" maxlength="60" autocomplete="off" placeholder="请输入收集表名称" value="' + esc(orig.name) + '"></div>' +
        '<div class="survey-field"><label class="survey-field-label">收集表结束时间</label>' +
          '<div class="survey-end-row">' +
            '<button type="button" class="btn btn-outline btn-sm survey-end-date-btn" id="sv-edit-date">' + (endDate ? esc(endDate) : '选择日期') + '</button>' +
            '<input type="time" class="survey-inp survey-end-time" id="sv-edit-time" value="' + esc(endTime) + '">' +
          '</div>' +
        '</div>' +
        '<div class="survey-section-label">问题列表</div>' +
        '<div id="sv-edit-qs">' + qRowsHtml() + '</div>' +
        '<div><button type="button" class="btn btn-outline btn-sm" id="sv-edit-addq"><i class="fa-solid fa-plus"></i> 添加问题</button></div>' +
      '</div>' +
      '<div class="modal-actions">' +
        '<button type="button" class="btn btn-outline" data-act="close">取消</button>' +
        '<button type="button" class="btn btn-primary" data-act="ok">' + (isEdit ? '保存' : '创建') + '</button>' +
      '</div>';
    function bindQEvents() {
      var box = d.querySelector('#sv-edit-qs');
      var rows = box.querySelectorAll('.survey-q-row[data-idx]');
      for (var i = 0; i < rows.length; i++) (function (row) {
        var idx = parseInt(row.getAttribute('data-idx'), 10);
        var inp = row.querySelector('.survey-q-inp');
        var reqBtn = row.querySelector('[data-act="req"]');
        var rmBtn = row.querySelector('.survey-q-remove');
        inp.addEventListener('input', function () { qs[idx].label = inp.value; });
        reqBtn.addEventListener('click', function () {
          qs[idx].required = !qs[idx].required;
          reqBtn.classList.toggle('active', qs[idx].required);
          reqBtn.textContent = qs[idx].required ? '必填' : '选填';
        });
        rmBtn.addEventListener('click', function () {
          qs.splice(idx, 1);
          box.innerHTML = qRowsHtml();
          bindQEvents();
        });
      })(rows[i]);
    }
    bindQEvents();
    d.querySelector('#sv-edit-addq').onclick = function () {
      qs.push({ id: '', label: '', required: false });
      var box = d.querySelector('#sv-edit-qs');
      box.innerHTML = qRowsHtml();
      bindQEvents();
      var inps = box.querySelectorAll('.survey-q-inp');
      if (inps.length) { try { inps[inps.length - 1].focus(); } catch (e) {} }
    };
    d.querySelector('#sv-edit-date').onclick = function () {
      pickDate(endDate, function (val) {
        endDate = val;
        d.querySelector('#sv-edit-date').textContent = val;
      });
    };
    d.querySelector('.survey-x').onclick = function () { dialogClose(); };
    d.querySelector('[data-act="close"]').onclick = function () { dialogClose(); };
    var okBtn = d.querySelector('[data-act="ok"]');
    okBtn.onclick = function () {
      var name = String(d.querySelector('#sv-edit-name').value || '').trim();
      if (!name) { toast('提示', '请填写收集表名称', 'warning'); return; }
      var tm = d.querySelector('#sv-edit-time').value || '23:59';
      if (!endDate) { toast('提示', '请选择收集表结束时间', 'warning'); return; }
      var dt = new Date(endDate.replace(/-/g, '/') + ' ' + tm);
      var endAt = dt.getTime();
      if (isNaN(endAt)) { toast('提示', '结束时间格式不正确', 'warning'); return; }
      if (endAt <= Date.now()) { toast('提示', '结束时间必须晚于当前时间', 'warning'); return; }
      var cleanQs = [];
      for (var i = 0; i < qs.length; i++) {
        var lb = String(qs[i].label || '').trim();
        if (!lb) continue;
        cleanQs.push({ id: qs[i].id || '', label: lb, required: !!qs[i].required });
      }
      var payload = { name: name, endAt: endAt, questions: cleanQs };
      var path = '/api/survey/admin/create';
      if (isEdit) { payload.id = task.id; path = '/api/survey/admin/edit'; }
      okBtn.disabled = true;
      api(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) }).then(function () {
        okBtn.disabled = false;
        dialogClose();
        toast(isEdit ? '已保存' : '已创建', name, 'success');
        var box = byId('survey-admin-body');
        if (box) loadAdminList();
        pollNow();
      }).catch(function (e) {
        okBtn.disabled = false;
        toast(isEdit ? '保存失败' : '创建失败', (e && e.message) || '', 'error');
      });
    };
  }

  /* ==================== 用户列表（开发者管理，模仿 50 端口用户列表页） ==================== */
  var ulUsers = [];

  function apiBaseUrl() {
    return String((cx().apiBase || localStorage.getItem('activeBackend') || '')).replace(/\/+$/, '');
  }
  function avatarUrlOf(u) {
    var au = (u && u.avatar_url) || '';
    if (!au) return '';
    if (/^https?:\/\//i.test(au) || au.indexOf('data:') === 0) return au;
    return apiBaseUrl() + (au.charAt(0) === '/' ? '' : '/') + au;
  }

  window.openDevicesStatus = function () {
    if (!isDev()) { toast('无权限', '仅开发者可查看其他设备状态', 'warning'); return; }
    fx('dialogIn');
    var page = byId('page-widgets');
    if (!page) return;
    page.innerHTML =
      '<div class="widget-view open">' +
        '<div class="widget-view-head"><span class="back" id="devices-back"><i class="fa-solid fa-arrow-left"></i></span>' +
        '<span class="title"><i class="fa-solid fa-network-wired"></i> 查看其他设备状态</span></div>' +
        '<div class="widget-view-body user-list-body" id="devices-body"><div class="survey-loading">加载中...</div></div>' +
      '</div>';
    byId('devices-back').onclick = function () { fx('dialogOut'); backToWidgets(); };
    loadDevicesStatus();
  };

  var DEVICES_CACHE_KEY = 'devicesStatusCache_v1';
  function loadCachedDevices() {
    try {
      var raw = localStorage.getItem(DEVICES_CACHE_KEY);
      if (!raw) return null;
      var obj = JSON.parse(raw);
      return (obj && Array.isArray(obj.list)) ? obj.list : null;
    } catch (e) { return null; }
  }
  function saveCachedDevices(list) {
    try { localStorage.setItem(DEVICES_CACHE_KEY, JSON.stringify({ t: Date.now(), list: list || [] })); } catch (e) {}
  }
  function loadDevicesStatus() {
    var box = byId('devices-body');
    if (!box) return;
    var cached = loadCachedDevices();
    if (cached && cached.length) renderDevicesStatus(box, cached);
    else box.innerHTML = '<div class="survey-loading">加载中...</div>';
    api('/api/devices/status').then(function (res) {
      var list = (res && res.list) || [];
      renderDevicesStatus(box, list);
      saveCachedDevices(list);
    }).catch(function (e) {
      if (cached && cached.length) return;
      box.innerHTML = '<div class="survey-empty">加载失败：' + esc((e && e.message) || '') + '</div>';
    });
  }

  function renderDevicesStatus(box, list) {
    if (!list.length) { box.innerHTML = '<div class="survey-empty">暂无用户</div>'; return; }
    function cell(v) {
      v = String(v == null ? '' : v).trim();
      return v ? esc(v) : '<span class="dev-none">无法获取</span>';
    }
    var html = '<div class="user-list-count">共 ' + list.length + ' 个用户</div>' +
      '<div class="user-list-wrap"><table class="user-list-table"><thead><tr>' +
      '<th>真实姓名</th><th>昵称</th><th>APP版本</th><th>计算机名称</th></tr></thead><tbody>';
    for (var i = 0; i < list.length; i++) {
      var d = list[i] || {};
      html += '<tr>' +
        '<td>' + cell(d.real_name) + '</td>' +
        '<td>' + cell(d.nickname) + '</td>' +
        '<td>' + cell(d.app_version) + '</td>' +
        '<td>' + cell(d.computer_name) + '</td>' +
      '</tr>';
    }
    html += '</tbody></table></div>';
    box.innerHTML = html;
  }

  window.openUserList = function () {
    if (!isDev()) { toast('无权限', '仅开发者可使用用户列表', 'warning'); return; }
    fx('dialogIn');
    var page = byId('page-widgets');
    if (!page) return;
    page.innerHTML =
      '<div class="widget-view open">' +
        '<div class="widget-view-head"><span class="back" id="userlist-back"><i class="fa-solid fa-arrow-left"></i></span>' +
        '<span class="title"><i class="fa-solid fa-users"></i> 用户列表</span></div>' +
        '<div class="widget-view-body user-list-body" id="userlist-body"><div class="survey-loading">加载中...</div></div>' +
      '</div>';
    byId('userlist-back').onclick = function () { fx('dialogOut'); backToWidgets(); };
    loadUserList();
  };

  function loadUserList() {
    var box = byId('userlist-body');
    if (!box) return;
    api('/api/admin/users').then(function (list) {
      ulUsers = Array.isArray(list) ? list : ((list && list.users) || []);
      renderUserList(box);
    }).catch(function (e) {
      box.innerHTML = '<div class="survey-empty">加载失败：' + esc((e && e.message) || '') + '</div>';
    });
  }

  function renderUserList(box) {
    if (!ulUsers.length) { box.innerHTML = '<div class="survey-empty">暂无用户</div>'; return; }
    var html = '<div class="user-list-count">共 ' + ulUsers.length + ' 个用户</div>' +
      '<div class="user-list-wrap"><table class="user-list-table"><thead><tr><th></th><th>用户</th><th>操作</th></tr></thead><tbody>';
    for (var i = 0; i < ulUsers.length; i++) {
      var u = ulUsers[i];
      var initial = esc(String(u.real_name || u.nickname || '?').charAt(0).toUpperCase());
      var src = esc(avatarUrlOf(u));
      var av = src
        ? '<img src="' + src + '" class="user-avatar-img" alt="" onerror="this.style.display=\'none\';this.nextElementSibling.style.display=\'flex\';"><div class="user-avatar" style="display:none;">' + initial + '</div>'
        : '<div class="user-avatar">' + initial + '</div>';
      html += '<tr data-id="' + esc(u.id) + '">' +
        '<td class="user-avatar-cell">' + av + '</td>' +
        '<td><div class="user-info"><span class="user-name">' + esc(u.real_name || '') + '</span>' +
          '<span class="user-nick">' + esc(u.nickname || '—') + '</span></div></td>' +
        '<td><div class="user-actions">' +
          '<button type="button" class="btn btn-outline btn-sm" data-uop="edit">编辑</button>' +
          '<button type="button" class="btn btn-outline btn-sm survey-danger" data-uop="del">删除</button>' +
          '<button type="button" class="dev-toggle ' + (u.is_developer ? 'on' : 'off') + '" data-uop="dev"><i class="fa-solid fa-code"></i> 开发者</button>' +
        '</div></td>' +
      '</tr>';
    }
    html += '</tbody></table></div>';
    box.innerHTML = html;
    box.onclick = function (e) {
      var btn = e.target.closest ? e.target.closest('[data-uop]') : null;
      if (!btn) return;
      var tr = btn.closest('tr');
      if (!tr) return;
      var uid = tr.getAttribute('data-id');
      var u = null;
      for (var k = 0; k < ulUsers.length; k++) {
        if (String(ulUsers[k].id) === String(uid)) { u = ulUsers[k]; break; }
      }
      if (!u) return;
      var op = btn.getAttribute('data-uop');
      if (op === 'edit') openUserEditDialog(u);
      else if (op === 'del') deleteUser(u);
      else if (op === 'dev') toggleUserDev(u, btn);
    };
  }

  function toggleUserDev(u, btn) {
    var next = !u.is_developer;
    api('/api/admin/users/' + encodeURIComponent(u.id) + '/developer', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ is_developer: next })
    }).then(function () {
      u.is_developer = next;
      btn.className = 'dev-toggle ' + (next ? 'on' : 'off');
      btn.innerHTML = '<i class="fa-solid fa-code"></i> 开发者';
      toast('已更新', (u.real_name || '') + (next ? ' 已设为开发者' : ' 已取消开发者'), 'success');
      syncAdminEntry();
    }).catch(function (e) {
      toast('操作失败', (e && e.message) || '', 'error');
    });
  }

  function deleteUser(u) {
    surveyConfirm('删除用户', '确定删除用户「' + (u.real_name || '') + '」吗？\n此操作不可恢复。', '删除', '取消').then(function (ok) {
      if (!ok) return;
      api('/api/admin/delete_user', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ user_id: u.id })
      }).then(function () {
        toast('删除成功', u.real_name || '', 'success');
        loadUserList();
      }).catch(function (e) {
        toast('删除失败', (e && e.message) || '', 'error');
      });
    });
  }

  function openUserEditDialog(u) {
    dialogClose();
    var res = makeOverlay();
    activeDlg = { ov: res.ov, kind: 'useredit' };
    res.dlg.innerHTML =
      '<div class="survey-dlg-head"><h3>编辑用户</h3><button type="button" class="survey-x"><i class="fa-solid fa-xmark"></i></button></div>' +
      '<div class="survey-dlg-sub">' + esc(u.real_name || '') + '</div>' +
      '<div class="survey-form">' +
        '<div class="survey-field"><label class="survey-field-label">真实姓名</label>' +
          '<input type="text" class="survey-inp" id="ul-edit-realname" maxlength="40" autocomplete="off" value="' + esc(u.real_name || '') + '"></div>' +
        '<div class="survey-field"><label class="survey-field-label">昵称</label>' +
          '<input type="text" class="survey-inp" id="ul-edit-nick" maxlength="40" autocomplete="off" placeholder="可选" value="' + esc(u.nickname || '') + '"></div>' +
        '<div class="survey-field"><label class="survey-field-label">新密码</label>' +
          '<input type="password" class="survey-inp" id="ul-edit-pwd" maxlength="60" autocomplete="off" placeholder="不修改请留空"></div>' +
        '<div class="survey-field"><label class="survey-field-label">确认新密码</label>' +
          '<input type="password" class="survey-inp" id="ul-edit-pwd2" maxlength="60" autocomplete="off" placeholder="再次输入新密码"></div>' +
      '</div>' +
      '<div class="modal-actions">' +
        '<button type="button" class="btn btn-outline" data-act="close">取消</button>' +
        '<button type="button" class="btn btn-primary" data-act="ok">保存</button>' +
      '</div>';
    res.dlg.querySelector('.survey-x').onclick = function () { dialogClose(); };
    res.dlg.querySelector('[data-act="close"]').onclick = function () { dialogClose(); };
    var okBtn = res.dlg.querySelector('[data-act="ok"]');
    okBtn.onclick = function () {
      var rn = String(res.dlg.querySelector('#ul-edit-realname').value || '').trim();
      var nk = String(res.dlg.querySelector('#ul-edit-nick').value || '').trim();
      var pw = String(res.dlg.querySelector('#ul-edit-pwd').value || '');
      var pw2 = String(res.dlg.querySelector('#ul-edit-pwd2').value || '');
      if (!rn) { toast('提示', '请填写真实姓名', 'warning'); return; }
      if (pw && pw !== pw2) { toast('提示', '两次输入的密码不一致', 'warning'); return; }
      if (pw && pw.length < 6) { toast('提示', '密码长度至少 6 位', 'warning'); return; }
      var payload = { user_id: u.id, real_name: rn, nickname: nk };
      if (pw) payload.password = pw;
      okBtn.disabled = true;
      api('/api/admin/update_user', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload)
      }).then(function () {
        okBtn.disabled = false;
        dialogClose();
        toast('修改成功', rn, 'success');
        loadUserList();
      }).catch(function (e) {
        okBtn.disabled = false;
        toast('修改失败', (e && e.message) || '', 'error');
      });
    };
  }

  /* ==================== 启动 ==================== */
  function init() {
    if (started) return;
    started = true;
    pollNow();
    setInterval(pollNow, POLL_MS);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
