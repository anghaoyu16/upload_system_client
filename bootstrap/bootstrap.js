// 作业上传系统初始化引导程序
(function () {
  'use strict';

  const L = localStorage;
  const API = window.electronAPI || {};

  const DEFAULT_STARTUP_TAB = 'home'; // 本地版本默认加载选项卡

  // ---------- 样式 ----------
  if (!document.getElementById('fg-style')) {
    var s = document.createElement('style');
    s.id = 'fg-style';
    s.textContent = `
  #titlebar{z-index:2147483050 !important;}
  .fg-root{position:fixed;inset:0;z-index:2147483040;display:flex;align-items:center;justify-content:flex-end;padding:20px;font-family:inherit;transition:opacity .5s ease,transform .5s ease;}
  .fg-left{position:absolute;left:0;top:0;bottom:0;width:50%;display:flex;flex-direction:column;align-items:flex-start;justify-content:center;padding:0 40px 0 76px;color:#fff;pointer-events:none;z-index:1;}
  .fg-left-logo{width:96px;height:96px;margin:0 0 26px;border-radius:50%;overflow:hidden;background:rgba(255,255,255,.16);box-shadow:0 14px 34px rgba(0,0,0,.22);display:flex;align-items:center;justify-content:center;}
  .fg-left-logo img{width:100%;height:100%;object-fit:cover;}
  .fg-left-title{font-size:38px;line-height:1.35;margin:0 0 12px;color:#fff;font-weight:800;text-shadow:0 4px 18px rgba(0,0,0,.25);}
  .fg-left-title span{display:block;font-size:46px;background:linear-gradient(90deg,#93c5fd 0%,#e0f2fe 78%);-webkit-background-clip:text;background-clip:text;-webkit-text-fill-color:transparent;color:transparent;text-shadow:none;}
  .fg-left-sub{font-size:15px;line-height:1.8;color:rgba(255,255,255,.88);margin:0;max-width:420px;text-shadow:0 2px 10px rgba(0,0,0,.18);}
  .fg-left .fg-marquee{position:relative;margin-top:34px;width:420px;max-width:100%;pointer-events:auto;-webkit-mask-image:linear-gradient(to right,transparent,#000 12%,#000 88%,transparent);mask-image:linear-gradient(to right,transparent,#000 12%,#000 88%,transparent);}
  .fg-left .fg-marquee-track{animation:fgMarquee 24s linear infinite;will-change:transform;}
  .fg-left .fg-marquee:hover .fg-marquee-track{animation-play-state:paused;}
  .fg-left .fg-marquee-group span{background:rgba(255,255,255,.14);color:#fff;font-weight:600;}
  .fg-left .fg-marquee-group b{color:#fbcfe8;}
  @media (max-width:1040px){.fg-left{display:none;}.fg-card{margin:0 auto !important;}}
  .fg-root.fg-fading{opacity:0;transform:scale(1.03);pointer-events:none;}
  body.fg-guide-open #titlebar .titlebar-btn{opacity:0;pointer-events:none;transition:opacity .3s;}
  body.fg-guide-open #titlebar #btn-minimize,body.fg-guide-open #titlebar #btn-maximize,body.fg-guide-open #titlebar #btn-close{opacity:1;pointer-events:auto;}
  #toast-container{z-index:2147483051 !important;}
  .fg-root.visible{display:flex;}
  .fg-bg{position:absolute;inset:0;background:linear-gradient(135deg,#1d4ed8 0%,#3b82f6 28%,#93c5fd 55%,#e0f2fe 80%,#f8fafc 100%);animation:fgFade .35s ease;}
  .fg-bg::before{content:'';position:absolute;inset:0;background:radial-gradient(ellipse at 20% 20%,rgba(255,255,255,.25) 0%,transparent 50%),radial-gradient(ellipse at 80% 80%,rgba(255,255,255,.18) 0%,transparent 45%);}
  .fg-bg::after{content:'';position:absolute;inset:0;background:radial-gradient(circle at 84% 12%,rgba(249,168,212,.55) 0,transparent 150px),radial-gradient(circle at 8% 86%,rgba(251,207,232,.5) 0,transparent 130px),radial-gradient(circle at 70% 90%,rgba(165,213,255,.4) 0,transparent 110px);filter:blur(1px);animation:fgPink 5s ease-in-out infinite alternate;}
  @keyframes fgPink{from{opacity:.75;transform:scale(1)}to{opacity:1;transform:scale(1.06)}}
  @keyframes fgFade{from{opacity:0}to{opacity:1}}
  .fg-particle{position:absolute;border-radius:50%;background:rgba(255,255,255,.28);pointer-events:none;animation:fgFloat linear infinite;}
  @keyframes fgFloat{0%{transform:translateY(0);opacity:0}10%{opacity:.9}90%{opacity:.7}100%{transform:translateY(-120px);opacity:0}}
  .fg-card{position:relative;width:640px;max-width:calc(100vw - 40px);max-height:82vh;overflow-y:auto;scrollbar-width:none;-ms-overflow-style:none;margin:-40px 28px 0 auto;background:rgba(255,255,255,.75);border-radius:20px;box-shadow:0 30px 80px rgba(0,0,0,.4);padding:34px 38px 26px;animation:fgCardIn .45s cubic-bezier(.22,1.2,.36,1);}
  @keyframes fgCardIn{from{transform:translateY(28px) scale(.95);opacity:0}to{transform:none;opacity:1}}
  .fg-steps{display:flex;align-items:center;justify-content:center;margin-bottom:26px;}
  .fg-step-dot{display:flex;flex-direction:column;align-items:center;gap:6px;color:#94a3b8;transition:color .3s;}
  .fg-step-dot i{width:38px;height:38px;display:flex;align-items:center;justify-content:center;border-radius:50%;background:#eef2ff;border:2px solid #cbd5e1;font-size:15px;transition:all .3s;}
  .fg-step-dot span{font-size:12px;font-weight:600;}
  .fg-step-dot.active{color:#1d4ed8;}
  .fg-step-dot.active i{background:#2563eb;border-color:#2563eb;color:#fff;box-shadow:0 0 0 6px rgba(37,99,235,.15);animation:fgPop .5s ease;}
  @keyframes fgPop{0%{transform:scale(.6)}60%{transform:scale(1.15)}100%{transform:scale(1)}}
  .fg-step-line{width:52px;height:2px;background:#e2e8f0;margin:0 8px;margin-top:-14px;border-radius:1px;}
  .fg-page{display:none;animation:fgPageIn .4s ease;}
  .fg-page.active{display:block;}
  @keyframes fgPageIn{from{opacity:0;transform:translateX(26px)}to{opacity:1;transform:none}}
  .fg-page h1{font-size:26px;margin:16px 0 8px;text-align:center;color:#0f172a;}
  .fg-page h2{font-size:19px;margin:0 0 16px;color:#0f172a;}
  .fg-title-accent{color:#2563eb;}
  .fg-sub{font-size:14px;line-height:1.7;color:#475569;text-align:center;margin:0 0 18px;}
  .fg-welcome-logo{width:104px;height:104px;margin:0 auto;overflow:hidden;border-radius:50%;display:flex;align-items:center;justify-content:center;background:transparent;box-shadow:0 14px 34px rgba(37,99,235,.25);animation:fgLogo .8s cubic-bezier(.22,1.4,.36,1) both;}
  .fg-welcome-logo img{width:104px;height:104px;object-fit:cover;}
  @keyframes fgLogo{0%{transform:rotate(-8deg) scale(.4);opacity:0}100%{transform:rotate(0) scale(1);opacity:1}}
  .fg-marquee{overflow-x:auto;overflow-y:hidden;margin-top:12px;padding-bottom:6px;scrollbar-width:none;-ms-overflow-style:none;}
  .fg-marquee-track{display:flex;width:max-content;}
  .fg-marquee::-webkit-scrollbar{display:none;}
  .fg-marquee-group{display:flex;align-items:center;flex-shrink:0;white-space:nowrap;}
  .fg-marquee-group span{font-size:12.5px;padding:6px 14px;border-radius:999px;background:#eff6ff;color:#1d4ed8;font-weight:600;}
  .fg-marquee-group b{color:#f472b6;font-size:12px;padding:0 3px;}
  @keyframes fgMarquee{0%{transform:translateX(0)}100%{transform:translateX(-50%)}}
  .fg-field{margin-bottom:16px;}
  .fg-label{display:block;font-size:13.5px;font-weight:700;color:#1e293b;margin-bottom:8px;}
  .fg-select-wrap{position:relative;}
  .fg-select-wrap select{width:100%;padding:11px 34px 11px 14px;border:2px solid #e2e8f0;border-radius:999px;font-size:14px;color:#0f172a;background:#f8fafc;outline:none;transition:border .2s;appearance:none;-webkit-appearance:none;cursor:pointer;}
  .fg-select-wrap select:focus{border-color:#2563eb;background:#fff;}
  .fg-select-arrow{position:absolute;right:14px;top:50%;transform:translateY(-50%);color:#64748b;font-size:12px;pointer-events:none;}
  .fg-toggles{display:grid;grid-template-columns:1fr 1fr;gap:8px 14px;padding-left:34px;}
  .fg-toggle-item{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:9px 12px;border:1px solid #e2e8f0;border-radius:999px;background:#f8fafc;transition:all .2s;}
  .fg-toggle-item:hover{border-color:#bfdbfe;background:#eff6ff;}
  .fg-toggle-item>span{font-size:12.5px;color:#334155;font-weight:600;display:flex;align-items:center;gap:7px;}
  .fg-toggle-item>span i{color:#2563eb;width:16px;text-align:center;}
  .fg-switch{position:relative;width:38px;height:21px;flex:0 0 auto;touch-action:pan-y;}
  .fg-switch input{opacity:0;width:0;height:0;}
  .fg-slider{position:absolute;inset:0;background:#cbd5e1;border-radius:999px;transition:.25s;cursor:pointer;}
  .fg-slider::before{content:'';position:absolute;width:15px;height:15px;left:3px;top:3px;background:#fff;border-radius:50%;transition:.25s;box-shadow:0 1px 3px rgba(0,0,0,.25);}
  .fg-switch input:checked+.fg-slider{background:#2563eb;}
  .fg-switch input:checked+.fg-slider::before{transform:translateX(17px);}
  .fg-sys-btn{display:flex;align-items:center;gap:9px;width:100%;padding:12px 14px;border:2px solid #e2e8f0;border-radius:999px;background:#f8fafc;color:#334155;font-size:13px;font-weight:600;cursor:pointer;transition:all .2s;text-align:left;}
  .fg-sys-btn i{color:#2563eb;width:17px;text-align:center;}
  .fg-sys-btn:hover{border-color:#bfdbfe;background:#eff6ff;}
  .fg-sys-btn.on{background:#2563eb;border-color:#2563eb;color:#fff;}
  .fg-sys-btn.on i{color:#fff;}
  .fg-custom-sel{position:relative;}
  .fg-custom-sel-btn{width:100%;padding:11px 34px 11px 14px;border:2px solid #e2e8f0;border-radius:999px;font-size:14px;color:#0f172a;background:#f8fafc;cursor:pointer;display:flex;align-items:center;justify-content:space-between;transition:border .2s;}
  .fg-custom-sel-btn:hover,.fg-custom-sel-btn.open{border-color:#2563eb;background:#fff;}
  .fg-custom-sel-btn i{color:#64748b;font-size:12px;}
  .fg-custom-sel-menu{position:absolute;left:0;right:0;top:calc(100% + 6px);max-height:240px;overflow-y:auto;background:#fff;border:1px solid #e2e8f0;border-radius:16px;box-shadow:0 16px 40px rgba(0,0,0,.18);z-index:60;display:none;}
  .fg-custom-sel-menu.open{display:block;animation:fgPageIn .2s ease;}
  .fg-custom-sel-item{display:flex;align-items:center;gap:9px;padding:10px 18px;font-size:13.5px;color:#334155;cursor:pointer;transition:background .15s;}
  .fg-custom-sel-item i{width:17px;text-align:center;color:#2563eb;}
  .fg-custom-sel-item:hover{background:#eff6ff;}
  .fg-custom-sel-item.sel{background:#eff6ff;color:#1d4ed8;font-weight:600;}
  .fg-custom-sel-item.sel::after{content:'\\f058';font-family:'Font Awesome 6 Free';font-weight:900;margin-left:auto;color:#2563eb;font-size:15px;}
  .fg-sys-toggles{grid-template-columns:1fr;}
  .fg-sys-toggles .fg-toggle-item{padding:12px 14px;}
  .fg-tip{font-size:12.5px;color:#64748b;margin:14px 0 0;line-height:1.8;display:flex;align-items:flex-start;gap:6px;text-align:left;opacity:.68;}
  .fg-tip i{color:#2563eb;margin-top:4px;opacity:.9;}
  .fg-footer{position:absolute;right:28px;bottom:26px;margin:0;display:flex;align-items:center;justify-content:flex-end;gap:14px;z-index:2;}
  .fg-skip{position:absolute;bottom:-38px;right:0;background:rgba(15,23,42,.5);border:1px solid rgba(255,255,255,.35);color:#fff;font-size:12.5px;padding:6px 14px;border-radius:999px;cursor:pointer;backdrop-filter:blur(4px);}
  .fg-skip:hover{background:rgba(255,255,255,.3);}
  .fg-btn{border:none;border-radius:12px;padding:14px 34px;font-size:15px;font-weight:600;cursor:pointer;display:inline-flex;align-items:center;gap:7px;transition:all .2s;}
  .fg-btn-ghost{background:transparent;color:#334155;border:1px solid #e2e8f0;}
  .fg-btn-ghost:hover{background:#f1f5f9;}
  .fg-btn-primary{background:linear-gradient(135deg,#2563eb,#0ea5e9);color:#fff;box-shadow:0 6px 18px rgba(37,99,235,.35);}
  .fg-btn-primary:hover{transform:translateY(-1px);box-shadow:0 10px 24px rgba(37,99,235,.45);}
  .fg-btn-primary:disabled{opacity:.5;cursor:not-allowed;transform:none;}
  .fg-btn-ghost:hover,.fg-btn-primary:hover{animation:fgBtnGlow 1.2s ease-in-out infinite;}
  .fg-btn-ghost:active,.fg-btn-primary:active{transform:scale(.94) !important;}
  @keyframes fgBtnGlow{0%,100%{filter:brightness(1)}50%{filter:brightness(1.18)}}
  .fg-save-page{text-align:center;padding:18px 0 6px;}
  .fg-saving .fg-card{position:fixed;inset:0;z-index:2147483051;background:transparent;box-shadow:none;padding:0;overflow:visible;text-align:center;display:flex;align-items:center;justify-content:center;gap:12px;flex-direction:row;}
  .fg-saving .fg-progress{display:none;}
  .fg-saving .fg-save-ring{display:none;}
  .fg-saving .fg-card h2{font-size:34px;font-weight:800;letter-spacing:2px;color:#fff;margin:0;text-align:center;white-space:nowrap;}
  .fg-saving .fg-save-page p{font-size:17px;margin:0;color:rgba(255,255,255,.82);white-space:nowrap;}
  .fg-root.fg-saving .fg-footer{opacity:0;pointer-events:none;}
  .fg-root.fg-saving .fg-steps{display:none;}
  .fg-save-ring{width:86px;height:86px;margin:0 auto 20px;border-radius:50%;display:flex;align-items:center;justify-content:center;font-size:34px;color:#fff;background:linear-gradient(135deg,#10b981,#0ea5e9);animation:fgRingPulse 1.2s ease infinite;}
  @keyframes fgRingPulse{0%{box-shadow:0 0 0 0 rgba(37,99,235,.4)}100%{box-shadow:0 0 0 22px rgba(37,99,235,0)}}
  .fg-progress{height:8px;border-radius:999px;background:#e2e8f0;overflow:hidden;margin:18px auto 0;width:70%;}
  .fg-progress-bar{height:100%;width:0%;border-radius:999px;background:linear-gradient(90deg,#2563eb,#0ea5e9);transition:width .9s ease;}
  @media (max-width:640px){.fg-toggles{grid-template-columns:1fr;}.fg-feature-row span{font-size:11px;}}
  .dark .fg-card{background:rgba(15,23,42,.75);}
  .dark .fg-page h1,.dark .fg-page h2{color:#f1f5f9;}
  .dark .fg-sub{color:#94a3b8;}
  .dark .fg-select-wrap select{background:#1e293b;color:#e2e8f0;border-color:#334155;}
  .dark .fg-toggle-item{background:#0f172a;border-color:#334155;}
  .dark .fg-toggle-item:hover{border-color:#2563eb;}
  .dark .fg-toggle-item>span{color:#e2e8f0;}
  .dark .fg-tip{color:#94a3b8;}
  .dark .fg-btn-ghost{color:#e2e8f0;border-color:#334155;}
  .dark .fg-btn-ghost:hover{background:#1e293b;}
  `;
    (document.head || document.documentElement).appendChild(s);
  }

  // ---------- 配置定义 ----------
  const STARTUP_TABS = [
    { page: 'home', name: '主页', icon: 'fa-house' },
    { page: 'search', name: '搜索作业', icon: 'fa-magnifying-glass' },
    { page: 'games', name: '游戏', icon: 'fa-gamepad' },
    { page: 'minecraft', name: 'Minecraft 启动器', icon: 'fa-compass' },
    { page: 'widgets', name: '小工具', icon: 'fa-pen-ruler' },
    { page: 'custom-home', name: '自定义主页', icon: 'fa-object-group' },
    { page: 'vpn', name: 'VPN', icon: 'fa-sitemap' },
    { page: 'downloads', name: '下载列表', icon: 'fa-download' },
    { page: 'appearance', name: '个性化', icon: 'fa-brush' },
    { page: 'browser', name: '浏览器', icon: 'fa-globe' },
    { page: 'announcements', name: '公告', icon: 'fa-bullhorn' },
    { page: 'xxt', name: '学习通', icon: 'fa-graduation-cap' },
    { page: 'python', name: 'Python', icon: 'fa-brands fa-python' },
    { page: 'mmd', name: 'MMD模型', icon: 'fa-cubes' },
    { page: 'desktop-clone', name: '桌面分身', icon: 'fa-clone' },
    { page: 'settings', name: '设置', icon: 'fa-gear' }
  ];

  const SIDEBAR_ITEMS = [
    { lsKey: 'showHomeTab', name: '默认主页', icon: 'fa-house', def: true },
    { lsKey: 'showSearchTab', name: '搜索作业', icon: 'fa-magnifying-glass', def: false },
    { lsKey: 'showGamesTab', name: '小游戏', icon: 'fa-gamepad', def: false },
    { lsKey: 'showMinecraftTab', name: 'Minecraft 启动器', icon: 'fa-compass', def: true },
    { lsKey: 'showWidgetsTab', name: '小工具', icon: 'fa-pen-ruler', def: false },
    { lsKey: 'showCustomHomeTab', name: '自定义主页', icon: 'fa-object-group', def: true },
    { lsKey: 'showVpnTab', name: 'VPN', icon: 'fa-sitemap', def: false },
    { lsKey: 'showAppearanceTab', name: '个性化', icon: 'fa-brush', def: true },
    { lsKey: 'showBrowserTab', name: '浏览器', icon: 'fa-globe', def: true },
    { lsKey: 'showAnnouncementsTab', name: '公告', icon: 'fa-bullhorn', def: true },
    { lsKey: 'showXxtTab', name: '学习通', icon: 'fa-graduation-cap', def: true },
    { lsKey: 'showPythonTab', name: 'Python', icon: 'fa-brands fa-python', def: true },
    { lsKey: 'showMmdTab', name: 'MMD模型', icon: 'fa-cubes', def: true }
  ];

  const SYS_ITEMS = [
    { id: 'fg-sys-soundfx', name: '启用音效', icon: 'fa-volume-high' },
    { id: 'fg-sys-autostart', name: '开机自动启动', icon: 'fa-power-off' },
    { id: 'fg-sys-browser', name: '设为默认浏览器', icon: 'fa-globe' },
    { id: 'fg-sys-image', name: '设为系统默认图片查看器', icon: 'fa-image' },
    { id: 'fg-sys-video', name: '设为系统默认视频播放器', icon: 'fa-video' }
  ];

  // ---------- 状态 ----------
  let curStep = 0;
  const states = {};
  SIDEBAR_ITEMS.forEach(function(it) {
    const v = L.getItem(it.lsKey);
    states[it.lsKey] = v === null ? !!it.def : v === 'true';
  });
  states.soundFx = L.getItem('soundFxEnabled') !== 'false';
  states.autoStart = L.getItem('autoStart') === 'true';
  states.asDefaultBrowser = false;
  states.asImage = false;
  states.asVideo = false;
  states.startupTab = L.getItem('startupTab') || DEFAULT_STARTUP_TAB;

  function ico(c) { return c.indexOf('fa-brands') === 0 ? c : 'fa-solid ' + c; }

  const $ = function(id) { return document.getElementById(id); };

  // ---------- 渲染 ----------
  function renderStartupSelect() {
    const btn = $('fg-startup-btn'), menu = $('fg-startup-menu'), cur = $('fg-startup-cur');
    if (!btn || !menu) return;
    function setName() {
      const t = STARTUP_TABS.filter(function(x) { return x.page === states.startupTab; })[0];
      if (cur && t) cur.textContent = t.name;
    }
    menu.innerHTML = STARTUP_TABS.map(function(t) {
      return '<div class="fg-custom-sel-item' + (t.page === states.startupTab ? ' sel' : '') + '" data-page="' + t.page + '"><i class="' + ico(t.icon) + '"></i>' + t.name + '</div>';
    }).join('');
    menu.querySelectorAll('.fg-custom-sel-item').forEach(function(it) {
      it.addEventListener('click', function() {
        states.startupTab = it.getAttribute('data-page');
        menu.querySelectorAll('.fg-custom-sel-item').forEach(function(x) { x.classList.remove('sel'); });
        it.classList.add('sel');
        setName();
        menu.classList.remove('open'); btn.classList.remove('open');
      });
    });
    btn.addEventListener('click', function(e) {
      e.stopPropagation();
      btn.classList.toggle('open', menu.classList.toggle('open'));
    });
    document.addEventListener('click', function() { menu.classList.remove('open'); btn.classList.remove('open'); });
    setName();
  }

  function renderSidebarToggles() {
    const box = $('fg-sidebar-toggles');
    if (!box) return;
    box.innerHTML = SIDEBAR_ITEMS.map(function(it) {
      return '<div class="fg-toggle-item"><span><i class="' + ico(it.icon) + '"></i> ' + it.name + '</span>' +
        '<label class="fg-switch"><input type="checkbox" data-ls="' + it.lsKey + '"' + (states[it.lsKey] ? ' checked' : '') + '><span class="fg-slider"></span></label></div>';
    }).join('');
    box.querySelectorAll('input[data-ls]').forEach(function(cb) {
      cb.addEventListener('change', function() { states[cb.getAttribute('data-ls')] = cb.checked; });
    });
  }

  function fgToast(msg) {
    let t = document.getElementById('fg-toast');
    if (!t) {
      t = document.createElement('div');
      t.id = 'fg-toast';
      t.style.cssText = 'position:fixed;top:18px;left:50%;transform:translateX(-50%);z-index:2147483050;background:rgba(22,163,74,.82);color:#fff;padding:10px 18px;border-radius:999px;font-size:13px;font-weight:600;box-shadow:0 6px 20px rgba(0,0,0,.3);opacity:0;transition:opacity .3s;max-width:80vw;backdrop-filter:blur(6px);';
      document.body.appendChild(t);
    }
    t.innerHTML = msg;
    t.style.opacity = '1';
    clearTimeout(t._tm);
    t._tm = setTimeout(function() { t.style.opacity = '0'; }, 2200);
  }

  function renderSysToggles() {
    const box = $('fg-sys-toggles');
    if (!box) return;
    function valOf(key) {
      if (key === 'soundfx') return states.soundFx;
      if (key === 'autostart') return states.autoStart;
      if (key === 'browser') return states.asDefaultBrowser;
      if (key === 'image') return states.asImage;
      return states.asVideo;
    }
    let html = '';
    SYS_ITEMS.forEach(function(it) {
      const key = it.id.replace('fg-sys-', '');
      if (key === 'soundfx') {
        html += '<div class="fg-toggle-item" style="display:flex"><span><i class="' + ico(it.icon) + '"></i> ' + it.name + '</span>' +
          '<label class="fg-switch"><input type="checkbox" data-key="soundfx"' + (valOf(key) ? ' checked' : '') + '><span class="fg-slider"></span></label></div>';
      } else if (key === 'autostart') {
        html += '<div class="fg-toggle-item" style="display:flex"><span><i class="' + ico(it.icon) + '"></i> ' + it.name + '</span>' +
          '<label class="fg-switch"><input type="checkbox" data-key="autostart"' + (valOf(key) ? ' checked' : '') + '><span class="fg-slider"></span></label></div>';
      } else {
        html += '<button type="button" class="fg-sys-btn' + (valOf(key) ? ' on' : '') + '" data-key="' + key + '"><i class="' + ico(it.icon) + '"></i> ' + it.name + '</button>';
      }
    });
    box.innerHTML = html;
    box.querySelectorAll('input[data-key]').forEach(function(cb) {
      cb.addEventListener('change', function() { if (cb.getAttribute('data-key') === 'soundfx') states.soundFx = cb.checked; else states.autoStart = cb.checked; });
    });
    box.querySelectorAll('.fg-sys-btn').forEach(function(b) {
      b.addEventListener('click', function() {
        const k = b.getAttribute('data-key');
        const map = { browser: 'setAsDefaultBrowser', image: 'registerImageFileViewer', video: 'registerVideoFileViewer' };
        const fn = map[k];
        if (!fn || !window.electronAPI) return;
        if (b.classList.contains('on')) { b.classList.remove('on'); fgToast('已取消：未修改系统默认应用'); return; }
        b.classList.add('on');
        fgToast('已发起注册，请等待系统设置打开…');
        try {
          window.electronAPI[fn]().then(function(result) {
            if (result && result.success) {
              if (window.electronAPI.openExternal) window.electronAPI.openExternal('ms-settings:defaultapps');
              fgToast('请在打开的设置中手动选择「作业上传系统」 <i class="fa-solid fa-circle-check"></i>');
            } else {
              var err = (result && result.errors && result.errors.length) ? result.errors.join('; ') : '未知错误';
              fgToast('注册失败：' + err);
            }
          });
        } catch (e) { fgToast('调用失败：' + e.message); }
      });
    });
  }

  // ---------- 步骤切换 ----------
  function setStep(i) {
    curStep = Math.max(0, Math.min(2, i));
    document.querySelectorAll('.fg-page').forEach(function(p) { p.classList.toggle('active', parseInt(p.getAttribute('data-idx'), 10) === curStep); });
    document.querySelectorAll('.fg-step-dot').forEach(function(d) { d.classList.toggle('active', parseInt(d.getAttribute('data-idx'), 10) === curStep); });
    const root = $('first-guide-root');
    if (curStep === 2) { root.classList.add('fg-saving'); } else { root.classList.remove('fg-saving'); }
    const back = $('fg-back');
    back.style.visibility = curStep === 0 ? 'hidden' : 'visible';
    const next = $('fg-next');
    if (curStep === 2) { next.style.display = 'none'; } else { next.style.display = ''; next.innerHTML = '下一步 <i class="fa-solid fa-chevron-right"></i>'; }
  }

  // ---------- 粒子背景 ----------
  function spawnParticles() {
    const box = $('fg-particles');
    if (!box) return;
    box.innerHTML = '';
    for (let i = 0; i < 22; i++) {
      const p = document.createElement('div');
      p.className = 'fg-particle';
      const sz = (4 + Math.random() * 8).toFixed(1);
      p.style.cssText = 'width:' + sz + 'px;height:' + sz + 'px;left:' + (Math.random() * 100) + '%;top:' + (88 + Math.random() * 60) + '%;animation-duration:' + (3 + Math.random() * 4).toFixed(1) + 's;animation-delay:' + (Math.random() * 3).toFixed(1) + 's;';
      box.appendChild(p);
    }
  }

  // ---------- 保存配置 ----------
  function doSave() {
    setTimeout(function() {
      if (window.applySidebarVisibility) { try { window.applySidebarVisibility(); } catch (e) { } }
      SIDEBAR_ITEMS.forEach(function(it) {
        var id = it.lsKey.replace(/([a-z0-9])([A-Z])/g, '$1-$2').toLowerCase() + '-toggle';
        var el = document.getElementById(id);
        if (el) el.checked = L.getItem(it.lsKey) === 'true';
      });
      if (window.switchPage) { try { window.switchPage(states.startupTab); } catch (e) { } }
      document.body.classList.remove('fg-guide-open');
      const root = $('first-guide-root');
      if (root) {
        root.classList.add('fg-fading');
        setTimeout(function() { root.classList.remove('visible', 'fg-saving', 'fg-fading'); root.style.display = 'none'; }, 550);
      }
    }, 2000);
    try {
      L.setItem('startupTab', states.startupTab);
      SIDEBAR_ITEMS.forEach(function(it) { L.setItem(it.lsKey, states[it.lsKey] ? 'true' : 'false'); });
      L.setItem('soundFxEnabled', states.soundFx ? 'true' : 'false');
      L.setItem('autoStart', states.autoStart ? 'true' : 'false');
      L.setItem('firstGuideDone', 'true');
    } catch (e) { }
    if (API.setAutoStart) { try { API.setAutoStart(states.autoStart); } catch (e) {} }
    if (states.asDefaultBrowser && API.setAsDefaultBrowser) { try { API.setAsDefaultBrowser().catch(function(){}); } catch (e) {} }
    if (states.asImage && API.registerImageFileViewer) { try { API.registerImageFileViewer().catch(function(){}); } catch (e) {} }
    if (states.asVideo && API.registerVideoFileViewer) { try { API.registerVideoFileViewer().catch(function(){}); } catch (e) {} }
  }

  function startFeatureMarquee() {
    document.querySelectorAll('.fg-left .fg-marquee').forEach(function(box) {
      const track = box.querySelector('.fg-marquee-track');
      if (!track) return;
      const title = document.querySelector('.fg-left-title');
      if (title) {
        const tw = title.getBoundingClientRect().width;
        if (tw > 0) box.style.width = Math.round(tw * 1.5) + 'px';
      }
      var grpEl = track.querySelector('.fg-marquee-group');
      if (grpEl) {
        var gw = grpEl.getBoundingClientRect().width;
        if (gw > 0) track.style.animationDuration = Math.max(18, Math.round(gw / 35)) + 's';
      }
      box.addEventListener('wheel', function(e) {
        e.preventDefault();
        track.style.animation = 'none';
        const m = (track.style.transform || '').match(/-?\d+(\.\d+)?/);
        const cur = m ? parseFloat(m[0]) : 0;
        track.style.transform = 'translateX(' + (cur - (e.deltaY || e.deltaX)) + 'px)';
        clearTimeout(box._w);
        box._w = setTimeout(function() {
          track.style.animation = '';
          track.style.transform = '';
        }, 1200);
      });
    });
  }

  // ---------- 初始化 ----------
  function init() {
    const root = $('first-guide-root');
    if (!root) return;
    const next = $('fg-next');
    const back = $('fg-back');
    const skip = $('fg-skip');
    renderStartupSelect();
    renderSidebarToggles();
    renderSysToggles();
    spawnParticles();
    startFeatureMarquee();
    setStep(0);
    next.addEventListener('click', function() {
      if (curStep === 1) {
        setStep(2);
        const bar = document.querySelector('.fg-progress-bar');
        if (bar) setTimeout(function() { bar.style.width = (document.body.classList.contains('dark') ? '100%' : '100%'); }, 60);
        doSave();
      } else { setStep(curStep + 1); }
    });
    back.addEventListener('click', function() { setStep(curStep - 1); });
    skip.addEventListener('click', function() {
      L.setItem('firstGuideDone', 'true');
      document.body.classList.remove('fg-guide-open');
      root.classList.remove('visible');
      root.style.display = 'none';
    });
  }

  function syncGuideStates() {
    SIDEBAR_ITEMS.forEach(function(it) {
      const v = L.getItem(it.lsKey);
      states[it.lsKey] = v === null ? !!it.def : v === 'true';
      const cb = document.querySelector('#fg-sidebar-toggles input[data-ls="' + it.lsKey + '"]');
      if (cb) cb.checked = states[it.lsKey];
    });
    states.soundFx = L.getItem('soundFxEnabled') !== 'false';
    const scb = document.querySelector('#fg-sys-toggles input[data-key="soundfx"]');
    if (scb) scb.checked = states.soundFx;
    states.autoStart = L.getItem('autoStart') === 'true';
    const acb = document.querySelector('#fg-sys-toggles input[data-key="autostart"]');
    if (acb) acb.checked = states.autoStart;
    states.startupTab = L.getItem('startupTab') || DEFAULT_STARTUP_TAB;
    const menu = document.getElementById('fg-startup-menu');
    if (menu) {
      menu.querySelectorAll('.fg-custom-sel-item').forEach(function(x) {
        x.classList.toggle('sel', x.getAttribute('data-page') === states.startupTab);
      });
    }
    const cur = document.getElementById('fg-startup-cur');
    if (cur) {
      const t = STARTUP_TABS.filter(function(x) { return x.page === states.startupTab; })[0];
      if (t) cur.textContent = t.name;
    }
  }

  function applyGuideZoom() {
    const root = $('first-guide-root');
    if (!root) return;
    const w = window.innerWidth || document.documentElement.clientWidth || 1200;
    const h = window.innerHeight || document.documentElement.clientHeight || 700;
    if (w > 1040 && w < 1200) {
      const z = w / 1200;
      root.style.width = '1200px';
      root.style.height = (h / z) + 'px';
      root.style.right = 'auto';
      root.style.bottom = 'auto';
      root.style.zoom = String(z);
    } else {
      root.style.width = '';
      root.style.height = '';
      root.style.right = '';
      root.style.bottom = '';
      root.style.zoom = '';
    }
  }
  window.addEventListener('resize', applyGuideZoom);

  window.__openFirstGuide = function(force) {
    const root = $('first-guide-root');
    if (!root) return;
    if (!force && (L.getItem('firstGuideDone') === 'true' || L.getItem('token'))) return;
    if (force) syncGuideStates();
    document.body.classList.add('fg-guide-open');
    spawnParticles();
    setStep(0);
    root.classList.remove('fg-fading', 'fg-saving');
    root.style.display = 'flex';
    root.classList.add('visible');
    applyGuideZoom();
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();