(function () {
  var API = window.xxtChat;
  if (!API) return;
  var me = {};
  var conversations = [];
  var contacts = [];
  var currentNav = '';
  var activeKey = '';
  var messages = [];
  var sending = false;

  var $ = function (id) { return document.getElementById(id); };
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function photoUrl(puid) {
    if (!puid) return '';
    return 'https://photo.chaoxing.com/p/' + encodeURIComponent(String(puid)) + '_120?flag=1&psize=120_120c&ext=jpg';
  }
  function myUid() { return String(me.uid || me.tuid || ''); }
  function isSelf(m) { return String(m.from || '') === myUid() && myUid() !== ''; }
  function defaultAvatarHtml() {
    return '<span class="avatar-default"><i class="fa-solid fa-user"></i></span>';
  }
  function avatarHtml(url) {
    if (!url) return defaultAvatarHtml();
    return '<img class="avatar-img" src="' + esc(url) + '">';
  }
  function convAvatar(c) {
    if (!c) return '';
    var url = c.avatarUrl ? String(c.avatarUrl).split(',')[0] : '';
    if (url && url !== 'default') return url;
    if (c.puid) return photoUrl(c.puid);
    if (c.key && c.key !== myUid()) return photoUrl(c.key);
    return '';
  }
  function myAvatar() {
    if (me.pic) return me.pic;
    if (me.puid) return photoUrl(me.puid);
    return '';
  }
  function fmtTime(t) {
    t = Number(t) || 0;
    if (!t) return '';
    var d = new Date(t);
    var now = new Date();
    var hh = String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
    if (d.toDateString() === now.toDateString()) return hh;
    return (d.getMonth() + 1) + '/' + d.getDate() + ' ' + hh;
  }
  function fmtConvTime(t) {
    t = Number(t) || 0;
    if (!t) return '';
    var d = new Date(t), now = new Date();
    if (d.toDateString() === now.toDateString()) return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
    if (d.getFullYear() === now.getFullYear()) return (d.getMonth() + 1) + '/' + d.getDate();
    return d.getFullYear() + '/' + (d.getMonth() + 1) + '/' + d.getDate();
  }
  function setTip(text) { $('send-tip').textContent = text || ''; }
  document.addEventListener('error', function (e) {
    var t = e.target;
    if (t && t.tagName === 'IMG' && t.classList && t.classList.contains('avatar-img')) {
      var span = document.createElement('span');
      span.className = 'avatar-default';
      span.innerHTML = '<i class="fa-solid fa-user"></i>';
      if (t.parentNode) t.parentNode.replaceChild(span, t);
    }
  }, true);
  var EMOJI_MAP = {};
  var EMOJI_TOKENS = [];
  (function () {
    var list = Array.isArray(window.XXT_EMOJIS) ? window.XXT_EMOJIS : [];
    list.forEach(function (e) { if (e && e.msg && e.src && !EMOJI_MAP[e.msg]) EMOJI_MAP[e.msg] = e.src; });
    EMOJI_TOKENS = Object.keys(EMOJI_MAP).sort(function (a, b) { return b.length - a.length; });
  })();
  function renderEmojiText(text) {
    var html = esc(text);
    if (!EMOJI_TOKENS.length) return html;
    var re = new RegExp(EMOJI_TOKENS.map(function (t) { return t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }).join('|'), 'g');
    return html.replace(re, function (m) {
      return '<img class="msg-emoji" src="' + esc(EMOJI_MAP[m]) + '" alt="' + esc(m) + '" draggable="false">';
    });
  }
  function getInputText() {
    var el = $('input');
    if (!el) return '';
    var out = '';
    (function walk(node) {
      Array.prototype.forEach.call(node.childNodes, function (n) {
        if (n.nodeType === 3) out += n.nodeValue;
        else if (n.nodeType === 1) {
          if (n.tagName === 'IMG') out += n.getAttribute('data-msg') || n.getAttribute('alt') || '';
          else if (n.tagName === 'BR') out += '\n';
          else {
            if (n.tagName === 'DIV' && out && !/\n$/.test(out)) out += '\n';
            walk(n);
          }
        }
      });
    })(el);
    return out.replace(/\u00a0/g, ' ');
  }
  function clearInput() { var el = $('input'); if (el) el.innerHTML = ''; }
  function insertAtCaret(node) {
    var el = $('input');
    if (!el) return;
    el.focus();
    var sel = window.getSelection();
    if (!sel.rangeCount || !el.contains(sel.getRangeAt(0).startContainer)) {
      el.appendChild(node);
      var r = document.createRange(); r.selectNodeContents(el); r.collapse(false); sel.removeAllRanges(); sel.addRange(r);
      return;
    }
    var range = sel.getRangeAt(0);
    range.deleteContents();
    range.insertNode(node);
    range.setStartAfter(node);
    range.collapse(true);
    sel.removeAllRanges();
    sel.addRange(range);
  }
  function insertEmoji(entry) {
    if (!entry) return;
    if (entry.src) {
      var img = document.createElement('img');
      img.className = 'input-emoji';
      img.src = entry.src;
      img.alt = entry.msg || '';
      img.setAttribute('data-msg', entry.msg || '');
      img.draggable = false;
      insertAtCaret(img);
    } else if (entry.msg) {
      insertAtCaret(document.createTextNode(entry.msg));
    }
  }


  function renderMe() {}
  var SPECIALS = [
    { key: '__contacts__', name: '通讯录', icon: 'fa-solid fa-address-book', pinned: true },
    { key: '__inbox__', name: '收件箱', icon: 'fa-solid fa-inbox', pinned: true },
    { key: '__verify__', name: '验证消息', icon: 'fa-solid fa-user-check', pinned: false },
    { key: '__official__', name: '官方学习通', icon: 'fa-solid fa-circle-info', pinned: false }
  ];
  function specialOf(key) { for (var i = 0; i < SPECIALS.length; i++) if (SPECIALS[i].key === key) return SPECIALS[i]; return null; }
  function renderConvs() {
    var kw = ($('search').value || '').trim().toLowerCase();
    var html = '';
    SPECIALS.forEach(function (sp) {
      if (kw && sp.name.toLowerCase().indexOf(kw) < 0) return;
      html += '<div class="conv-item special' + (activeKey === sp.key ? ' active' : '') + '" data-special="' + sp.key + '">' +
        '<div class="special-avatar"><i class="' + sp.icon + '"></i></div>' +
        '<div class="conv-meta"><div class="conv-top"><span class="conv-name">' + esc(sp.name) + '</span>' + (sp.pinned ? '<span class="conv-time">置顶</span>' : '') + '</div>' +
        '<div class="conv-bottom"><span class="conv-last">点击查看</span></div></div></div>';
    });
    var list = conversations.filter(function (c) { return !kw || String(c.name || '').toLowerCase().indexOf(kw) >= 0; });
    list.forEach(function (c) {
      var unread = Number(c.unreadMessageNum) || 0;
      html += '<div class="conv-item' + (c.conversationKey === activeKey ? ' active' : '') + '" data-key="' + esc(c.conversationKey) + '">' +
        avatarHtml(convAvatar(c)) +
        '<div class="conv-meta"><div class="conv-top"><span class="conv-name">' + esc(c.name || c.conversationKey) + '</span><span class="conv-time">' + esc(fmtConvTime(c.latestSendTime)) + '</span></div>' +
        '<div class="conv-bottom"><span class="conv-last">' + esc(c.latestMessage || '') + '</span>' + (unread > 0 ? '<span class="unread">' + (unread > 99 ? '99+' : unread) + '</span>' : '') + '</div></div></div>';
    });
    if (!html) { $('conv-list').innerHTML = '<div class="empty-tip">' + (kw ? '没有匹配的会话' : '暂无会话') + '</div>'; return; }
    $('conv-list').innerHTML = html;
    Array.prototype.forEach.call($('conv-list').querySelectorAll('.conv-item[data-key]'), function (el) {
      el.onclick = function () { openConv(el.getAttribute('data-key')); };
    });
    Array.prototype.forEach.call($('conv-list').querySelectorAll('.conv-item[data-special]'), function (el) {
      el.onclick = function () { openSpecial(el.getAttribute('data-special')); };
    });
  }
  function currentConv() {
    for (var i = 0; i < conversations.length; i++) if (conversations[i].conversationKey === activeKey) return conversations[i];
    return null;
  }
  function renderHeader() {
    var c = currentConv();
    if (!c) return;
    $('peer-avatar').innerHTML = avatarHtml(convAvatar(c));
    $('peer-name').textContent = c.name || c.conversationKey;
    $('peer-sub').textContent = c.conversationType === 'groupChat' ? '群聊' : '单聊';
  }
  function renderMessages() {
    var box = $('messages');
    if (!messages.length) {
      box.innerHTML = '<div class="empty-tip">暂无消息记录</div>';
      return;
    }
    var html = '';
    messages.forEach(function (m) {
      if (m.ext && m.ext.windowShake) {
        var self = isSelf(m);
        html += '<div class="msg-tip">' + (self ? '你抖了抖对方' : '对方抖了抖你') + '</div>';
        return;
      }
      var selfRow = isSelf(m);
      var c = currentConv();
      var av = selfRow ? myAvatar() : (c ? convAvatar(c) : '');
      var text = m.msg != null ? m.msg : '';
      if (m.type === 'img' && !text) text = '[图片]';
      html += '<div class="msg-row' + (selfRow ? ' self' : '') + '">' +
        '<span class="msg-avatar">' + avatarHtml(av) + '</span>' +
        '<div class="msg-body"><div class="msg-bubble">' + renderEmojiText(text) + '</div><div class="msg-time">' + esc(fmtTime(m.time)) + '</div></div></div>';
    });
    box.innerHTML = html;
    box.scrollTop = box.scrollHeight;
  }
  function scrollBottom() {
    var box = $('messages');
    box.scrollTop = box.scrollHeight;
  }
  function openConv(key) {
    if (!key) return;
    activeKey = key;
    messages = [];
    renderConvs();
    renderHeader();
    $('chat-empty').style.display = 'none';
    $('panel-view').style.display = 'none';
    $('chat-main').style.display = '';
    Array.prototype.forEach.call(document.querySelectorAll('.nav-item'), function (el) { el.classList.remove('active'); });
    $('messages').innerHTML = '<div class="empty-tip">加载中...</div>';
    try { API.active(key); API.markRead(key); } catch (e) {}
    var c = currentConv();
    if (c) c.unreadMessageNum = 0;
    API.history(key).then(function (rows) {
      if (activeKey !== key) return;
      messages = Array.isArray(rows) ? rows : [];
      renderMessages();
    }).catch(function () {
      if (activeKey === key) { messages = []; renderMessages(); }
    });
  }
  function refreshList() {
    return API.sync().then(function (r) {
      if (!r) return;
      conversations = r.conversations || conversations;
      contacts = r.contacts || contacts;
      renderConvs();
      if (activeKey && specialOf(activeKey)) openSpecial(activeKey);
      if (activeKey) renderHeader();
      setTip('');
    }).catch(function () { setTip('刷新失败'); });
  }
  function appendMessage(m) {
    if (!m || !m.id) return;
    for (var i = 0; i < messages.length; i++) if (String(messages[i].id) === String(m.id)) return;
    messages.push(m);
    renderMessages();
  }
  function sendText() {
    if (sending) return;
    var text = getInputText().trim();
    if (!text) return;
    if (!activeKey) { setTip('请先选择会话'); return; }
    sending = true;
    $('btn-send').disabled = true;
    setTip('');
    API.send({ key: activeKey, text: text }).then(function (r) {
      if (!r || !r.ok) { setTip((r && r.error) || '发送失败'); return; }
      clearInput();
      appendMessage(r.message);
      var idx = -1;
      for (var i = 0; i < conversations.length; i++) if (conversations[i].conversationKey === activeKey) { idx = i; break; }
      if (idx >= 0 && r.conversation) conversations[idx] = Object.assign(conversations[idx], r.conversation);
      conversations.sort(function (a, b) { return (Number(b.latestSendTime) || 0) - (Number(a.latestSendTime) || 0); });
      renderConvs();
    }).catch(function () { setTip('发送失败'); }).then(function () {
      sending = false;
      $('btn-send').disabled = false;
    });
  }
  function doShake() {
    if (!activeKey) return;
    setTip('');
    API.shake(activeKey).then(function (r) {
      if (!r || !r.ok) { setTip((r && r.error) || '发送失败'); return; }
      appendMessage(r.message);
    }).catch(function () { setTip('发送失败'); });
  }
  function doCall() {
    var c = currentConv();
    if (!c) return;
    var puid = c.puid || c.targetId || c.conversationKey;
    if (!puid) { setTip('无法获取对方账号'); return; }
    API.call(puid).then(function (ok) {
      if (ok === false) setTip('发起通话失败');
    }).catch(function () { setTip('发起通话失败'); });
  }
  function openSpecial(key) {
    var sp = specialOf(key);
    if (!sp) return;
    activeKey = key;
    renderConvs();
    $('chat-empty').style.display = 'none';
    $('chat-main').style.display = 'none';
    $('panel-view').style.display = '';
    $('panel-title').textContent = sp.name;
    var body = $('panel-body');
    body.innerHTML = '<div class="panel-empty"><i class="fa-solid fa-spinner fa-spin"></i>正在获取...</div>';
    var type = key === '__contacts__' ? 'contacts' : (key === '__inbox__' ? 'inbox' : (key === '__verify__' ? 'verify' : 'official'));
    API.special(type).then(function (r) {
      if (activeKey !== key) return;
      var items = (r && (type === 'contacts' ? (r.contacts || []) : (r.items || []))) || [];
      var units = (r && r.units) || [];
      var groups = (r && r.groups) || [];
      if (!items.length && !units.length && !groups.length) {
        var emptyText = type === 'contacts' ? '暂无消息联系人' : (type === 'inbox' ? '暂无收件箱消息' : (type === 'verify' ? '暂无验证消息' : '暂无官方消息'));
        var emptyIcon = type === 'contacts' ? 'fa-address-book' : (type === 'inbox' ? 'fa-inbox' : (type === 'verify' ? 'fa-user-check' : 'fa-circle-info'));
        body.innerHTML = '<div class="panel-empty"><i class="fa-solid ' + emptyIcon + '"></i>' + (r && r.error ? esc(r.error) : emptyText) + '</div>';
        return;
      }
      if (type === 'contacts') {
        function letterOf(c) {
          var p = String(c.fullpinyin || c.simplepinyin || '').trim();
          if (p && /^[a-zA-Z]/.test(p)) return p.charAt(0).toUpperCase();
          var n = String(c.name || '').trim();
          if (/^[a-zA-Z]/.test(n)) return n.charAt(0).toUpperCase();
          return '#';
        }
        function contactRow(c) {
          var uid = c.uid || c.tuid || '';
          var name = c.name || c.nick || uid;
          return '<div class="contact-item" data-uid="' + esc(uid) + '" data-puid="' + esc(c.puid || '') + '" data-name="' + esc(name) + '">' +
            avatarHtml(c.puid ? photoUrl(c.puid) : '') +
            '<div><div class="c-name">' + esc(name) + '</div><div class="c-sub">' + esc(c.dept ? c.dept : ('学习通号：' + uid)) + '</div></div></div>';
        }
        var html = '';
        html += '<div class="contact-block"><div class="cb-title"><i class="fa-solid fa-building"></i>单位通讯录</div>';
        if (units.length) html += units.map(function (u) { return '<div class="unit-row"><i class="fa-solid fa-building-columns"></i><span>' + esc(u.name || ('单位 ' + u.fid)) + '</span></div>'; }).join('');
        else html += '<div class="cb-empty">暂无单位通讯录</div>';
        html += '</div>';
        var groupConvs = conversations.filter(function (c) { return c.conversationType === 'groupChat'; });
        html += '<div class="contact-block"><div class="cb-title"><i class="fa-solid fa-comments"></i>群聊</div>';
        if (groupConvs.length) html += groupConvs.map(function (g) { return '<div class="contact-item group-open" data-key="' + esc(g.conversationKey) + '"><div class="special-avatar"><i class="fa-solid fa-comments"></i></div><div><div class="c-name">' + esc(g.name || g.conversationKey) + '</div><div class="c-sub">群聊</div></div></div>'; }).join('');
        else html += '<div class="cb-empty">暂无群聊</div>';
        html += '</div>';
        html += '<div class="contact-block"><div class="cb-title"><i class="fa-solid fa-users"></i>我加入的群聊</div>';
        if (groups.length) html += groups.map(function (g) { return '<div class="unit-row"><i class="fa-solid fa-comments"></i><span>' + esc(g.name || g.id) + '</span></div>'; }).join('');
        else html += '<div class="cb-empty">暂无加入的群聊</div>';
        html += '</div>';
        html += '<div class="contact-block"><div class="cb-title"><i class="fa-solid fa-address-book"></i>联系人</div>';
        if (items.length) {
          var buckets = {};
          items.forEach(function (c) { var L = letterOf(c); if (!buckets[L]) buckets[L] = []; buckets[L].push(c); });
          var letters = Object.keys(buckets).sort(function (a, b) { if (a === '#') return 1; if (b === '#') return -1; return a < b ? -1 : (a > b ? 1 : 0); });
          letters.forEach(function (L) {
            html += '<div class="letter-group"><div class="letter-head">' + esc(L) + '</div>';
            buckets[L].sort(function (a, b) { return String(a.fullpinyin || a.name || '').localeCompare(String(b.fullpinyin || b.name || '')); });
            html += buckets[L].map(contactRow).join('');
            html += '</div>';
          });
        } else html += '<div class="cb-empty">暂无联系人</div>';
        html += '</div>';
        body.innerHTML = html;
        Array.prototype.forEach.call(body.querySelectorAll('.contact-item[data-uid]'), function (el) {
          el.onclick = function () {
            var key2 = el.getAttribute('data-uid');
            var name = el.getAttribute('data-name');
            var puid = el.getAttribute('data-puid');
            if (!key2) return;
            API.openConv({ key: key2, name: name, puid: puid }).then(function (conv) {
              var idx = -1;
              for (var i = 0; i < conversations.length; i++) if (conversations[i].conversationKey === key2) { idx = i; break; }
              if (idx >= 0) conversations[idx] = Object.assign(conversations[idx], conv || {});
              else conversations.push(Object.assign({ conversationKey: key2, name: name, puid: puid, conversationType: 'singleChat', latestMessage: '', latestSendTime: Date.now(), unreadMessageNum: 0 }, conv || {}));
              conversations.sort(function (a, b) { return (Number(b.latestSendTime) || 0) - (Number(a.latestSendTime) || 0); });
              renderConvs();
              openConv(key2);
            }).catch(function () {});
          };
        });
        Array.prototype.forEach.call(body.querySelectorAll('.group-open'), function (el) {
          el.onclick = function () { openConv(el.getAttribute('data-key')); };
        });
      } else {
        body.innerHTML = items.map(function (m) {
          return '<div class="msg-card"><div class="mc-title">' + esc(m.title || m.from || '消息') + '</div>' +
            (m.content ? '<div class="mc-content">' + esc(m.content) + '</div>' : '') +
            (m.time ? '<div class="mc-time">' + esc(fmtTime(m.time)) + '</div>' : '') + '</div>';
        }).join('');
      }
    }).catch(function () {
      if (activeKey === key) body.innerHTML = '<div class="panel-empty"><i class="fa-solid fa-triangle-exclamation"></i>获取失败</div>';
    });
  }
  var EMOJIS = ['😀','😄','😂','😊','😉','😍','😘','😎','🤔','😐','😭','😡','😴','👍','👌','👏','🙏','💪','🎉','❤️','💔','🔥','🌹','☕','🍎','🍔','🎵','✅','❌','🙈','🤝','🤣','😅','😇','🥰','😜','🤗','😬','😤','😱','🥳','🌟','🌈','⚡','💡','📌','📎','🕒','🎁','🍀'];
  function initEmoji() {
    var panel = $('emoji-panel');
    var list = Array.isArray(window.XXT_EMOJIS) ? window.XXT_EMOJIS : [];
    if (list.length) {
      panel.innerHTML = list.map(function (e, idx) {
        return '<button type="button" title="' + esc(e.znName || e.msg || '') + '" data-idx="' + idx + '"><img src="' + esc(e.src || '') + '" alt="' + esc(e.msg || '') + '" draggable="false"></button>';
      }).join('');
      Array.prototype.forEach.call(panel.querySelectorAll('button'), function (b) {
        b.onclick = function () {
          var idx = Number(b.getAttribute('data-idx')) || 0;
          insertEmoji(list[idx]);
          panel.classList.remove('open');
        };
      });
    } else {
      panel.innerHTML = EMOJIS.map(function (e) { return '<button type="button" data-msg="' + esc(e) + '"><span>' + e + '</span></button>'; }).join('');
      Array.prototype.forEach.call(panel.querySelectorAll('button'), function (b) {
        b.onclick = function () {
          insertAtCaret(document.createTextNode(b.getAttribute('data-msg') || ''));
          panel.classList.remove('open');
        };
      });
    }
  }
  function initInputResizer() {
    var res = $('input-resizer'), input = $('input');
    if (!res || !input) return;
    var saved = 0;
    try { saved = Number(localStorage.getItem('xxtChatInputHeight')) || 0; } catch (e) {}
    if (saved >= 48 && saved <= 320) input.style.height = saved + 'px';
    var startY = 0, startH = 0, dragging = false;
    function move(e) {
      if (!dragging) return;
      var y = e.touches ? e.touches[0].clientY : e.clientY;
      var h = Math.max(48, Math.min(320, startH + (startY - y)));
      input.style.height = h + 'px';
      try { localStorage.setItem('xxtChatInputHeight', String(h)); } catch (err) {}
      e.preventDefault();
    }
    function up() { dragging = false; res.classList.remove('dragging'); document.removeEventListener('mousemove', move); document.removeEventListener('mouseup', up); document.removeEventListener('touchmove', move); document.removeEventListener('touchend', up); }
    function down(e) {
      dragging = true;
      res.classList.add('dragging');
      startY = e.touches ? e.touches[0].clientY : e.clientY;
      startH = input.getBoundingClientRect().height;
      document.addEventListener('mousemove', move);
      document.addEventListener('mouseup', up);
      document.addEventListener('touchmove', move, { passive: false });
      document.addEventListener('touchend', up);
      e.preventDefault();
    }
    res.addEventListener('mousedown', down);
    res.addEventListener('touchstart', down, { passive: false });
  }
  function bind() {
    $('btn-sync').onclick = function () { setTip('刷新中...'); refreshList().then(function () { setTip(''); }); };
    $('search').oninput = renderConvs;
    $('btn-send').onclick = sendText;
    $('btn-shake').onclick = doShake;
    $('btn-call').onclick = doCall;
    $('btn-emoji').onclick = function () { $('emoji-panel').classList.toggle('open'); };
    $('input').addEventListener('keydown', function (e) {
      if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendText(); }
      else if (e.key === 'Enter' && e.shiftKey) { e.preventDefault(); insertAtCaret(document.createElement('br')); }
    });
    $('input').addEventListener('paste', function (e) {
      e.preventDefault();
      var t = (e.clipboardData || window.clipboardData).getData('text/plain');
      if (t) document.execCommand('insertText', false, t);
    });
    document.addEventListener('click', function (e) {
      if (!e.target.closest || !e.target.closest('.composer')) $('emoji-panel').classList.remove('open');
    });
    if (API.onEvent) {
      API.onEvent(function (ev) {
        if (!ev) return;
        if (ev.type === 'message' && ev.message) {
          var key = ev.conversationKey || ev.message.conversationKey;
          var idx = -1;
          for (var i = 0; i < conversations.length; i++) if (conversations[i].conversationKey === key) { idx = i; break; }
          if (ev.conversation) {
            if (idx >= 0) conversations[idx] = Object.assign(conversations[idx], ev.conversation);
            else conversations.push(ev.conversation);
          } else if (idx < 0) {
            conversations.push({ conversationKey: key, name: key, latestMessage: ev.message.msg || '', latestSendTime: ev.message.time || Date.now(), unreadMessageNum: 1 });
          }
          conversations.sort(function (a, b) { return (Number(b.latestSendTime) || 0) - (Number(a.latestSendTime) || 0); });
          if (key === activeKey) {
            appendMessage(ev.message);
            try { API.markRead(key); } catch (e) {}
            if (ev.windowShake) { try { API.shakeLocal(); } catch (e) {} }
          } else if (ev.windowShake) {
            try { API.shakeLocal(); } catch (e) {}
          }
          renderConvs();
        }
      });
    }
  }
  function boot() {
    bind();
    initInputResizer();
    initEmoji();
    setTip('正在连接...');
    API.register().then(function () {
      return API.load();
    }).then(function (r) {
      r = r || {};
      me = r.me || {};
      conversations = r.conversations || [];
      contacts = r.contacts || [];
      renderMe();
      renderConvs();
      setTip('');
    }).catch(function () {
      setTip('加载失败');
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
