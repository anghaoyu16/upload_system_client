// 内嵌官方学习通聊天页的基础桥接：
// 关键接口转发到主进程，其余原生接口提供安全默认值，避免页面因接口缺失白屏。
const { ipcRenderer } = require('electron');

function makeEventBus() {
  const listeners = new Map();
  return {
    on(ch, cb) {
      if (typeof ch !== 'string' || typeof cb !== 'function') return;
      const handler = (_e, ...args) => cb(...args);
      if (!listeners.has(ch)) listeners.set(ch, new Map());
      listeners.get(ch).set(cb, handler);
      ipcRenderer.on(ch, handler);
    },
    off(ch, cb) {
      const map = listeners.get(ch);
      if (!map) return;
      const handler = map.get(cb);
      if (handler) ipcRenderer.removeListener(ch, handler);
      map.delete(cb);
    },
    removeAllListeners(ch) {
      const map = listeners.get(ch);
      if (map) {
        map.forEach(handler => ipcRenderer.removeListener(ch, handler));
        listeners.delete(ch);
      }
    },
    emit(ch, ...args) { ipcRenderer.send(ch, ...args); },
    localEmit(ch, ...args) {
      const map = listeners.get(ch);
      if (!map) return;
      Array.from(map.values()).forEach(handler => {
        try { handler({}, ...args); } catch (e) {}
      });
    }
  };
}

const events = makeEventBus();
const store = new Map();
const messageStore = new Map();

// contextBridge 不能克隆 Proxy，因此按官方渲染器实际调用的方法名生成普通对象
const METHOD_LISTS = {
  MainWindowHelper: 'accessPath appIsLogin appLogOutAndLogin audioCallTo batchUpdateDescriptionWithPuid cacheMessageAudio cacheMessageImage cancelUploadToCloudDisk changeAccountLogin changeDataFilePath changeMessagePopHeight changeTabPanelHeight checkDiskFileDownloadChanged checkNewVersion clearMessageData clearNewDownloadCount closeSubTab closeWindowSubTab createChatGroups dataGenSign deleteDeptDataByDeptid deleteDownload deleteMineShieldData downloadDiskFile downloadDiskFolder dragDownloadFile expandMainMenu genRequest getAppDownloadUrl getAppErrorWindowVisible getAppShowName getAppSystemConfig getClipboardFilePath getCloudDownloadUrl getCloudExtFilesInfo getCloudVideoUrl getDownloadPath getImInfo getLanguage getMessageDataSize getPanToken getPcDeviceInfo getPriUser getResourceDetailUrl getSupportPreviewSuffix getTopTabId insertDeptInContact isOpenStudyConflict isShotConflict loadDownloadList loadFolderInfo meetOperate openChatPage openDialogWidthMask openDownloadCenter openDownloadFile openLoginPage openNewSubTab openShortcutKeys openSystemNetCenter openTabPanel openThisMessage openWindowWidthMask passportGenRequest pauseDownload relaunchToNewVersion removeAccount resumeDownload saveFileAs saveLocalFileAs screenshot searchLocalMeShieldData searchLocalNotice searchLocalShieldMeData searchLocalUser selectSubTab selectWindowSubTab setAppSystemConfig setClipboardFilePath setDownloadPath setKeyDefault setOpenStudyKey setScreenShotKey showItemInFolder showTab showTabItemMenu showUpdateReadyPopLater syncAllBlacklist syncAllContacts syncAllNotice syncContacts syncNoticeDraft tabBarMenuItemClick ucGenRequest updateCurrentFidUsers updateDeptSort updateNoticeFoldTag updateTabBarList updateTeamUnitData uploadFileToCloudDisk uploadFolderToCloudDisk uploadLogToCloudDisk useMode visibleNetStateView'.split(' '),
  RendererHelper: 'alert appLoginOut batchGetRobotInfo cacheDataToDb cacheImageData changeWindowSize checkFileExists closeWindow confirm copyImageAt createGroupMeetingLink dataUrlImgToBits downloadImage emit exitFullScreenWithEsc fileUrlToPath flashFrame flashTray focusWebPage focusWindow generateFileUrl getAccount getAppName getBase64Image getBaseFileInfo getCacheDataFromDb getClipboard getFileDataAsync getInitData getInitDataAsync getLanguage getMacStatusBarHeight getMachineId getMessageImageCachePath getMousePointInScreen getMousePointInWindow getPlatform getScreenBounds getScreenWorkArea getSysStore getTempStore getUID getUser getUserStore getUsersByPuids getUsersByTuids getVersion getWindowHandleId gotoMessagePage hasScreenCapturePermission hideWindow imgBitsToDataUrl invokeToMainProcess isAppPackaged isFileExists isNetOnline isOpenAtOsLogin isWindowFocused isWindowMinimized isWindowVisible maxOrResotreWindow minWindow netRequest normalizeToFileURL off offStoreDataChanged on onStoreDataChanged openExternal openFileInManagerAndSelect openPath openSystemPreferences openWindow openWindowWithTab osIsLowerThanWin10 pathToFileURL pingHost previewImage readLocalFile readyPreviewImageWindow relaunchApp removeAllListeners sendMsgConversation sendToMainProcess sendToOtherWindow sendToOuterWindow sendToView setAccount setAlwaysOnTop setAutoLogin setBadgeCount setBlockRefresh setClipboardByMainProcess setIgnoreMouseEvents setImageToClipboard setOpenAtOsLogin setSysStore setTempStore setUserStore shakeMainWindow showOpenDialog showWindow sseChat startTrackMouse stopTrackMouse toast'.split(' '),
  RendererProcessHelper: 'getWindowBounds setWindowBounds'.split(' '),
  AsrHelper: 'startByAmr'.split(' '),
  AudioVideoCallHelper: 'answerCall cancelAudioCall closeWindow endAudioCall initCallView muteAudio rejectCall'.split(' '),
  ContactsDbHelper: 'clearDeptPeopleCountCache loadContactsDb queryDeptInfoById queryDeptListByFid queryLocalUsersByTuids querySubDepts queryUnitAndTeamList queryUserListByDeptId searchLocalUser'.split(' '),
  DataMigrationHelper: 'cancelMigrationData migrationData'.split(' '),
  ImHelper: 'sendToMainIfNeed'.split(' '),
  NoticeDbHelper: 'deleteMoreNotice delteNotice insertFolder loadNoticeDb queryFolderList queryNoticeList queryfoldIdList queryfolderIdList querykeyList updateFolder updateMoreFolder updateMoreNotice updateNotice updateNoticeColumn'.split(' '),
  OnlineFileHelper: 'addSendFiles cancelTransferFile deleteTransferFileInfo getFileLocalPath getFileSavePath getServerMessageId getTransferFileInfo getTransferStatistics handleOnlineFileMessage offEvent onEvent receiveTransferFile rejectTransferFile setCreateNewMessageFun setSendCmdMessageFun setTranslateFun updateMyHxUid updateMyPuid'.split(' '),
  ProjectionRtcHelper: 'getChannelMemebers getScreenWindowsInfo hideToastMsg isShowScreen joinChannel onMessageReceived onNetworkQualityChanged onRemoteScreenShareStateChanged onScreenSharePaused onUserOffline releaseSdk setAutoSubscribeAudio startScreenShare stopScreenShare subscribeVideo toastMsgLong'.split(' '),
  ScreenShotHelper: 'getAllWindowsInfo loadScreenShotData screenShotFinished sendToOtherSceenshotWindow'.split(' ')
};

function defaultMethod(prop) {
  return function() {
    if (/^(get|query|check|is|has|load|read|search|fetch|normalize|pathToFileURL|fileUrlToPath)/.test(prop)) {
      return Promise.resolve(null);
    }
    return Promise.resolve(true);
  };
}

function createBridge(explicit, names) {
  const obj = Object.assign({}, explicit || {});
  (names || []).forEach(function(prop) {
    if (!(prop in obj)) obj[prop] = defaultMethod(prop);
  });
  return obj;
}

