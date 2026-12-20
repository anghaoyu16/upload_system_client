// webview-preload.js — 在 webview 进程中运行，拦截 window.open / goTest / downloadFile
(function() {
    'use strict';
    if (window.__wvPreloaded) return;
    window.__wvPreloaded = 1;

    var ipcRenderer = null;
    try { ipcRenderer = require('electron').ipcRenderer; } catch(e) {}

    // 音乐播放器：尽早把媒体/媒体会话 hook 注入页面主世界（早于站点脚本注册 mediaSession 动作）
    try {
        var __wf = require('electron').webFrame;
        var __CHMUSIC_HOOK_SRC = "(function(){try{if(window.__chMusicHook)return 1;var H={reg:[],handlers:{},last:null};window.__chMusicHook=H;function add(el){try{if(!el||el.__chReg)return;if(typeof HTMLMediaElement==='undefined'||!(el instanceof HTMLMediaElement))return;el.__chReg=1;H.reg.push(el);}catch(e){}}H.add=add;try{var P=HTMLMediaElement.prototype,_play=P.play,_pause=P.pause;P.play=function(){try{add(this);H.last=this;}catch(e){}return _play.apply(this,arguments);};P.pause=function(){try{add(this);H.last=this;}catch(e){}return _pause.apply(this,arguments);};}catch(e){}try{var _ce=document.createElement;document.createElement=function(tag){var el=_ce.apply(this,arguments);try{if(typeof tag==='string'&&(tag.toLowerCase()==='audio'||tag.toLowerCase()==='video'))add(el);}catch(e){}return el;};}catch(e){}try{var _A=window.Audio;if(_A){var NA=function(src){var el=arguments.length?new _A(src):new _A();add(el);return el;};NA.prototype=_A.prototype;window.Audio=NA;}}catch(e){}try{var ms=navigator.mediaSession;if(ms&&ms.setActionHandler){var _sah=ms.setActionHandler.bind(ms);ms.setActionHandler=function(a,h){try{if(typeof h==='function')H.handlers[a]=h;else delete H.handlers[a];}catch(e){}try{return _sah(a,h);}catch(e){}};}}catch(e){}try{var evs=['play','playing','pause','ended'];for(var i=0;i<evs.length;i++){(function(ev){document.addEventListener(ev,function(e){var t=e.target;if(t&&(t.tagName==='AUDIO'||t.tagName==='VIDEO')){add(t);if(ev==='play'||ev==='playing')H.last=t;}},true);})(evs[i]);}}catch(e){}try{var d=document.querySelectorAll('audio,video');for(var j=0;j<d.length;j++)add(d[j]);}catch(e){}return 1;}catch(e){return 0;}})()";
        if (__wf && __wf.executeJavaScript) {
            try { var __hp = __wf.executeJavaScript(__CHMUSIC_HOOK_SRC); if (__hp && __hp.catch) __hp.catch(function () {}); } catch (e) {}
        }
    } catch (e) {}

    var BT = String.fromCharCode(96);
    function cleanUrl(u) {
        if (!u) return u;
        return u.replace(/%60/gi, '').split(BT).join('');
    }

    // 1. 永久 patch window.open（在任何页面脚本执行前生效）
    var _origOpen = window.open;
    window.open = function(url, target, features) {
        if (url && typeof url === 'string') {
            if (url.indexOf('http://') === 0 || url.indexOf('https://') === 0) {
                console.log('[WebViewNewTab]' + url);
                return null;
            }
            if (url.indexOf('blob:') === 0) {
                console.log('[WebViewDownload]' + url);
                return null;
            }
        }
        return _origOpen.apply(window, arguments);
    };

    // 2. 拦截 target="_blank" 链接点击
    document.addEventListener('click', function(e) {
        var a = e.target.closest('a');
        if (!a || !a.href) return;
        var u = a.href;
        if (u.indexOf('blob:') === 0) {
            e.preventDefault(); e.stopPropagation();
            console.log('[WebViewDownload]' + u);
            return;
        }
        if (a.target === '_blank') {
            u = cleanUrl(u.indexOf('http') === 0 ? u : a.getAttribute('href'));
            if (u && u.indexOf('http') === 0) {
                e.preventDefault(); e.stopPropagation();
                console.log('[WebViewNewTab]' + u);
            }
        }
    }, true);

    // 3. DOM 就绪后轮询 patch goTest 和 downloadFile
    function startPolling() {
        var count = 0;
        var id = setInterval(function() {
            count++;
            try {
                // patch downloadFile
                if (typeof downloadFile === 'function' && !downloadFile.__patched) {
                    downloadFile.__patched = true;
                    var _origDf = downloadFile;
                    downloadFile = function(a1, a2) {
                        try {
                            var fi = null, ae = '';
                            if (a1 && a1.getAttribute) {
                                var rid = a1.getAttribute('resid');
                                if (rid && typeof fileInfoMap !== 'undefined' && fileInfoMap.get) fi = fileInfoMap.get(rid);
                                ae = a1.getAttribute('auditRecordIdEnc') || '';
                            }
                            if (!fi && typeof a1 === 'string' && typeof fileInfoMap !== 'undefined') {
                                if (fileInfoMap.get) fi = fileInfoMap.get(a1);
                                if (!fi && fileInfoMap.forEach) {
                                    var di = a1.lastIndexOf('.');
                                    var nn = di > 0 ? a1.substring(0, di) : a1;
                                    fileInfoMap.forEach(function(v) {
                                        if (!fi && (v.name === a1 || v.encryptedId === a1 || v.name === nn || v.encryptedId === nn || (v.encryptedId && a1.indexOf(v.encryptedId) === 0))) fi = v;
                                    });
                                }
                            }
                            if (fi && fi.type !== 2) {
                                var p = location.port == 80 || location.port == '' ? '' : ':' + location.port;
                                var px = typeof visitPrefix !== 'undefined' ? visitPrefix : '';
                                var sh = typeof isSharePan !== 'undefined' ? isSharePan : false;
                                var u = location.protocol + '//' + location.hostname + p + '/' + px + (sh ? 'newpcsharepan/downloadFileV2' : 'download/downloadFileV2');
                                var ps = 'fleid=' + encodeURIComponent(fi.id) + '&puid=' + encodeURIComponent(fi.puid || '') + '&currentFolderId=' + encodeURIComponent(typeof currentFolderId !== 'undefined' ? currentFolderId : '') + '&p_auth_token=' + encodeURIComponent(typeof p_auth_token !== 'undefined' ? p_auth_token : '') + '&encryptedId=' + encodeURIComponent(fi.encryptedId || '') + '&auditRecordIdEnc=' + encodeURIComponent(ae);
                                console.log('[WebViewDownload]' + u + '?' + ps);
                                return;
                            }
                            return _origDf.apply(this, arguments);
                        } catch(e) { return _origDf.apply(this, arguments); }
                    };
                }

                // patch goTest（拦截超星考试链接）
                if (typeof goTest === 'function' && !goTest.__patched) {
                    goTest.__patched = true;
                    var _origGt = goTest;
                    goTest = function() {
                        var _s = window.open;
                        window.open = function(url) {
                            if (url && typeof url === 'string' && (url.indexOf('http://') === 0 || url.indexOf('https://') === 0))
                                console.log('[WebViewNewTab]' + url);
                            return null;
                        };
                        try { _origGt.apply(this, arguments); } catch(e) {}
                        window.open = _s;
                    };
                }

                // patch toExamNotesAction（goTest 内部调用的函数）
                if (typeof toExamNotesAction === 'function' && !toExamNotesAction.__patched) {
                    toExamNotesAction.__patched = true;
                    var _origTea = toExamNotesAction;
                    toExamNotesAction = function() {
                        var _s = window.open;
                        window.open = function(url) {
                            if (url && typeof url === 'string' && (url.indexOf('http://') === 0 || url.indexOf('https://') === 0))
                                console.log('[WebViewNewTab]' + url);
                            return null;
                        };
                        try { _origTea.apply(this, arguments); } catch(e) {}
                        window.open = _s;
                    };
                }
            } catch(e) {}

            if (count >= 60) clearInterval(id);
        }, 200);
    }

    window.__lastFocusedEl = null;
    document.addEventListener('focusin', function(e) {
        window.__lastFocusedEl = e.target;
    }, true);

    if (ipcRenderer) {
        ipcRenderer.on('restore-focus', function() {
            var el = window.__lastFocusedEl;
            if (el && typeof el.focus === 'function') {
                el.focus();
            }
        });
        ipcRenderer.on('insert-text', function(event, text) {
            var el = window.__lastFocusedEl;
            if (!el || !text) return;
            if (typeof el.focus === 'function') el.focus();
            if (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA') {
                var start = el.selectionStart;
                var end = el.selectionEnd;
                var val = el.value || '';
                el.value = val.substring(0, start) + text + val.substring(end);
                el.selectionStart = el.selectionEnd = start + text.length;
            } else if (el.isContentEditable) {
                document.execCommand('insertText', false, text);
            }
        });
        ipcRenderer.on('select-all', function() {
            document.execCommand('selectAll', false, null);
        });
    }

    document.addEventListener('mousedown', function() {
        console.log('[WebViewClick]');
    }, true);

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', startPolling);
    } else {
        startPolling();
    }

    // 4. 音乐播放器捕获：轮询页面 audio/video 元素，变化时上报元数据
    function startMusicProbe() {
        var lastJson = '';
        setInterval(function() {
            try {
                var m = [];
                var els = document.querySelectorAll('audio,video');
                for (var i = 0; i < els.length; i++) {
                    var el = els[i];
                    if (!el) continue;
                    if (el.ended || el.readyState < 1) continue;
                    if (el.paused && el.currentTime <= 0) continue;
                    var dur = el.duration || 0;
                    var cur = el.currentTime || 0;
                    var title = document.title || '';
                    var cover = '';
                    var poster = el.getAttribute ? el.getAttribute('poster') : null;
                    if (poster) cover = poster;
                    else {
                        var og = document.querySelector('meta[property="og:image"]');
                        if (og && og.content) cover = og.content;
                    }
                    if (!cover) {
                        var imgs = document.querySelectorAll('img');
                        for (var j = 0; j < imgs.length; j++) {
                            if (imgs[j] && imgs[j].naturalWidth > 80) { cover = imgs[j].src || ''; break; }
                        }
                    }
                    m.push({ title: title.slice(0, 80), dur: dur, cur: cur, paused: el.paused, cover: cover });
                }
                var json = JSON.stringify(m);
                if (json !== lastJson) { lastJson = json; console.log('[ChMusic]' + json); }
            } catch(e) {}
        }, 800);
    }
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', startMusicProbe);
    } else {
        startMusicProbe();
    }
})();