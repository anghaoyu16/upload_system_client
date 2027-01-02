//upload-system-client Minecraft Launcher
(function () {
  'use strict';
  function $(id) { return document.getElementById(id); }
  var API = window.electronAPI || {};
  var toast = window.showToast || function () {};
  var mcFolderList = [];
  var mcActiveFolder = localStorage.getItem('mcActiveFolder') || '';
  var mcOfflineName = localStorage.getItem('mcOfflineName') || '';
  var mcSelVid = localStorage.getItem('mcSelVid') || '';
  var mlaInstallBuf = [];
  var mlaLibProg = {};
  var mlaInstalledMods = {};
  var mlaToastKey = '';
  var mlaLastDl = '';
  var mlaModPage = 1;
  var mlaModTotal = 0;
  var mlaModQuery = '';
  var mlaPendingMods = [];
  var mlaScanToken = 0;
  var mlaPrefetchTimer = null;

  function readFolders() {
    try { mcFolderList = JSON.parse(localStorage.getItem('mcFolderList') || '[]') || []; }
    catch (e) { mcFolderList = []; }
  }
  function saveFolders() { try { localStorage.setItem('mcFolderList', JSON.stringify(mcFolderList)); } catch (e) {} }
  function folderTitle(p) { var s = (p || '').split(/[\\/]/); return s[s.length - 1] || p || ''; }

  function skin(img, url) {
    if (!img) return;
    if (!url) { img.onerror = function () { img.onerror = null; }; return; }
    var base = String(url).replace(/^http:\/\//i, 'https://');
    var key = 'mcSkin_' + encodeURIComponent(base);
    function fitHead(im, durl) {
      var hurl = durl;
      try {
        var hc = document.createElement('canvas');
        hc.width = 96; hc.height = 96;
        var hg = hc.getContext('2d');
        hg.imageSmoothingEnabled = false;
        hg.drawImage(im, 8, 8, 8, 8, 4, 4, 88, 88);
        hg.drawImage(im, 40, 8, 8, 8, 0, 0, 96, 96);
        hurl = hc.toDataURL('image/png');
      } catch (e) {}
      try { localStorage.setItem(key, JSON.stringify({ d: durl, h: hurl })); } catch (e2) {}
      img.onerror = null;
      img.src = hurl;
    }
    try {
      var c0 = localStorage.getItem(key);
      if (c0) {
        var jo = null;
        try { jo = JSON.parse(c0); } catch (e) {}
        if (jo && jo.h) { img.onerror = null; img.src = jo.h; return; }
        if (jo && jo.d) {
          var im0 = new Image();
          im0.onload = function () { fitHead(im0, jo.d); };
          im0.onerror = function () { img.onerror = null; img.src = jo.d; };
          im0.src = jo.d;
          return;
        }
        img.onerror = null; img.src = c0; return;
      }
    } catch (e) {}
    var t = 0;
    function go() {
      t++;
      var im = new Image();
      im.crossOrigin = 'anonymous';
      im.onload = function () {
        try {
          var f = document.createElement('canvas');
          f.width = im.naturalWidth || 64; f.height = im.naturalHeight || 64;
          var g = f.getContext('2d');
          g.imageSmoothingEnabled = false;
          g.drawImage(im, 0, 0);
          fitHead(im, f.toDataURL('image/png'));
        } catch (e) { if (t < 3) setTimeout(go, 250); else img.onerror = null; }
      };
      im.onerror = function () { if (t < 3) setTimeout(go, 250); else img.onerror = null; };
      im.src = base;
    }
    go();
  }
  function officialSkin(name, cb) {
    var done = function (u, slim) { if (cb) cb(u || '', !!slim); };
    var parse = function (d) {
      var v = d && d.properties && d.properties[0] && d.properties[0].value;
      if (!v) return done(null, false);
      try {
        var tx = JSON.parse(atob(v));
        var sk = tx.textures && tx.textures.SKIN;
        done((sk && sk.url) || null, !!(sk && sk.metadata && sk.metadata.model === 'slim'));
      }
      catch (e) { done(null, false); }
    };
    if (!name) {
      done('https://minotar.net/skin/MHF_Steve', false);
      return;
    }
    fetch('https://api.mojang.com/users/profiles/minecraft/' + encodeURIComponent(name))
      .then(function (r) { return r.status === 200 ? r.json() : null; })
      .then(function (b) {
        if (!b || !b.id) return done(null);
        return fetch('https://sessionserver.mojang.com/session/minecraft/profile/' + b.id)
          .then(function (r) { return r.status === 200 ? r.json() : null; }).then(parse);
      })
      .catch(function () { done(null); });
  }
  function msSkin(img, url) { if (!img) return; if (!url) { officialSkin('', function (u) { skin(img, u); }); return; } skin(img, url); }
  function headAvatar(img, name) {
    if (!img) return;
    var n = (typeof name === 'string' ? name : '').trim() || 'MHF_Steve';
    if (n === 'steve') n = 'MHF_Steve';
    var key = 'mcHead_' + n;
    try { var h = localStorage.getItem(key); if (h) { img.onerror = null; img.src = h; return; } } catch (e) {}
    var urls = [
      'https://minotar.net/avatar/' + encodeURIComponent(n) + '/64',
      'https://minotar.net/helm/' + encodeURIComponent(n) + '/64',
      'https://mc-heads.net/avatar/' + encodeURIComponent(n) + '/64'
    ];
    var idx = 0;
    var t = 0;
    function go() {
      t++;
      if (t > 4) { img.onerror = null; return; }
      if (idx >= urls.length) { img.onerror = null; return; }
      var im = new Image();
      im.crossOrigin = 'anonymous';
      im.onload = function () {
        try {
          var c = document.createElement('canvas');
          c.width = im.naturalWidth || 64; c.height = im.naturalHeight || 64;
          var g = c.getContext('2d');
          g.drawImage(im, 0, 0);
          var dv = c.toDataURL('image/png');
          try { localStorage.setItem(key, dv); } catch (e) {}
          img.onerror = null;
          img.src = dv;
        } catch (e) { setTimeout(go, 300); }
      };
      im.onerror = function () { idx++; setTimeout(go, 300); };
      im.src = urls[idx];
    }
    go();
  }

  function refreshAccount() {
    var tab = 'offline';
    try { tab = localStorage.getItem('mcAccountTab') || 'offline'; } catch (e) {}
    Array.prototype.forEach.call(document.querySelectorAll('.mla-account-tab'), function (x) {
      x.classList.toggle('active', x.getAttribute('data-id') === tab);
    });
    var off = $('mla-account-offline'), ms = $('mla-account-microsoft');
    if (off) off.style.display = tab === 'offline' ? '' : 'none';
    if (ms) ms.style.display = tab === 'microsoft' ? '' : 'none';
    var offAv = $('mla-offline-avatar');
    if (offAv) headAvatar(offAv, 'steve');
    var nameEl = $('mla-offline-name');
    if (nameEl) { nameEl.value = mcOfflineName; nameEl.placeholder = mcOfflineName ? '' : '未设置'; }
    var prof = null;
    try { prof = JSON.parse(localStorage.getItem('mcMsProfile') || 'null'); } catch (e) {}
    var pBox = $('mla-ms-profile'), loginBtn = $('mla-ms-login-btn');
    if (prof && prof.username) {
      var pn = $('mla-ms-name'); if (pn) pn.textContent = prof.username;
      msSkin($('mla-ms-avatar'), prof.avatar || '');
      if (pBox) pBox.style.display = '';
      if (loginBtn) loginBtn.style.display = 'none';
    } else {
      if (pBox) pBox.style.display = 'none';
      if (loginBtn) loginBtn.style.display = '';
    }
    mlaEnsure3D(tab === 'microsoft' && prof && prof.username ? prof.username : '');
  }

  var mla3d = null;
  function mlaFace(THREE, img, r) {
    var w = r[2], h = r[3];
    var c = document.createElement('canvas'); c.width = w; c.height = h;
    var g = c.getContext('2d'); g.imageSmoothingEnabled = false;
    if (r[4]) { g.translate(w, 0); g.scale(-1, 1); }
    g.drawImage(img, r[0], r[1], w, h, 0, 0, w, h);
    var t = new THREE.CanvasTexture(c);
    t.magFilter = THREE.NearestFilter; t.minFilter = THREE.NearestFilter;
    if (THREE.SRGBColorSpace) t.colorSpace = THREE.SRGBColorSpace;
    else if (t.encoding !== undefined) t.encoding = THREE.sRGBEncoding;
    return new THREE.MeshBasicMaterial({ map: t, alphaTest: 0.1 });
  }
  function mlaBox(THREE, img, w, h, d, F) {
    var order = ['right', 'left', 'top', 'bottom', 'front', 'back'];
    var mat = order.map(function (k) { return mlaFace(THREE, img, F[k]); });
    return new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  }
  function mlaChar(THREE, img, slim) {
    var g = new THREE.Group();
    var head = mlaBox(THREE, img, 8, 8, 8, {
      top: [8, 0, 8, 8], bottom: [16, 0, 8, 8],
      right: [16, 8, 8, 8], left: [0, 8, 8, 8],
      front: [8, 8, 8, 8], back: [24, 8, 8, 8]
    });
    head.position.y = 28; g.add(head);
    var body = mlaBox(THREE, img, 8, 12, 4, {
      top: [20, 16, 8, 4], bottom: [28, 16, 8, 4],
      right: [16, 20, 4, 12], left: [28, 20, 4, 12],
      front: [20, 20, 8, 12], back: [32, 20, 8, 12]
    });
    body.position.y = 18; g.add(body);
    var aw = slim ? 3 : 4;
    var arm = slim ? [44, 16, 3, 4] : [44, 16, 4, 4], armB = slim ? [47, 16, 3, 4] : [48, 16, 4, 4];
    var armR = slim ? [40, 20, 3, 12] : [40, 20, 4, 12], armF = slim ? [43, 20, 3, 12] : [44, 20, 4, 12];
    var armL = slim ? [46, 20, 3, 12] : [48, 20, 4, 12], armK = slim ? [49, 20, 3, 12] : [52, 20, 4, 12];
    var ar = mlaBox(THREE, img, aw, 12, 4, {
      top: arm, bottom: armB, right: armR, left: armL, front: armF, back: armK
    });
    ar.position.set(4 + aw / 2, 18, 0); g.add(ar);
    var al = mlaBox(THREE, img, aw, 12, 4, {
      top: arm.concat(1), bottom: armB.concat(1), right: armL.concat(1), left: armR.concat(1), front: armF.concat(1), back: armK.concat(1)
    });
    al.position.set(-(4 + aw / 2), 18, 0); g.add(al);
    var leg = [4, 16, 4, 4], legB = [8, 16, 4, 4];
    var legR = [0, 20, 4, 12], legF = [4, 20, 4, 12], legL = [8, 20, 4, 12], legK = [12, 20, 4, 12];
    var lr = mlaBox(THREE, img, 4, 12, 4, {
      top: leg, bottom: legB, right: legR, left: legL, front: legF, back: legK
    });
    lr.position.set(2, 6, 0); g.add(lr);
    var ll = mlaBox(THREE, img, 4, 12, 4, {
      top: leg.concat(1), bottom: legB.concat(1), right: legL.concat(1), left: legR.concat(1), front: legF.concat(1), back: legK.concat(1)
    });
    ll.position.set(-2, 6, 0); g.add(ll);
    if (img.height >= 64) {
      var oh = mlaBox(THREE, img, 8.5, 8.5, 8.5, {
        top: [40, 0, 8, 8], bottom: [48, 0, 8, 8],
        right: [48, 8, 8, 8], left: [32, 8, 8, 8],
        front: [40, 8, 8, 8], back: [56, 8, 8, 8]
      });
      oh.position.y = 28; g.add(oh);
      var ob = mlaBox(THREE, img, 8.5, 12.5, 4.5, {
        top: [20, 32, 8, 4], bottom: [28, 32, 8, 4],
        right: [16, 36, 4, 12], left: [28, 36, 4, 12],
        front: [20, 36, 8, 12], back: [32, 36, 8, 12]
      });
      ob.position.y = 18; g.add(ob);
      var oar = mlaBox(THREE, img, aw + 0.5, 12.5, 4.5, {
        top: [44, 32, aw, 4], bottom: slim ? [47, 32, aw, 4] : [48, 32, aw, 4],
        right: [40, 36, aw, 12], left: slim ? [46, 36, aw, 12] : [48, 36, aw, 12],
        front: slim ? [43, 36, aw, 12] : [44, 36, aw, 12], back: slim ? [49, 36, aw, 12] : [52, 36, aw, 12]
      });
      oar.position.set(4 + (aw + 0.5) / 2, 18, 0); g.add(oar);
      var oal = mlaBox(THREE, img, aw + 0.5, 12.5, 4.5, {
        top: [44, 32, aw, 4].concat(1), bottom: (slim ? [47, 32, aw, 4] : [48, 32, aw, 4]).concat(1),
        right: (slim ? [46, 36, aw, 12] : [48, 36, aw, 12]).concat(1), left: (slim ? [40, 36, aw, 12] : [40, 36, aw, 12]).concat(1),
        front: (slim ? [43, 36, aw, 12] : [44, 36, aw, 12]).concat(1), back: (slim ? [49, 36, aw, 12] : [52, 36, aw, 12]).concat(1)
      });
      oal.position.set(-(4 + (aw + 0.5) / 2), 18, 0); g.add(oal);
      var olr = mlaBox(THREE, img, 4.5, 12.5, 4.5, {
        top: [4, 32, 4, 4], bottom: [8, 32, 4, 4],
        right: [0, 36, 4, 12], left: [8, 36, 4, 12],
        front: [4, 36, 4, 12], back: [12, 36, 4, 12]
      });
      olr.position.set(2, 6, 0); g.add(olr);
      var oll = mlaBox(THREE, img, 4.5, 12.5, 4.5, {
        top: [4, 32, 4, 4].concat(1), bottom: [8, 32, 4, 4].concat(1),
        right: [8, 36, 4, 12].concat(1), left: [0, 36, 4, 12].concat(1),
        front: [4, 36, 4, 12].concat(1), back: [12, 36, 4, 12].concat(1)
      });
      oll.position.set(-2, 6, 0); g.add(oll);
    }
    return g;
  }
  async function mlaEnsure3D(name) {
    var canvas = $('mla-ms-3d');
    if (!canvas) return;
    if (mla3d) {
      if (mla3d.obj) { mla3d.scene.remove(mla3d.obj); mla3d.obj = null; }
      mla3d.ren.render(mla3d.scene, mla3d.cam);
    }
    try {
      var THREE = await import('three');
      var oc = await import('three/addons/controls/OrbitControls.js');
      var OrbitControls = oc.OrbitControls;
      if (!mla3d) {
        var scene = new THREE.Scene();
        var cam = new THREE.PerspectiveCamera(40, 1, 0.1, 200);
        var box = canvas.parentElement;
        var w = box.clientWidth || 300, h = box.clientHeight || 300;
        cam.aspect = w / h;
        cam.position.set(24, 18, 30);
        var ren = new THREE.WebGLRenderer({ canvas: canvas, alpha: true, antialias: true });
        ren.setPixelRatio(1); ren.setSize(w, h);

        var ctl = new OrbitControls(cam, canvas);
        ctl.enableZoom = false; ctl.enablePan = false; ctl.autoRotate = false;
        ctl.target.set(0, 13, 0); ctl.update();
        mla3d = { scene: scene, cam: cam, ren: ren, ctl: ctl, obj: null };
        function mlaResize() {
          if (!mla3d) return;
          var bw = box.clientWidth || w, bh = box.clientHeight || h;
          mla3d.ren.setSize(bw, bh);
          mla3d.cam.aspect = bw / bh;
          mla3d.cam.updateProjectionMatrix();
          if (mla3d.obj) {
            var skSm = gridCards['skin3d'] && gridCards['skin3d'].s ? (gridCards['skin3d'].s / 100) : 1;
            mla3d.obj.scale.setScalar(0.72 * (Math.min(bw, bh) / 300) * skSm);
            var bb = new THREE.Box3().setFromObject(mla3d.obj);
            var cc = bb.getCenter(new THREE.Vector3());
            mla3d.ctl.target.set(cc.x, cc.y, cc.z);
            mla3d.ctl.update();
          }
        }
        if (window.ResizeObserver) { mla3d.ro = new ResizeObserver(mlaResize); mla3d.ro.observe(box); }
        mla3d.resize = mlaResize;
        (function loop() {
          if (!mla3d) return;
          requestAnimationFrame(loop);
          mla3d.ctl.update();
          mla3d.ren.render(mla3d.scene, mla3d.cam);
        })();
      }
      if (!mla3d.obj) {
        var gc2 = document.createElement('canvas'); gc2.width = 64; gc2.height = 64;
        var g2 = gc2.getContext('2d'); g2.fillStyle = '#9a9a9a'; g2.fillRect(0, 0, 64, 64);
        mla3d.obj = mlaChar(THREE, gc2, true);
        var skg = gridCards['skin3d'] && gridCards['skin3d'].s ? (gridCards['skin3d'].s / 100) : 1;
        mla3d.obj.scale.setScalar(0.72 * skg);
        mla3d.scene.add(mla3d.obj);
        if (mla3d.resize) mla3d.resize();
      }
      var nameKey = ((name || '').trim() || 'steve');
      var isDefaultSteve = !name;
      var info = await new Promise(function (resolve) {
        officialSkin(name || '', function (u, slim) { resolve(u ? { url: u, slim: !!slim } : null); });
      });
      if (!info) info = { url: 'https://minotar.net/skin/MHF_Steve', slim: false };
      var skinKey = 'mcSkin_' + encodeURIComponent(info.url);
      var slimKey = 'mcSkinSlim_' + encodeURIComponent(info.url);
      var slimFlag = isDefaultSteve ? true : !!info.slim;
      if (!isDefaultSteve) { try { var so = JSON.parse(localStorage.getItem(slimKey) || 'null'); if (so) slimFlag = !!so.s; } catch (e) {} }
      function setObj(imgx, slimx) {
        var src = imgx;
        if (src && src.naturalHeight === 32) {
          var cvf = document.createElement('canvas');
          cvf.width = 64; cvf.height = 64;
          var gf = cvf.getContext('2d');
          gf.imageSmoothingEnabled = false;
          gf.drawImage(src, 0, 0, 64, 32, 0, 0, 64, 32);
          src = cvf;
        }
        if (mla3d.obj) mla3d.scene.remove(mla3d.obj);
        mla3d.obj = mlaChar(THREE, src, !!slimx);
        var skSm2 = gridCards['skin3d'] && gridCards['skin3d'].s ? (gridCards['skin3d'].s / 100) : 1;
        mla3d.obj.scale.setScalar(0.72 * skSm2);
        mla3d.scene.add(mla3d.obj);
        if (mla3d.resize) mla3d.resize();
      }
      var cachedFull = null;
      try {
        var raw = localStorage.getItem(skinKey);
        if (raw) { var jo = null; try { jo = JSON.parse(raw); } catch (e) {} if (jo && jo.d) cachedFull = jo.d; }
      } catch (e) {}
      if (cachedFull) {
        var cim = await new Promise(function (res, rej) {
          var im = new Image();
          im.onload = function () { res(im); }; im.onerror = rej;
          im.src = cachedFull;
        }).catch(function () { return null; });
        if (cim && (cim.naturalWidth === 32 || cim.naturalWidth === 64)) {
          setObj(cim, slimFlag);
          try { localStorage.removeItem('mcSkin3D_' + nameKey); } catch (e) {}
          return;
        }
      }
      var img = await new Promise(function (resolve, reject) {
        var urls = [info.url];
        if (!name) urls.push('https://minotar.net/skin/MHF_Steve', 'https://mc-heads.net/skin/MHF_Steve');
        var i = 0;
        function load() {
          if (i >= urls.length) { reject(); return; }
          var im = new Image(); im.crossOrigin = 'anonymous';
          im.onload = function () { resolve(im); };
          im.onerror = function () { i++; load(); };
          im.src = urls[i];
        }
        load();
      }).catch(function () { return null; });
      if (!img) return;
      var durl = '';
      try {
        var cv = document.createElement('canvas');
        cv.width = img.naturalWidth || 64; cv.height = img.naturalHeight || 64;
        var gg = cv.getContext('2d');
        gg.imageSmoothingEnabled = false;
        gg.drawImage(img, 0, 0);
        durl = cv.toDataURL('image/png');
      } catch (e) {}
      setObj(img, slimFlag);
      try { localStorage.setItem(skinKey, JSON.stringify({ d: durl })); } catch (e) {}
      try { localStorage.setItem(slimKey, JSON.stringify({ s: slimFlag })); } catch (e) {}
      try { localStorage.removeItem('mcSkin3D_' + nameKey); } catch (e) {}
    } catch (e) { console.warn('mla3d', e); }
  }

  var nameEditing = false;
  function nameShowMode() {
    nameEditing = false;
    var e = $('mla-name-edit');
    if (e) { e.setAttribute('title', '修改玩家名'); e.innerHTML = '<i class="fa-solid fa-pen"></i>'; }
    var inp = $('mla-offline-name');
    if (inp) { inp.classList.remove('editing'); inp.readOnly = true; inp.value = mcOfflineName; inp.placeholder = mcOfflineName ? '' : '未设置'; }
  }
  function nameEditMode() {
    nameEditing = true;
    var e = $('mla-name-edit');
    if (e) { e.setAttribute('title', '保存'); e.innerHTML = '<i class="fa-solid fa-check"></i>'; }
    var inp = $('mla-offline-name');
    if (inp) { inp.placeholder = '输入玩家名'; inp.classList.add('editing'); inp.readOnly = false; inp.value = mcOfflineName; inp.focus(); inp.select(); }
  }
  function nameSave() {
    var inp = $('mla-offline-name');
    var v = inp ? (inp.value || '').trim().slice(0, 16) : '';
    if (v) try { localStorage.setItem('mcOfflineName', v); } catch (e) {}
    mcOfflineName = v;
    headAvatar($('mla-offline-avatar'), 'steve');
    nameShowMode();
  }

  function launchVersion(folder, vid, btnEl) {
    if (!vid || !folder) return;
    if (mcRunIsOn(folder, vid)) { toast('提示', '该实例正在运行中', 'info', 2500, false); return; }
    var isOnline = false, uname = '', pid = '', atk = '';
    try {
      if (localStorage.getItem('mcAccountTab') === 'microsoft') {
        var prof = JSON.parse(localStorage.getItem('mcMsProfile') || 'null');
        if (prof && prof.username) { isOnline = true; uname = prof.username; pid = prof.id || ''; atk = prof.accessToken || ''; }
      }
    } catch (e) {}
    if (!uname) uname = mcOfflineName;
    if (!uname) { toast('提示', '请先设置离线玩家名或登录正版账户', 'warning', 4000, true); return; }
    if (!API.mcLaunchInstance) return;
    toast('启动中', '正在启动 ' + vid + ' ...', 'info', 3000, false);
    API.mcLaunchInstance({ folderPath: folder, versionId: vid, username: uname, isOnline: isOnline, profileId: pid, accessToken: atk }).then(function (res) {
      if (res && res.ok) {
        try { localStorage.setItem('mcLastLaunch', JSON.stringify({ folder: folder, version: vid, time: Date.now() })); } catch (e) {}
        try {
          var lts = JSON.parse(localStorage.getItem('mcLaunchTimes') || '{}') || {};
          lts[String(folder) + '|' + String(vid)] = Date.now();
          localStorage.setItem('mcLaunchTimes', JSON.stringify(lts));
        } catch (e) {}
        renderLast();
        mcRunningRefresh();
        mcLaunchingKeys[mcRunK(folder, vid)] = true;
        try { applyRunningState(); } catch (e) {}
      } else if (!(typeof window.mlaHandleLaunchNeedJava === 'function' && window.mlaHandleLaunchNeedJava(res, function () { launchVersion(folder, vid, btnEl); }))) {
        toast('启动失败', (res && res.msg) || '未知错误', 'error', 5000, true);
      }
    });
  }

  // ==================== Minecraft 运行中实例 ====================
  var mcRunningMap = {};
  var mcLaunchingKeys = {}; // 已启动但游戏窗口尚未创建的实例（按钮显示「正在启动...」）
  var mcRunLogState = { key: '', logFile: '', offset: 0, timer: null, busy: false };

  function mcRunK(folder, vid) { return String(folder || '') + '|' + String(vid || ''); }
  function mcRunIsOn(folder, vid) { return !!mcRunningMap[mcRunK(folder, vid)]; }

  if (API && typeof API.onLaunchWindowReady === 'function') {
    API.onLaunchWindowReady(function (d) {
      if (!d) return;
      var k = mcRunK(d.folder || mcActiveFolder, d.versionId || '');
      if (mcLaunchingKeys[k]) {
        delete mcLaunchingKeys[k];
        try { applyRunningState(); } catch (e) {}
      }
    });
  }

  function mcRunningRefresh() {
    if (!API || !API.mcRunningList) return;
    API.mcRunningList().then(function (list) {
      mcRunningMap = {};
      (list || []).forEach(function (it) { if (it && it.key) mcRunningMap[it.key] = it; });
      Object.keys(mcLaunchingKeys).forEach(function (k) { if (!mcRunningMap[k]) delete mcLaunchingKeys[k]; });
      renderRunningCard();
      applyRunningState();
    }).catch(function () {});
  }

  function applyRunningState() {
    var list = $('mla-instance-list');
    if (list) {
      Array.prototype.forEach.call(list.querySelectorAll('.mla-instance-item'), function (item) {
        var vid = item.getAttribute('data-vid') || '';
        var btn = item.querySelector('.mla-instance-item-launch');
        if (!btn) return;
        var on = mcRunIsOn(mcActiveFolder, vid);
        var launching = !!mcLaunchingKeys[mcRunK(mcActiveFolder, vid)];
        btn.textContent = launching ? '正在启动...' : (on ? '停止运行' : '启动');
        btn.disabled = false;
        btn.classList.toggle('is-running', on || launching);
      });
    }
    var lastBox = $('mla-last');
    if (lastBox) {
      var rb = lastBox.querySelector('.mla-last-relaunch');
      if (rb) {
        var f = rb.getAttribute('data-folder') || mcActiveFolder || '';
        var v = rb.getAttribute('data-vid') || '';
        var on2 = mcRunIsOn(f, v);
        var launching2 = !!mcLaunchingKeys[mcRunK(f, v)];
        rb.textContent = launching2 ? '正在启动...' : (on2 ? '停止运行' : '继续游玩');
        rb.disabled = false;
        rb.classList.toggle('is-running', on2 || launching2);
      }
    }
  }

  function mcStopWithConfirm(key, vid) {
    var rec = key ? mcRunningMap[key] : null;
    window.showConfirm('强制停止', '是否强制停止游戏?通常只在游戏卡死状态才会使用强制停止功能，是否强制停止?').then(function (ok) {
      if (!ok || !API || !API.mcStopInstance) return;
      API.mcStopInstance({ key: key }).then(function (r) {
        if (r && r.ok) {
          delete mcLaunchingKeys[key];
          toast('已停止', '已强制停止 ' + (vid || (rec && rec.versionId) || ''), 'info', 2500, false);
          mcRunningRefresh();
        } else {
          toast('停止失败', (r && r.msg) || '未知错误', 'error', 3000, true);
        }
      });
    });
  }

  function renderRunningCard() {
    var box = $('mla-running-list');
    if (!box) return;
    var keys = Object.keys(mcRunningMap);
    if (!keys.length) { box.innerHTML = '<div class="mla-running-empty">暂无正在运行的实例</div>'; return; }
    keys.sort(function (a, b) { return (mcRunningMap[a].startedAt || 0) - (mcRunningMap[b].startedAt || 0); });
    var html = '';
    keys.forEach(function (k) {
      var r = mcRunningMap[k] || {};
      html += '<div class="mla-running-row" data-key="' + mlaEsc(k) + '" data-folder="' + mlaEsc(r.folder || '') + '">' +
        '<span class="mla-running-dot"></span>' +
        '<div class="mla-running-info">' +
          '<div class="mla-running-name">' + mlaEsc(r.versionId || '') + '</div>' +
          '<div class="mla-running-sub" title="' + mlaEsc(r.folder || '') + '">' + mlaEsc(r.folder || '') + (r.startedAt ? ' · ' + mlaEsc(mlaFmtTime(r.startedAt)) : '') + '</div>' +
        '</div>' +
        '<div class="mla-running-actions">' +
          '<button type="button" class="mla-running-act mla-running-open" title="打开实例文件夹"><i class="fa-solid fa-folder-open"></i></button>' +
          '<button type="button" class="mla-running-act mla-running-log" title="显示日志"><i class="fa-solid fa-file-lines"></i></button>' +
          '<button type="button" class="mla-running-act mla-running-stop" title="强制停止"><i class="fa-solid fa-stop"></i></button>' +
        '</div>' +
      '</div>';
    });
    box.innerHTML = html;
  }

  function openMcLogPage(rec) {
    var page = $('mla-log-page');
    if (!page || !rec) return;
    mcRunLogState.key = rec.key || '';
    mcRunLogState.logFile = rec.logFile || '';
    mcRunLogState.offset = 0;
    mcRunLogState.busy = false;
    var body = $('mla-log-body');
    if (body) body.textContent = '';
    var title = $('mla-log-title');
    if (title) title.textContent = 'Minecraft 日志 · ' + (rec.versionId || '');
    var st = $('mla-log-status');
    if (st) { st.textContent = '正在加载日志...'; st.classList.remove('mla-log-exited'); }
    page.style.display = 'flex';
    if (mcRunLogState.timer) { clearInterval(mcRunLogState.timer); mcRunLogState.timer = null; }
    pullMcRunningLog(true);
    mcRunLogState.timer = setInterval(function () { pullMcRunningLog(false); }, 500);
  }

  function closeMcLogPage() {
    var page = $('mla-log-page');
    if (page) page.style.display = 'none';
    if (mcRunLogState.timer) { clearInterval(mcRunLogState.timer); mcRunLogState.timer = null; }
  }

  function pullMcRunningLog(first) {
    if (!API || !API.mcReadLog || mcRunLogState.busy) return;
    mcRunLogState.busy = true;
    var payload = { key: mcRunLogState.key, logFile: mcRunLogState.logFile, offset: mcRunLogState.offset };
    if (first) payload.tail = true;
    API.mcReadLog(payload).then(function (r) {
      mcRunLogState.busy = false;
      if (!r) return;
      if (typeof r.nextOffset === 'number') mcRunLogState.offset = r.nextOffset;
      if (r.text) appendMcLogText(r.text);
      var st = $('mla-log-status');
      if (st) {
        if (r.running) { st.textContent = '正在运行中...'; st.classList.remove('mla-log-exited'); }
        else if (r.exited) {
          st.textContent = '进程已退出' + (r.exitCode !== null && r.exitCode !== undefined ? '（退出码 ' + r.exitCode + '）' : '');
          st.classList.add('mla-log-exited');
        } else { st.textContent = '正在读取日志...'; }
      }
      if (!r.running && r.exited) {
        if (mcRunLogState.timer) { clearInterval(mcRunLogState.timer); mcRunLogState.timer = null; }
        mcRunningRefresh();
      } else if (r.text && r.nextOffset < (r.total || 0)) {
        setTimeout(function () { pullMcRunningLog(false); }, 30);
      }
    }).catch(function () { mcRunLogState.busy = false; });
  }

  function appendMcLogText(text) {
    var body = $('mla-log-body');
    if (!body) return;
    body.textContent += text;
    if (body.textContent.length > 800000) body.textContent = body.textContent.slice(-700000);
    var auto = $('mla-log-autoscroll');
    if (!auto || auto.checked) body.scrollTop = body.scrollHeight;
  }

  function initMcRunning() {
    if (!API) return;
    if (API.onMcRunningChanged) {
      try { API.onMcRunningChanged(function () { mcRunningRefresh(); }); } catch (e) {}
    }
    mcRunningRefresh();
    var back = $('mla-log-back');
    if (back) back.addEventListener('click', function () { closeMcLogPage(); });
    var runBox = $('mla-running-list');
    if (runBox) runBox.addEventListener('click', function (e) {
      var row = e.target && e.target.closest ? e.target.closest('.mla-running-row') : null;
      if (!row) return;
      var key = row.getAttribute('data-key') || '';
      var rec = mcRunningMap[key] || null;
      if (e.target.closest('.mla-running-open')) {
        var folder = row.getAttribute('data-folder') || (rec && rec.folder) || '';
        if (folder && API.mcOpenInstanceFolder) {
          API.mcOpenInstanceFolder(folder).then(function (r) {
            if (r && r.ok === false) toast('提示', r.msg || '打开失败', 'warning', 3000, true);
          });
        }
        return;
      }
      if (e.target.closest('.mla-running-log')) { openMcLogPage(rec); return; }
      if (e.target.closest('.mla-running-stop')) { mcStopWithConfirm(key, rec && rec.versionId); }
    });
  }

  function openInstanceJavaConfig(vid) {
    if (!vid || !mcActiveFolder) return;
    var oldMask = document.getElementById('mla-java-config-mask');
    if (oldMask) oldMask.remove();
    if (!API.mcGetInstanceJava) { toast('提示', '当前环境不支持配置 Java', 'warning', 3000, true); return; }
    API.mcGetInstanceJava({ folderPath: mcActiveFolder, versionId: vid }).then(function (r) {
      if (!r || !r.ok) { toast('失败', (r && r.msg) || '读取 Java 配置失败', 'error', 3000, true); return; }
      buildJavaModal(vid, r.javaList || [], r.javaHome || '');
    }).catch(function () { toast('失败', '读取 Java 配置失败', 'error', 3000, true); });
    function buildJavaModal(vid2, list, javaHome) {
      var mask = document.createElement('div');
      mask.id = 'mla-java-config-mask';
      mask.className = 'modal-overlay show';
      mask.innerHTML = '<div class="modal-content" style="min-width:460px;max-width:560px;width:auto;overflow:visible;">' +
        '<h3>实例配置 · ' + mlaEsc(vid2) + '</h3>' +
        '<div style="display:flex;align-items:center;gap:10px;margin-bottom:16px;">' +
          '<span style="flex:0 0 auto;font-size:13px;">Java 版本</span>' +
          '<div class="ip-selector-w" id="mla-java-cfg-w" style="flex:1;min-width:0;">' +
            '<button type="button" class="ip-selector-btn" id="mla-java-cfg-btn"><span class="ip-selector-val">自动选择（按实例版本匹配）</span><i class="fa-solid fa-chevron-down"></i></button>' +
            '<div class="ip-selector-menu" id="mla-java-cfg-menu" style="display:none;"></div>' +
          '</div>' +
        '</div>' +
        '<div class="modal-actions" style="display:flex;align-items:center;gap:8px;">' +
          '<button type="button" class="btn btn-outline" id="mla-java-cfg-pick" style="margin-right:auto;"><i class="fa-solid fa-folder-open"></i> 选择目录…</button>' +
          '<button type="button" class="btn btn-outline" id="mla-java-cfg-cancel">取消</button>' +
          '<button type="button" class="btn btn-primary" id="mla-java-cfg-ok">保存</button>' +
        '</div></div>';
      document.body.appendChild(mask);
      var items = [{ value: '', label: '自动选择（按实例版本匹配）' }];
      var cur = String(javaHome || '');
      var curLower = cur.toLowerCase();
      var found = false;
      for (var i = 0; i < list.length; i++) {
        var j = list[i];
        if (!j || !j.home) continue;
        var lab = (j.ver || 'Java ' + (j.major || '?')) + ' - ' + j.home;
        items.push({ value: j.home, label: lab });
        if (curLower && String(j.home).toLowerCase() === curLower) found = true;
      }
      if (cur && !found) items.push({ value: cur, label: '手动 - ' + cur });
      var curVal = cur;
      var btn = mask.querySelector('#mla-java-cfg-btn');
      var menu = mask.querySelector('#mla-java-cfg-menu');
      var valEl = btn.querySelector('.ip-selector-val');
      var findLabel = function (v) {
        var lv = String(v || '').toLowerCase();
        for (var k = 0; k < items.length; k++) { if (String(items[k].value).toLowerCase() === lv) return items[k].label; }
        return v ? ('手动 - ' + v) : '自动选择（按实例版本匹配）';
      };
      var renderMenu = function () {
        var html = '';
        for (var k = 0; k < items.length; k++) {
          html += '<div class="ip-selector-opt' + (String(items[k].value).toLowerCase() === String(curVal).toLowerCase() ? ' active' : '') + '" data-idx="' + k + '">' + mlaEsc(items[k].label) + '</div>';
        }
        menu.innerHTML = html;
        valEl.textContent = findLabel(curVal);
      };
      var closeMenu = function () { menu.style.display = 'none'; };
      var close = function () {
        try { mask.remove(); } catch (e) {}
        document.removeEventListener('keydown', onKey);
        document.removeEventListener('click', onDocClick, true);
      };
      var onDocClick = function (ev) {
        var w = mask.querySelector('#mla-java-cfg-w');
        if (w && !w.contains(ev.target)) closeMenu();
      };
      var onKey = function (ev) { if (ev.key === 'Escape') close(); };
      renderMenu();
      document.addEventListener('keydown', onKey);
      document.addEventListener('click', onDocClick, true);
      btn.addEventListener('click', function (ev) {
        ev.stopPropagation();
        if (menu.style.display === 'block') { closeMenu(); return; }
        renderMenu();
        menu.style.display = 'block';
      });
      menu.addEventListener('click', function (ev) {
        var o = ev.target.closest ? ev.target.closest('.ip-selector-opt') : null;
        if (!o) return;
        var idx = parseInt(o.getAttribute('data-idx'), 10);
        if (isNaN(idx) || !items[idx]) return;
        curVal = items[idx].value;
        renderMenu();
        closeMenu();
      });
      mask.addEventListener('click', function (ev) { if (ev.target === mask) close(); });
      mask.querySelector('#mla-java-cfg-cancel').addEventListener('click', close);
      mask.querySelector('#mla-java-cfg-pick').addEventListener('click', function () {
        if (!API.mcPickJavaDir) return;
        API.mcPickJavaDir().then(function (pr) {
          if (!pr || pr.canceled) return;
          if (!pr.ok) { toast('无效目录', pr.msg || '所选目录不是有效的 Java 目录', 'warning', 3500, true); return; }
          var exists = false;
          for (var k = 0; k < items.length; k++) {
            if (String(items[k].value).toLowerCase() === String(pr.home).toLowerCase()) { curVal = items[k].value; exists = true; break; }
          }
          if (!exists) { items.push({ value: pr.home, label: '手动 - ' + pr.home }); curVal = pr.home; }
          renderMenu();
          closeMenu();
        }).catch(function () {});
      });
      mask.querySelector('#mla-java-cfg-ok').addEventListener('click', function () {
        if (!API.mcSetInstanceJava) { close(); return; }
        var val = curVal || '';
        API.mcSetInstanceJava({ folderPath: mcActiveFolder, versionId: vid2, javaHome: val }).then(function (sr) {
          if (!sr || !sr.ok) { toast('失败', (sr && sr.msg) || '保存失败', 'error', 3000, true); return; }
          close();
          toast('已保存', val ? ('实例 ' + vid2 + ' 已指定 Java') : ('实例 ' + vid2 + ' 已改回自动匹配 Java'), 'success', 2200, false);
        }).catch(function () { toast('失败', '保存失败', 'error', 3000, true); });
      });
    }
  }
  function renderInstances() {
    var box = $('mla-instances');
    if (!box) return;
    if (!window._mlaInstPoll) {
      window._mlaInstPoll = setInterval(function () {
        var b = $('mla-instances');
        if (!b || !b.isConnected || !(b.offsetWidth || b.offsetHeight)) {
          clearInterval(window._mlaInstPoll);
          window._mlaInstPoll = null;
          return;
        }
        renderInstances();
      }, 1000);
    }
    var pathEl = $('mla-instance-path');
    if (pathEl) pathEl.textContent = mcActiveFolder || '';
    var list = $('mla-instance-list');
    var empty = $('mla-instance-empty');
    if (!list || !empty) return;
    function showMsg(msg) {
      empty.style.display = 'flex';
      empty.innerHTML = msg;
      list.style.display = 'none';
      list.innerHTML = '';
    }
    if (!mcActiveFolder) { showMsg('请先选择游戏目录'); return; }
    if (!list.children.length) showMsg('正在读取实例...');
    if (!API.mcReadInstances) { showMsg('无法读取实例：环境不支持'); return; }
    API.mcReadInstances(mcActiveFolder).then(function (res) {
      if (!box.isConnected) return;
      if (!res || !res.length) {
        if (empty.style.display !== 'flex' || empty.innerHTML.indexOf('未找到实例') < 0) showMsg('未找到实例，请在 versions 目录下放置版本配置');
        return;
      }
      var sig = [];
      for (var si = 0; si < res.length; si++) sig.push((res[si].id || '') + '\u0000' + (res[si].dir || ''));
      sig.sort();
      var nsig = sig.join('\u0001');
      if (window._mlaInstSig === nsig && list.children.length) return;
      window._mlaInstSig = nsig;
      // 恢复上次选中的实例（若仍存在），否则清空
      var savedSel = '';
      try { savedSel = localStorage.getItem('mcSelVid') || mcSelVid || ''; } catch (ex) { savedSel = mcSelVid || ''; }
      var selFound = false;
      for (var fx = 0; fx < res.length; fx++) { if ((res[fx].id || '') === savedSel) { selFound = true; break; } }
      var selId = selFound ? savedSel : '';
      if (selId) {
        mcSelVid = selId;
      } else {
        mcSelVid = '';
        try { if (savedSel) localStorage.removeItem('mcSelVid'); } catch (ex2) {}
      }
      var html = '';
      for (var i = 0; i < res.length; i++) {
        var v = res[i];
        var on = (v.id === selId) ? ' active' : '';
        html += '<div class="mla-instance-item' + on + '" style="animation-delay:' + (i * 40) + 'ms" data-vid="' + (v.id || '') + '"><i class="fa-solid fa-check mla-instance-check"></i><div class="mla-instance-item-body">' +
          '<div class="mla-instance-item-name">' + (v.id || '') + '</div>' +
          '<div class="mla-instance-item-dir" title="' + (v.dir || '') + '">' + (v.dir || '') + '</div>' +
          '<div class="mla-instance-item-actions"><button type="button" class="mla-instance-item-launch" data-vid="' + (v.id || '') + '">启动</button>' +
          '<button type="button" class="mla-instance-item-gear" data-vid="' + (v.id || '') + '" title="配置 Java"><i class="fa-solid fa-gear"></i></button></div></div></div>';
        mcVerDirMap[v.id] = v.dir;
      }
      mcSelDir = selId ? (mcVerDirMap[selId] || '') : '';
      empty.style.display = 'none';
      list.style.display = 'flex';
      list.innerHTML = html;
      try { applyRunningState(); } catch (e) {}
      renderInstanceMods();
      if (selId && typeof refreshInstanceMods === 'function') { try { refreshInstanceMods(); } catch (e3) {} }
    }).catch(function () { if (box.isConnected) showMsg('读取实例失败'); });
  }
  function renderLast(forceW, forceH) {
    var empty = $('mla-last-empty');
    if (!empty) return;
    var rec = null;
    try { rec = JSON.parse(localStorage.getItem('mcLastLaunch') || 'null'); } catch (e) {}
    if (!rec || !rec.version) { empty.innerHTML = '暂无启动记录'; return; }
    var gw = 4, gh = 2;
    var gc = document.querySelector('.mla-grid-card[data-card="last"]');
    if (gc) { gw = parseInt(gc.getAttribute('data-w') || '4', 10) || 4; gh = parseInt(gc.getAttribute('data-h') || '2', 10) || 2; }
    if (gridCards.last && gridCards.last.w) gw = gridCards.last.w;
    if (gridCards.last && gridCards.last.h) gh = gridCards.last.h;
    if (forceW) gw = forceW;
    if (forceH) gh = forceH;
    var compact = (gh <= 2);
    var swBtn = '<button type="button" class="mla-last-switch" title="切换实例"><i class="fa-solid fa-arrow-right-arrow-left"></i></button>';
    var rlBtn = '<button type="button" class="mla-last-relaunch" data-vid="' + (rec.version || '') + '" data-folder="' + (rec.folder || '') + '">继续游玩</button>';
    var actR = '<div class="mla-last-actions">' + swBtn + rlBtn + '</div>';
    empty.innerHTML = '<div class="mla-last-card' + (compact ? ' compact' : '') + '" data-vid="' + (rec.version || '') + '" data-folder="' + (rec.folder || '') + '">' +
      '<span class="mla-last-name" title="' + (rec.folder || '') + '">' + (rec.version || '') + '</span>' +
      '<div class="mla-last-foot">' +
        '<span class="mla-last-tag">上次启动:</span>' +
        '<span class="mla-last-time">' + mlaFmtTime(rec.time) + '</span>' +
      '</div>' + actR + '</div>';
    try { applyRunningState(); } catch (e) {}
  }
  function mlaFmtTime(t) {
    if (!t) return '';
    var d = new Date(Number(t));
    if (isNaN(d.getTime())) return '';
    function p(n) { return (n < 10 ? '0' : '') + n; }
    return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes());
  }
  function closeLastPicker() {
    var p = $('mla-last-picker');
    if (!p) return;
    p.remove();
  }
  function openLastPicker(btn) {
    var folder = mcActiveFolder;
    if (!folder) { toast('提示', '请先选择游戏目录', 'warning', 3000, false); return; }
    var curVid = mcSelVid;
    var empty = $('mla-last-empty');
    if (empty) {
      var cd = empty.querySelector('.mla-last-card');
      if (cd) curVid = cd.getAttribute('data-vid') || curVid;
    }
    if (!API.mcReadInstances) return;
    API.mcReadInstances(folder).then(function (res) {
      closeLastPicker();
      if (!res || !res.length) { toast('提示', '未找到实例', 'info', 3000, false); return; }
      var wrap = document.createElement('div');
      wrap.id = 'mla-last-picker';
      wrap.className = 'mla-last-picker';
      var html = '';
      for (var i = 0; i < res.length; i++) {
        var v = res[i] && res[i].id ? String(res[i].id) : '';
        if (!v) continue;
        var on = (v === curVid) ? ' active' : '';
        html += '<div class="mla-last-pick-item' + on + '" style="animation-delay:' + (i * 28) + 'ms" data-vid="' + mlaEsc(v) + '"><i class="fa-solid fa-cube"></i><span>' + mlaEsc(v) + '</span>' + (on ? '<i class="fa-solid fa-check"></i>' : '') + '</div>';
      }
      wrap.innerHTML = html;
      document.body.appendChild(wrap);
      var r = btn.getBoundingClientRect();
      var w = wrap.offsetWidth;
      wrap.style.left = Math.max(8, Math.min(r.right - w, window.innerWidth - w - 8)) + 'px';
      wrap.style.top = (r.bottom + 8) + 'px';
      wrap.classList.add('show');
      wrap.addEventListener('click', function (e) {
        var it = e.target.closest ? e.target.closest('.mla-last-pick-item') : null;
        if (!it) return;
        var v = it.getAttribute('data-vid');
        if (!v) return;
        closeLastPicker();
        try { localStorage.setItem('mcLastLaunch', JSON.stringify({ folder: folder, version: v, time: Date.now() })); } catch (ex) {}
        mcSelVid = v;
        try { localStorage.setItem('mcSelVid', v); } catch (ex) {}
        if (mcVerDirMap[v]) mcSelDir = mcVerDirMap[v];
        if (mlaPendingMods.length) { mlaPendingMods = []; renderPendingBar(); }
        renderLast();
        refreshInstanceMods();
        var box = $('mla-instances');
        if (box) {
          var all = box.querySelectorAll('.mla-instance-item');
          Array.prototype.forEach.call(all, function (el) { el.classList.remove('active'); if (el.getAttribute('data-vid') === v) el.classList.add('active'); });
        }
      });
    }).catch(function () {});
  }
  var mcVerDirMap = {};
  var mcSelDir = '';
  function mlaEsc(s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function mlaFmtSize(b) { b = Number(b) || 0; if (b >= 1048576) return (b / 1048576).toFixed(1) + ' MB'; if (b >= 1024) return (b / 1024).toFixed(1) + ' KB'; return b + ' B'; }
  var mlaEnrichBound = false;
  var mlaModRows = [];
  var mlaNameToSlug = {};
  function mlaApplyEnrichedIcons(data) {
    var mods = (data && data.mods) || [];
    if (!mods.length) return;
    var changed = false;
    for (var k = 0; k < mods.length; k++) {
      var sl = mods[k].slug;
      if (mods[k].name) mlaNameToSlug[mods[k].name] = sl;
      if (sl && !mlaInstalledMods[sl]) { mlaInstalledMods[sl] = true; changed = true; }
    }
    if (changed && $('mla-mod-list') && mlaModRows.length) renderModList(mlaModRows);
    var list = $('mla-instmods-list');
    if (!list) return;
    var items = list.querySelectorAll('.mla-mod-item');
    for (var i = 0; i < items.length; i++) {
      var nm = items[i].getAttribute('data-mname');
      if (!nm) continue;
      var found = null;
      for (var j = 0; j < mods.length; j++) {
        if (mods[j].name === nm) { found = mods[j]; break; }
      }
      if (!found || !found.icon) continue;
      var old = items[i].querySelector('.mla-mod-icon-box');
      if (old) old.outerHTML = '<img class="mla-mod-icon-box" src="' + found.icon + '" alt="" onerror="this.style.display=\'none\'">';
    }
  }
  function renderInstanceMods() {
    var list = $('mla-instmods-list');
    if (!list) return;
    if (!mcSelDir) { list.innerHTML = '<div class="mla-mod-empty">请先选择实例</div>'; return; }
    if (!API.mcReadInstanceMods) { list.innerHTML = '<div class="mla-mod-empty">环境不支持</div>'; return; }
    if (!mlaEnrichBound && API.onInstanceModsEnriched) {
      mlaEnrichBound = true;
      API.onInstanceModsEnriched(mlaApplyEnrichedIcons);
    }
    list.innerHTML = '<div class="mla-mod-empty">加载中...</div>';
    API.mcReadInstanceMods(mcSelDir).then(function (r) {
      if (!list.isConnected) return;
      if (!r || !r.ok) { list.innerHTML = '<div class="mla-mod-empty">' + ((r && r.msg) || '加载失败') + '</div>'; return; }
      var mods = r.mods || [];
      if (!mods.length) { list.innerHTML = '<div class="mla-mod-empty">该实例暂无模组</div>'; return; }
      var html = '';
      for (var i = 0; i < mods.length; i++) {
        var m = mods[i];
        var mEnabled = m.enabled !== false;
        var mName = String(m.name).replace(/\.disabled$/i, '');
        html += '<div class="mla-mod-item' + (mEnabled ? '' : ' disabled') + '" data-mname="' + mlaEsc(m.name) + '">' + (m.icon ? '<img class="mla-mod-icon-box" src="' + m.icon + '" alt="" onerror="this.style.display=\'none\'">' : '<i class="fa-solid fa-cube mla-mod-icon-box" style="color:var(--theme,#2a5298);"></i>') + '<div class="mla-mod-item-main">' +
          '<div class="mla-mod-item-name">' + mlaEsc(mName) + '</div>' +
          '<div class="mla-mod-item-desc">' + mlaFmtSize(m.size) + (mEnabled ? '' : '<span class="mla-mod-off">已禁用</span>') + '</div></div>' +
          '<button type="button" class="mla-mod-del" title="删除模组" data-file="' + mlaEsc(m.name) + '"><i class="fa-solid fa-trash"></i></button>' +
          '<label class="switch mla-mod-toggle"><input type="checkbox"' + (mEnabled ? ' checked' : '') + ' data-file="' + mlaEsc(m.name) + '"><span class="slider"></span></label></div>';
      }
      list.innerHTML = html;
    }).catch(function () { if (list.isConnected) list.innerHTML = '<div class="mla-mod-empty">加载失败</div>'; });
  }
  function mlaConfirm(title, message, confirmText) {
    return new Promise(function (resolve) {
      var ov = $('generic-dialog');
      var t = $('generic-dialog-title');
      var m = $('generic-dialog-msg');
      var c = $('generic-dialog-confirm');
      var b = $('generic-dialog-cancel');
      var inEl = $('generic-dialog-input');
      if (!ov || !t || !m || !c || !b) { resolve(confirm(message)); return; }
      t.textContent = title || '提示';
      m.textContent = message || '';
      c.textContent = confirmText || '确定';
      if (inEl) inEl.style.display = 'none';
      b.style.display = '';
      ov.classList.add('show');
      function cleanup(ok) {
        document.removeEventListener('keydown', keyHandler);
        ov.classList.remove('show');
        c.onclick = null; b.onclick = null;
        ov.onclick = null;
        resolve(ok);
      }
      c.onclick = function () { cleanup(true); };
      b.onclick = function () { cleanup(false); };
      ov.onclick = function (e) { if (e.target === ov) cleanup(false); };
      function keyHandler(e) {
        if (e.key === 'Enter') cleanup(true);
        if (e.key === 'Escape') cleanup(false);
      }
      document.addEventListener('keydown', keyHandler);
    });
  }
  function mlaPrompt(title, message, placeholder, valueStr) {
    return new Promise(function (resolve) {
      var ov = $('generic-dialog');
      var t = $('generic-dialog-title');
      var m = $('generic-dialog-msg');
      var c = $('generic-dialog-confirm');
      var b = $('generic-dialog-cancel');
      var inEl = $('generic-dialog-input');
      if (!ov || !t || !m || !c || !b || !inEl) { resolve(null); return; }
      t.textContent = title || '提示';
      m.textContent = message || '';
      c.textContent = '确定';
      inEl.style.display = '';
      inEl.value = valueStr || '';
      inEl.placeholder = placeholder || '';
      ov.classList.add('show');
      inEl.focus();
      function cleanup(val) {
        document.removeEventListener('keydown', keyHandler);
        ov.classList.remove('show');
        c.onclick = null; b.onclick = null;
        ov.onclick = null;
        inEl.style.display = 'none';
        resolve(val);
      }
      function submit() { cleanup(inEl.value); }
      c.onclick = submit;
      b.onclick = function () { cleanup(null); };
      ov.onclick = function (e) { if (e.target === ov) cleanup(null); };
      function keyHandler(e) {
        if (e.key === 'Enter') submit();
        if (e.key === 'Escape') cleanup(null);
      }
      document.addEventListener('keydown', keyHandler);
    });
  }
  var mcModSrc = '';
  try { mcModSrc = localStorage.getItem('mcModSrc') || ''; } catch (e) {}
  var mcModSrcName = function (v) {
    if (v === 'curseforge') return 'CurseForge';
    if (v === 'modrinth') return 'Modrinth';
    return '全部';
  };
  function setModSrc(v, reload) {
    mcModSrc = v || 'all';
    try { localStorage.setItem('mcModSrc', mcModSrc); } catch (e) {}
    var btn = $('mla-mod-source-toggle');
    if (btn) btn.textContent = mcModSrcName(mcModSrc);
    var opts = document.querySelectorAll('.mla-mod-opt');
    for (var i = 0; i < opts.length; i++) opts[i].classList.toggle('active', opts[i].getAttribute('data-val') === mcModSrc);
    if (reload) fetchModList();
  }
  function toggleModMenu(show) {
    var menu = $('mla-mod-menu');
    if (!menu) return;
    if (typeof show === 'boolean') {
      if (show) { menu.classList.remove('closing'); menu.style.display = 'block'; }
      else hideModMenu();
    } else if (menu.style.display === 'block') {
      hideModMenu();
    } else {
      menu.classList.remove('closing');
      menu.style.display = 'block';
    }
  }
  function hideModMenu() {
    var menu = $('mla-mod-menu');
    if (!menu || menu.style.display !== 'block' || menu.classList.contains('closing')) return;
    menu.classList.add('closing');
    menu.addEventListener('animationend', function () {
      menu.classList.remove('closing');
      menu.style.display = 'none';
    }, { once: true });
  }
  function fetchModList() {
    var list = $('mla-mod-list');
    if (!list) return;
    var src = mcModSrc || 'all';
    var key = '';
    try { key = localStorage.getItem('mcCurseKey') || ''; } catch (e) {}
    list.innerHTML = '<div class="mla-mod-empty">加载中...</div>';
    if (!API.mcFetchMods) { list.innerHTML = '<div class="mla-mod-empty">环境不支持</div>'; return; }
    if (!mlaEnrichBound && API.onInstanceModsEnriched) {
      mlaEnrichBound = true;
      API.onInstanceModsEnriched(mlaApplyEnrichedIcons);
    }
    API.mcFetchMods({ source: src, apiKey: key, page: mlaModPage, query: mlaModQuery }).then(function (r) {
      if (!list.isConnected) return;
      if (!r || !r.ok) { list.innerHTML = '<div class="mla-mod-empty">' + ((r && r.msg) || '加载失败') + '</div>'; return; }
      mlaModRows = r.rows || [];
      mlaModTotal = r.total || 0;
      var doRender = function () { renderModList(mlaModRows); renderModPager(); };
      if (mcSelDir && API.mcReadInstanceMods) {
        API.mcReadInstanceMods(mcSelDir).then(function () { mlaInstalledMods = {}; doRender(); })
          .catch(function () { mlaInstalledMods = {}; doRender(); });
      } else { mlaInstalledMods = {}; doRender(); }
    }).catch(function () { if (list.isConnected) list.innerHTML = '<div class="mla-mod-empty">加载失败</div>'; });
  }
  function refreshInstanceMods() {
    if (!mcSelDir || !API.mcReadInstanceMods) { renderInstanceMods(); return; }
    API.mcReadInstanceMods(mcSelDir).then(function (r) {
      var mods = (r && r.mods) || [];
      mlaInstalledMods = {};
      for (var k = 0; k < mods.length; k++) {
        var sl = mods[k].slug;
        if (sl) { mlaInstalledMods[sl] = true; if (mods[k].name) mlaNameToSlug[mods[k].name] = sl; }
      }
      if ($('mla-mod-list') && mlaModRows.length) renderModList(mlaModRows);
      renderInstanceMods();
    }).catch(function () { mlaInstalledMods = {}; renderInstanceMods(); });
  }
  function mlaPendingHas(slug) {
    for (var i = 0; i < mlaPendingMods.length; i++) if (mlaPendingMods[i].slug === slug) return true;
    return false;
  }
  function mlaPendingToggle(m) {
    if (!m || !m.slug) return;
    for (var i = 0; i < mlaPendingMods.length; i++) {
      if (mlaPendingMods[i].slug === m.slug) { mlaPendingMods.splice(i, 1); return; }
    }
    mlaPendingMods.push({ slug: m.slug, name: m.name || m.slug, icon: m.icon || '' });
  }
  function mlaPrefetchPendingScan() {
    if (mlaPrefetchTimer) clearTimeout(mlaPrefetchTimer);
    mlaPrefetchTimer = setTimeout(function () {
      mlaPrefetchTimer = null;
      if (!mlaPendingMods.length || !mcSelVid || !mcSelDir || !API.mcScanModDeps) return;
      try {
        API.mcScanModDeps({
          slugs: mlaPendingMods.map(function (x) { return x.slug; }),
          exclude: [],
          versionDir: mcSelDir,
          gameVersion: mcSelVid
        }).catch(function () {});
      } catch (e) {}
    }, 250);
  }
  function renderPendingBar() {
    var bar = $('mla-mod-pending');
    if (!bar) {
      var pg = $('page-minecraft');
      if (!pg) return;
      bar = document.createElement('div');
      bar.id = 'mla-mod-pending';
      bar.className = 'mla-mod-pending';
      pg.appendChild(bar);
    } else if (bar.parentNode && bar.parentNode.id !== 'page-minecraft') {
      var pg2 = $('page-minecraft');
      if (pg2) pg2.appendChild(bar);
    }
    if (!mlaPendingMods.length) { bar.classList.remove('show'); return; }
    var show = mlaPendingMods.slice(0, 3);
    var icons = '';
    for (var i = 0; i < show.length; i++) {
      var it = show[i];
      var inner = it.icon
        ? '<img src="' + mlaEsc(it.icon) + '" alt="" onerror="this.style.display=\'none\'">'
        : '<i class="fa-solid fa-cube"></i>';
      icons += '<span class="mla-mod-pending-icon" style="z-index:' + (10 - i) + '">' + inner + '</span>';
    }
    var first = mlaPendingMods[0];
    var txt = mlaPendingMods.length > 1
      ? ('将要安装 ' + (first.name || first.slug) + ' 等 ' + mlaPendingMods.length + ' 个模组')
      : ('将要安装 ' + (first.name || first.slug));
    var names = mlaPendingMods.map(function (x) { return x.name || x.slug; }).join('、');
    bar.innerHTML = '<div class="mla-mod-pending-icons">' + icons + '</div>' +
      '<div class="mla-mod-pending-text" title="' + mlaEsc(names) + '">' + mlaEsc(txt) + '</div>' +
      '<button type="button" class="mla-mod-pending-cancel" id="mla-mod-pending-cancel">取消</button>' +
      '<button type="button" class="mla-mod-pending-install" id="mla-mod-pending-install">安装</button>';
    var btn = bar.querySelector('#mla-mod-pending-install');
    if (btn) btn.addEventListener('click', function () { openModScanDialog(); });
    var cbtn = bar.querySelector('#mla-mod-pending-cancel');
    if (cbtn) cbtn.addEventListener('click', function () {
      mlaPendingMods = [];
      renderPendingBar();
      if ($('mla-mod-list') && mlaModRows.length) renderModList(mlaModRows);
    });
    bar.classList.add('show');
  }
  function closeModScanDialog() {
    mlaScanToken++;
    var ov = $('mla-mod-scan-ov');
    if (!ov) return;
    ov.classList.remove('show');
    setTimeout(function () { try { ov.remove(); } catch (e) {} }, 220);
  }
  function mlaIsDependencyInstalled(m) {
    if (!m) return false;
    if (m.slug && mlaInstalledMods[m.slug]) return true;
    if (m.filename && mlaNameToSlug && mlaNameToSlug[m.filename]) return true;
    return false;
  }
  function mlaInstallMods(slugList, modsList, excludeList) {
    if (!API.mcInstallMod || !slugList || !slugList.length) return;
    API.mcInstallMod({ slug: slugList[0], slugs: slugList, exclude: excludeList || [], versionDir: mcSelDir, gameVersion: mcSelVid }).then(function (r) {
      var fileSlug = {};
      if (Array.isArray(modsList)) {
        for (var mi = 0; mi < modsList.length; mi++) {
          if (modsList[mi] && modsList[mi].filename && modsList[mi].slug) fileSlug[modsList[mi].filename] = modsList[mi].slug;
        }
      }
      var added = (r && r.added) || [];
      for (var ai = 0; ai < added.length; ai++) {
        var sl = fileSlug[added[ai]];
        if (sl) { mlaNameToSlug[added[ai]] = sl; mlaInstalledMods[sl] = true; }
      }
      if (r && r.ok) {
        for (var i = 0; i < slugList.length; i++) mlaInstalledMods[slugList[i]] = true;
        refreshInstanceMods();
        if ($('mla-mod-list') && mlaModRows.length) renderModList(mlaModRows);
        toast('安装完成', (added.length ? ('已安装 ' + added.length + ' 个文件') : (r.msg || '安装完成')), 'success', 4000, false);
      } else {
        if (added.length) { refreshInstanceMods(); if ($('mla-mod-list') && mlaModRows.length) renderModList(mlaModRows); }
        toast('安装失败', (r && r.msg) || '未知错误', 'error', 5000, true);
      }
    }).catch(function (err) {
      toast('安装失败', (err && err.message) || '未知错误', 'error', 5000, true);
    });
  }
  function openModScanDialog() {
    if (!mlaPendingMods.length) return;
    if (!mcSelVid || !mcSelDir) { toast('提示', '请先选择实例', 'warning', 3000, false); return; }
    var oldOv = $('mla-mod-scan-ov');
    if (oldOv) { try { oldOv.remove(); } catch (e) {} }
    var token = ++mlaScanToken;
    var scanRoots = mlaPendingMods.map(function (x) { return x.slug; });
    var scanExclude = [];
    var scanRes = null;
    var scanning = false;
    var ov = document.createElement('div');
    ov.id = 'mla-mod-scan-ov';
    ov.className = 'modal-overlay mla-scan-ov';
    ov.innerHTML = '<div class="modal-content mla-scan-dlg">' +
      '<h3>安装模组</h3>' +
      '<div class="mla-scan-body" id="mla-scan-body"></div>' +
      '<div class="modal-actions">' +
        '<button type="button" class="btn btn-outline" id="mla-scan-cancel">取消</button>' +
        '<button type="button" class="btn btn-primary" id="mla-scan-confirm" disabled>安装</button>' +
      '</div>' +
    '</div>';
    document.body.appendChild(ov);
    if (window.requestAnimationFrame) requestAnimationFrame(function () { if (token === mlaScanToken) ov.classList.add('show'); });
    else ov.classList.add('show');
    var body = ov.querySelector('#mla-scan-body');
    var cancelBtn = ov.querySelector('#mla-scan-cancel');
    var confirmBtn = ov.querySelector('#mla-scan-confirm');
    cancelBtn.addEventListener('click', function () { closeModScanDialog(); });
    ov.addEventListener('click', function (e) { if (e.target === ov) closeModScanDialog(); });

    function pendingRootsMods() {
      var list = [];
      for (var i = 0; i < mlaPendingMods.length; i++) {
        if (scanRoots.indexOf(mlaPendingMods[i].slug) >= 0) list.push(mlaPendingMods[i]);
      }
      return list;
    }
    function isExcluded(m) {
      var sl = String(m.slug || '').toLowerCase();
      var pid = String(m.projectId || '').toLowerCase();
      for (var ei = 0; ei < scanExclude.length; ei++) {
        var ex = String(scanExclude[ei]).toLowerCase();
        if (ex && (ex === sl || ex === pid)) return true;
      }
      return false;
    }
    function renderScanning(prev) {
      var items = [];
      if (prev && Array.isArray(prev.mods) && prev.mods.length) {
        for (var i = 0; i < prev.mods.length; i++) {
          var pm = prev.mods[i];
          if (isExcluded(pm)) continue;
          if (pm.isRoot && scanRoots.indexOf(pm.slug) < 0) continue;
          items.push(pm);
        }
      }
      if (!items.length) items = pendingRootsMods();
      var html = '<div class="mla-scan-list">';
      for (var k = 0; k < items.length; k++) {
        var it = items[k];
        html += '<div class="mla-scan-item scanning">' +
          (it.icon ? '<img src="' + mlaEsc(it.icon) + '" alt="" onerror="this.style.display=\'none\'">' : '<i class="fa-solid fa-cube mla-scan-item-ph"></i>') +
          '<span class="mla-scan-item-name">' + mlaEsc(it.name || it.slug) + '</span>' +
          '</div>';
      }
      html += '</div><div class="mla-scan-scanning"><i class="fa-solid fa-spinner fa-spin"></i><span>正在扫描模组依赖...</span></div>';
      body.innerHTML = html;
    }
    function renderScanResult(r) {
      var mods = r.mods || [];
      var depsN = r.deps || 0;
      var loaderMap = { fabric: 'Fabric', forge: 'Forge', neoforge: 'NeoForge', quilt: 'Quilt', vanilla: '原版' };
      var loaderTxt = loaderMap[String(r.loader || '').toLowerCase()] || String(r.loader || '');
      var html = '<div class="mla-scan-summary"><i class="fa-solid fa-circle-check"></i><span>共 ' + mods.length + ' 个模组' + (depsN ? '（含 ' + depsN + ' 个前置）' : '') + (loaderTxt ? ' · 加载器: ' + mlaEsc(loaderTxt) : '') + '</span></div><div class="mla-scan-list">';
      for (var i = 0; i < mods.length; i++) {
        var m = mods[i];
        var preIns = !!(m.dependency && mlaIsDependencyInstalled(m));
        html += '<div class="mla-scan-item' + (m.dependency ? ' dep' : '') + (preIns ? ' pre-installed' : '') + (m.matched === false ? ' mismatch' : '') + '">' +
          (m.icon ? '<img src="' + mlaEsc(m.icon) + '" alt="" onerror="this.style.display=\'none\'">' : '<i class="fa-solid fa-cube mla-scan-item-ph"></i>') +
          '<span class="mla-scan-item-name" title="' + mlaEsc(m.filename || '') + '">' + mlaEsc(m.name || m.slug) + '</span>' +
          (m.matched === false ? '<span class="mla-scan-mismatch-tag">不匹配</span>' : '') +
          (m.dependency ? (preIns ? '<span class="mla-scan-dep-tag installed">前置已安装</span>' : '<span class="mla-scan-dep-tag">前置</span>') : '') +
          (preIns ? '' : '<button type="button" class="mla-scan-remove" data-slug="' + mlaEsc(m.slug || '') + '" data-pid="' + mlaEsc(m.projectId || '') + '" data-root="' + (m.isRoot ? '1' : '0') + '" title="移除此模组，不安装"><i class="fa-solid fa-xmark"></i></button>') +
          '</div>';
      }
      html += '</div>';
      if (r.skipped && r.skipped.length) html += '<div class="mla-scan-warn">未找到：' + mlaEsc(r.skipped.join('；')) + '</div>';
      body.innerHTML = html;
    }
    function startScan() {
      if (token !== mlaScanToken) return;
      if (!scanRoots.length) { closeModScanDialog(); return; }
      scanning = true;
      confirmBtn.disabled = true;
      var prev = scanRes;
      scanRes = null;
      renderScanning(prev);
      API.mcScanModDeps({ slugs: scanRoots.slice(), exclude: scanExclude.slice(), versionDir: mcSelDir, gameVersion: mcSelVid }).then(function (r) {
        if (token !== mlaScanToken) return;
        scanning = false;
        if (!r || !r.ok) {
          body.innerHTML = '<div class="mla-scan-error"><i class="fa-solid fa-circle-exclamation"></i><span>' + mlaEsc((r && r.msg) || '扫描依赖失败') + '</span></div>';
          confirmBtn.disabled = true;
          return;
        }
        scanRes = r;
        renderScanResult(r);
        confirmBtn.disabled = false;
      }).catch(function (e) {
        if (token !== mlaScanToken) return;
        scanning = false;
        body.innerHTML = '<div class="mla-scan-error"><i class="fa-solid fa-circle-exclamation"></i><span>扫描失败：' + mlaEsc((e && e.message) || '未知错误') + '</span></div>';
        confirmBtn.disabled = true;
      });
    }

    body.addEventListener('click', function (e) {
      var rb = e.target.closest ? e.target.closest('.mla-scan-remove') : null;
      if (!rb || scanning) return;
      var slug = rb.getAttribute('data-slug') || '';
      var pid = rb.getAttribute('data-pid') || '';
      var isRoot = rb.getAttribute('data-root') === '1';
      if (slug && scanExclude.indexOf(slug) < 0) scanExclude.push(slug);
      if (pid && scanExclude.indexOf(pid) < 0) scanExclude.push(pid);
      if (isRoot) {
        mlaPendingMods = mlaPendingMods.filter(function (x) { return x.slug !== slug; });
        scanRoots = scanRoots.filter(function (x) { return x !== slug; });
        renderPendingBar();
        if ($('mla-mod-list') && mlaModRows.length) renderModList(mlaModRows);
      }
      if (!scanRoots.length) { closeModScanDialog(); return; }
      startScan();
    });

    confirmBtn.addEventListener('click', function () {
      if (confirmBtn.disabled || scanning || !scanRes) return;
      var doInstall = function () {
        if (confirmBtn.disabled || scanning) return;
        confirmBtn.disabled = true;
        var installSlugs = scanRoots.slice();
        var installMods = (scanRes && scanRes.mods) || [];
        var excludeList = scanExclude.slice();
        for (var exi = 0; exi < installMods.length; exi++) {
          var em = installMods[exi];
          if (!em || !em.dependency || !mlaIsDependencyInstalled(em)) continue;
          if (em.slug && excludeList.indexOf(em.slug) < 0) excludeList.push(em.slug);
          if (em.projectId && excludeList.indexOf(em.projectId) < 0) excludeList.push(em.projectId);
        }
        closeModScanDialog();
        mlaPendingMods = [];
        renderPendingBar();
        if ($('mla-mod-list') && mlaModRows.length) renderModList(mlaModRows);
        mlaInstallMods(installSlugs, installMods, excludeList);
      };
      var mism = (scanRes && scanRes.mismatched) || [];
      if (mism.length) {
        mlaConfirm('该模组没有与当前版本匹配的版本', '是否安装首选模组版本?(可能会导致你的实例启动出错)', '强制安装').then(function (ok) {
          if (ok) doInstall();
        });
      } else {
        doInstall();
      }
    });

    if (!API.mcScanModDeps) {
      body.innerHTML = '<div class="mla-scan-error"><i class="fa-solid fa-circle-exclamation"></i><span>当前环境不支持扫描依赖</span></div>';
      return;
    }
    startScan();
  }
  function renderModList(rows) {
    var list = $('mla-mod-list');
    if (!list) return;
    renderPendingBar();
    if (!rows || !rows.length) { list.innerHTML = '<div class="mla-mod-empty">暂无模组</div>'; return; }
    var html = '';
    for (var i = 0; i < rows.length; i++) {
      var m = rows[i];
      var srcTxt = m.source === 'curseforge' ? 'CurseForge' : 'Modrinth';
      var isIns = !!m.slug && !!mlaInstalledMods[m.slug];
      var isPend = !!m.slug && mlaPendingHas(m.slug);
      var btnCls = 'mla-mod-install-btn' + (isIns ? ' installed' : (isPend ? ' selected' : ''));
      var btnTxt = isIns ? '已安装' : (isPend ? '已选' : '安装');
      var btnTitle = isIns ? '' : (isPend ? '点击取消选择' : '');
      html += '<div class="mla-mod-item' + (isIns ? ' installed' : (isPend ? ' pending' : '')) + '" data-slug="' + (m.slug || '') + '">' +
        '<img src="' + (m.icon || '') + '" alt="" onerror="this.style.display=\'none\'">' +
        '<div class="mla-mod-item-main">' +
        '<div class="mla-mod-item-name">' + (m.name || '') + '<span class="mla-mod-item-srctag">' + srcTxt + '</span></div>' +
        '<div class="mla-mod-item-desc">' + (m.description || '') + '</div></div>' +
        '<button type="button" class="' + btnCls + '" data-slug="' + (m.slug || '') + '"' + (isIns ? ' disabled' : '') + (btnTitle ? ' title="' + btnTitle + '"' : '') + '>' + btnTxt + '</button></div>';
    }
    list.innerHTML = html;
  }
  function renderModPager() {
    var box = $('mla-mod-pg-nums');
    if (!box) return;
    var totalPages = Math.max(1, Math.ceil((mlaModTotal || 0) / 25));
    var start = Math.max(1, mlaModPage - 2);
    var end = Math.min(totalPages, start + 4);
    start = Math.max(1, end - 4);
    var html = '';
    for (var p = start; p <= end; p++) {
      if (p === mlaModPage) html += '<span class="mla-mod-pg-num cur" data-page="' + p + '">' + p + '</span>';
      else html += '<span class="mla-mod-pg-num" data-page="' + p + '">' + p + '</span>';
    }
    box.innerHTML = html;
    var prev = $('mla-mod-prev');
    var next = $('mla-mod-next');
    if (prev) prev.classList.toggle('disabled', mlaModPage <= 1);
    if (next) next.classList.toggle('disabled', mlaModPage >= totalPages);
  }
  function gotoModPage(p) {
    var totalPages = Math.max(1, Math.ceil((mlaModTotal || 0) / 25));
    p = Math.max(1, Math.min(parseInt(p, 10) || 1, totalPages));
    if (p === mlaModPage) return;
    mlaModPage = p;
    fetchModList();
  }

  function showInstanceView() {
    var v1 = $('mla-view-instances');
    var v2 = $('mla-view-folders');
    if (v1) v1.style.display = 'flex';
    if (v2) v2.style.display = 'none';
    if (v1) {
      v1.classList.remove('mla-view-pop');
      void v1.offsetWidth;
      v1.classList.add('mla-view-pop');
    }
  }
  function showFolderView() {
    var v1 = $('mla-view-instances');
    var v2 = $('mla-view-folders');
    if (v1) v1.style.display = 'none';
    if (v2) v2.style.display = 'flex';
  }
  function renderFolders() {
    var list = $('mla-folder-list');
    if (!list) return;
    readFolders();
    if (!mcFolderList.length) {
      list.innerHTML = '<div class="mla-folder-empty">暂无实例文件夹</div>';
      return;
    }
    var html = '';
    for (var i = 0; i < mcFolderList.length; i++) {
      var it = mcFolderList[i];
      var p = it.path || '';
      var on = p === mcActiveFolder ? ' active' : '';
      html += '<div class="mla-folder-item' + on + '" style="animation-delay:' + (i * 40) + 'ms" data-i="' + i + '" data-path="' + p + '">' +
        '<div class="mla-folder-item-body">' +
          '<div class="mla-folder-item-top">' +
            '<span class="mla-folder-item-name" title="' + p + '">' + (it.name || folderTitle(p)) + '</span>' +
            '<span style="display:flex;gap:2px;flex-shrink:0;">' +
            '<button type="button" class="mla-folder-item-btn" data-act="rename" title="重命名"><i class="fa-solid fa-pen"></i></button>' +
            '<button type="button" class="mla-folder-item-btn del" data-act="del" title="删除"><i class="fa-solid fa-trash-can"></i></button>' +
            '</span>' +
          '</div>' +
          '<div class="mla-folder-item-path">' + p + '</div>' +
        '</div></div>';
    }
    list.innerHTML = html;
  }
  function addFolder(p) {
    if (!p) return;
    readFolders();
    for (var i = 0; i < mcFolderList.length; i++) {
      if (mcFolderList[i].path === p) { mcActiveFolder = p; try { localStorage.setItem('mcActiveFolder', p); } catch (e) {} renderInstances(); return; }
    }
    mcFolderList.push({ path: p, name: '' });
    saveFolders();
    mcActiveFolder = p;
    try { localStorage.setItem('mcActiveFolder', p); } catch (e) {}
    renderInstances();
  }

  /* ===== 左侧 10×14 网格自定义卡片 ===== */
  var GRID_COLS = 14, GRID_ROWS = 12;
  var GRID_RANGE = {
    last:     { minW: 4, minH: 2, maxW: 8, maxH: 4 },
    running:  { minW: 4, minH: 2, maxW: 14, maxH: 4 },
    mods:     { minW: 4, minH: 4, maxW: 8, maxH: 10 },
    instmods: { minW: 4, minH: 4, maxW: 8, maxH: 10 },
    skin3d:   { minW: 2, minH: 3, maxW: 8, maxH: 12 }
  };
  /* 默认排版：前两列等宽（继续游玩/模组列表、正在运行的实例/该实例中的模组），
     第三列窄列为皮肤模型，最右留一列空位放添加卡片按钮 */
  var GRID_DEFAULT = {
    last:     { c: 1, r: 1, w: 5, h: 2 },
    mods:     { c: 1, r: 3, w: 5, h: 10 },
    running:  { c: 6, r: 1, w: 5, h: 3 },
    instmods: { c: 6, r: 4, w: 5, h: 9 },
    skin3d:   { c: 11, r: 1, w: 3, h: 10 }
  };
  var GRID_LAYOUT_VER = '2';
  var gridCards = {};
  function gridLoad() {
    gridCards = {};
    try {
      var raw = JSON.parse(localStorage.getItem('mlaGridCards') || 'null');
      if (raw && typeof raw === 'object') gridCards = raw;
    } catch (e) { gridCards = {}; }
    var ver = '';
    try { ver = localStorage.getItem('mlaGridLayoutVer') || ''; } catch (e) {}
    var migrated = ver !== GRID_LAYOUT_VER;
    if (migrated) {
      // 升级到新的默认排版：保留卡片隐藏状态，其余位置/尺寸重置为默认
      var hiddenMap = {};
      for (var hk in gridCards) {
        if (gridCards[hk] && gridCards[hk].hidden) hiddenMap[hk] = 1;
      }
      gridCards = {};
      for (var hk2 in hiddenMap) gridCards[hk2] = { hidden: 1 };
      try { localStorage.setItem('mlaGridLayoutVer', GRID_LAYOUT_VER); } catch (e2) {}
    }
    for (var id in GRID_DEFAULT) {
      if (!gridCards[id]) {
        gridCards[id] = { c: GRID_DEFAULT[id].c, r: GRID_DEFAULT[id].r, w: GRID_DEFAULT[id].w, h: GRID_DEFAULT[id].h };
      }
    }
    if (migrated) gridSave();
  }
  function gridSave() { try { localStorage.setItem('mlaGridCards', JSON.stringify(gridCards)); } catch (e) {} }
  function gridSizeOf(card, id) {
    var save = gridCards[id] || {};
    var w = save.w ? save.w : (parseInt(card.getAttribute('data-w') || '2', 10) || 2);
    var h = save.h ? save.h : (parseInt(card.getAttribute('data-h') || '4', 10) || 4);
    return { w: w, h: h };
  }
  // 窗口分辨率缩放因子：网格单元像素尺寸相对 80px 基准变化（类似自定义主页的自动缩放）
  function gridWindowFactor() {
    var box = document.querySelector('.mla-side-left');
    if (!box) return 1;
    var cw = box.clientWidth, ch = box.clientHeight;
    if (!cw || !ch) return 1;
    var cellW = cw / GRID_COLS;
    var cellH = ch / GRID_ROWS;
    var wf = Math.sqrt(cellW * cellH) / 80;
    if (!isFinite(wf) || wf <= 0) return 1;
    return Math.max(0.5, Math.min(1.75, wf));
  }
  function gridScaleOf(id, card, w, h) {
    var wf = gridWindowFactor();
    if (id === 'mods' || id === 'instmods') {
      var def = GRID_DEFAULT[id] || { w: 5, h: 10 };
      return Math.sqrt((w / def.w) * (h / def.h)) * wf;
    }
    var dW = parseInt(card.getAttribute('data-w') || '2', 10) || 2;
    var dH = parseInt(card.getAttribute('data-h') || '4', 10) || 4;
    return Math.sqrt((w / dW) * (h / dH)) * wf;
  }
  function gridLimit(id, w, h, curCol, curRow) {
    var range = GRID_RANGE[id] || { minW: 2, minH: 4, maxW: GRID_COLS, maxH: GRID_ROWS };
    w = Math.max(range.minW, Math.min(w, range.maxW, GRID_COLS - curCol + 1));
    h = Math.max(range.minH, Math.min(h, range.maxH, GRID_ROWS - curRow + 1));
    return { w: w, h: h };
  }
  function renderGridCards() {
    var box = document.querySelector('.mla-side-left');
    if (!box) return;
    Array.prototype.forEach.call(box.querySelectorAll('.mla-grid-card'), function (card) {
      var id = card.getAttribute('data-card') || 'card';
      if (gridCards[id] && gridCards[id].hidden) {
        card.style.display = 'none';
        return;
      }
      card.style.display = '';
      if (!card.querySelector('.mla-resize-handle')) {
        card.insertAdjacentHTML('beforeend', '<i class="mla-resize-handle"></i>');
      }
      var size = gridSizeOf(card, id);
      var w = size.w, h = size.h;
      var pos = gridCards[id];
      var col = 1, row = 1;
      if (pos && pos.c && pos.r) {
        col = Math.max(1, Math.min(pos.c, GRID_COLS - w + 1));
        row = Math.max(1, Math.min(pos.r, GRID_ROWS - h + 1));
      }
      card.style.gridColumn = col + ' / span ' + w;
      card.style.gridRow = row + ' / span ' + h;
      var scPct = gridCards[id] && gridCards[id].s ? gridCards[id].s : null;
      var sc = gridScaleOf(id, card, w, h) * (scPct ? (scPct / 100) : 1);
      card.style.setProperty('--mla-s', sc.toFixed(3));
    });
  }
  function bindGridDrag() {
    var box = document.querySelector('.mla-side-left');
    if (!box) return;
    box.addEventListener('pointerdown', function (e) {
      if (e.target.closest && e.target.closest('button, .mla-mod-menu')) return;
      var handle = e.target.closest ? e.target.closest('.mla-card-handle') : null;
      if (!handle) return;
      var card = handle.closest ? handle.closest('.mla-grid-card') : null;
      if (!card) return;
      var id = card.getAttribute('data-card') || 'card';
      var size = gridSizeOf(card, id);
      var w = size.w, h = size.h;
      var curCol = parseInt(card.style.gridColumnStart || '1', 10) || 1;
      var curRow = parseInt(card.style.gridRowStart || '1', 10) || 1;
      var cellW = box.clientWidth / GRID_COLS;
      var cellH = box.clientHeight / GRID_ROWS;
      var startX = e.clientX, startY = e.clientY;
      card.classList.add('dragging');
      if (card.setPointerCapture) { try { card.setPointerCapture(e.pointerId); } catch (ex) {} }
      function onMove(ev) {
        if (ev.cancelable) ev.preventDefault();
        var dx = Math.round((ev.clientX - startX) / cellW);
        var dy = Math.round((ev.clientY - startY) / cellH);
        var col = Math.max(1, Math.min(curCol + dx, GRID_COLS - w + 1));
        var row = Math.max(1, Math.min(curRow + dy, GRID_ROWS - h + 1));
        card.style.gridColumn = col + ' / span ' + w;
        card.style.gridRow = row + ' / span ' + h;
      }
      function onUp() {
        card.classList.remove('dragging');
        card.removeEventListener('pointermove', onMove);
        card.removeEventListener('pointerup', onUp);
        card.removeEventListener('pointercancel', onUp);
        var col = parseInt(card.style.gridColumnStart || '1', 10) || 1;
        var row = parseInt(card.style.gridRowStart || '1', 10) || 1;
        gridCards[id] = gridCards[id] || {};
        gridCards[id].c = col;
        gridCards[id].r = row;
        gridSave();
      }
      card.addEventListener('pointermove', onMove);
      card.addEventListener('pointerup', onUp);
      card.addEventListener('pointercancel', onUp);
    });
  }
  function bindGridResize() {
    var box = document.querySelector('.mla-side-left');
    if (!box) return;
    box.addEventListener('pointerdown', function (e) {
      var hd = e.target.closest ? e.target.closest('.mla-resize-handle') : null;
      if (!hd) return;
      var card = hd.closest ? hd.closest('.mla-grid-card') : null;
      if (!card) return;
      if (e.cancelable) e.preventDefault();
      var id = card.getAttribute('data-card') || 'card';
      var start = gridSizeOf(card, id);
      var curCol = parseInt(card.style.gridColumnStart || '1', 10) || 1;
      var curRow = parseInt(card.style.gridRowStart || '1', 10) || 1;
      var cellW = box.clientWidth / GRID_COLS;
      var cellH = box.clientHeight / GRID_ROWS;
      var startX = e.clientX, startY = e.clientY;
      var lastW = start.w, lastH = start.h;
      card.classList.add('resizing');
      if (card.setPointerCapture) { try { card.setPointerCapture(e.pointerId); } catch (ex) {} }
      function onMove(ev) {
        if (ev.cancelable) ev.preventDefault();
        var dw = Math.round((ev.clientX - startX) / cellW);
        var dh = Math.round((ev.clientY - startY) / cellH);
        var lim = gridLimit(id, start.w + dw, start.h + dh, curCol, curRow);
        lastW = lim.w; lastH = lim.h;
        card.style.gridColumn = curCol + ' / span ' + lastW;
        card.style.gridRow = curRow + ' / span ' + lastH;
        var sMul = gridCards[id] && gridCards[id].s ? (gridCards[id].s / 100) : 1;
        card.style.setProperty('--mla-s', (gridScaleOf(id, card, lastW, lastH) * sMul).toFixed(3));
        if (id === 'last' && typeof renderLast === 'function') renderLast(lastW, lastH);
      }
      function onUp() {
        card.classList.remove('resizing');
        card.removeEventListener('pointermove', onMove);
        card.removeEventListener('pointerup', onUp);
        card.removeEventListener('pointercancel', onUp);
        gridCards[id] = gridCards[id] || {};
        gridCards[id].w = lastW;
        gridCards[id].h = lastH;
        gridSave();
        if (id === 'last' && typeof renderLast === 'function') renderLast();
      }
      card.addEventListener('pointermove', onMove);
      card.addEventListener('pointerup', onUp);
      card.addEventListener('pointercancel', onUp);
    });
  }

  var GRID_META = {
    last: { name: '继续游玩', icon: 'fa-gamepad' },
    running: { name: '正在运行的实例', icon: 'fa-play' },
    mods: { name: '模组列表', icon: 'fa-puzzle-piece' },
    instmods: { name: '该实例中的模组', icon: 'fa-cubes' },
    skin3d: { name: '皮肤模型', icon: 'fa-person' }
  };
  function mlaCardConfig(card, id) {
    var old = document.getElementById('mla-card-config');
    if (old) old.remove();
    var ov = document.createElement('div');
    ov.className = 'modal-overlay';
    ov.id = 'mla-card-config';
    var dlg = document.createElement('div');
    dlg.className = 'modal-content';
    dlg.style.minWidth = '360px';
    var saved = gridCards[id] || {};
    var cur = Math.round((saved.s || 100) * 100) / 100;
    dlg.innerHTML =
      '<h3>' + (GRID_META[id].name || '卡片') + '设置</h3>' +
      '<div class="ch-config-body">' +
        '<div class="ch-config-row"><span>内容缩放</span><input type="range" min="25" max="200" step="5" class="mla-config-range"><span class="mla-config-val">' + Math.round(cur) + '%</span></div>' +
      '</div>' +
      '<div class="modal-actions"><button type="button" class="btn btn-outline" data-mla-close>关闭</button></div>';
    ov.appendChild(dlg);
    document.body.appendChild(ov);
    ov.classList.add('show');
    var rg = dlg.querySelector('.mla-config-range');
    var vl = dlg.querySelector('.mla-config-val');
    rg.value = Math.round(cur);
    rg.addEventListener('input', function () {
      var v = parseInt(rg.value, 10) || 100;
      vl.textContent = v + '%';
      gridCards[id] = gridCards[id] || {};
      gridCards[id].s = v;
      gridSave();
      var szCfg = gridSizeOf(card, id);
      card.style.setProperty('--mla-s', (gridScaleOf(id, card, szCfg.w, szCfg.h) * (v / 100)).toFixed(3));
    });
    dlg.querySelector('[data-mla-close]').addEventListener('click', function () {
      ov.classList.remove('show');
      setTimeout(function () { ov.remove(); }, 200);
    });
    ov.addEventListener('click', function (e) { if (e.target === ov) { ov.classList.remove('show'); setTimeout(function () { ov.remove(); }, 200); } });
  }
  function mlaRemoveCard(card, id) {
    window.showConfirm('移除卡片', '确定要移除“' + (GRID_META[id].name || id) + '”卡片吗？可通过右下角“+”按钮重新添加。').then(function (ok) {
      if (!ok || !card) return;
      gridCards[id] = gridCards[id] || {};
      gridCards[id].hidden = 1;
      gridSave();
      card.style.display = 'none';
    });
  }
  function mlaOpenAddPicker() {
    var pc = document.getElementById('mla-pick-wrap');
    if (pc) { mlaHidePick(); return; }
    pc = document.createElement('div');
    pc.className = 'ch-pick-wrap';
    pc.id = 'mla-pick-wrap';
    document.body.appendChild(pc);
    var tt = document.createElement('div');
    tt.className = 'ch-pick-title';
    tt.textContent = '添加卡片';
    pc.appendChild(tt);
    for (var k in GRID_META) {
      var cc = document.querySelector('.mla-grid-card[data-card="' + k + '"]');
      var exists = !!(cc && cc.style.display !== 'none');
      (function (kk, ex) {
        var r = document.createElement('div');
        r.className = 'ch-pick-item' + (ex ? ' disabled' : '');
        r.innerHTML = '<i class="fa-solid ' + GRID_META[kk].icon + '"></i><span class="ch-pick-name">' + GRID_META[kk].name + '</span>' + (ex ? '<span style="margin-left:auto;font-size:11px;color:var(--text-dim,#999);">已添加</span>' : '');
        if (!ex) {
          r.addEventListener('click', function () {
            var c2 = document.querySelector('.mla-grid-card[data-card="' + kk + '"]');
            if (c2) {
              if (gridCards[kk]) delete gridCards[kk].hidden;
              gridSave();
              c2.style.display = '';
              renderGridCards();
            }
            mlaHidePick();
          });
        }
        pc.appendChild(r);
      })(k, exists);
    }
    pc.classList.add('show');
    mlaPickPos();
  }
  function mlaHidePick() {
    var pc = document.getElementById('mla-pick-wrap');
    if (!pc) return;
    pc.classList.remove('show');
    setTimeout(function () { if (pc.parentNode) pc.parentNode.removeChild(pc); }, 250);
  }
  function mlaPickPos() {
    var pc = document.getElementById('mla-pick-wrap');
    var btn = document.querySelector('.mla-add-card-btn');
    if (!pc || !btn) return;
    var vw = document.documentElement.clientWidth || window.innerWidth;
    var vh = document.documentElement.clientHeight || window.innerHeight;
    var w = Math.min(pc.offsetWidth || 300, vw - 16);
    var h = pc.offsetHeight;
    var r = btn.getBoundingClientRect();
    var left = Math.max(8, r.right - w);
    var top = r.top - h - 8;
    if (top < 8) top = r.bottom + 8;
    pc.style.left = left + 'px';
    pc.style.top = top + 'px';
  }
  function bindGridActions() {
    var box = document.querySelector('.mla-side-left');
    if (!box) return;
    box.addEventListener('click', function (e) {
      var cfg = e.target.closest ? e.target.closest('.mla-card-config') : null;
      if (cfg) {
        var card = cfg.closest ? cfg.closest('.mla-grid-card') : null;
        if (card) mlaCardConfig(card, card.getAttribute('data-card') || 'card');
        return;
      }
      var rm = e.target.closest ? e.target.closest('.mla-card-remove') : null;
      if (rm) {
        var card2 = rm.closest ? rm.closest('.mla-grid-card') : null;
        if (card2) mlaRemoveCard(card2, card2.getAttribute('data-card') || 'card');
      }
    });
    var ab = document.querySelector('.mla-add-card-btn');
    if (ab && !ab.dataset.bound) {
      ab.dataset.bound = '1';
      ab.addEventListener('click', mlaOpenAddPicker);
    }
    document.addEventListener('click', function (e) {
      var pc = document.getElementById('mla-pick-wrap');
      if (!pc) return;
      if (pc.contains(e.target)) return;
      if (ab && ab.contains(e.target)) return;
      mlaHidePick();
    });
  }
  function bindEvents() {
    var tabs = document.querySelectorAll('.mla-account-tab');
    Array.prototype.forEach.call(tabs, function (t) {
      t.addEventListener('click', function () {
        var id = t.getAttribute('data-id');
        try { localStorage.setItem('mcAccountTab', id); } catch (e) {}
        refreshAccount();
      });
    });
    var editBtn = $('mla-name-edit');
    if (editBtn) editBtn.addEventListener('click', function () { if (nameEditing) nameSave(); else nameEditMode(); });
    var inp = $('mla-offline-name');
    if (inp) inp.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') nameSave();
      else if (e.key === 'Escape') { mcOfflineName = localStorage.getItem('mcOfflineName') || ''; headAvatar($('mla-offline-avatar'), 'steve'); nameShowMode(); }
    });
    var loginBtn = $('mla-ms-login-btn');
    if (loginBtn) loginBtn.addEventListener('click', function () {
      toast('提示', '正在准备登录，请稍后', 'info', 3000, true);
      if (API.openMcLoginWindow) API.openMcLoginWindow();
    });
    var logoutBtn = $('mla-ms-logout-btn');
    if (logoutBtn) logoutBtn.addEventListener('click', function () {
      try { localStorage.removeItem('mcMsProfile'); } catch (e) {}
      toast('提示', '已退出 Microsoft 账户', 'info', 3000, false);
      refreshAccount();
    });
    var modBtn = $('mla-mod-source-toggle');
    if (modBtn) modBtn.addEventListener('click', function (e) {
      e.stopPropagation();
      toggleModMenu();
    });
    var modMenu = $('mla-mod-menu');
    if (modMenu) modMenu.addEventListener('click', function (e) {
      var o = e.target;
      while (o && o !== modMenu && !o.classList.contains('mla-mod-opt')) o = o.parentNode;
      if (!o || o === modMenu) return;
      var v = o.getAttribute('data-val');
      toggleModMenu(false);
      setModSrc(v, true);
    });
    var pgPrev = $('mla-mod-prev');
    if (pgPrev) pgPrev.addEventListener('click', function () { if (mlaModPage > 1) gotoModPage(mlaModPage - 1); });
    var pgNext = $('mla-mod-next');
    if (pgNext) pgNext.addEventListener('click', function () { gotoModPage(mlaModPage + 1); });
    var pgNums = $('mla-mod-pg-nums');
    if (pgNums) pgNums.addEventListener('click', function (e) {
      var n = e.target.closest ? e.target.closest('.mla-mod-pg-num') : null;
      if (!n) return;
      var p = parseInt(n.getAttribute('data-page'), 10);
      if (!p) return;
      if (p === mlaModPage) {
        mlaPrompt('跳转页数', '请输入跳转的页数', '页数', String(mlaModPage)).then(function (v) {
          if (v === null || v === undefined || v === '') return;
          var np = parseInt(String(v).trim(), 10);
          if (!np || isNaN(np) || np < 1) { toast('提示', '请输入有效的页数', 'warning', 3000, false); return; }
          gotoModPage(np);
        });
      } else {
        gotoModPage(p);
      }
    });
    var mSearch = $('mla-mod-search');
    if (mSearch) mSearch.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') {
        mlaModQuery = (mSearch.value || '').trim();
        mlaModPage = 1;
        fetchModList();
      }
    });
    var modListEl = $('mla-mod-list');
    if (modListEl) modListEl.addEventListener('click', function (e) {
      var b = e.target.closest ? e.target.closest('.mla-mod-install-btn') : null;
      if (!b || b.disabled) return;
      var slug = b.getAttribute('data-slug');
      if (!slug) return;
      if (!mcSelVid || !mcSelDir) { toast('提示', '请先选择实例', 'warning', 3000, false); return; }
      if (mlaInstalledMods[slug]) return;
      var row = null;
      for (var ri = 0; ri < mlaModRows.length; ri++) {
        if (mlaModRows[ri] && mlaModRows[ri].slug === slug) { row = mlaModRows[ri]; break; }
      }
      mlaPendingToggle(row || { slug: slug, name: slug, icon: '' });
      if ($('mla-mod-list') && mlaModRows.length) renderModList(mlaModRows);
      else renderPendingBar();
      mlaPrefetchPendingScan();
    });
    if (API.onModInstallProgress) API.onModInstallProgress(function (info) {
      if (!info || !info.name) return;
      var nm = String(info.name);
      if (info.phase === 'start') {
        mlaInstallBuf.length = 0;
        mlaLibProg = {};
        mlaToastKey = 'mc:' + nm;
        mlaLastDl = '';
        if (typeof window.syncDownloadTask === 'function') window.syncDownloadTask(nm, 0);
        if (typeof updateDownloadToast === 'function') updateDownloadToast(mlaToastKey, nm, '正在解析依赖...', 0);
      } else if (info.phase === 'error') {
        if (typeof toast === 'function') toast('部分文件下载超时', nm, 'error', 8000, true);
      } else if (info.phase === 'done') {
        if (typeof updateDownloadToast === 'function') updateDownloadToast(mlaToastKey || ('mc:' + nm), '安装完成', '', 100);
        var doneKey = mlaToastKey ? mlaToastKey.replace(/^mc:/, '') : nm;
        if (typeof window.syncDownloadTask === 'function') window.syncDownloadTask(doneKey, 100, true);
        mlaInstallBuf.length = 0;
        mlaToastKey = '';
        mlaLastDl = '';
      } else if (info.resolving) {
        if (typeof updateDownloadToast === 'function') updateDownloadToast(mlaToastKey || ('mc:' + nm), nm, '正在解析依赖...', 0);
      } else {
        var pct = Math.max(0, Math.min(100, Math.round(Number(info.overall != null ? info.overall : info.percent) || 0)));
        var tot = Number(info.filesTotal != null ? info.filesTotal : info.total) || 0;
        var doneN = Number(info.filesDone != null ? info.filesDone : info.index) || 0;
        var msg = tot > 0 ? ('总进度 ' + pct + '% · 已完成 ' + doneN + '/' + tot + ' 个文件') : ('总进度 ' + pct + '%');
        var curKey = mlaToastKey ? mlaToastKey.replace(/^mc:/, '') : nm;
        if (typeof window.syncDownloadTask === 'function') window.syncDownloadTask(curKey, pct);
        if (typeof updateDownloadToast === 'function') updateDownloadToast(mlaToastKey || ('mc:' + nm), nm, msg, pct);
      }
    });
    if (API.onCreateProgress) API.onCreateProgress(function (p) {
      if (!p || !p.name) return;
      try {
        if (p.finished) {
          if (typeof window.updateMcInstallToast === 'function' && p.total) {
            window.updateMcInstallToast('total', p.name, p.total.title, p.total.message, p.total.percent);
          }
          if (typeof window.syncDownloadTask === 'function') window.syncDownloadTask(p.name, 100, true);
          if (typeof window.closeMcInstallToasts === 'function') window.closeMcInstallToasts(p.name, true);
          return;
        }
        if (p.total && typeof window.updateMcInstallToast === 'function') window.updateMcInstallToast('total', p.name, p.total.title, p.total.message, p.total.percent);
        if (typeof window.syncDownloadTask === 'function' && p.total) window.syncDownloadTask(p.name, p.total.percent || 0);
        if (p.module && typeof window.updateMcInstallToast === 'function') window.updateMcInstallToast('module', p.name, p.module.title, p.module.message, p.module.percent);
        if (p.file && typeof window.updateMcInstallToast === 'function') window.updateMcInstallToast('file', p.name, p.file.title, p.file.message, p.file.percent);
      } catch (e) {}
    });
    document.addEventListener('click', function () { toggleModMenu(false); if (typeof closeLastPicker === 'function') closeLastPicker(); });
    function mlaCacheGet(key) {
      try { var raw = localStorage.getItem(key); if (!raw) return null; var o = JSON.parse(raw); if (!o || !o.d) return null; return o.d; } catch (e) { return null; }
    }
    function mlaCacheSet(key, d) { try { localStorage.setItem(key, JSON.stringify({ t: Date.now(), d: d })); } catch (e) {} }
    var mlaMemVer = null, mlaMemLoaders = {}, mlaFetcingVer = {};
    window.mlaPrefetch = function () {
      if (!API.mcFetchGameVersions || !API.mcFetchLoaders) return;
      API.mcFetchGameVersions().then(function (r) {
        if (!r || !r.ok || !r.rows || !r.rows.length) return;
        mlaMemVer = r.rows;
        var rel = null;
        for (var i = 0; i < r.rows.length; i++) { if (r.rows[i].type === 'release') { rel = r.rows[i].id; break; } }
        if (rel && !mlaMemLoaders[rel] && !mlaFetcingVer[rel]) {
          mlaFetcingVer[rel] = true;
          API.mcFetchLoaders(rel).then(function (lr) {
            if (lr && lr.ok && lr.list) mlaMemLoaders[rel] = lr.list;
          }).catch(function () {}).then(function () { mlaFetcingVer[rel] = false; });
        }
      }).catch(function () {});
    }
    function mlaLoadVersions() {
      var vl = $('mla-add-ver-list'), ll = $('mla-add-loader-list');
      if (!vl || !ll) return;
      if (mlaMemVer) { mlaRenderVersions(vl, ll, mlaMemVer); return; }
      vl.innerHTML = '<div class="mla-mod-empty">正在获取版本列表...</div>';
      ll.innerHTML = '';
      if (!API.mcFetchGameVersions || !API.mcFetchLoaders) { vl.innerHTML = '<div class="mla-mod-empty">环境不支持</div>'; return; }
      API.mcFetchGameVersions().then(function (r) {
        if (!r || !r.ok) { vl.innerHTML = '<div class="mla-mod-empty">' + ((r && r.msg) || '获取失败') + '</div>'; return; }
        var rows = (r && r.rows) || [];
        if (!rows.length) { vl.innerHTML = '<div class="mla-mod-empty">未获取到版本</div>'; return; }
        mlaMemVer = rows;
        mlaRenderVersions(vl, ll, rows);
      }).catch(function () { vl.innerHTML = '<div class="mla-mod-empty">获取版本列表失败</div>'; });
    }
    var addRef = $('mla-add-refresh');
    if (addRef) addRef.addEventListener('click', function () {
      try {
        var ks = [];
        for (var kJ = 0; kJ < localStorage.length; kJ++) ks.push(localStorage.key(kJ));
        for (var kj2 = 0; kj2 < ks.length; kj2++) { if (ks[kj2] === 'mcVerList' || ks[kj2].indexOf('mcLoaderList_') === 0) localStorage.removeItem(ks[kj2]); }
      } catch (ex) {}
      mlaLoadVersions();
    });
    function showCreatePage() {
      var pg = $('mla-create-page');
      if (!pg) return;
      pg.style.display = 'flex';
      var app = document.querySelector('#page-minecraft .mla-app');
      if (app) app.style.display = 'none';
      var vl = $('mla-add-ver-list'), ll = $('mla-add-loader-list');
      var ni = $('mla-add-name-input');
      if (ni) { ni.value = ''; ni._auto = true; }
      if (!vl || !ll) return;
      Array.prototype.forEach.call(vl.querySelectorAll('.mla-add-ver.sel'), function (x) { x.classList.remove('sel'); });
      Array.prototype.forEach.call(ll.querySelectorAll('.mla-add-lr.sel'), function (x) { x.classList.remove('sel'); });
      var lvc = $('mla-add-ldver-card');
      if (lvc) lvc.style.display = 'none';
      var ldvl = $('mla-add-ldver-list');
      if (ldvl) ldvl.innerHTML = '';
      ll.innerHTML = '<div class="mla-mod-empty">请先选择一个版本</div>';
      mlaLoadVersions();
    }
    function hideCreatePage() {
      var pg = $('mla-create-page');
      if (pg) pg.style.display = 'none';
      var app = document.querySelector('#page-minecraft .mla-app');
      if (app) app.style.display = 'flex';
    }
    function mlaOpenAddInstance() {
      showCreatePage();
    }
    function mlaVerKind(type) {
      if (type === 'release') return 'release';
      if (type === 'old_beta' || type === 'old_alpha') return 'old';
      return 'snapshot';
    }
    function mlaVerKindLabel(type) {
      var k = mlaVerKind(type);
      return k === 'release' ? '正式版' : (k === 'old' ? '远古版' : '测试版');
    }
    function mlaActiveVerFilters() {
      var box = $('mla-add-ver-filter');
      var act = { release: true, snapshot: true, old: true };
      if (box) {
        var inps = box.querySelectorAll('input[type="checkbox"][data-kind]');
        if (inps.length) {
          act = { release: false, snapshot: false, old: false };
          Array.prototype.forEach.call(inps, function (inp) {
            var k = inp.getAttribute('data-kind');
            if (k && Object.prototype.hasOwnProperty.call(act, k)) act[k] = !!inp.checked;
          });
        }
      }
      return act;
    }
    function mlaRenderVersions(vl, ll, rows) {
      rows = rows || [];
      vl._mlaAllRows = rows;
      var act = mlaActiveVerFilters();
      var prevSel = vl.querySelector('.mla-add-ver.sel');
      var prevId = prevSel ? prevSel.getAttribute('data-ver') : '';
      var html = '';
      for (var i = 0; i < rows.length; i++) {
        var v = rows[i];
        if (!act[mlaVerKind(v.type)]) continue;
        html += '<div class="mla-add-ver" data-ver="' + v.id + '"><span>' + v.id + '</span><small>' + mlaVerKindLabel(v.type) + '</small></div>';
      }
      if (!html) {
        vl.innerHTML = '<div class="mla-mod-empty">没有符合筛选条件的版本</div>';
        ll.innerHTML = '<div class="mla-mod-empty">请先选择一个版本</div>';
        var lvcE = $('mla-add-ldver-card');
        if (lvcE) lvcE.style.display = 'none';
        return;
      }
      vl.innerHTML = html;
      Array.prototype.forEach.call(vl.querySelectorAll('.mla-add-ver'), function (el) {
        el.addEventListener('click', function () {
          Array.prototype.forEach.call(vl.querySelectorAll('.mla-add-ver'), function (x) { x.classList.remove('sel'); });
          el.classList.add('sel');
          var ver = el.getAttribute('data-ver');
          var ni2 = $('mla-add-name-input');
          if (ni2 && ni2._auto) ni2.value = ver;
          var lc = mlaMemLoaders[ver];
          var lcOk = lc && !lc.some(function (y) { return y && y.pending; }) && lc.some(function (y) { return y && y.available; });
          if (lcOk) { mlaRenderLoaders(ll, lc); mlaFetcingVer[ver] = false; return; }
          if (lc && !lcOk) delete mlaMemLoaders[ver];
          if (mlaFetcingVer[ver]) return;
          mlaFetcingVer[ver] = true;
          var plist = [
            { name: 'fabric', label: 'Fabric', available: false, latest: '' },
            { name: 'neoforge', label: 'NeoForge', available: false, latest: '' },
            { name: 'forge', label: 'Forge', available: false, latest: '' },
            { name: 'quilt', label: 'Quilt', available: false, latest: '', pending: true }
          ];
          mlaRenderLoaders(ll, plist);
          var partOff = null;
          if (API.onMcLoadersPart) partOff = API.onMcLoadersPart(function (pd) {
            if (!pd || pd.version !== ver || !mlaFetcingVer[ver] || !pd.loader) return;
            var from = (mlaMemLoaders[ver] && mlaMemLoaders[ver].length ? mlaMemLoaders[ver].slice() : plist.slice());
            var hit = false;
            for (var pi = 0; pi < from.length; pi++) {
              if (from[pi].name === pd.loader.name) { from[pi] = pd.loader; hit = true; break; }
            }
            if (!hit) from.push(pd.loader);
            mlaMemLoaders[ver] = from;
            var still = from.some(function (x) { return x && x.pending; });
            if (!still) from = from.map(function (x) { x.pending = false; return x; });
            var sv3 = document.querySelector('.mla-add-ver.sel');
            if (sv3 && sv3.getAttribute('data-ver') === ver) mlaRenderLoaders(ll, from);
          });
          API.mcFetchLoaders(ver).then(function (lr) {
            if (!lr || !lr.ok) { mlaFetcingVer[ver] = false; if (typeof partOff === 'function') partOff(); ll.innerHTML = '<div class="mla-mod-empty">获取启动器失败</div>'; return; }
            var lds = (lr && lr.list) || [];
            mlaFetcingVer[ver] = false;
            if (typeof partOff === 'function') partOff();
            if (!lds.length) { ll.innerHTML = '<div class="mla-mod-empty">无可用启动器</div>'; return; }
            mlaMemLoaders[ver] = lds;
            var sv2 = document.querySelector('.mla-add-ver.sel');
            if (sv2 && sv2.getAttribute('data-ver') === ver) mlaRenderLoaders(ll, lds);
          }).catch(function () { mlaFetcingVer[ver] = false; if (typeof partOff === 'function') partOff(); ll.innerHTML = '<div class="mla-mod-empty">获取启动器失败</div>'; });
        });
      });
      // 筛选后若原选中版本仍在列表中则保持选中，否则自动选中当前第一条可见版本
      var keep = null;
      if (prevId) {
        Array.prototype.forEach.call(vl.querySelectorAll('.mla-add-ver'), function (x) {
          if (!keep && x.getAttribute('data-ver') === prevId) keep = x;
        });
      }
      if (keep) { keep.classList.add('sel'); return; }
      var fe = vl.querySelector('.mla-add-ver');
      if (fe) { fe.classList.add('sel'); if (fe.click) fe.click(); }
    }
    var mlaVerFilterBox = $('mla-add-ver-filter');
    if (mlaVerFilterBox) {
      mlaVerFilterBox.addEventListener('change', function (e) {
        var inp = e.target && e.target.closest ? e.target.closest('input[type="checkbox"][data-kind]') : null;
        if (!inp) return;
        var vlF = $('mla-add-ver-list'), llF = $('mla-add-loader-list');
        if (!vlF || !llF) return;
        var rowsF = vlF._mlaAllRows || mlaMemVer || [];
        if (rowsF && rowsF.length) mlaRenderVersions(vlF, llF, rowsF);
      });
    }
    var mlaOrder = { fabric: 1, neoforge: 2, forge: 3, quilt: 4 };
    function mlaRenderLoaders(ll, lds) {
      var sorted = (lds || []).slice().sort(function (a, b) { return (mlaOrder[a.name] || 99) - (mlaOrder[b.name] || 99); });
      var pending = (sorted || []).some(function (x) { return x.pending; });
      var lh = '<button type="button" class="mla-add-lr" data-name="vanilla"><span>原版</span></button>';
      for (var j = 0; j < sorted.length; j++) {
        var ld = sorted[j];
        lh += '<button type="button" class="mla-add-lr' + (ld.available ? '' : ' disabled') + '" data-name="' + ld.name + '"' + (ld.available ? '' : ' disabled') + '><span>' + ld.label + '</span>' + (ld.available && ld.latest ? '<small style="font-size:10px;opacity:.7;display:block">' + ld.latest + '</small>' : '') + '</button>';
      }
      if (pending) lh += '<div class="mla-ld-fetching">正在拉取启动器版本...</div>';
      ll.innerHTML = lh;
      Array.prototype.forEach.call(ll.querySelectorAll('.mla-add-lr:not([disabled])'), function (b) {
        b.addEventListener('click', function () {
          Array.prototype.forEach.call(ll.querySelectorAll('.mla-add-lr'), function (x) { x.classList.remove('sel'); });
          b.classList.add('sel');
          var nv = b.getAttribute('data-name');
          var sv2 = document.querySelector('.mla-add-ver.sel');
          var ver2 = sv2 ? sv2.getAttribute('data-ver') : '';
          var ni3 = $('mla-add-name-input');
          if (ni3 && ni3._auto && ver2) ni3.value = ver2 + (nv && nv !== 'vanilla' ? '-' + nv : '');
          var mlaFillLdVer = function () {}
          if (typeof fillLoaderVersions === 'function') mlaFillLdVer = fillLoaderVersions;
          mlaFillLdVer(b.getAttribute('data-name'));
        });
      });
    }
    function fillLoaderVersions(ldName) {
      var card = $('mla-add-ldver-card'), box = $('mla-add-ldver-list');
      if (!card || !box) return;
      if (!ldName || ldName === 'vanilla') { card.style.display = 'none'; box.innerHTML = ''; return; }
      var svE = document.querySelector('.mla-add-ver.sel');
      var verS = svE ? svE.getAttribute('data-ver') : '';
      var lds = mlaMemLoaders[verS] || [];
      var ld = null;
      for (var k = 0; k < lds.length; k++) if (lds[k].name === ldName) { ld = lds[k]; break; }
      var stable = (ld && ld.stableLatest) ? ld.stableLatest : (ld ? ld.latest : '');
      var allVer = (ld && ld.versions && ld.versions.length) ? ld.versions.slice() : [];
      if (!allVer.length && stable) allVer = [stable];
      if (!allVer.length) { card.style.display = 'none'; box.innerHTML = ''; return; }
      var defIdx = 0;
      for (var di = 0; di < allVer.length; di++) if (allVer[di] === stable) { defIdx = di; break; }
      card.style.display = 'flex';
      var h2 = '';
      for (var b2 = 0; b2 < allVer.length; b2++) {
        h2 += '<div class="mla-add-ver' + (b2 === defIdx ? ' sel' : '') + '" data-v="' + allVer[b2] + '"><span>' + allVer[b2] + '</span><small>' + (b2 === defIdx ? '（正式版）' : '') + '</small></div>';
      }
      box.innerHTML = h2;
      Array.prototype.forEach.call(box.querySelectorAll('.mla-add-ver'), function (el) {
        el.addEventListener('click', function () {
          Array.prototype.forEach.call(box.querySelectorAll('.mla-add-ver'), function (x) { x.classList.remove('sel'); });
          el.classList.add('sel');
        });
      });
    }
    var mlaAddBtn = $('mla-add-instance');
    if (mlaAddBtn && typeof mlaOpenAddInstance === 'function') mlaAddBtn.addEventListener('click', mlaOpenAddInstance);
    var mlaAddClose = $('mla-add-close');
    if (mlaAddClose) mlaAddClose.addEventListener('click', hideCreatePage);
    var mlaCreateBack = $('mla-create-back');
    if (mlaCreateBack) mlaCreateBack.addEventListener('click', hideCreatePage);
    var mlaAddNameIn = $('mla-add-name-input');
    if (mlaAddNameIn) mlaAddNameIn.addEventListener('input', function () {
      var e2 = $('mla-add-name-input');
      if (e2) { e2._auto = false; if (!e2.value) e2._auto = true; }
    });
    var mlaAddCreate = $('mla-add-create');
    if (mlaAddCreate) mlaAddCreate.addEventListener('click', function () {
      var sv = document.querySelector('.mla-add-ver.sel'), lrSel = document.querySelector('.mla-add-lr.sel');
      if (!sv) { toast('提示', '请先选择 Minecraft 版本', 'warning', 3000, true); return; }
      var ver = sv.getAttribute('data-ver');
      var ln = lrSel ? lrSel.getAttribute('data-name') : 'vanilla';
      var nameV = ($('mla-add-name-input') && $('mla-add-name-input').value.trim()) || (ver + (lrSel ? '-' + ln : ''));
      var exists = false;
      try {
        var box = $('mla-instance-list');
        if (box) {
          var arr = box.querySelectorAll('[data-vid]');
          for (var ei = 0; ei < arr.length; ei++) { if (arr[ei].getAttribute('data-vid') === nameV) { exists = true; break; } }
        }
      } catch (e) {}
      if (exists) { toast('失败', '实例名 ' + nameV + ' 已存在，请换一个名字', 'error', 4000, true); return; }
      if (!API.mcCreateInstance || !mcActiveFolder) { toast('提示', '环境不支持创建实例', 'warning', 3000, true); return; }
      mlaResolveJavaForCreate().then(function (jr) {
        if (!jr || !jr.ok) {
          if (jr && jr.canceled) toast('已取消', '未安装 Java，已取消创建', 'info', 2500, false);
          return;
        }
        var javaExtra = jr.extra || {};
        mlaAddCreate.setAttribute('disabled', 'disabled');
      mlaAddCreate.style.opacity = '.5';
      hideCreatePage();
      toast('开始下载', '正在创建实例 ' + nameV + '（' + ver + (ln === 'vanilla' ? '' : ' + ' + ln) + '），文件较多请耐心等待', 'info', 10000, false);
      mlaInstallBuf.length = 0;
      mlaLibProg = {};
      mlaToastKey = '';
      mlaLastDl = '';
      if (typeof window.closeMcInstallToasts === 'function') window.closeMcInstallToasts(nameV, false);
      var ln = lrSel ? lrSel.getAttribute('data-name') : 'vanilla';
      var ldvSel = document.querySelector('#mla-add-ldver-list .mla-add-ver.sel');
      var lmVer = ldvSel ? String(ldvSel.getAttribute('data-v')).trim() : '';
        API.mcCreateInstance({ folderPath: mcActiveFolder, name: nameV, gameVersion: ver, loader: ln, loaderVersion: lmVer, installJava: !!javaExtra.installJava, manualJavaHome: javaExtra.manualJavaHome || '' }).then(function (r) {
        mlaAddCreate.removeAttribute('disabled');
        mlaAddCreate.style.opacity = '';
        if (r && r.ok) {
          if (typeof window.syncDownloadTask === 'function') window.syncDownloadTask(nameV, 100, true);
          if (typeof window.updateMcInstallToast === 'function') window.updateMcInstallToast('total', nameV, '总进度 · ' + nameV, '安装完成', 100);
          if (typeof window.closeMcInstallToasts === 'function') window.closeMcInstallToasts(nameV, true);
          toast('完成', r.msg || '实例创建完成', 'success', 4000, false);
          if (API.mcReadInstances) renderInstances();
        } else {
          if (typeof window.syncDownloadTask === 'function') window.syncDownloadTask(nameV, 0, true);
          if (typeof window.closeMcInstallToasts === 'function') window.closeMcInstallToasts(nameV, false);
          var msg2 = (r && r.msg) || '创建失败，请重试';
          if (msg2.indexOf('取消') >= 0) toast('已取消', '已取消下载，残缺实例已清理', 'info', 4000, false);
          else toast('失败', msg2, 'error', 5000, true);
        }
      }).catch(function (e) {
        mlaAddCreate.removeAttribute('disabled');
        mlaAddCreate.style.opacity = '';
        if (typeof window.syncDownloadTask === 'function') window.syncDownloadTask(nameV, 0, true);
        if (typeof window.closeMcInstallToasts === 'function') window.closeMcInstallToasts(nameV, false);
        toast('创建异常', String((e && e.message) || e || '未知错误'), 'error', 5000, true);
      });
      });
    });
    var box = $('mla-instances');
    if (box) box.addEventListener('click', function (e) {
      var gb = e.target.closest ? e.target.closest('.mla-instance-item-gear') : null;
      if (gb) {
        var gv = gb.getAttribute('data-vid');
        if (gv && mcActiveFolder) openInstanceJavaConfig(gv);
        return;
      }
      var lb = e.target.closest ? e.target.closest('.mla-instance-item-launch') : null;
      if (lb) { var lv = lb.getAttribute('data-vid'); if (lv && mcActiveFolder) { if (mcRunIsOn(mcActiveFolder, lv) || mcLaunchingKeys[mcRunK(mcActiveFolder, lv)]) mcStopWithConfirm(mcRunK(mcActiveFolder, lv), lv); else launchVersion(mcActiveFolder, lv, lb); } return; }
      var it = e.target.closest ? e.target.closest('.mla-instance-item') : null;
      if (!it) return;
      var vid = it.getAttribute('data-vid');
      if (!vid) return;
      mcSelVid = vid;
      try { localStorage.setItem('mcSelVid', vid); } catch (e) {}
      mcSelDir = mcVerDirMap[vid] || '';
      if (mlaPendingMods.length) { mlaPendingMods = []; renderPendingBar(); }
      refreshInstanceMods();
      var all = box.querySelectorAll('.mla-instance-item');
      Array.prototype.forEach.call(all, function (el) { el.classList.remove('active'); });
      it.classList.add('active');
    });
    var imList = $('mla-instmods-list');
    if (imList) {
      imList.addEventListener('click', function (e) {
        var del = e.target.closest ? e.target.closest('.mla-mod-del') : null;
        if (!del || !API.mcDeleteInstanceMod) return;
        var f = del.getAttribute('data-file');
        if (!f) return;
        mlaConfirm('删除模组', '确定要删除模组「' + f + '」吗？\n删除后将无法恢复。', '删除').then(function (ok) {
          if (!ok) return;
          API.mcDeleteInstanceMod({ versionDir: mcSelDir, fileName: f }).then(function (r) {
            if (!r || !r.ok) { if (r && r.msg) toast('提示', r.msg, 'info', 3000, false); return; }
            toast('提示', '模组已删除', 'success', 3000, false);
            renderInstanceMods();
            var dsl = mlaNameToSlug[f];
            if (dsl) { delete mlaInstalledMods[dsl]; delete mlaNameToSlug[f]; }
            if ($('mla-mod-list') && mlaModRows.length) renderModList(mlaModRows);
            if (!dsl) refreshInstanceMods();
          }).catch(function () {});
        });
      });
      imList.addEventListener('change', function (e) {
        var cb = e.target;
        if (!cb || cb.type !== 'checkbox' || !API.mcToggleInstanceMod) return;
        var f = cb.getAttribute('data-file');
        if (!f) return;
        var en = cb.checked;
        API.mcToggleInstanceMod({ versionDir: mcSelDir, fileName: f }).then(function (r) {
          if (!r || !r.ok) {
            cb.checked = !en;
            if (r && r.msg) toast('提示', r.msg, 'info', 3000, false);
            return;
          }
          if (r.name) cb.setAttribute('data-file', r.name);
          var item = cb.closest ? cb.closest('.mla-mod-item') : null;
          if (item) {
            var dbtn = item.querySelector('.mla-mod-del');
            if (dbtn && r.name) dbtn.setAttribute('data-file', r.name);
          }
          if (!item) return;
          item.classList.toggle('disabled', !en);
          var desc = item.querySelector('.mla-mod-item-desc');
          if (desc) {
            var off = desc.querySelector('.mla-mod-off');
            if (en) { if (off) off.remove(); }
            else if (!off) {
              var sp = document.createElement('span');
              sp.className = 'mla-mod-off';
              sp.textContent = '已禁用';
              desc.appendChild(sp);
            }
          }
        }).catch(function () { cb.checked = !cb.checked; });
      });
    }
    var goto = $('mla-goto-folders');
    if (goto) goto.addEventListener('click', function () { renderFolders(); showFolderView(); });
    var back = $('mla-back-instances');
    if (back) back.addEventListener('click', showInstanceView);
    var fl = $('mla-folder-list');
    if (fl) fl.addEventListener('click', function (e) {
      var btn = e.target.closest ? e.target.closest('.mla-folder-item-btn') : null;
      if (btn) {
        var fi = btn.closest('.mla-folder-item');
        var idx = fi ? parseInt(fi.getAttribute('data-i'), 10) : -1;
        var it2 = mcFolderList[idx];
        if (!it2) return;
        if (btn.getAttribute('data-act') === 'rename') {
          if (!window.showPrompt) { toast('提示', '当前环境不支持重命名', 'warning', 3000, false); return; }
          window.showPrompt('重命名文件夹', '仅修改应用内显示名称，不会重命名真实文件夹', it2.name || folderTitle(it2.path)).then(function (v) {
            if (v === null || v === undefined) return;
            v = (v || '').trim();
            if (!v) return;
            it2.name = v;
            saveFolders();
            renderFolders();
          });
        } else {
          if (!window.showConfirm) { toast('提示', '当前环境不支持删除', 'warning', 3000, false); return; }
          window.showConfirm('删除实例文件夹', '确定从列表中移除“' + (it2.name || folderTitle(it2.path)) + '”？仅移除列表项，不会删除磁盘文件。').then(function (ok2) {
            if (!ok2) return;
            mcFolderList.splice(idx, 1);
            if (mcActiveFolder === it2.path) { mcActiveFolder = ''; try { localStorage.setItem('mcActiveFolder', ''); } catch (err2) {} }
            saveFolders();
            renderFolders();
            renderInstances();
          });
        }
        return;
      }
      var f = e.target.closest ? e.target.closest('.mla-folder-item') : null;
      if (!f) return;
      var p = f.getAttribute('data-path');
      if (!p) return;
      mcActiveFolder = p;
      try { localStorage.setItem('mcActiveFolder', p); } catch (err) {}
      renderInstances();
      showInstanceView();
    });
    var last = $('mla-last');
    if (last) last.addEventListener('click', function (e) {
      var sw = e.target.closest ? e.target.closest('.mla-last-switch') : null;
      if (sw) { openLastPicker(sw); return; }
      var b = e.target.closest ? e.target.closest('.mla-last-relaunch') : null;
      if (b) { var v = b.getAttribute('data-vid'), f = b.getAttribute('data-folder') || mcActiveFolder; if (v && f) { if (mcRunIsOn(f, v) || mcLaunchingKeys[mcRunK(f, v)]) mcStopWithConfirm(mcRunK(f, v), v); else launchVersion(f, v, b); } }
    });
    var sel = $('mla-folder-select');
    if (sel) sel.addEventListener('click', function () { if (API.mcPickFolder) API.mcPickFolder().then(function (p) { if (p) addFolder(p); }); });
    var crt = $('mla-folder-create');
    if (crt) crt.addEventListener('click', function () { if (API.mcCreateFolder) API.mcCreateFolder().then(function (p) { if (p) addFolder(p); }); });
    var ofd = $('mla-open-instance-folder');
    if (ofd) ofd.addEventListener('click', function () {
      if (!mcActiveFolder) { toast('提示', '请先选择实例文件夹', 'warning', 3000, true); return; }
      if (API.mcOpenInstanceFolder) API.mcOpenInstanceFolder(mcActiveFolder).then(function (r) {
        if (!r || !r.ok) toast('提示', (r && r.msg) || '打开失败', 'warning', 3000, true);
      });
    });
    if (API.mcLoginCode) API.mcLoginCode(function (info) {
      var c = $('mc-device-code');
      var d = $('mc-device-code-modal');
      if (c && info && info.userCode) c.textContent = info.userCode;
      if (d && info && info.userCode) d.classList.add('show');
    });
    if (API.mcMsLoginSuccess) API.mcMsLoginSuccess(function (player) {
      var d = $('mc-device-code-modal'); if (d) d.classList.remove('show');
      if (!player || !player.username) return;
      try { localStorage.setItem('mcMsProfile', JSON.stringify(player)); } catch (e) {}
      toast('成功', '已登录 Microsoft 账户：' + player.username, 'success', 4000, false);
      refreshAccount();
    });
    if (API.mcMsLoginError) API.mcMsLoginError(function (msg) {
      var d = $('mc-device-code-modal'); if (d) d.classList.remove('show');
      toast('登录失败', msg || 'Microsoft 登录流程出错', 'error', 6000, true);
    });
    var cancel = $('mc-device-cancel');
    if (cancel) cancel.addEventListener('click', function () {
      var d = $('mc-device-code-modal'); if (d) d.classList.remove('show');
      if (API.mcLoginCancel) API.mcLoginCancel();
    });
  }

  // ===== Modrinth 整合包导入 / 拖拽安装 =====
  function mlaLoaderLabel(l, v) {
    var mp = { vanilla: '原版', fabric: 'Fabric', quilt: 'Quilt', forge: 'Forge', neoforge: 'NeoForge' };
    var s = mp[l] || l || '原版';
    if (v) s += ' ' + v;
    return s;
  }
  function mlaPackRequirements(info) {
    return 'Minecraft ' + (info.mcVersion || '?') + ' · ' + mlaLoaderLabel(info.loader, info.loaderVersion) + ' · ' + (info.fileCount || 0) + ' 个文件';
  }
  function mlaPackFindToast(key) {
    var container = $('toast-container');
    if (!container) return null;
    var all = container.querySelectorAll('.toast-download');
    for (var i = 0; i < all.length; i++) if (all[i].getAttribute('data-key') === key) return all[i];
    return null;
  }
  function mlaPackToastSet(key, title, message, percent) {
    var container = $('toast-container');
    if (!container) return null;
    var pctRaw = Number(percent); if (!isFinite(pctRaw)) pctRaw = 0;
    var pct = Math.max(0, Math.min(100, Math.round(pctRaw)));
    var t = mlaPackFindToast(key);
    if (!t) {
      var fn = window.showToast || toast;
      t = fn(title, message, 'download', 0, false);
      if (!t) return null;
      t.setAttribute('data-key', key);
    } else {
      var te = t.querySelector('.toast-title'); if (te) te.textContent = title;
      var me = t.querySelector('.toast-msg'); if (me) me.textContent = message == null ? '' : String(message);
    }
    var tr = t.querySelector('.toast-download-track'); if (tr) tr.style.display = '';
    var fl = t.querySelector('.toast-download-fill');
    if (fl) { fl.style.width = pct + '%'; if (pct <= 0) fl.classList.add('flow'); else fl.classList.remove('flow'); }
    return t;
  }
  function mlaPackToastRemovePrefix(name) {
    var container = $('toast-container');
    if (!container) return;
    var all = container.querySelectorAll('.toast');
    for (var i = all.length - 1; i >= 0; i--) {
      var k = all[i].getAttribute('data-key') || '';
      if (k.indexOf('mcpack:') !== 0) continue;
      if (name && k.slice(-(String(name).length + 1)) !== ':' + String(name)) continue;
      if (all[i].parentNode) all[i].parentNode.removeChild(all[i]);
    }
  }
  function mlaPackApplyProgress(p) {
    var name = p.name || '';
    var pct = Number(p.percent); if (!isFinite(pct)) pct = 0;
    var totalTitle = p.total && p.total.title ? p.total.title : ('总进度 · ' + name);
    var totalMsg = p.total && p.total.message ? p.total.message : (p.message || '安装中...');
    var totalPct = p.total && p.total.percent != null ? p.total.percent : pct;
    var modTitle = p.module && p.module.title ? p.module.title : ('当前模块 · ' + (p.moduleTitle || '安装整合包'));
    var modMsg = p.module && p.module.message != null ? p.module.message : (p.message || '');
    var modPct = p.module && p.module.percent != null ? p.module.percent : (p.modulePercent != null ? p.modulePercent : pct);
    var fileTitle = p.file && p.file.title ? p.file.title : '当前文件';
    var fileMsg = p.file && p.file.message != null ? p.file.message : (p.fileMessage || '');
    var filePct = p.file && p.file.percent != null ? p.file.percent : (p.filePercent != null ? p.filePercent : pct);
    mlaPackToastSet('mcpack:total:' + name, totalTitle, totalMsg, totalPct);
    mlaPackToastSet('mcpack:module:' + name, modTitle, modMsg, modPct);
    mlaPackToastSet('mcpack:file:' + name, fileTitle, fileMsg, filePct);
  }
  function mlaOnModpackProgress(p) {
    if (!p || !p.name) return;
    if (p.phase === 'done') {
      if (p.aborted) { mlaPackToastRemovePrefix(p.name); return; }
      if (p.ok) {
        mlaPackToastSet('mcpack:total:' + p.name, '总进度 · ' + p.name, p.message || '安装完成', 100);
        mlaPackToastSet('mcpack:module:' + p.name, '当前模块 · 完成', p.message || '', 100);
        mlaPackToastSet('mcpack:file:' + p.name, '当前文件', '', 100);
        setTimeout(function () { mlaPackToastRemovePrefix(p.name); }, 2600);
      } else {
        mlaPackToastSet('mcpack:total:' + p.name, '总进度 · ' + p.name, p.message || '安装失败', p.percent || 0);
        setTimeout(function () { mlaPackToastRemovePrefix(p.name); }, 4500);
      }
      return;
    }
    mlaPackApplyProgress(p);
  }
  function mlaPackRun(info, versionDir) {
    if (!info || !info.filePath || !versionDir) return Promise.resolve({ ok: false, msg: '参数不完整' });
    if (!API.mcInstallModpack) { toast('提示', '当前环境不支持安装整合包', 'warning', 3000, true); return Promise.resolve({ ok: false }); }
    console.log('[modpack] 开始安装:', info.name, '->', versionDir, 'file=', info.filePath);
    toast('开始安装', '正在安装整合包 ' + info.name + '...', 'info', 3000, false);
    mlaPackToastSet('mcpack:total:' + info.name, '总进度 · ' + info.name, '准备安装整合包...', 1);
    mlaPackToastSet('mcpack:module:' + info.name, '当前模块 · 准备安装', '', 0);
    mlaPackToastSet('mcpack:file:' + info.name, '当前文件', '', 0);
    return API.mcInstallModpack({ filePath: info.filePath, versionDir: versionDir, name: info.name }).then(function (r) {
      console.log('[modpack] 安装返回:', info.name, JSON.stringify(r && { ok: r.ok, aborted: r.aborted, added: r.added, skipped: r.skipped, overrides: r.overrides, msg: r.msg }));
      if (!r) r = { ok: false, msg: '未知错误' };
      if (r.ok) {
        try { renderInstances(); refreshInstanceMods(); } catch (e) {}
        if (r.msg) toast('完成', r.msg, 'success', 4000, false);
      } else if (r.aborted) {
        toast('已取消', '已取消整合包安装', 'info', 2500, false);
      } else {
        toast('失败', r.msg || '整合包安装失败', 'error', 5000, true);
      }
      return r;
    }).catch(function (e) {
      toast('失败', String((e && e.message) || e || '整合包安装异常'), 'error', 5000, true);
      return { ok: false, msg: String((e && e.message) || e) };
    });
  }
  function mlaSanitizeInstName(s) {
    var v = String(s || '').trim();
    // 保留任意语言字母/数字（含中文）、_ . -；空白转 -；其余特殊字符直接去掉
    v = v.replace(/\s+/g, '-').replace(/[^\p{L}\p{N}_.-]+/gu, '').replace(/\.{2,}/g, '.').replace(/-+/g, '-').replace(/^[-.]+|[-.]+$/g, '');
    if (!v) v = 'modpack';
    if (v.length > 60) v = v.slice(0, 60).replace(/[-.]+$/g, '');
    return v || 'modpack';
  }
  function mlaUniqueInstName(base) {
    var exists = {};
    try {
      var box = $('mla-instance-list');
      if (box) Array.prototype.forEach.call(box.querySelectorAll('[data-vid]'), function (el) { exists[el.getAttribute('data-vid')] = 1; });
    } catch (e) {}
    if (!exists[base]) return base;
    for (var i = 2; i < 1000; i++) { var n = base + '-' + i; if (!exists[n]) return n; }
    return base + '-' + Date.now();
  }
  function mlaJoinPath() {
    var base = String(mcActiveFolder || '').replace(/[\/]+$/, '');
    var sep = (base.indexOf('/') >= 0 && base.indexOf('\\') < 0) ? '/' : '\\';
    var parts = Array.prototype.slice.call(arguments, 1);
    return base + sep + parts.join(sep);
  }
  function mlaCloseCreatePage() {
    var pg = $('mla-create-page');
    if (pg) pg.style.display = 'none';
    var app = document.querySelector('#page-minecraft .mla-app');
    if (app) app.style.display = 'flex';
  }
  function mlaResolveJavaForCreate() {
    var check = API.mcCheckJava ? API.mcCheckJava() : Promise.resolve({ ok: true, hasJava: true });
    return check.catch(function () { return { ok: true, hasJava: true }; }).then(function (r) {
      if (!r || r.hasJava) return { ok: true, extra: {} };
      var ask = (typeof window.showCustomDialog === 'function')
        ? window.showCustomDialog({
            title: '没有找到Java',
            message: '未检测到可用的 Java，是否安装 Java？',
            buttons: [
              { text: '确认安装', primary: true },
              { text: '已经安装了Java?' },
              { text: '取消', cancel: true }
            ]
          })
        : Promise.resolve(2);
      return ask.then(function (idx) {
        if (idx === 0) return { ok: true, extra: { installJava: true } };
        if (idx === 1) {
          return new Promise(function (resolve) {
            function pick() {
              if (!API.mcPickJavaDir) { resolve({ ok: false }); return; }
              API.mcPickJavaDir().then(function (pr) {
                if (!pr || pr.canceled) { resolve({ ok: false, canceled: true }); return; }
                if (pr.ok) { resolve({ ok: true, extra: { manualJavaHome: pr.home } }); return; }
                var again = (typeof window.showCustomDialog === 'function')
                  ? window.showCustomDialog({
                      title: '无效的 Java 目录',
                      message: pr.msg || '所选目录不是有效的 Java 目录，请重新选择',
                      buttons: [{ text: '重新选择', primary: true }, { text: '取消', cancel: true }]
                    })
                  : Promise.resolve(1);
                again.then(function (ci) { if (ci === 0) pick(); else resolve({ ok: false, canceled: true }); });
              }).catch(function () { resolve({ ok: false }); });
            }
            pick();
          });
        }
        return { ok: false, canceled: true };
      });
    });
  }
  function mlaInstallModpackAsNewInstance(info) {
    if (!mcActiveFolder) { toast('提示', '请先选择实例文件夹', 'warning', 3000, true); return; }
    var defaultName = mlaUniqueInstName(mlaSanitizeInstName(info.name || info.versionId || 'modpack'));
    var msg = '整合包：' + info.name + (info.versionId ? '（' + info.versionId + '）' : '') + '\n' +
      '需要：' + mlaPackRequirements(info) + '\n' +
      '将自动查找对应版本与加载器，单独创建新实例并下载安装。\n\n请输入新实例名称：';
    mlaPrompt('安装整合包', msg, '实例名称', defaultName).then(function (inputName) {
      if (inputName === null || inputName === undefined) return;
      var name = String(inputName).trim();
      if (!/^[\p{L}\p{N}_.-]+$/u.test(name)) { toast('提示', '实例名只能包含中英文、数字、_、.、-', 'warning', 3500, true); return; }
      var exists = false;
      try { var box = $('mla-instance-list'); if (box) exists = Array.prototype.some.call(box.querySelectorAll('[data-vid]'), function (el) { return el.getAttribute('data-vid') === name; }); } catch (e) {}
      if (exists) { toast('失败', '实例名 ' + name + ' 已存在，请换一个名字', 'error', 3500, true); return; }
      mlaResolveJavaForCreate().then(function (jr) {
        if (!jr || !jr.ok) {
          if (jr && jr.canceled) toast('已取消', '未安装 Java，已取消安装整合包', 'info', 2500, false);
          return;
        }
        var javaExtra = jr.extra || {};
        mlaCloseCreatePage();
        toast('开始创建', '正在创建实例 ' + name + '（' + info.mcVersion + ' · ' + mlaLoaderLabel(info.loader, info.loaderVersion) + '）...', 'info', 4000, false);
        API.mcCreateInstance({ folderPath: mcActiveFolder, name: name, gameVersion: info.mcVersion, loader: info.loader, loaderVersion: info.loaderVersion, installJava: !!javaExtra.installJava, manualJavaHome: javaExtra.manualJavaHome || '' }).then(function (r) {
          console.log('[modpack] 创建实例结果:', name, JSON.stringify(r && { ok: r.ok, msg: r.msg }));
          if (!r || !r.ok) { toast('创建失败', (r && r.msg) || '实例创建失败', 'error', 5000, true); return; }
          var versionDir = mlaJoinPath('versions', name);
          return mlaPackRun(info, versionDir);
        }).catch(function (e) {
          toast('创建异常', String((e && e.message) || e || '未知错误'), 'error', 5000, true);
        });
      });
    });
  }
  function mlaImportModpackClick() {
    if (!mcActiveFolder) { toast('提示', '请先选择实例文件夹', 'warning', 3000, true); return; }
    if (!API.mcPickModpack || !API.mcParseModpack) { toast('提示', '当前环境不支持导入整合包', 'warning', 3000, true); return; }
    API.mcPickModpack().then(function (fp) {
      if (!fp) return;
      return API.mcParseModpack(fp).then(function (res) {
        if (!res || !res.ok || !res.info) { toast('提示', (res && res.msg) || '不是可识别的 Modrinth 整合包', 'warning', 4000, true); return; }
        mlaInstallModpackAsNewInstance(res.info);
      });
    }).catch(function (e) {
      toast('失败', String((e && e.message) || e || '导入异常'), 'error', 5000, true);
    });
  }
  var mlaDragDepth = 0;
  function mlaDropOverlayEnsure() {
    var ov = $('mla-drop-overlay');
    if (!ov) {
      ov = document.createElement('div');
      ov.id = 'mla-drop-overlay';
      ov.className = 'mla-drop-overlay';
      ov.innerHTML = '<div class="mla-drop-box"><i class="fa-solid fa-file-import"></i><span>松开以创建新实例并安装 Modrinth 整合包</span></div>';
      var pg = $('page-minecraft');
      (pg || document.body).appendChild(ov);
    }
    return ov;
  }
  function mlaDropOverlayShow(show) {
    var ov = mlaDropOverlayEnsure();
    if (show) ov.classList.add('show'); else ov.classList.remove('show');
  }
  function mlaHandleDroppedFile(fp) {
    if (!fp) { toast('提示', '未获取到文件路径', 'warning', 3000, false); return; }
    if (!API.mcParseModpack) return;
    if (!mcActiveFolder) { toast('提示', '请先选择实例文件夹', 'warning', 3000, true); return; }
    API.mcParseModpack(fp).then(function (res) {
      if (!res || !res.ok || !res.info) {
        toast('提示', (res && res.msg) || '不是可识别的 Modrinth 整合包', 'warning', 3500, true);
        return;
      }
      mlaInstallModpackAsNewInstance(res.info);
    }).catch(function () { toast('提示', '不是可识别的 Modrinth 整合包', 'warning', 3000, true); });
  }
  function initModpackUi() {
    if (API.onModpackProgress) API.onModpackProgress(mlaOnModpackProgress);
    var imp = $('mla-import-modpack');
    if (imp && !imp.dataset.bound) {
      imp.dataset.bound = '1';
      imp.addEventListener('click', mlaImportModpackClick);
    }
    var page = $('page-minecraft');
    if (page && !page.dataset.modpackDropBound) {
      page.dataset.modpackDropBound = '1';
      var hasFiles = function (e) {
        try {
          var dt = e.dataTransfer;
          if (!dt) return false;
          if (dt.types) { for (var i = 0; i < dt.types.length; i++) if (dt.types[i] === 'Files') return true; }
          return false;
        } catch (err) { return false; }
      };
      page.addEventListener('dragenter', function (e) {
        if (!hasFiles(e)) return;
        e.preventDefault();
        mlaDragDepth++;
        mlaDropOverlayShow(true);
      });
      page.addEventListener('dragover', function (e) {
        if (!hasFiles(e)) return;
        e.preventDefault();
        try { e.dataTransfer.dropEffect = 'copy'; } catch (err) {}
        mlaDropOverlayShow(true);
      });
      page.addEventListener('dragleave', function (e) {
        var rt = e.relatedTarget;
        if (rt && page.contains(rt)) return;
        mlaDragDepth = 0;
        mlaDropOverlayShow(false);
      });
      page.addEventListener('drop', function (e) {
        if (!hasFiles(e)) return;
        e.preventDefault();
        e.stopPropagation();
        mlaDragDepth = 0;
        mlaDropOverlayShow(false);
        var f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
        var fp = f && (f.path || '');
        if (!fp) { toast('提示', '无法读取拖入的文件路径', 'warning', 3000, false); return; }
        mlaHandleDroppedFile(fp);
      });
    }
  }

  function init() {
    readFolders();
    initModpackUi();
    gridLoad();
    bindEvents();
    bindGridDrag();
    bindGridResize();
    bindGridActions();
    renderGridCards();
    refreshAccount();
    nameShowMode();
    renderInstances();
    renderLast();
    initMcRunning();
    setModSrc(mcModSrc, false);
    fetchModList();
    renderInstanceMods();
    window.addEventListener('mcAccountChanged', function () {
      mcOfflineName = localStorage.getItem('mcOfflineName') || '';
      refreshAccount();
      nameShowMode();
    });
    var pageEl = $('page-minecraft');
    if (pageEl) {
      new MutationObserver(function () {
        if (pageEl.classList.contains('active')) {
          readFolders();
          mcActiveFolder = localStorage.getItem('mcActiveFolder') || '';
          mcOfflineName = localStorage.getItem('mcOfflineName') || '';
          refreshAccount();
          nameShowMode();
          renderInstances();
          renderGridCards();
          renderLast();
          mcRunningRefresh();
          if (window.mlaPrefetch) window.mlaPrefetch();
        }
      }).observe(pageEl, { attributes: true, attributeFilter: ['class'] });
    }
    window.addEventListener('resize', function () {
      renderGridCards();
      renderLast();
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
  window.mlaHeadAvatar = headAvatar;
  window.mlaImportModpackFile = function (fp) {
    if (!fp) { toast('提示', '未获取到文件路径', 'warning', 3000, true); return; }
    try { if (typeof window.switchPage === 'function') window.switchPage('minecraft'); } catch (e) {}
    mlaHandleDroppedFile(fp);
  };
  window.mlaMsSkin = msSkin;
})();