const mainWindowBase = Object.assign({}, events, {
  getLanguage: () => Promise.resolve('zh_CN'),
  getPlatform: () => Promise.resolve('win32'),
  getAppSystemConfig: () => Promise.resolve({ appVersion: '1.4.4', dataPath: '', userDataPath: '', platform: 'win32', windowShakeNotification: true, messageReminder: true }),
  useMode: () => Promise.resolve('default'),
  getTopTabId: () => Promise.resolve(''),
  appIsLogin: () => Promise.resolve(true),
  loadDownloadList: () => Promise.resolve([]),
  getSupportPreviewSuffix: () => Promise.resolve([]),
  genRequest(opts) {
    return ipcRenderer.invoke('xxt-official-gen-request', opts || {})
      .catch(() => ({ result: 0, msg: 'net interface return error' }));
  },
  getImInfo() {
    return ipcRenderer.invoke('xxt-official-get-im-info')
      .then(v => v || null)
      .catch(() => null);
  },
  getPcDeviceInfo() {
    return ipcRenderer.invoke('xxt-official-pc-device-info')
      .catch(() => ({ productId: 1000371, clientType: 'xxt', deviceId: 'xxt-webview', appName: '学习通', deviceName: 'PC', os: 'windows', autoLoginStatus: false, nextLoginNoConfirm: false }));
  },
  syncAllContacts(isFullUpdate) {
    return syncContactsFromServer().then(function(r) { return { state: r && r.state === 1 ? 1 : 0, success: r && r.state === 1 }; }).catch(function() { return { state: 0, success: false }; });
  },
  syncContacts(unitInfo, isFullUpdate) {
    return syncContactsFromServer().then(function(r) { return { state: r && r.state === 1 ? 1 : 0 }; }).catch(function() { return { state: 0 }; });
  },
  updateCurrentFidUsers(unitInfo) {
    return syncContactsFromServer().then(function() { return { success: true }; }).catch(function() { return { success: false }; });
  },
  updateTeamUnitData() {
    return syncContactsFromServer().then(function() { return { success: true }; }).catch(function() { return { success: false }; });
  },
  audioCallTo(puid) {
    return ipcRenderer.invoke('xxt-official-audio-call', String(puid == null ? '' : puid))
      .then(function(r) { return r !== false; })
      .catch(function() { return false; });
  },
  invokeToMainProcess(channel, ...args) {
    return ipcRenderer.invoke('__xxt_official_invoke__', channel, ...args)
      .catch(() => null);
  },
  sendToMainProcess(channel, ...args) { ipcRenderer.send(channel, ...args); }
});

const rendererBase = Object.assign({}, events, {
  getPlatform: () => Promise.resolve('win32'),
  getLanguage: () => Promise.resolve('zh_CN'),
  getVersion: () => Promise.resolve('1.4.4'),
  isAppPackaged: () => Promise.resolve(false),
  isNetOnline: () => Promise.resolve(true),
  osIsLowerThanWin10: () => Promise.resolve(false),
  getMousePointInWindow: () => Promise.resolve({ x: 0, y: 0 }),
  getMousePointInScreen: () => Promise.resolve({ x: 0, y: 0 }),
  getScreenWorkArea: () => Promise.resolve({ x: 0, y: 0, width: 1920, height: 1040 }),
  getScreenBounds: () => Promise.resolve({ x: 0, y: 0, width: 1920, height: 1080 }),
  getUser() {
    return ipcRenderer.invoke('xxt-official-get-user')
      .then(u => u || null)
      .catch(() => null);
  },
  getUID() {
    return ipcRenderer.invoke('xxt-official-get-user')
      .then(u => (u && u.uid != null) ? String(u.uid) : '')
      .catch(() => '');
  },
  shakeMainWindow(opts) {
    var type = opts && opts.type;
    if (type === 'receive') {
      return ipcRenderer.invoke('shake-window')
        .then(function() { return { success: true }; })
        .catch(function() { return { success: true }; });
    }
    return Promise.resolve({ success: true });
  },
  getAccount: () => Promise.resolve(null),
  getInitData: () => Promise.resolve({}),
  getInitDataAsync: () => Promise.resolve({}),
  getTempStore: (key) => Promise.resolve(store.has('temp:' + key) ? store.get('temp:' + key) : null),
  setTempStore: (key, val) => { store.set('temp:' + key, val); return Promise.resolve(true); },
  getSysStore: (key) => Promise.resolve(store.has('sys:' + key) ? store.get('sys:' + key) : null),
  setSysStore: (key, val) => { store.set('sys:' + key, val); return Promise.resolve(true); },
  getUserStore: (key) => Promise.resolve(store.has('user:' + key) ? store.get('user:' + key) : null),
  setUserStore: (key, val) => { store.set('user:' + key, val); return Promise.resolve(true); },
  getUsersByPuids(puids) {
    const arr = Array.isArray(puids) ? puids.map(String) : String(puids || '').split(',').map(function(s) { return s.trim(); }).filter(Boolean);
    return getUsersByRemote({ puids: arr }, arr, 'puid');
  },
  getUsersByTuids(tuids) {
    const arr = Array.isArray(tuids) ? tuids.map(String) : String(tuids || '').split(',').map(function(s) { return s.trim(); }).filter(Boolean);
    return getUsersByRemote({ tuids: arr }, arr, 'uid');
  },
  getCacheDataFromDb: () => Promise.resolve(null),
  cacheDataToDb: () => Promise.resolve(true),
  netRequest(opts) {
    return ipcRenderer.invoke('xxt-official-net-request', opts || {})
      .catch(() => ({ result: -1 }));
  },
  invokeToMainProcess(channel, ...args) {
    if (channel === '_countDeptPeople') return Promise.resolve(countDeptPeople(args[0]));
    return ipcRenderer.invoke('__xxt_official_invoke__', channel, ...args)
      .catch(() => null);
  },
  sendToMainProcess(channel, ...args) { ipcRenderer.send(channel, ...args); },
  sendToOtherWindow(channel, ...args) { events.localEmit(channel, ...args); ipcRenderer.send(channel, ...args); },
  sendToView(channel, ...args) { events.localEmit(channel, ...args); ipcRenderer.send(channel, ...args); },
  onFromMainProcess(ch, cb) { events.on(ch, cb); },
  offFromMainProcess(ch, cb) { events.off(ch, cb); }
});

const dbService = {
  message: {
    insertMessage(rows) {
      (Array.isArray(rows) ? rows : [rows]).forEach(r => {
        if (r && r.msgid != null) messageStore.set(r.msgid, r);
      });
      return Promise.resolve(true);
    },
    queryOneMessageById(id) { return Promise.resolve(messageStore.get(id) || null); },
    queryMessagesByConv() { return Promise.resolve([]); },
    getConversations() { return Promise.resolve([]); },
    getConversationByKey() { return Promise.resolve(null); }
  },
  invoke() { return Promise.resolve(null); }
};

// ===== 官方聊天页：内存数据库（模拟原版 SQLite 服务，供 window.db 使用） =====
const dbMem = {
  conversations: new Map(),
  topConversations: new Map(),
  msgFolders: new Map(),
  folderConversations: new Map(),
  messages: new Map(),
  messageAcks: new Map(),
  msgContacts: new Map(),
  groups: new Map(),
  groupMembers: [],
  deletedGroupMembers: [],
  seq: 1
};
const DB_PERSIST_KEY = '__xxtOfficialDbV1';
let dbSaveTimer = null;
function dbTouch() {
  if (dbSaveTimer) return;
  try {
    dbSaveTimer = setTimeout(function() {
      dbSaveTimer = null;
      try {
        const snapshot = {
          conversations: Array.from(dbMem.conversations.values()).slice(-300),
          messages: Array.from(dbMem.messages.values()).slice(-1500),
          msgContacts: Array.from(dbMem.msgContacts.values()).slice(-300),
          groups: Array.from(dbMem.groups.values()).slice(-200),
          groupMembers: dbMem.groupMembers.slice(-2000),
          seq: dbMem.seq
        };
        ipcRenderer.send('xxt-official-db-save', JSON.stringify(snapshot));
      } catch (e) {}
    }, 300);
  } catch (e) {}
}
(function dbRestore() {
  try {
    const raw = ipcRenderer.sendSync('xxt-official-db-load-sync');
    if (!raw || typeof raw !== 'string') return;
    const s = JSON.parse(raw);
    if (s && Array.isArray(s.conversations)) s.conversations.forEach(function(r) { if (r && r.conversationKey != null) { if (Array.isArray(r.avatarUrl)) r.avatarUrl = r.avatarUrl.join(','); dbMem.conversations.set(String(r.conversationKey), r); } });
    if (s && Array.isArray(s.messages)) s.messages.forEach(function(r) { if (r && r.msgid != null) dbMem.messages.set(String(r.msgid), r); });
    if (s && Array.isArray(s.msgContacts)) s.msgContacts.forEach(function(r) { if (r && r.uid != null) dbMem.msgContacts.set(String(r.uid), r); });
    if (s && Array.isArray(s.groups)) s.groups.forEach(function(r) { if (r && r.id != null) dbMem.groups.set(String(r.id), r); });
    if (s && Array.isArray(s.groupMembers)) dbMem.groupMembers = s.groupMembers;
    if (s && s.seq) dbMem.seq = s.seq;
  } catch (e) {}
})();
function dbParse(str, def) {
  if (typeof str !== 'string') return str == null ? def : str;
  try { const v = JSON.parse(str); return v == null ? def : v; } catch (e) { return def; }
}
function convDefaults(k) {
  return { id: 0, avatarUrl: '', name: '', conversationKey: k, conversationType: 'singleChat', fromId: '', fromName: '', latestMessage: '', latestMessageType: '', latestMessageSendType: 'success', latestMessageId: '', latestSendTime: 0, puid: '', targetId: '', unreadMessageNum: 0, ext: '', isTop: 0, topTime: 0, isNoDisturb: 0, isSilent: 0, isRemind: 0, isReply: 0, atMsgCounter: 0, draft: '', draftTime: 0, isCare: 0, isNewNotice: 0, clazzName: '', origin: '' };
}
function upsertConv(obj) {
  if (!obj || obj.conversationKey == null) return { success: true };
  const k = String(obj.conversationKey);
  const row = Object.assign({}, convDefaults(k), dbMem.conversations.get(k) || {});
  for (const f in obj) {
    if (!Object.prototype.hasOwnProperty.call(obj, f)) continue;
    if (obj[f] === undefined) continue;
    let v = obj[f];
    if (f === 'ext' && v && typeof v === 'object') { try { v = JSON.stringify(v); } catch (e) { v = ''; } }
    else if (f === 'avatarUrl' && Array.isArray(v)) { v = v.join(','); }
    else if (typeof v === 'boolean') v = v ? 1 : 0;
    row[f] = v;
  }
  row.conversationKey = k;
  if (!row.id) row.id = ++dbMem.seq;
  dbMem.conversations.set(k, row);
  dbTouch();
  return { success: true };
}
function dbMsgsOf(convKey) {
  const k = String(convKey);
  return Array.from(dbMem.messages.values()).filter(function(r) { return String(r.conversationKey) === k; });
}
function dbSortAsc(rows) { rows.sort(function(a, b) { return (Number(a.time) || 0) - (Number(b.time) || 0); }); return rows; }
function dbSortDesc(rows) { rows.sort(function(a, b) { return (Number(b.time) || 0) - (Number(a.time) || 0); }); return rows; }
function dbInsertMessage(opt) {
  if (!opt) return { success: true, unreadCount: 0 };
  const mb = dbParse(opt.msgbody, {}) || {};
  const id = opt.msgid != null ? String(opt.msgid) : (mb.id != null ? String(mb.id) : ('local_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7)));
  let ucount = opt.unreadCount;
  if (opt.isSelf) ucount = (mb.chatType === 'groupChat') ? 0 : 1;
  else if (ucount == null) ucount = 0;
  const convKey = opt.conversationKey != null ? String(opt.conversationKey) : String(mb.chatType === 'groupChat' ? (mb.to || '') : (mb.from || ''));
  const row = {
    msgid: id,
    time: Number(opt.time != null ? opt.time : (mb.time || Date.now())),
    conversationKey: convKey,
    isread: opt.isread != null ? opt.isread : (opt.isSelf ? 1 : 0),
    unreadCount: Number(ucount) || 0,
    msg: opt.msg != null ? String(opt.msg) : String(mb.msg || ''),
    msgtype: opt.msgtype || mb.type || 'txt',
    customtype: opt.customtype || '',
    msgbody: typeof opt.msgbody === 'string' ? opt.msgbody : JSON.stringify(opt.msgbody || mb || {}),
    senduid: opt.senduid != null ? String(opt.senduid) : String(mb.from != null ? mb.from : ''),
    isplay: opt.isplay != null ? opt.isplay : 0,
    checkMsgReadTime: 0,
    isRecall: opt.isRecall != null ? opt.isRecall : (mb.isRecall ? 1 : 0),
    isRichMessage: opt.isRichMessage != null ? opt.isRichMessage : 0,
    attachmentType: opt.attachmentType || '',
    attachmentTitle: opt.attachmentTitle || ''
  };
  dbMem.messages.set(row.msgid, row);
  dbTouch();
  return { success: true, unreadCount: row.unreadCount, groupMemberList: [] };
}

let xxtConvSynced = false;
let xxtConvSyncing = null;
function xxtConvEnsure() {
  if (xxtConvSynced) return Promise.resolve(true);
  if (xxtConvSyncing) return xxtConvSyncing;
  xxtConvSyncing = ipcRenderer.invoke('xxt-official-easemob-proxy', 'conversations', {}).then(function(r) {
    if (!r || !r.ok || !Array.isArray(r.data)) return false;
    r.data.forEach(function(c) {
      if (!c || !c.key) return;
      const key = String(c.key);
      const old = dbMem.conversations.get(key) || null;
      if (!old || (Number(c.latestTime) || 0) >= (Number(old.latestSendTime) || 0)) {
        const row = Object.assign({}, old || {}, {
          id: old && old.id ? old.id : (++dbMem.seq),
          name: c.name || (old && old.name) || key,
          conversationKey: key,
          conversationType: c.isGroup ? 'groupChat' : 'singleChat',
          latestMessage: c.latestMessage || '',
          latestMessageType: c.latestType || 'txt',
          latestMessageSendType: 'success',
          latestSendTime: Number(c.latestTime) || (old && old.latestSendTime) || Date.now(),
          unreadMessageNum: Math.max(Number(old && old.unreadMessageNum) || 0, Number(c.unread) || 0),
          puid: c.puid || (old && old.puid) || '',
          targetId: key,
          fromId: c.isGroup ? (old && old.fromId) || '' : key,
          fromName: (old && old.fromName) || '',
          ext: JSON.stringify(c.ext || {})
        });
        dbMem.conversations.set(key, row);
      }
      if (!c.isGroup) {
        const mc = dbMem.msgContacts.get(key) || {};
        dbMem.msgContacts.set(key, Object.assign({ uid: key, name: c.name || mc.name || key, nick: c.name || mc.nick || '', puid: c.puid || mc.puid || '' }, mc, { uid: key, name: c.name || mc.name || key, puid: c.puid || mc.puid || '' }));
      }
    });
    if (r.data.length) dbTouch();
    xxtConvSynced = true;
    return true;
  }).catch(function() { return false; }).then(function(v) { xxtConvSyncing = null; return v; });
  return xxtConvSyncing;
}
function xxtHistoryRows(o) {
  const rowsAll = dbMsgsOf(o.conversationKey).filter(function(r) { return r.msgtype !== 'tips'; });
  const last = o.lastValue != null && o.lastValue !== '' ? Number(o.lastValue) : null;
  let rows = rowsAll;
  if (last != null) rows = rowsAll.filter(function(r) { return o.queryType === 'next' ? Number(r.time) > last : Number(r.time) < last; });
  dbSortDesc(rows);
  return rows.slice(0, Number(o.pageSize) || 20);
}
const xxtHistoryFetched = {};
function xxtGetHistory(o) {
  if (!o || !o.conversationKey) return Promise.resolve({ success: false, rows: [] });
  const key = String(o.conversationKey);
  const rows = xxtHistoryRows(o);
  const first = (o.lastValue == null || o.lastValue === '');
  if (!first || rows.length >= (Number(o.pageSize) || 20) || xxtHistoryFetched[key]) return Promise.resolve({ success: true, rows: rows });
  xxtHistoryFetched[key] = true;
  const conv = dbMem.conversations.get(key);
  return ipcRenderer.invoke('xxt-official-easemob-proxy', 'history', { key: key, chatType: conv && conv.conversationType === 'groupChat' ? 'groupChat' : 'singleChat' }).then(function(r) {
    if (r && r.ok && Array.isArray(r.data)) {
      r.data.forEach(function(m) {
        if (!m || !m.id) return;
        const id = String(m.id);
        if (dbMem.messages.has(id)) return;
        const mb = { id: id, type: m.type || 'txt', chatType: m.chatType || 'singleChat', msg: m.msg || '', from: m.from || '', to: m.to || '', time: Number(m.time) || Date.now(), ext: m.ext || {} };
        dbMem.messages.set(id, { msgid: id, time: mb.time, conversationKey: key, isread: 1, unreadCount: 0, msg: mb.msg, msgtype: mb.type, customtype: '', msgbody: JSON.stringify(mb), senduid: mb.from, isplay: 0, checkMsgReadTime: 0, isRecall: 0, isRichMessage: 0, attachmentType: '', attachmentTitle: '' });
      });
      if (r.data.length) dbTouch();
    }
    return { success: true, rows: xxtHistoryRows(o) };
  }).catch(function() { return { success: true, rows: rows }; });
}
function dbConversation(method, args, p) {
  switch (method) {
    case 'insertOrUpdateConversation': return upsertConv(p);
    case 'queryConversationData': return xxtConvEnsure().then(function() { return { success: true, rows: Array.from(dbMem.conversations.values()).map(function(r) { if (r && Array.isArray(r.avatarUrl)) r.avatarUrl = r.avatarUrl.join(','); return r; }) }; });
    case 'queryTopConversationData': return { success: true, rows: Array.from(dbMem.conversations.values()).filter(function(r) { return !!r.isTop; }) };
    case 'queryTopConversationIsSync': return { success: true, rows: [] };
    case 'queryNewTopConversation': return { success: true, rows: Array.from(dbMem.topConversations.values()) };
    case 'queryAllIsNoDisturbConversation': return { success: true, rows: Array.from(dbMem.conversations.values()).filter(function(r) { return !!r.isNoDisturb; }) };
    case 'queryAllMsgFolders': return { success: true, folders: Array.from(dbMem.msgFolders.values()), conversation: Array.from(dbMem.folderConversations.values()) };
    case 'queryTopMsgFolders': return { success: true, rows: Array.from(dbMem.msgFolders.values()).filter(function(r) { return !!r.isTop; }) };
    case 'queryFolderConversation': { const fc = dbMem.folderConversations.get(String(p)); return fc ? { success: true, data: dbMem.msgFolders.get(String(fc.folderId)) || null } : { success: false }; }
    case 'insertMsgFolders': { const list = Array.isArray(p) ? p : []; if (list.length) { dbMem.msgFolders.clear(); list.forEach(function(f) { if (f && f.id != null) dbMem.msgFolders.set(String(f.id), f); }); } dbTouch(); return { success: true }; }
    case 'insertSingleMsgFolder': { if (p && p.id != null) { dbMem.msgFolders.set(String(p.id), p); dbTouch(); } return { success: true }; }
    case 'updateMsgFolder': { const f = dbMem.msgFolders.get(String(p && p.folderId)); if (f && p && p.obj) Object.assign(f, p.obj); dbTouch(); return { success: true }; }
    case 'deleteMsgFolder': dbMem.msgFolders.delete(String(p)); dbTouch(); return { success: true };
    case 'insertFolderConversation': { const list = Array.isArray(p) ? p : []; dbMem.folderConversations.clear(); list.forEach(function(x) { if (x && x.msgId != null) dbMem.folderConversations.set(String(x.msgId), x); }); dbTouch(); return { success: true }; }
    case 'insertSingleFolderConversation': { if (p && p.msgId != null) { dbMem.folderConversations.set(String(p.msgId), p); dbTouch(); } return { success: true }; }
    case 'deleteSingleFolderConversation': dbMem.folderConversations.delete(String(p)); dbTouch(); return { success: true };
    case 'deleteFolderConversation': Array.from(dbMem.folderConversations.keys()).forEach(function(k) { if (String(dbMem.folderConversations.get(k).folderId) === String(p)) dbMem.folderConversations.delete(k); }); dbTouch(); return { success: true };
    case 'deleteConversationItem': dbMem.conversations.delete(String(p && p.conversationKey)); dbTouch(); return { success: true };
    case 'deleteAllConversations': dbMem.conversations.clear(); dbTouch(); return { success: true };
    case 'updateConversationData': { const c = dbMem.conversations.get(String(p && p.conversationKey)); if (c && p && p.obj) Object.assign(c, p.obj); dbTouch(); return { success: true }; }
    case 'batchUpdateSinglePuid': { if (p && typeof p === 'object') Object.keys(p).forEach(function(k) { const c = dbMem.conversations.get(String(k)); if (c) c.puid = String(p[k]); }); dbTouch(); return { success: true }; }
    case 'batchUpdateLatestMessageSendType': { const keys = (p && p.conversationKeys) || []; keys.forEach(function(k) { const c = dbMem.conversations.get(String(k)); if (c) c.latestMessageSendType = p.latestMessageSendType; }); dbTouch(); return { success: true }; }
    case 'updateConversationsIsNoDisturb': { const ids = (p && p.conversationIds) || []; const v = p && p.value ? 1 : 0; ids.forEach(function(k) { const c = dbMem.conversations.get(String(k)); if (c) c.isNoDisturb = v; }); dbTouch(); return { success: true }; }
    case 'insertOrUpdateTopConversation': { if (p && p.sessionId != null) { const k = String(p.sessionId); dbMem.topConversations.set(k, Object.assign({}, dbMem.topConversations.get(k) || {}, p)); dbTouch(); } return { success: true }; }
    case 'updateGroupTopIsSync': { const t = dbMem.topConversations.get(String(p)); if (t) t.isSync = 1; dbTouch(); return { success: true }; }
    case 'deleteNewTopConversation': dbMem.topConversations.delete(String(p)); dbTouch(); return { success: true };
    case 'deleteAllTopConversation': dbMem.topConversations.clear(); dbTouch(); return { success: true };
    default:
      if (/^update/.test(method)) {
        const key = p && p.conversationKey != null ? String(p.conversationKey) : '';
        if (key) {
          const c = dbMem.conversations.get(key);
          if (c) {
            Object.keys(p).forEach(function(f) {
              if (f === 'conversationKey') return;
              let v = p[f];
              if (f === 'obj' && v && typeof v === 'object') { Object.assign(c, v); return; }
              if (typeof v === 'boolean') v = v ? 1 : 0;
              c[f] = v;
            });
            dbTouch();
          }
        }
        return { success: true };
      }
      return /^query/.test(method) ? { success: true, rows: [] } : { success: true };
  }
}

function dbMessage(method, args, p) {
  const arg0 = args[0], arg1 = args[1], arg2 = args[2];
  switch (method) {
    case 'insertMessage': return dbInsertMessage(arg0);
    case 'batchInsertMessage': {
      let list = Array.isArray(arg0) ? arg0 : (Array.isArray(p) ? p : []);
      list.forEach(function(x) { if (x) dbInsertMessage(x); });
      return { success: true };
    }
    case 'queryLastMessage': {
      const rows = dbMsgsOf(arg0).filter(function(r) { return r.msgtype !== 'tips'; });
      dbSortDesc(rows);
      return rows.length ? { success: true, data: rows[0] } : { success: false };
    }
    case 'queryLastMessageNotInviteTip': {
      const rows = dbMsgsOf(arg0).filter(function(r) { return r.msgtype !== 'tips'; });
      dbSortDesc(rows);
      if (!rows.length) return { success: false };
      const r = rows[0];
      return { success: true, data: Object.assign({}, dbParse(r.msgbody, {}) || {}, { isread: r.isread, isplay: r.isplay, unreadCount: r.unreadCount || 0 }) };
    }
    case 'queryLastNotAudioMessage': {
      const rows = dbMsgsOf(arg0).filter(function(r) { return r.msgtype !== 'tips' && r.msgtype !== 'audio'; });
      dbSortDesc(rows);
      return rows.length ? { success: true, data: rows[0] } : { success: false };
    }
    case 'queryOneMessageById': { const r = dbMem.messages.get(String(arg0)); return r ? { success: true, data: r } : { success: false }; }
    case 'queryMessageByKeyAndTime': {
      const t = Number(arg1);
      const r = Array.from(dbMem.messages.values()).find(function(x) { return String(x.conversationKey) === String(arg0) && Number(x.time) === t; });
      return r || null;
    }
    case 'queryMessageWithIds': {
      const ids = Array.isArray(arg0) ? arg0.map(String) : [];
      return ids.map(function(id) { return dbMem.messages.get(id); }).filter(Boolean);
    }
    case 'queryChatHistory': {
      const start = Number(arg1) || 0;
      const limit = Number(arg2) || 50;
      const rows = dbSortDesc(dbMsgsOf(arg0).filter(function(r) { return r.msgtype !== 'tips' && Number(r.time) >= start; }));
      return rows.slice(0, limit);
    }
    case 'queryChatHistoryCount': return dbMsgsOf(arg0).length;
    case 'getHistoryMessage': return xxtGetHistory(arg0 || {});
      // (handled above)
    case 'queryMessageByMsg': return { success: true, rows: [] };
    case 'queryConversationMsgByMsg': {
      const kw = String(arg1 || '');
      const rows = dbSortDesc(dbMsgsOf(arg0).filter(function(r) { return r.msgtype !== 'tips' && String(r.msg || '').indexOf(kw) >= 0; })).slice(0, 20);
      return { success: true, rows: rows.map(function(r) { return dbParse(r.msgbody, {}) || {}; }) };
    }
    case 'queryMsgCheckRead': {
      const list = Array.isArray(arg1) ? arg1.map(String) : [];
      if (!list.length) return { success: false, rows: [] };
      const rows = dbMsgsOf(arg0).filter(function(r) { return list.indexOf(String(r.msgid)) >= 0; }).map(function(r) { return Object.assign({}, dbParse(r.msgbody, {}) || {}, { isread: r.isread }); });
      return { success: true, rows: rows };
    }
    case 'queryMessageAck': return { success: true, rows: Array.from(dbMem.messageAcks.values()) };
    case 'insertMessageAck': { const d = arg0; if (d && d.msgid != null) { dbMem.messageAcks.set(String(d.msgid) + '|' + String(d.acktype), d); dbTouch(); } return { success: true }; }
    case 'deleteSevenDaysAck': { const cutoff = Date.now() - 7 * 86400000; Array.from(dbMem.messageAcks.keys()).forEach(function(k) { const v = dbMem.messageAcks.get(k); if (Number((v && v.time) || 0) < cutoff) dbMem.messageAcks.delete(k); }); return { success: true }; }
    case 'deleteSingleAck': dbMem.messageAcks.delete(String(arg0) + '|' + String(arg1)); return { success: true };
    case 'updateMessage': { const r = dbMem.messages.get(String(arg0)); if (r && arg1) { Object.assign(r, arg1); if (arg1.msgbody) { const mb = dbParse(arg1.msgbody, {}) || {}; if (mb.msg != null) r.msg = String(mb.msg); if (mb.type) r.msgtype = mb.type; } } dbTouch(); return { success: true }; }
    case 'updateMessageFieldInMsgbody': {
      const r = dbMem.messages.get(String(arg0));
      if (!r) return { success: false, data: 'Message not found' };
      const mb = dbParse(r.msgbody, {}) || {};
      mb[arg1] = arg2;
      r.msgbody = JSON.stringify(mb);
      dbTouch();
      return { success: true, data: { success: true } };
    }
    case 'updateMessageSendType': return dbMessage('updateMessageFieldInMsgbody', [arg0, 'sendType', arg1], arg0);
    case 'updateMsgBody': {
      const mb = arg0, localId = arg1;
      if (!mb) return null;
      const r = dbMem.messages.get(String(localId)) || dbMem.messages.get(String(mb.id));
      if (r) {
        r.msgbody = JSON.stringify(mb);
        r.msgid = String(mb.id != null ? mb.id : r.msgid);
        if (mb.msg != null) r.msg = String(mb.msg);
        dbTouch();
      }
      return { success: true };
    }
    case 'batchUpdateMessageSendType': {
      const ids = (Array.isArray(arg0) ? arg0 : []).map(String);
      const sendType = arg1;
      ids.forEach(function(id) {
        const r = dbMem.messages.get(id);
        if (r) { const mb = dbParse(r.msgbody, {}) || {}; mb.sendType = sendType; r.msgbody = JSON.stringify(mb); }
      });
      dbTouch();
      return { success: true };
    }
    case 'batchUpdateOtherRead': {
      const data = (p && p.data) || (arg0 && arg0.data) || [];
      data.forEach(function(item) {
        const r = dbMem.messages.get(String(item.msgId));
        if (r) { if (item.msgbody) r.msgbody = item.msgbody; if (item.unreadCount != null) r.unreadCount = item.unreadCount; }
      });
      dbTouch();
      return { success: true, successCount: data.length, errorCount: 0 };
    }
    case 'updateMessageSelfReadByTime': {
      const t = Number(arg1) || 0;
      let unread = 0;
      dbMsgsOf(arg0).forEach(function(r) { if (Number(r.time) <= t) r.isread = 1; });
      dbMsgsOf(arg0).forEach(function(r) { if (!r.isread) unread++; });
      dbTouch();
      return { success: true, unReadNum: unread };
    }
    case 'updateMessageSelfRead': {
      const key = arg0, mid = arg2;
      dbMsgsOf(key).forEach(function(r) { if (!mid || String(r.msgid) === String(mid)) r.isread = 1; });
      const unread = dbMsgsOf(key).filter(function(r) { return !r.isread; }).length;
      dbTouch();
      return { success: true, unReadNum: unread };
    }
    case 'updateAllMessageRead': { dbMsgsOf(arg0).forEach(function(r) { r.isread = 1; }); dbTouch(); return { success: true }; }
    case 'updateAudioPlayStatus': { const r = dbMem.messages.get(String(arg1)); if (r) { r.isplay = 1; dbTouch(); } return { success: true }; }
    case 'updateMessageOthterRead':
    case 'updateSingleMessageOthterRead':
    case 'updateMessageGroupAnnounceExt':
    case 'updateMessageSelfReadByTime2': return { success: true };
    case 'delOneMessage': dbMem.messages.delete(String(arg0)); dbTouch(); return { success: true };
    case 'deleteMessages': (Array.isArray(arg0) ? arg0 : []).forEach(function(id) { dbMem.messages.delete(String(id)); }); dbTouch(); return { success: true };
    case 'delAllMessageRecord': dbMsgsOf(arg0).forEach(function(r) { dbMem.messages.delete(String(r.msgid)); }); dbTouch(); return { success: true };
    case 'deleteAllMessageRecord': dbMem.messages.clear(); dbMem.conversations.clear(); dbMem.groups.clear(); dbMem.groupMembers = []; dbMem.deletedGroupMembers = []; dbTouch(); return { success: true };
    case 'queryGroupIsReadAll': return { success: true, rows: dbMsgsOf(arg0).filter(function(r) { return !r.isread; }) };
    case 'queryGroupByKeyWithRobotList': return { success: false, data: null };
    case 'queryDatesWithHasMessage': return { success: true, rows: [] };
    case 'autoHandleMessageDbMsg': return { success: true };
    default: return /^query/.test(method) ? { success: true, rows: [] } : { success: true };
  }
}

function dbContact(method, args, p) {
  if (method === 'queryAllMsgContacts') return { success: true, rows: Array.from(dbMem.msgContacts.values()) };
  if (method === 'insertMsgContacts') {
    const list = Array.isArray(p) ? p : (Array.isArray(args[0]) ? args[0] : [p]);
    list.forEach(function(u) { if (u && u.uid != null) { const k = String(u.uid); dbMem.msgContacts.set(k, Object.assign({}, dbMem.msgContacts.get(k) || {}, u)); } });
    dbTouch();
    return { success: true };
  }
  if (method === 'updatePeopleNameInMsgContact') {
    const r = dbMem.msgContacts.get(String(args[0]));
    if (r) { r.name = args[1]; dbTouch(); }
    return { success: true };
  }
  return { success: true, rows: [] };
}

function dbGroup(method, args, p) {
  const arg0 = args[0], arg1 = args[1], arg2 = args[2];
  switch (method) {
    case 'insetGroupDetail': { if (p && p.id != null) { const k = String(p.id); dbMem.groups.set(k, Object.assign({}, dbMem.groups.get(k) || {}, p)); dbTouch(); } return { success: true }; }
    case 'updateGroupDetail': { const g = dbMem.groups.get(String(arg0)); if (g && arg1) Object.assign(g, arg1); dbTouch(); return { success: true }; }
    case 'updateGroupMemberDetail': {
      dbMem.groupMembers.forEach(function(m) { if (String(m.groupid || m.groupId) === String(arg0) && String(m.uid) === String(arg1)) Object.assign(m, arg2 || {}); });
      dbTouch();
      return { success: true };
    }
    case 'updateGroupAdminList': {
      const admins = (Array.isArray(arg1) ? arg1 : []).map(String);
      dbMem.groupMembers.forEach(function(m) { if (String(m.groupid || m.groupId) === String(arg0)) m.admin = admins.indexOf(String(m.uid)) >= 0 ? 1 : 0; });
      dbTouch();
      return { success: true };
    }
    case 'updateGroupOwner': {
      dbMem.groupMembers.forEach(function(m) { if (String(m.groupid || m.groupId) === String(arg0) && String(m.uid) === String(arg1)) m.owner = arg2 ? 1 : 0; });
      dbTouch();
      return { success: true };
    }
    case 'insetGroupMembers': {
      const list = Array.isArray(p) ? p : (Array.isArray(arg0) ? arg0 : [p]);
      list.forEach(function(m) {
        if (!m) return;
        const gid = String(m.groupid != null ? m.groupid : (m.groupId != null ? m.groupId : ''));
        const uid = String(m.uid != null ? m.uid : '');
        if (!gid || !uid) return;
        const idx = dbMem.groupMembers.findIndex(function(x) { return String(x.groupid || x.groupId) === gid && String(x.uid) === uid; });
        const row = Object.assign({ groupid: gid }, m);
        if (idx >= 0) Object.assign(dbMem.groupMembers[idx], row);
        else dbMem.groupMembers.push(row);
      });
      dbTouch();
      return { success: true };
    }
    case 'queryGroup': {
      const key = arg0;
      const rows = Array.from(dbMem.groups.values()).filter(function(g) { return key == null || key === '' || String(g.id) === String(key); });
      return { success: true, rows: rows };
    }
    case 'queryGroupMembers': {
      const key = String(arg0);
      return { success: true, rows: dbMem.groupMembers.filter(function(m) { return String(m.groupid || m.groupId) === key && Number(m.status == null ? 1 : m.status) === 1; }) };
    }
    case 'queryGroupMembersUidName': {
      const key = String(arg0);
      const obj = {};
      dbMem.groupMembers.forEach(function(m) { if (String(m.groupid || m.groupId) === key && Number(m.status == null ? 1 : m.status) === 1) obj[String(m.uid)] = m.name || ''; });
      return { success: true, rows: obj };
    }
    case 'queryPeopleDetail': {
      return { success: true, rows: dbMem.groupMembers.filter(function(m) { return String(m.groupid || m.groupId) === String(arg0) && String(m.uid) === String(arg1) && Number(m.status == null ? 1 : m.status) === 1; }) };
    }
    case 'queryPeopleDetailInDeletedGroup': {
      return { success: true, rows: dbMem.deletedGroupMembers.filter(function(m) { return String(m.groupid || m.groupId) === String(arg0) && String(m.uid) === String(arg1); }) };
    }
    case 'queryPeopleInDeletedGroupMember': {
      return { success: true, data: dbMem.deletedGroupMembers.filter(function(m) { return String(m.uid) === String(arg0); }) };
    }
    case 'queryFirstPeopleDetail': {
      const r = dbMem.groupMembers.find(function(m) { return String(m.uid) === String(arg0); });
      return { success: true, data: r || null };
    }
    case 'updatePeopleNameInGroup': {
      dbMem.groupMembers.forEach(function(m) { if (String(m.uid) === String(arg0)) m.name = arg1; });
      dbTouch();
      return { success: true };
    }
    case 'delGroupMembers': {
      const gid = String(arg0), uids = (Array.isArray(arg1) ? arg1 : []).map(String);
      dbMem.groupMembers = dbMem.groupMembers.filter(function(m) { return !(String(m.groupid || m.groupId) === gid && (uids.indexOf(String(m.uid)) >= 0 || Number(m.status) === 0)); });
      dbTouch();
      return { success: true };
    }
    case 'destroyGroup': {
      const gid = String(arg0 != null ? arg0 : p);
      dbMem.groups.delete(gid);
      dbMem.groupMembers = dbMem.groupMembers.filter(function(m) { return String(m.groupid || m.groupId) !== gid; });
      dbMem.deletedGroupMembers = dbMem.deletedGroupMembers.filter(function(m) { return String(m.groupid || m.groupId) !== gid; });
      dbMem.conversations.delete(gid);
      Array.from(dbMem.messages.keys()).forEach(function(k) { if (String(dbMem.messages.get(k).conversationKey) === gid) dbMem.messages.delete(k); });
      dbTouch();
      return { success: true };
    }
    case 'insetDeletedGroupMembers': {
      const list = Array.isArray(p) ? p : (Array.isArray(arg0) ? arg0 : [p]);
      list.forEach(function(m) { if (m) dbMem.deletedGroupMembers.push(Object.assign({}, m)); });
      dbTouch();
      return { success: true };
    }
    case 'queryDeletedGroupMembers': {
      return { success: true, rows: dbMem.deletedGroupMembers.filter(function(m) { return String(m.groupid || m.groupId) === String(arg0); }) };
    }
    case 'queryGroupOwner': {
      const r = dbMem.groupMembers.find(function(m) { return String(m.groupid || m.groupId) === String(arg0) && (Number(m.owner) === 1 || m.owner === true); });
      return r || null;
    }
    case 'isDeptGroup': {
      const g = dbMem.groups.get(String(arg0));
      if (!g) return false;
      const desc = dbParse(g.description, {}) || {};
      return Number(desc.groupType) === 103;
    }
    case 'deleteAllGroupData': dbMem.groups.clear(); dbMem.groupMembers = []; dbMem.deletedGroupMembers = []; dbTouch(); return { success: true };
    default: return /^query/.test(method) ? { success: true, rows: [] } : { success: true };
  }
}

function dbInvoke(key, args) {
  args = Array.isArray(args) ? args : (args == null ? [] : [args]);
  const k = String(key || '');
  const colon = k.indexOf(':');
  const ns = colon > 0 ? k.slice(0, colon) : '';
  const method = colon > 0 ? k.slice(colon + 1) : '';
  const p = args[0];
  try {
    if (ns === 'conversation') return dbConversation(method, args, p);
    if (ns === 'message') return dbMessage(method, args, p);
    if (ns === 'contact') return dbContact(method, args, p);
    if (ns === 'group') return dbGroup(method, args, p);
  } catch (e) {
    console.error('[xxt-db] ' + k + ' error:', e);
    return { success: false };
  }
  return /^query|^get|^search|^load/.test(method) ? { success: true, rows: [] } : { success: true };
}

const windowDb = {
  connect() { return Promise.resolve(true); },
  getInitStatus() { return Promise.resolve(true); },
  invoke(key, args) { return Promise.resolve().then(function() { return dbInvoke(key, args); }); }
};

// ===== 通讯录：同步官方数据 + 本地查询 =====
const contactsState = { units: [], depts: [], users: [], userDepts: [], loaded: false };
let contactsSyncPromise = null;
function normUser(u) {
  if (!u) return null;
  const r = Object.assign({}, u);
  r.uid = r.uid != null ? String(r.uid) : (r.id != null ? String(r.id) : '');
  r.puid = r.puid != null ? String(r.puid) : '';
  r.fid = r.fid != null ? String(r.fid) : '';
  r.name = r.name || r.nick || '';
  r.nick = r.nick || r.name;
  r.simplepinyin = r.simplepinyin || '';
  r.fullpinyin = r.fullpinyin || '';
  if (!r.pic || !/^https?:/i.test(String(r.pic))) r.pic = 'https://photo.chaoxing.com/p/' + (r.puid || r.uid) + '_80';
  return r;
}
function mergeContactUser(u) {
  if (!u || !u.uid) return;
  const idx = contactsState.users.findIndex(function(x) { return String(x.uid) === String(u.uid) && (!u.fid || !x.fid || String(x.fid) === String(u.fid)); });
  if (idx >= 0) Object.assign(contactsState.users[idx], u);
  else contactsState.users.push(u);
}
function countDeptPeople(ppath) {
  try {
    let deptId = '';
    if (Array.isArray(ppath) && ppath.length) {
      const last = ppath[ppath.length - 1];
      deptId = String(typeof last === 'object' ? (last.id != null ? last.id : last.deptid) : last);
    } else if (typeof ppath === 'string') {
      const parts = ppath.split('/').filter(Boolean);
      deptId = parts.length ? parts[parts.length - 1] : ppath;
    }
    if (!deptId) return 0;
    const set = new Set();
    contactsState.userDepts.forEach(function(ud) { if (String(ud.deptid) === deptId) set.add(String(ud.uid)); });
    return set.size;
  } catch (e) { return 0; }
}
function syncContactsFromServer() {
  if (contactsSyncPromise) return contactsSyncPromise;
  contactsSyncPromise = (async function() {
    try {
      let me = null;
      try { me = await ipcRenderer.invoke('xxt-official-get-user'); } catch (e) {}
      let puid = me && me.puid ? String(me.puid) : '';
      if (!puid) {
        try { const im = await ipcRenderer.invoke('xxt-official-get-im-info'); if (im && im.puid) puid = String(im.puid); } catch (e) {}
      }
      if (!puid) return { state: 0 };
      async function gen(opts) {
        try { return await ipcRenderer.invoke('xxt-official-gen-request', opts); } catch (e) { return { result: 0 }; }
      }
      const r1 = await gen({ baseUrl: 'https://contactsyd.chaoxing.com', url: '/apis/roster/getUserUnitList', getParams: { puid: puid, from: 'contacts' }, tokenSign: true, method: 'get' });
      const units = [];
      if (r1 && r1.result === 1 && Array.isArray(r1.msg)) {
        r1.msg.forEach(function(u) {
          if (!u) return;
          const it = Object.assign({}, u);
          it.fid = String(it.fid != null ? it.fid : '');
          it.name = it.name || '';
          it.addressbookDataType = Number(it.addressbookDataType == null ? 0 : it.addressbookDataType) || 0;
          it.sort = it.sort != null ? it.sort : 0;
          if (it.fid) units.push(it);
        });
      }
      if (!units.some(function(u) { return u.fid && u.fid !== '-1'; }) && me && Array.isArray(me.unitConfigInfos)) {
        me.unitConfigInfos.forEach(function(c) {
          if (c && c.fid != null && String(c.fid)) {
            units.push({ fid: String(c.fid), name: c.schoolname || (c.fid === '3415' ? '浙江东方职业技术学院' : '') || '我的单位', addressbookDataType: 0, sort: 0, userTimeStamp: '', userDeptTimeStamp: '', userDeptTimeAuxValue: '', deptMcode: '' });
          }
        });
      }
      if (!units.some(function(u) { return u.fid === '-1'; })) {
        units.unshift({ fid: '-1', name: '团队', addressbookDataType: 0, sort: 0, userTimeStamp: '', userDeptTimeStamp: '', userDeptTimeAuxValue: '', deptMcode: '' });
      }
      const allDepts = [], allUsers = new Map(), allUserDepts = [];
      for (const unit of units) {
        const fid = unit.fid;
        try {
          let cpage = 1, pageNum = 1;
          while (cpage <= 20 && cpage <= pageNum) {
            const r2 = await gen({ baseUrl: 'https://contactsyd.chaoxing.com', url: '/apis/dept/getDepts', getParams: { puid: puid, fid: fid, pageSize: '1000', cpage: String(cpage), type: 'unit', addHideUserTag: '1' }, tokenSign: true, method: 'get' });
            if (!r2 || r2.result !== 1 || !r2.data) break;
            (r2.data.depts || []).forEach(function(d) {
              if (!d) return;
              const x = Object.assign({}, d);
              x.fid = String(x.fid != null ? x.fid : fid);
              x.id = String(x.id != null ? x.id : '');
              x.pid = String(x.pid != null ? x.pid : '-1');
              x.name = x.name || '';
              x.subdeptcount = x.subdeptcount != null ? x.subdeptcount : 0;
              x.usercount = x.usercount != null ? x.usercount : 0;
              x.sort = x.sort != null ? x.sort : 0;
              if (x.id) allDepts.push(x);
            });
            pageNum = (r2.data.ph && r2.data.ph.pageNum) ? Number(r2.data.ph.pageNum) : 1;
            cpage++;
          }
        } catch (e) {}
        try {
          let lastValue = '', pages = 0;
          while (pages < 20) {
            const gp = { puid: puid, fid: fid, pageSize: '1000', type: fid === '-1' ? 'bycustom' : 'byunit' };
            if (lastValue) gp.offsetValue = lastValue;
            const r3 = await gen({ baseUrl: 'https://contactsyd.chaoxing.com', url: '/apis/roster/getUsers', getParams: gp, tokenSign: true, method: 'get' });
            if (!r3 || r3.result !== 1) break;
            const list = (r3.msg && r3.msg.innerUsers) || [];
            list.forEach(function(u) {
              const x = normUser(u);
              if (x && x.uid) { x.fid = fid; allUsers.set(x.uid + '|' + fid, x); }
            });
            const pg = r3.pagesOffset || {};
            if (!pg || pg.lastPage == 1 || !pg.lastValue || pg.lastValue === lastValue) break;
            lastValue = pg.lastValue;
            pages++;
          }
        } catch (e) {}
        try {
          let lastValue = '', lastAux = '', pages = 0;
          while (pages < 20) {
            const gp = { puid: puid, fid: fid, pageSize: '1000' };
            if (lastValue) gp.offsetValue = lastValue;
            if (lastAux) gp.offsetAuxValue = String(lastAux);
            const r4 = await gen({ baseUrl: 'https://contactsyd.chaoxing.com', url: '/apis/dept/getUsersDepts', getParams: gp, tokenSign: true, method: 'get' });
            if (!r4 || r4.result !== 1 || !r4.data) break;
            (r4.data.list || []).forEach(function(ud) {
              if (!ud) return;
              const x = Object.assign({}, ud);
              x.uid = String(x.uid != null ? x.uid : '');
              x.fid = String(x.fid != null ? x.fid : fid);
              x.deptid = String(x.deptid != null ? x.deptid : '');
              allUserDepts.push(x);
            });
            if (r4.data.lastPage == 1 || !r4.data.lastValue) break;
            lastValue = r4.data.lastValue;
            lastAux = r4.data.lastAuxValue || '';
            pages++;
          }
        } catch (e) {}
      }
      contactsState.units = units;
      contactsState.depts = allDepts;
      contactsState.users = Array.from(allUsers.values());
      contactsState.userDepts = allUserDepts;
      contactsState.loaded = true;
      return { state: 1 };
    } catch (e) {
      return { state: 0 };
    } finally {
      contactsSyncPromise = null;
    }
  })();
  return contactsSyncPromise;
}
function getUsersByRemote(opts, ids, key) {
  const local = contactsState.users.filter(function(u) { return ids.indexOf(String(u[key])) >= 0; });
  if (local.length >= ids.length && ids.length > 0) return Promise.resolve(local);
  return ipcRenderer.invoke('xxt-official-get-users', opts).then(function(list) {
    const arr = (Array.isArray(list) ? list : []).map(normUser).filter(Boolean);
    arr.forEach(mergeContactUser);
    return arr.length ? arr : local;
  }).catch(function() { return local; });
}
function matchKeyword(u, kw) {
  if (!kw) return true;
  const k = String(kw).toLowerCase();
  return String(u.name || '').toLowerCase().indexOf(k) >= 0 || String(u.nick || '').toLowerCase().indexOf(k) >= 0 || String(u.fullpinyin || '').toLowerCase().replace(/\s+/g, '').indexOf(k) >= 0 || String(u.simplepinyin || '').toLowerCase().indexOf(k) >= 0;
}
const contactsDb = {
  loadContactsDb() {
    return syncContactsFromServer().then(function() { return { success: true }; }).catch(function() { return { success: true }; });
  },
  queryUnitAndTeamList() {
    return Promise.resolve({
      success: true,
      data: {
        unitList: contactsState.units.slice(),
        teamList: contactsState.depts.filter(function(d) { return d.fid === '-1' && d.pid === '-1'; }).slice()
      }
    });
  },
  queryDeptListByFid(fid, pid, addressbookDataType) {
    const ff = String(fid), pp = String(pid == null ? '-1' : pid);
    const list = contactsState.depts.filter(function(d) { return String(d.fid) === ff && String(d.pid) === pp; }).map(function(d) {
      return Object.assign({}, d, { addressbookDataType: addressbookDataType != null ? addressbookDataType : 0 });
    });
    return Promise.resolve({ success: true, data: { deptList: list } });
  },
  queryUserListByDeptId(deptid, fid) {
    const did = String(deptid), ff = String(fid);
    const uidMap = {};
    contactsState.userDepts.forEach(function(ud) {
      if (String(ud.deptid) === did && String(ud.fid) === ff) uidMap[String(ud.uid)] = ud;
    });
    const list = [];
    contactsState.users.forEach(function(u) {
      if (String(u.fid) === ff && uidMap[String(u.uid)]) {
        const row = Object.assign({}, u);
        if (uidMap[String(u.uid)].category != null) row.category = uidMap[String(u.uid)].category;
        list.push(row);
      }
    });
    return Promise.resolve({ success: true, data: { userList: list } });
  },
  searchLocalUser(keyword, breadcrumbObj) {
    const kw = String(keyword || '').trim();
    let pool = contactsState.users.slice();
    if (breadcrumbObj && breadcrumbObj.level !== 0 && breadcrumbObj.fid) {
      const fid = String(breadcrumbObj.fid);
      if (breadcrumbObj.deptid) {
        const did = String(breadcrumbObj.deptid);
        const ids = new Set([did]);
        (function collect(pid) {
          contactsState.depts.forEach(function(d) {
            if (String(d.fid) === fid && String(d.pid) === String(pid) && ids.indexOf(String(d.id)) < 0) { ids.add(String(d.id)); collect(d.id); }
          });
        })(did);
        const uids = new Set();
        contactsState.userDepts.forEach(function(ud) { if (String(ud.fid) === fid && ids.has(String(ud.deptid))) uids.add(String(ud.uid)); });
        pool = pool.filter(function(u) { return String(u.fid) === fid && uids.has(String(u.uid)); });
      } else {
        pool = pool.filter(function(u) { return String(u.fid) === fid; });
      }
    }
    return Promise.resolve(pool.filter(function(u) { return matchKeyword(u, kw); }));
  },
  queryDeptInfoById(id) {
    const sid = String(id);
    return Promise.resolve(contactsState.depts.filter(function(d) { return String(d.id) === sid; }));
  },
  querySubDepts(id) {
    const sid = String(id);
    return Promise.resolve(contactsState.depts.filter(function(d) { return String(d.pid) === sid; }));
  },
  clearDeptPeopleCountCache() { return true; },
  queryLocalUsersByTuids(tuids) {
    const ids = Array.isArray(tuids) ? tuids.map(String) : String(tuids || '').split(',').map(function(s) { return s.trim(); }).filter(Boolean);
    const found = contactsState.users.filter(function(u) { return ids.indexOf(String(u.uid)) >= 0 || ids.indexOf(String(u.puid)) >= 0; });
    if (found.length >= ids.length || !ids.length) return Promise.resolve(found);
    return ipcRenderer.invoke('xxt-official-get-users', { tuids: ids }).then(function(list) {
      const arr = (Array.isArray(list) ? list : []).map(normUser).filter(Boolean);
      arr.forEach(mergeContactUser);
      return arr;
    }).catch(function() { return found; });
  }
};

const api = {
  db: windowDb,
  MainWindowHelper: createBridge(mainWindowBase, METHOD_LISTS.MainWindowHelper),
  RendererHelper: createBridge(rendererBase, METHOD_LISTS.RendererHelper),
  ContactsDbHelper: createBridge(contactsDb, METHOD_LISTS.ContactsDbHelper),
  RendererProcessHelper: createBridge(Object.assign({}, events, {
    invokeToMainProcess: (channel, ...args) => ipcRenderer.invoke('__xxt_official_invoke__', channel, ...args).catch(() => null),
    sendToMainProcess: (channel, ...args) => ipcRenderer.send(channel, ...args),
    onFromMainProcess: (ch, cb) => events.on(ch, cb),
    offFromMainProcess: (ch, cb) => events.off(ch, cb),
    registeCallback() {},
    removeCallback() {}
  }), METHOD_LISTS.RendererProcessHelper),
  DbService: dbService
};

// 其它原生 Helper 的占位实现，避免官方 UI 按钮点击时报错
Object.keys(METHOD_LISTS).forEach(function(name) {
  if (!(name in api)) api[name] = createBridge({}, METHOD_LISTS[name]);
});

try {
  const { contextBridge } = require('electron');
  Object.keys(api).forEach(function(name) {
    try { contextBridge.exposeInMainWorld(name, api[name]); }
    catch (e) { window[name] = api[name]; }
  });
} catch (e) {
  Object.keys(api).forEach(function(name) { window[name] = api[name]; });
}
