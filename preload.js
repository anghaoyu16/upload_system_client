const { contextBridge, ipcRenderer, webUtils } = require('electron');
const fs = require('fs');
const path = require('path');

let clientConfig = {};
try {
    const configPath = path.join(__dirname, 'config.json');
    if (fs.existsSync(configPath)) {
        clientConfig = JSON.parse(fs.readFileSync(configPath, 'utf-8'));
    }
} catch (e) {
    console.error('[Preload] 读取客户端配置文件失败:', e.message);
}

let mmdDir, mmdBlobsDir, mmdModelsPath, mmdAiDir, mmdAiProjectsPath;
try {
    const userDataPath = ipcRenderer.sendSync('get-user-data-path');
    mmdDir = path.join(userDataPath, 'mmd');
    mmdBlobsDir = path.join(mmdDir, 'blobs');
    mmdModelsPath = path.join(mmdDir, 'models.json');
    mmdAiDir = path.join(mmdDir, 'ai_images');
    mmdAiProjectsPath = path.join(mmdAiDir, 'projects.json');
    if (!fs.existsSync(mmdDir)) fs.mkdirSync(mmdDir, { recursive: true });
    if (!fs.existsSync(mmdBlobsDir)) fs.mkdirSync(mmdBlobsDir, { recursive: true });
    if (!fs.existsSync(mmdAiDir)) fs.mkdirSync(mmdAiDir, { recursive: true });
} catch (e) {
    console.error('[MMD preload] init failed:', e.message);
}

function loadModelsJson() {
    if (!mmdModelsPath) return [];
    try { if (fs.existsSync(mmdModelsPath)) return JSON.parse(fs.readFileSync(mmdModelsPath, 'utf-8')); }
    catch (e) { console.error('[MMD preload] loadModelsJson:', e.message); }
    return [];
}
function saveModelsJson(models) {
    if (!mmdModelsPath) return;
    try { fs.writeFileSync(mmdModelsPath, JSON.stringify(models, null, 2), 'utf-8'); }
    catch (e) { console.error('[MMD preload] saveModelsJson:', e.message); }
}
function loadAiProjectsJson() {
    if (!mmdAiProjectsPath) return [];
    try { if (fs.existsSync(mmdAiProjectsPath)) return JSON.parse(fs.readFileSync(mmdAiProjectsPath, 'utf-8')); }
    catch (e) { console.error('[MMDAI preload] loadAiProjectsJson:', e.message); }
    return [];
}
function saveAiProjectsJson(projects) {
    if (!mmdAiProjectsPath) return;
    try { fs.writeFileSync(mmdAiProjectsPath, JSON.stringify(projects, null, 2), 'utf-8'); }
    catch (e) { console.error('[MMDAI preload] saveAiProjectsJson:', e.message); }
}

contextBridge.exposeInMainWorld('electronAPI', {
    getClientConfig: () => clientConfig,
    getFilePath: (file) => {
        try { return webUtils.getPathForFile(file) || file.path || null; } catch (e) { return file.path || null; }
    },
    minimize: () => ipcRenderer.send('window-minimize'),
    maximize: () => ipcRenderer.send('window-maximize'),
    close: () => ipcRenderer.send('window-close'),
    quitApp: () => ipcRenderer.send('app-quit'),

    setAutoStart: (enable) => ipcRenderer.send('set-auto-start', enable),
    getAutoStart: () => ipcRenderer.invoke('get-auto-start'),
    setFullscreenStart: (enable) => ipcRenderer.send('set-fullscreen-start', enable),
    getFullscreenStart: () => ipcRenderer.invoke('get-fullscreen-start'),
    setMaximizeStart: (enable) => ipcRenderer.send('set-maximize-start', enable),
    getMaximizeStart: () => ipcRenderer.invoke('get-maximize-start'),
    getAppVersion: () => ipcRenderer.invoke('get-app-version'),
    setTitle: (title) => ipcRenderer.send('set-title', title),

    setEscHideEnabled: (enable) => ipcRenderer.send('set-esc-hide-enabled', enable),
    setGlobalShortcutEnabled: (enable) => ipcRenderer.send('set-global-shortcut-enabled', enable),
    setGlobalShortcutKey: (shortcut) => ipcRenderer.send('set-global-shortcut-key', shortcut),
    getShortcutsConfig: () => ipcRenderer.invoke('shortcuts-get-config'),

    setZoomFactor: (factor) => ipcRenderer.send('set-zoom-factor', factor),
    getZoomFactor: () => ipcRenderer.invoke('get-zoom-factor'),
    onZoomFactorUpdated: (callback) => ipcRenderer.on('zoom-factor-updated', (event, pct) => callback(pct)),

    setAlwaysOnTop: (flag) => ipcRenderer.send('set-always-on-top', flag),
    setDeveloper: (dev) => ipcRenderer.send('set-developer', dev),
    setChaoxingSkin: (enable) => ipcRenderer.send('set-chaoxing-skin', enable),
    getChaoxingSkin: () => ipcRenderer.invoke('get-chaoxing-skin'),
    getChaoxingSkinSync: () => ipcRenderer.sendSync('get-chaoxing-skin-sync'),

    checkForUpdate: () => ipcRenderer.invoke('check-update-local'),
    fetchUpdateInfo: (url) => ipcRenderer.invoke('fetch-update-info', url),
    autoUpdate: (downloadUrl, version) => ipcRenderer.send('auto-update', downloadUrl, version),
    installUpdate: (installerPath) => ipcRenderer.send('install-update', installerPath),
    onUpdateProgress: (callback) => ipcRenderer.on('update-progress', (event, percent) => callback(percent)),
    onFileDownloadProgress: (callback) => ipcRenderer.on('file-download-progress', (event, percent, fileName) => callback(percent, fileName)),
    onUpdateDownloaded: (callback) => ipcRenderer.on('update-downloaded', (event, installerPath) => callback(installerPath)),
    onUpdateDownloadError: (callback) => ipcRenderer.on('update-download-error', (event, errMsg) => callback(errMsg)),
    onUpdateReady: (callback) => ipcRenderer.on('update-ready', (event, info) => callback(info)),

    onNetworkStatus: (callback) => {
        ipcRenderer.on('network-status', (event, online) => callback(online));
    },

    shellSpawn: (opts) => ipcRenderer.invoke('shell-spawn', opts),
    shellWrite: (payload) => ipcRenderer.invoke('shell-write', payload),
    shellResize: (payload) => ipcRenderer.invoke('shell-resize', payload),
    shellClose: (payload) => ipcRenderer.invoke('shell-close', payload),
    onShellOutput: (callback) => ipcRenderer.on('shell-output', (event, data) => callback(data)),
    onShellClose: (callback) => ipcRenderer.on('shell-close', (event, data) => callback(data)),

    downloadFile: (url, fileName, token) => ipcRenderer.invoke('download-file', { url, fileName, token }),
    cancelDownload: () => ipcRenderer.send('cancel-download'),
    selectFile: () => ipcRenderer.invoke('select-file'),
    openFile: (filePath) => ipcRenderer.invoke('open-file', filePath),
    checkFilesExist: (paths) => ipcRenderer.invoke('files-exist', paths),
    gamesPickExe: () => ipcRenderer.invoke('games-pick-exe'),
    gamesPickUrl: () => ipcRenderer.invoke('games-pick-url'),
    gamesPickScript: () => ipcRenderer.invoke('games-pick-script'),
    gamesLaunch: (cfg) => ipcRenderer.invoke('games-launch', cfg),
    gamesGetIcon: (filePath) => ipcRenderer.invoke('games-get-icon', filePath),
    gamesGetIcons: (filePath) => ipcRenderer.invoke('games-get-icons', filePath),
    gamesPickIcon: () => ipcRenderer.invoke('games-pick-icon'),
    gamesResolveLnk: (filePath) => ipcRenderer.invoke('games-resolve-lnk', filePath),
    pathIsDir: (p) => ipcRenderer.invoke('path-is-dir', p),
    gamesLaunchExternal: (payload) => ipcRenderer.invoke('games-launch-external', payload),

    portCheck: (port) => ipcRenderer.invoke('port-check', port),
    portKill: (port, admin) => ipcRenderer.invoke('port-kill', port, admin),
    serviceRestart: (cfg) => ipcRenderer.invoke('service-restart', cfg),

    saveBackgroundFile: (filePath, filename) => {
        return ipcRenderer.invoke('save-background-file', filePath, filename);
    },
    saveSplashFile: (filePath, filename) => {
        return ipcRenderer.invoke('save-splash-file', filePath, filename);
    },
    removeSplash: () => ipcRenderer.invoke('remove-splash'),
    saveFontFile: (filePath, filename) => ipcRenderer.invoke('save-font-file', filePath, filename),
    getFontInfo: () => ipcRenderer.invoke('get-font-info'),
    removeFont: () => ipcRenderer.invoke('remove-font'),
    getBackgroundInfo: () => ipcRenderer.invoke('get-background-info'),
    removeBackground: () => ipcRenderer.invoke('remove-background'),
    getStorageDiskInfo: () => ipcRenderer.invoke('storage-get-disk'),
    getStorageUsage: () => ipcRenderer.invoke('storage-get-usage'),
    getStorageDetail: () => ipcRenderer.invoke('storage-get-detail'),
    getRuntimeInfo: () => ipcRenderer.invoke('get-runtime-info'),
    clearStorageCache: () => ipcRenderer.invoke('storage-clear-cache'),
    setBackgroundPlaybackRate: (rate) => ipcRenderer.send('set-background-playback-rate', rate),
    onLoadSavedBackground: (callback) => ipcRenderer.on('load-saved-background', (event, bgInfo) => callback(bgInfo)),
    onDownloadComplete: (callback) => ipcRenderer.on('download-complete', (event, filePath) => callback(filePath)),
    onDownloadError: (callback) => ipcRenderer.on('download-error', (event, errMsg) => callback(errMsg)),
    onDownloadCanceled: (callback) => ipcRenderer.on('download-canceled', (event, fileName) => callback(fileName)),

    isMaximized: () => ipcRenderer.invoke('window-is-maximized'),
    onWindowStateChange: (callback) => {
        ipcRenderer.on('window-state-changed', (event, isMax) => callback(isMax));
    },
    onWindowHiding: (callback) => ipcRenderer.on('window-hiding', () => callback()),

    onWebviewNavigate: (callback) => ipcRenderer.on('webview-navigate', (event, url) => callback(url)),
    onOpenNewTab: (callback) => ipcRenderer.on('open-new-tab', (event, url) => callback(url)),
    onHomeOpenNewTab: (callback) => ipcRenderer.on('home-open-new-tab', (event, data) => callback(data)),
    registerHomeBrowserWebview: (webContentsId) => ipcRenderer.send('register-home-browser-webview', webContentsId),
    chMusicProbe: (wcId) => ipcRenderer.invoke('chmusic-probe', wcId),
    chMusicControl: (wcId, act, val) => ipcRenderer.invoke('chmusic-control', wcId, act, val),
    chMusicListAll: () => ipcRenderer.invoke('chmusic-ls'),

    openXxtWindow: () => ipcRenderer.invoke('open-xxt-window'),

    // 远程协助（局域网）
    remoteStartServer: () => ipcRenderer.invoke('remote-server-start'),
    remoteStopServer: () => ipcRenderer.invoke('remote-server-stop'),
    remoteServerStatus: () => ipcRenderer.invoke('remote-server-status'),
    onRemoteServerStatus: (callback) => ipcRenderer.on('remote-server-status', (event, st) => callback(st)),
    remoteConnect: (code, opts) => ipcRenderer.invoke('remote-client-connect', code, opts || {}),
    remoteClientStatus: () => ipcRenderer.invoke('remote-client-status'),

    // 音乐合成器：导出
    musicExportAudio: (payload) => ipcRenderer.invoke('music-export-audio', payload),
    musicExportProject: (jsonText, name) => ipcRenderer.invoke('music-export-project', { jsonText: jsonText, name: name }),
    musicImportProject: () => ipcRenderer.invoke('music-import-project'),

    // 开发者选项：演示模式
    demoModeEnter: () => ipcRenderer.invoke('demo-mode-enter'),
    demoModeExit: () => ipcRenderer.invoke('demo-mode-exit'),
    demoModeStatus: () => ipcRenderer.invoke('demo-mode-status'),
    getWindow3DStatus: () => ipcRenderer.invoke('get-window-3d-status'),
    setWindow3D: (enabled) => ipcRenderer.invoke('set-window-3d', enabled),
    demoStageUpdate: (payload) => ipcRenderer.invoke('demo-stage-update', payload),
    demoWindowScale: (scale) => ipcRenderer.invoke('demo-window-scale', scale),
    demoWindowFocusPanel: (on) => ipcRenderer.invoke('demo-window-focus-panel', on),
    demoWindowCenterCard: (on, mode) => ipcRenderer.invoke('demo-window-center-card', on, mode),
    demoOfficialXxt: (on) => ipcRenderer.invoke('demo-official-xxt', on),
    onDemoModeChanged: (callback) => ipcRenderer.on('demo-mode-changed', (event, active) => callback(!!active)),
    onDemoAutoStart: (callback) => ipcRenderer.on('demo-auto-start', () => callback()),
    onDemoAutoGuide: (callback) => ipcRenderer.on('demo-auto-guide', () => callback()),
    onDemoAutoStop: (callback) => ipcRenderer.on('demo-auto-stop', () => callback()),
    onDemoAutoJump: (callback) => ipcRenderer.on('demo-auto-jump', (event, index) => callback(index)),

    // 桌面分身（独立原生 RDP 窗口 + 后台服务）
    startChildSession: () => ipcRenderer.invoke('child-session-start'),
    getRdpStatus: () => ipcRenderer.invoke('child-session-status'),
    getRdpConfig: () => ipcRenderer.invoke('rdp-config-get'),
    setRdpConfig: (cfg) => ipcRenderer.invoke('rdp-config-set', cfg),
    getScreenSize: () => ipcRenderer.invoke('get-screen-size'),
    winGetBounds: () => ipcRenderer.invoke('win-bounds-get'),
    winSetBounds: (bounds) => ipcRenderer.invoke('win-bounds-set', bounds),
    showChildSession: () => ipcRenderer.send('child-session-show'),
    hideChildSession: () => ipcRenderer.send('child-session-hide'),
    logoffChildSession: () => ipcRenderer.send('child-session-logoff'),
    closeChildSession: () => ipcRenderer.send('child-session-close'),
    onRdpStatusChanged: (callback) => ipcRenderer.on('rdp-status-changed', (event, running) => callback(running)),

    xxtCheckCookies: () => ipcRenderer.invoke('xxt-check-cookies'),
    xxtLogout: () => ipcRenderer.invoke('xxt-logout'),
    onXxtLoginState: (callback) => ipcRenderer.on('xxt-login-state', (event, state) => callback(state)),
    onXxtLoginSuccess: (callback) => ipcRenderer.on('xxt-login-success', (event, urls) => callback(urls)),
    onXxtOpenNewTab: (callback) => ipcRenderer.on('xxt-open-new-tab', (event, url) => callback(url)),
    onXxtOfficialAudioCall: (callback) => ipcRenderer.on('xxt-official-audio-call', (event, data) => callback(data)),
    onXxtOfficialEasemobReq: (callback) => ipcRenderer.on('xxt-official-easemob-req', (event, req) => callback(req)),
    sendXxtOfficialEasemobRes: (id, data) => ipcRenderer.send('xxt-official-easemob-res', id, data),

    getAcrylicEnabled: () => ipcRenderer.invoke('get-acrylic-enabled'),
    setAcrylicEnabled: (enabled) => ipcRenderer.invoke('set-acrylic-enabled', enabled),
    setWindowTransparent: (enabled) => ipcRenderer.invoke('set-window-transparent', enabled),
    getWindowTransparent: () => ipcRenderer.invoke('get-window-transparent'),
    setWindowOpacity: (value) => ipcRenderer.invoke('set-window-opacity', value),
    getWindowOpacity: () => ipcRenderer.invoke('get-window-opacity'),
    getHighPerformance: () => ipcRenderer.invoke('get-high-performance'),
    setHighPerformance: (enabled) => ipcRenderer.invoke('set-high-performance', enabled),
    setWindowClickThrough: (enabled) => ipcRenderer.invoke('set-window-clickthrough', enabled),
    setMinSize: (minW, minH) => ipcRenderer.invoke('set-min-size', minW, minH),
    getWindowClickThrough: () => ipcRenderer.invoke('get-window-clickthrough'),
    setIgnoreMouseEvents: (ignore) => ipcRenderer.invoke('set-ignore-mouse-events', ignore),
    toggleDevPanel: () => ipcRenderer.invoke('toggle-dev-panel'),
    isDevPanelOpen: () => ipcRenderer.invoke('is-dev-panel-open'),
    closeDevPanel: () => ipcRenderer.send('dev-panel-close'),
    minimizeDevPanel: () => ipcRenderer.send('dev-panel-minimize'),
    setDevPanelAlwaysOnTop: (flag) => ipcRenderer.send('dev-panel-always-on-top', flag),
    isDevPanelAlwaysOnTop: () => ipcRenderer.invoke('is-dev-panel-always-on-top'),
    setMainWindowClickThrough: (flag) => ipcRenderer.send('main-window-click-through', flag),
    setDevPanelShortcutEnabled: (enable) => ipcRenderer.send('set-dev-panel-shortcut-enabled', enable),
    setDevPanelShortcutKey: (shortcut) => ipcRenderer.send('set-dev-panel-shortcut-key', shortcut),
    setExtShortcutEnabled: (enable) => ipcRenderer.send('set-ext-shortcut-enabled', enable),
    setExtShortcutKey: (shortcut) => ipcRenderer.send('set-ext-shortcut-key', shortcut),
    onExtShortcutTriggered: (callback) => ipcRenderer.on('ext-shortcut-triggered', () => callback()),
    onWindowKeyShortcut: (callback) => ipcRenderer.on('window-key-shortcut', (event, info) => callback(info)),
    setAlwaysOnTopShortcutEnabled: (enable) => ipcRenderer.send('set-always-on-top-shortcut-enabled', enable),
    setAlwaysOnTopShortcutKey: (shortcut) => ipcRenderer.send('set-always-on-top-shortcut-key', shortcut),
    setBrowserHideShortcutEnabled: (enable) => ipcRenderer.send('set-browser-hide-shortcut-enabled', enable),
    setBrowserHideShortcutKey: (shortcut) => ipcRenderer.send('set-browser-hide-shortcut-key', shortcut),
    setXxtTabShortcutEnabled: (enable) => ipcRenderer.send('set-xxt-tab-shortcut-enabled', enable),
    setChaoxingSkinShortcutEnabled: (enable) => ipcRenderer.send('set-chaoxing-skin-shortcut-enabled', enable),
    onXxtTabShortcutTriggered: (callback) => ipcRenderer.on('xxt-tab-shortcut-triggered', () => callback()),
    onChaoxingSkinShortcutTriggered: (callback) => ipcRenderer.on('chaoxing-skin-shortcut-triggered', () => callback()),
    onMmdMiniToggleTriggered: (callback) => ipcRenderer.on('mmd-mini-toggle-triggered', () => callback()),
    setCustomUA: (ua) => ipcRenderer.send('set-custom-ua', ua),
    relaunchApp: () => ipcRenderer.send('relaunch-app'),
    copyToClipboard: (text) => ipcRenderer.send('copy-to-clipboard', text),
    webviewCommand: (wcId, cmd) => ipcRenderer.send('webview-command', wcId, cmd),
    onBrowserHideShortcutTriggered: (callback) => ipcRenderer.on('browser-hide-shortcut-triggered', () => callback()),
    onXxtTabShortcutTriggered: (callback) => ipcRenderer.on('xxt-tab-shortcut-triggered', () => callback()),
    onChaoxingSkinShortcutTriggered: (callback) => ipcRenderer.on('chaoxing-skin-shortcut-triggered', () => callback()),
    onXxtTabShortcutTriggered: (callback) => ipcRenderer.on('xxt-tab-shortcut-triggered', () => callback()),
    onChaoxingSkinShortcutTriggered: (callback) => ipcRenderer.on('chaoxing-skin-shortcut-triggered', () => callback()),
    onCtxMenuAction: (callback) => ipcRenderer.on('ctxmenu-action', (event, action) => callback(action)),
    setOpacityShortcutEnabled: (enable) => ipcRenderer.send('set-opacity-shortcut-enabled', enable),
    getOpacityShortcutEnabled: () => ipcRenderer.invoke('get-opacity-shortcut-enabled'),
    onWindowOpacityChanged: (callback) => ipcRenderer.on('window-opacity-changed', (event, val) => callback(val)),
    setDarkMode: (value) => ipcRenderer.send('set-dark-mode', value),
    getDarkMode: () => ipcRenderer.invoke('get-dark-mode'),
    onDarkModeChanged: (callback) => ipcRenderer.on('dark-mode-changed', (event, value) => callback(value)),
    setDarkModeShortcutEnabled: (enable) => ipcRenderer.send('set-dark-mode-shortcut-enabled', enable),
    getDarkModeShortcutEnabled: () => ipcRenderer.invoke('get-dark-mode-shortcut-enabled'),
    openDevTools: () => ipcRenderer.send('open-main-devtools'),
    toggleMainWindow: () => ipcRenderer.send('toggle-main-window'),
    toggleFullscreen: () => ipcRenderer.send('toggle-fullscreen'),
    isFullscreen: () => ipcRenderer.sendSync('get-fullscreen-state'),
    onFullscreenChanged: (callback) => ipcRenderer.on('fullscreen-changed', (event, state) => callback(state)),
    onWebviewCtxMenu: (callback) => ipcRenderer.on('webview-ctxmenu', (event, data) => callback(data)),
    refocusMainWindow: () => ipcRenderer.send('refocus-main-window'),
    onPinStateChanged: (callback) => ipcRenderer.on('pin-state-changed', (event, pinned) => callback(pinned)),
    onClickThroughStateChanged: (callback) => ipcRenderer.on('clickthrough-state-changed', (event, enabled) => callback(enabled)),
    onBlockedProtocol: (callback) => ipcRenderer.on('blocked-protocol', (event, url, protocol) => callback(url, protocol)),
    openExternal: (url) => ipcRenderer.invoke('open-external', url),
    openMcLoginWindow: () => ipcRenderer.invoke('mc-open-login-window'),
    mcPickFolder: () => ipcRenderer.invoke('mc-pick-folder'),
    mcCreateFolder: () => ipcRenderer.invoke('mc-create-folder'),
    mcReadInstances: (folderPath) => ipcRenderer.invoke('mc-read-instances', folderPath),
    mcFetchGameVersions: () => ipcRenderer.invoke('mc-fetch-game-versions'),
    mcFetchLoaders: (gameVersion) => ipcRenderer.invoke('mc-fetch-loaders', gameVersion),
    onMcLoadersPart: (callback) => {
      const handler = (event, data) => callback(data);
      ipcRenderer.on('mc-loaders-part', handler);
      return () => ipcRenderer.removeListener('mc-loaders-part', handler);
    },
    mcReadInstanceMods: (versionDir) => ipcRenderer.invoke('mc-read-instance-mods', versionDir),
    onInstanceModsEnriched: (callback) => ipcRenderer.on('mc-instance-mods-enriched', (event, data) => callback(data)),
    mcToggleInstanceMod: (payload) => ipcRenderer.invoke('mc-toggle-instance-mod', payload),
    mcDeleteInstanceMod: (payload) => ipcRenderer.invoke('mc-delete-instance-mod', payload),
    mcFetchMods: (payload) => ipcRenderer.invoke('mc-fetch-mods', payload),
    mcInstallMod: (payload) => ipcRenderer.invoke('mc-install-mod', payload),
    mcScanModDeps: (payload) => ipcRenderer.invoke('mc-scan-mod-deps', payload),
    mcPickModpack: () => ipcRenderer.invoke('mc-pick-modpack'),
    mcParseModpack: (filePath) => ipcRenderer.invoke('mc-parse-modpack', filePath),
    mcInstallModpack: (payload) => ipcRenderer.invoke('mc-install-modpack', payload),
    mcModpackCancel: () => ipcRenderer.send('mc-modpack-cancel'),
    onModpackProgress: (callback) => { const h = (event, data) => callback(data); ipcRenderer.on('mc-modpack-progress', h); return () => ipcRenderer.removeListener('mc-modpack-progress', h); },
    mcCreateInstance: (payload) => ipcRenderer.invoke('mc-create-instance', payload),
    mcGetLauncherSettings: () => ipcRenderer.invoke('mc-get-launcher-settings'),
    mcSetLauncherSettings: (payload) => ipcRenderer.invoke('mc-set-launcher-settings', payload),
    mcPickJavaDir: () => ipcRenderer.invoke('mc-pick-java-dir'),
    mcCheckJava: () => ipcRenderer.invoke('mc-check-java'),
    mcInstallJava: (payload) => ipcRenderer.invoke('mc-install-java', payload),
    onJavaInstallProgress: (callback) => { const h = (event, data) => callback(data); ipcRenderer.on('mc-java-install-progress', h); return () => ipcRenderer.removeListener('mc-java-install-progress', h); },
    mcGetInstanceJava: (payload) => ipcRenderer.invoke('mc-get-instance-java', payload),
    mcSetInstanceJava: (payload) => ipcRenderer.invoke('mc-set-instance-java', payload),
    mcOpenInstanceFolder: (folderPath) => ipcRenderer.invoke('mc-open-instance-folder', folderPath),
    mcRunningList: () => ipcRenderer.invoke('mc-running-list'),
    mcStopInstance: (payload) => ipcRenderer.invoke('mc-stop-instance', payload),
    mcReadLog: (payload) => ipcRenderer.invoke('mc-read-log', payload),
    onMcRunningChanged: (callback) => { const h = () => callback(); ipcRenderer.on('mc-running-changed', h); return () => ipcRenderer.removeListener('mc-running-changed', h); },
    onLaunchWindowReady: (callback) => { const h = (event, data) => callback(data); ipcRenderer.on('mc-launch-window-ready', h); return () => ipcRenderer.removeListener('mc-launch-window-ready', h); },
    mcInstallModCancel: () => ipcRenderer.send('mc-install-mod-cancel'),
    mcCreateCancel: () => ipcRenderer.send('mc-create-cancel'),
    onCreateProgress: (callback) => { const h = (event, data) => callback(data); ipcRenderer.on('mc-create-progress', h); return () => ipcRenderer.removeListener('mc-create-progress', h); },
    onModInstallProgress: (callback) => ipcRenderer.on('mc-mod-install-progress', (event, info) => callback(info)),
    mcLaunchInstance: (payload) => ipcRenderer.invoke('mc-launch-instance', payload),
    mcLoginCode: (callback) => ipcRenderer.on('mc-login-code', (event, info) => callback(info)),
    mcLoginCancel: () => ipcRenderer.invoke('mc-login-cancel'),
    mcMsLoginSuccess: (callback) => ipcRenderer.on('mc-login-success', (event, player) => callback(player)),
    mcMsLoginError: (callback) => ipcRenderer.on('mc-login-error', (event, msg) => callback(msg)),
    setAsDefaultBrowser: () => ipcRenderer.invoke('set-as-default-browser'),
    isDefaultBrowser: () => ipcRenderer.invoke('is-default-browser'),
    registerCustomProtocol: () => ipcRenderer.invoke('register-custom-protocol'),
    getPendingExternalUrl: () => ipcRenderer.invoke('get-pending-external-url'),
    getPendingImageFile: () => ipcRenderer.invoke('get-pending-image-file'),
    getPendingSubmitFile: () => ipcRenderer.invoke('get-pending-submit-file'),
    clearPendingSubmitFile: () => ipcRenderer.invoke('clear-pending-submit-file'),
    onSubmitFile: (callback) => ipcRenderer.on('submit-file', (event, filePath) => callback(filePath)),
    onEditorSubmit: (callback) => ipcRenderer.on('editor-submit', (event, payload) => callback(payload)),
    editorSubmitResult: (payload) => ipcRenderer.send('image-editor-submit-result', payload || {}),
    readUploadFile: (filePath) => ipcRenderer.invoke('read-upload-file', filePath),
    convertPickOutputDir: () => ipcRenderer.invoke('convert-pick-output-dir'),
    convertSaveFile: (payload) => ipcRenderer.invoke('convert-save-file', payload),
    convertOpenFolder: (targetPath) => ipcRenderer.invoke('convert-open-folder', targetPath),
    convertEncodeText: (payload) => ipcRenderer.invoke('convert-encode-text', payload),
    convertCheckOffice: () => ipcRenderer.invoke('convert-check-office'),
    convertPreview: (payload) => ipcRenderer.invoke('convert-preview', payload),
    convertDocument: (payload) => ipcRenderer.invoke('convert-document', payload),
    convertProbeMedia: (payload) => ipcRenderer.invoke('convert-probe-media', payload),
    convertMedia: (payload) => ipcRenderer.invoke('convert-media', payload),
    convertMediaDownload: () => ipcRenderer.invoke('convert-media-download'),
    convertFont: (payload) => ipcRenderer.invoke('convert-font', payload),
    convertFontCancel: (jobId) => ipcRenderer.invoke('convert-font-cancel', jobId),
    convertMediaCancel: (jobId) => ipcRenderer.invoke('convert-media-cancel', jobId),
    vpnStatus: () => ipcRenderer.invoke('vpn-status'),
    vpnCoreEnsure: () => ipcRenderer.invoke('vpn-core-ensure'),
    vpnCorePick: () => ipcRenderer.invoke('vpn-core-pick'),
    vpnStart: () => ipcRenderer.invoke('vpn-start'),
    vpnStop: () => ipcRenderer.invoke('vpn-stop'),
    vpnRestart: () => ipcRenderer.invoke('vpn-restart'),
    vpnProfiles: () => ipcRenderer.invoke('vpn-profiles'),
    vpnProfileImport: () => ipcRenderer.invoke('vpn-profile-import'),
    vpnProfileAddUrl: (payload) => ipcRenderer.invoke('vpn-profile-add-url', payload),
    vpnProfileUpdate: (id) => ipcRenderer.invoke('vpn-profile-update', id),
    vpnProfileSelect: (id) => ipcRenderer.invoke('vpn-profile-select', id),
    vpnProfileDelete: (id) => ipcRenderer.invoke('vpn-profile-delete', id),
    vpnProxies: () => ipcRenderer.invoke('vpn-proxies'),
    vpnSelectProxy: (payload) => ipcRenderer.invoke('vpn-select-proxy', payload),
    vpnProxyDelay: (payload) => ipcRenderer.invoke('vpn-proxy-delay', payload),
    vpnRules: () => ipcRenderer.invoke('vpn-rules'),
    vpnSetMode: (mode) => ipcRenderer.invoke('vpn-set-mode', mode),
    vpnCloseConnection: (id) => ipcRenderer.invoke('vpn-connections-close', id),
    vpnCloseAllConnections: () => ipcRenderer.invoke('vpn-connections-close-all'),
    vpnSetSystemProxy: (enable) => ipcRenderer.invoke('vpn-system-proxy', enable),
    vpnSetAppProxy: (enable) => ipcRenderer.invoke('vpn-app-proxy', enable),
    vpnSaveSettings: (patch) => ipcRenderer.invoke('vpn-settings-save', patch),
    vpnGetLogs: () => ipcRenderer.invoke('vpn-logs-get'),
    vpnOpenDir: () => ipcRenderer.invoke('vpn-open-dir'),
    screenshotGetConfig: () => ipcRenderer.invoke('screenshot-get-config'),
    screenshotSetConfig: (patch) => ipcRenderer.invoke('screenshot-set-config', patch),
    screenshotPickDir: () => ipcRenderer.invoke('screenshot-pick-dir'),
    screenshotOpenDir: () => ipcRenderer.invoke('screenshot-open-dir'),
    screenshotCopyFile: (filePath) => ipcRenderer.invoke('screenshot-copy-file', filePath),
    screenshotListWindows: () => ipcRenderer.invoke('screenshot-list-windows'),
    screenshotStart: () => ipcRenderer.invoke('screenshot-start'),
    screenshotCaptureWindow: (payload) => ipcRenderer.invoke('screenshot-capture-window', payload),
    onScreenshotCaptured: (cb) => { const h = (e, d) => cb(d); ipcRenderer.on('screenshot-captured', h); return () => ipcRenderer.removeListener('screenshot-captured', h); },
    recordGetConfig: () => ipcRenderer.invoke('record-get-config'),
    recordSetConfig: (patch) => ipcRenderer.invoke('record-set-config', patch),
    recordPickDir: () => ipcRenderer.invoke('record-pick-dir'),
    recordOpenDir: () => ipcRenderer.invoke('record-open-dir'),
    recordListSources: (payload) => ipcRenderer.invoke('record-list-sources', payload || null),
    recordNativeStart: (payload) => ipcRenderer.invoke('record-native-start', payload || {}),
    recordNativeStop: () => ipcRenderer.invoke('record-native-stop'),
    recordNativeCursor: (show) => ipcRenderer.invoke('record-native-cursor', !!show),
    recordNativeDispose: () => ipcRenderer.invoke('record-native-dispose'),
    recordNativePrewarm: (mode) => ipcRenderer.invoke('record-native-prewarm', mode || 'wgc'),
    recordAudioChunk: (track, buf) => ipcRenderer.send('record-audio-chunk', track, buf),
    recordSetPaused: (paused) => ipcRenderer.invoke('record-set-paused', !!paused),
    onRecordPreviewJpeg: (cb) => { const h = (e, d) => cb(d); ipcRenderer.on('record-preview-jpeg', h); return () => ipcRenderer.removeListener('record-preview-jpeg', h); },
    onRecordNativeFrame: (cb) => { const h = (e, f) => cb(f); ipcRenderer.on('record-native-frame', h); return () => ipcRenderer.removeListener('record-native-frame', h); },
    onRecordNativeExit: (cb) => { const h = (e, d) => cb(d); ipcRenderer.on('record-native-exit', h); return () => ipcRenderer.removeListener('record-native-exit', h); },
    recordArmCapture: (payload) => ipcRenderer.invoke('record-arm-capture', payload || {}),
    recordStartOverlay: () => ipcRenderer.invoke('record-start-overlay'),
    recordStart: (payload) => ipcRenderer.invoke('record-start', payload || {}),
    recordChunk: (buf) => ipcRenderer.send('record-chunk', buf),
    recordFinish: (payload) => ipcRenderer.invoke('record-finish', payload || {}),
    recordCancel: () => ipcRenderer.invoke('record-cancel'),
    recordSetActive: (on) => ipcRenderer.send('record-set-active', !!on),
    onRecordSource: (cb) => { const h = (e, d) => cb(d); ipcRenderer.on('record-source', h); return () => ipcRenderer.removeListener('record-source', h); },
    onRecordPickCancelled: (cb) => { const h = () => cb(); ipcRenderer.on('record-pick-cancelled', h); return () => ipcRenderer.removeListener('record-pick-cancelled', h); },
    recordShowApp: () => ipcRenderer.invoke('record-show-app'),
    recordHudOpen: (sel) => ipcRenderer.invoke('record-hud-open', sel || null),
    recordHudUpdate: (st) => ipcRenderer.send('record-hud-update', st || {}),
    recordHudClose: () => ipcRenderer.send('record-hud-close'),
    onRecordHudAction: (cb) => { const h = (e, a) => cb(a); ipcRenderer.on('record-hud-action', h); return () => ipcRenderer.removeListener('record-hud-action', h); },
    imageEditorPickImage: () => ipcRenderer.invoke('image-editor-pick'),
    imageEditorOpenPath: (filePath) => ipcRenderer.invoke('image-editor-open-path', filePath),
    pickNotifyImage: () => ipcRenderer.invoke('sys-notify-pick-image'),
    sendSystemNotify: (payload) => ipcRenderer.invoke('sys-notify-send', payload || {}),
    onVpnStatus: (cb) => { const h = (e, d) => cb(d); ipcRenderer.on('vpn-status', h); return () => ipcRenderer.removeListener('vpn-status', h); },
    onVpnLog: (cb) => { const h = (e, d) => cb(d); ipcRenderer.on('vpn-log', h); return () => ipcRenderer.removeListener('vpn-log', h); },
    onVpnConnections: (cb) => { const h = (e, d) => cb(d); ipcRenderer.on('vpn-connections', h); return () => ipcRenderer.removeListener('vpn-connections', h); },
    onVpnCoreDownload: (cb) => { const h = (e, d) => cb(d); ipcRenderer.on('vpn-core-download', h); return () => ipcRenderer.removeListener('vpn-core-download', h); },
    onMediaProgress: (callback) => { const h = (event, data) => callback(data); ipcRenderer.on('convert-media-progress', h); return () => ipcRenderer.removeListener('convert-media-progress', h); },
    onMediaDownloadProgress: (callback) => { const h = (event, data) => callback(data); ipcRenderer.on('convert-media-download-progress', h); return () => ipcRenderer.removeListener('convert-media-download-progress', h); },
    getSubmitContextMenu: () => ipcRenderer.invoke('get-submit-context-menu'),
    setSubmitContextMenu: (enable) => ipcRenderer.invoke('set-submit-context-menu', enable),
    onSubmitMenuProgress: (callback) => { const h = (event, data) => callback(data); ipcRenderer.on('submit-menu-progress', h); return () => ipcRenderer.removeListener('submit-menu-progress', h); },
    onOpenImageFile: (callback) => ipcRenderer.on('file-viewer-open', (event, filePath) => callback(filePath)),
    onOpenVideoFile: (callback) => ipcRenderer.on('video-viewer-open', (event, filePath) => callback(filePath)),
    saveImageAs: (filePath) => ipcRenderer.invoke('save-image-as', filePath),
    saveVideoAs: (filePath) => ipcRenderer.invoke('save-video-as', filePath),
    readImageFile: (filePath) => ipcRenderer.invoke('read-image-file', filePath),
    readScriptFile: (name) => ipcRenderer.invoke('read-script-file', name),
    fileUrlFromPath: (filePath) => {
        try { return require('url').pathToFileURL(filePath).href; } catch (e) { return null; }
    },
    registerImageFileViewer: () => ipcRenderer.invoke('register-image-file-viewer'),
    registerVideoFileViewer: () => ipcRenderer.invoke('register-video-file-viewer'),
    onProtocolUrl: (callback) => {
        ipcRenderer.on('protocol-url', (event, url) => callback(url));
    },

    registerXxtWebview: (webContentsId) => ipcRenderer.send('register-xxt-webview', webContentsId),
    onEasemobCredentials: (callback) => ipcRenderer.on('xxt-login-credentials-renderer', (event, creds) => callback(creds)),

    getEasemobCredentials: () => ipcRenderer.invoke('get-easemob-credentials'),
    clearEasemobCredentials: () => ipcRenderer.invoke('clear-easemob-credentials'),
    xxtSsoLoginSync: (creds) => ipcRenderer.invoke('xxt-sso-login-sync', creds),
    xxtFetchChatToken: (params) => ipcRenderer.invoke('xxt-fetch-chat-token', params),
    xxtSignedGet: (baseUrl, params) => ipcRenderer.invoke('xxt-signed-get', baseUrl, params),
    getXxtPreloadPath: () => ipcRenderer.invoke('get-xxt-preload-path'),
    getWebviewPreloadPath: () => ipcRenderer.invoke('get-webview-preload-path'),
    getCxstudyPath: () => ipcRenderer.invoke('get-cxstudy-path'),
    readCxstudyConfig: () => ipcRenderer.invoke('read-cxstudy-config'),
    getXxtOfficialUrl: () => ipcRenderer.invoke('get-xxt-official-url'),
    getXxtOfficialPreloadPath: () => ipcRenderer.invoke('get-xxt-official-preload-path'),
    getXxtChatUrl: () => ipcRenderer.invoke('get-xxt-chat-url'),
    getXxtChatPreloadPath: () => ipcRenderer.invoke('get-xxt-chat-preload-path'),
    xxtChatIncoming: (payload) => ipcRenderer.invoke('xxt-chat-incoming', payload),
    setXxtOfficialUser: (u) => ipcRenderer.invoke('set-xxt-official-user', u),
    getXxtOfficialUser: () => ipcRenderer.invoke('get-xxt-official-user'),

    // 来电窗口
    showCallWindow: (callInfo) => ipcRenderer.invoke('show-call-window', callInfo),
    closeCallWindow: () => ipcRenderer.invoke('close-call-window'),
    callWindowMinimize: () => ipcRenderer.invoke('call-window-minimize'),
    startCallRing: () => ipcRenderer.invoke('start-call-ring'),
    stopCallRing: () => ipcRenderer.invoke('stop-call-ring'),
    getRingPath: () => ipcRenderer.invoke('get-ring-path'),
    sendCallAction: (action) => ipcRenderer.send('call-window-action', action),
    onCallInfo: (callback) => ipcRenderer.on('call-info', (event, info) => callback(info)),
    onCallWindowAction: (callback) => ipcRenderer.on('call-window-action', (event, action) => callback(action)),
    onCallWindowClosed: (callback) => ipcRenderer.on('call-window-closed', () => callback()),

    // 窗口抖动
    shakeWindow: () => ipcRenderer.invoke('shake-window'),
    startWindowDance: () => ipcRenderer.invoke('start-window-dance'),
    stopWindowDance: () => ipcRenderer.invoke('stop-window-dance'),
    startWindowBounce: () => ipcRenderer.invoke('start-window-bounce'),
    stopWindowBounce: () => ipcRenderer.invoke('stop-window-bounce'),
    onBounceStoppedByKey: (callback) => ipcRenderer.on('bounce-stopped-by-key', () => callback()),

    // Python
    runPython: (code) => ipcRenderer.invoke('run-python', code),
    isPythonRunning: () => ipcRenderer.invoke('is-python-running'),
    savePythonFile: (content, defaultPath) => ipcRenderer.invoke('save-python-file', { content, defaultPath }),
    savePythonFileDirect: (content, filePath) => ipcRenderer.invoke('save-python-file-direct', { content, filePath }),
    openPythonFile: () => ipcRenderer.invoke('open-python-file'),
    pythonReplStart: () => ipcRenderer.invoke('python-repl-start'),
    pythonReplStop: () => ipcRenderer.invoke('python-repl-stop'),
    pythonReplInput: (input) => ipcRenderer.invoke('python-repl-input', input),
    pythonReplInterrupt: () => ipcRenderer.invoke('python-repl-interrupt'),

    // MMD 模型直接文件存储（preload 直写，绕过 IPC 序列化损坏问题）
    mmdGetModels: () => {
        const models = loadModelsJson();
        for (const m of models) {
            if (m.texturesDir && fs.existsSync(m.texturesDir)) {
                try {
                    m.textureFiles = fs.readdirSync(m.texturesDir).map(f => ({ name: f, path: path.join(m.texturesDir, f) }));
                } catch (e) { m.textureFiles = []; }
            } else { m.textureFiles = []; }
        }
        return models;
    },
    mmdSaveModel: (data) => {
        console.log('[MMD preload] mmdSaveModel called, mmdBlobsDir:', mmdBlobsDir);
        if (!mmdBlobsDir) { console.error('[MMD preload] mmdBlobsDir is falsy!'); return 0; }
        const { name, modelType, pmxTextureNames, modelFileName, modelBuffer, textureData } = data;
        console.log('[MMD preload] modelFileName:', modelFileName, 'modelBuffer byteLength:', modelBuffer && modelBuffer.byteLength);
        console.log('[MMD preload] first 4 bytes of modelBuffer:', Buffer.from(modelBuffer).slice(0, 4).toString('hex'));
        const models = loadModelsJson();
        console.log('[MMD preload] loaded models count:', models.length);
        const id = Date.now();
        const modelDir = path.join(mmdBlobsDir, String(id));
        fs.mkdirSync(modelDir, { recursive: true });
        const ext = path.extname(modelFileName || '') || '.' + (modelType || 'pmx');
        const modelDest = path.join(modelDir, 'model' + ext);
        fs.writeFileSync(modelDest, Buffer.from(modelBuffer));
        const verifyBuf = fs.readFileSync(modelDest);
        console.log('[MMD preload] wrote model to:', modelDest, 'size:', Buffer.from(modelBuffer).length, 'verify first 4 bytes:', verifyBuf.slice(0, 4).toString('hex'));
        let texturesDir = null;
        if (textureData && textureData.length > 0) {
            texturesDir = path.join(modelDir, 'textures');
            fs.mkdirSync(texturesDir, { recursive: true });
            for (const td of textureData) {
                try { fs.writeFileSync(path.join(texturesDir, td.name), Buffer.from(td.buffer)); } catch (e) {}
            }
        }
        const entry = { id, name, modelType: modelType || '', pmxTextureNames: pmxTextureNames || [], modelPath: modelDest, texturesDir, config: null, previewImage: null, createdAt: Date.now() };
        models.push(entry);
        saveModelsJson(models);
        console.log('[MMD preload] saved models.json, returning id:', id);
        return id;
    },
    mmdDeleteModel: (id) => {
        const models = loadModelsJson();
        const idx = models.findIndex(m => m.id === id);
        if (idx !== -1) models.splice(idx, 1);
        saveModelsJson(models);
        const modelDir = path.join(mmdBlobsDir, String(id));
        if (fs.existsSync(modelDir)) { try { fs.rmSync(modelDir, { recursive: true, force: true }); } catch (e) {} }
    },
    mmdUpdateConfig: ({ id, config }) => {
        const models = loadModelsJson();
        const m = models.find(x => x.id === id);
        if (!m) return;
        m.config = config;
        saveModelsJson(models);
    },
    mmdRenameModel: ({ id, name }) => {
        const models = loadModelsJson();
        const m = models.find(x => x.id === id);
        if (!m) return;
        m.name = name;
        saveModelsJson(models);
    },
    mmdUpdateTextures: ({ id, textureData }) => {
        const models = loadModelsJson();
        const m = models.find(x => x.id === id);
        if (!m) return;
        const modelDir = path.join(mmdBlobsDir, String(id));
        const texturesDir = path.join(modelDir, 'textures');
        if (fs.existsSync(texturesDir)) {
            try { fs.readdirSync(texturesDir).forEach(f => { try { fs.unlinkSync(path.join(texturesDir, f)); } catch (e) {} }); } catch (e) {}
        } else { fs.mkdirSync(texturesDir, { recursive: true }); }
        if (textureData && textureData.length > 0) {
            for (const td of textureData) {
                try { fs.writeFileSync(path.join(texturesDir, td.name), Buffer.from(td.buffer)); } catch (e) {}
            }
        }
        m.texturesDir = texturesDir;
        saveModelsJson(models);
    },
    mmdUpdatePreview: ({ id, dataURL }) => {
        const models = loadModelsJson();
        const m = models.find(x => x.id === id);
        if (!m) return;
        m.previewImage = dataURL;
        saveModelsJson(models);
    },
    mmdSaveVMD: ({ id, name, buffer }) => {
        if (!mmdBlobsDir) return;
        var modelDir = path.join(mmdBlobsDir, String(id));
        if (!fs.existsSync(modelDir)) fs.mkdirSync(modelDir, { recursive: true });
        var vmdPath = path.join(modelDir, name);
        fs.writeFileSync(vmdPath, Buffer.from(buffer));
    },
    mmdReadVMD: ({ id, name }) => {
        if (!mmdBlobsDir) return null;
        var modelDir = path.join(mmdBlobsDir, String(id));
        var vmdPath = path.join(modelDir, name);
        if (!fs.existsSync(vmdPath)) return null;
        var buf = fs.readFileSync(vmdPath);
        return Array.from(new Uint8Array(buf));
    },
    mmdReadAI: ({ id, file }) => {
        if (!mmdBlobsDir) return null;
        var p = path.join(mmdBlobsDir, String(id), file);
        if (!fs.existsSync(p)) return null;
        return fs.readFileSync(p, 'utf-8');
    },
    mmdWriteAI: ({ id, file, content }) => {
        if (!mmdBlobsDir) return;
        var dir = path.join(mmdBlobsDir, String(id));
        if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
        fs.writeFileSync(path.join(dir, file), content, 'utf-8');
    },
    mmdAiRenameProject: ({ id, name }) => {
        const projects = loadAiProjectsJson();
        const p = projects.find(x => x.id === id);
        if (!p) return;
        p.name = name;
        saveAiProjectsJson(projects);
    },
    mmdAiEnsureDefault: () => {
        const projects = loadAiProjectsJson();
        if (projects.length > 0) return;
        const id = Date.now();
        const projDir = path.join(mmdAiDir, String(id));
        const imgDir = path.join(projDir, 'images');
        fs.mkdirSync(imgDir, { recursive: true });
        var appIcon = path.join(__dirname, 'icon.ico');
        if (!fs.existsSync(appIcon)) appIcon = path.join(__dirname, '..', 'icon.ico');
        fs.copyFileSync(appIcon, path.join(imgDir, 'icon.ico'));
        const entry = { id, name: '默认项目', imageCount: 1, createdAt: Date.now() };
        projects.push(entry);
        saveAiProjectsJson(projects);
    },
    mmdAiGetProjects: () => {
        const projects = loadAiProjectsJson();
        for (const p of projects) {
            const imgDir = path.join(mmdAiDir, String(p.id), 'images');
            if (fs.existsSync(imgDir)) {
                try { p.imageFiles = fs.readdirSync(imgDir).filter(f => /\.(png|jpg|jpeg|gif|webp|bmp|ico)$/i.test(f)); }
                catch (e) { p.imageFiles = []; }
            } else { p.imageFiles = []; }
        }
        return projects;
    },
    mmdAiSaveProject: (data) => {
        if (!mmdAiDir) return 0;
        const { name, imageBuffers } = data;
        const projects = loadAiProjectsJson();
        const id = Date.now();
        const projDir = path.join(mmdAiDir, String(id));
        fs.mkdirSync(projDir, { recursive: true });
        let imageFiles = [];
        if (imageBuffers && imageBuffers.length > 0) {
            const imgDir = path.join(projDir, 'images');
            fs.mkdirSync(imgDir, { recursive: true });
            for (const ib of imageBuffers) {
                try {
                    fs.writeFileSync(path.join(imgDir, ib.name), Buffer.from(ib.buffer));
                    imageFiles.push(ib.name);
                } catch (e) {}
            }
        }
        const entry = { id, name, imageCount: imageFiles.length, createdAt: Date.now() };
        projects.push(entry);
        saveAiProjectsJson(projects);
        return id;
    },
    mmdAiDeleteProject: (id) => {
        const projects = loadAiProjectsJson();
        const idx = projects.findIndex(p => p.id === id);
        if (idx !== -1) projects.splice(idx, 1);
        saveAiProjectsJson(projects);
        const projDir = path.join(mmdAiDir, String(id));
        if (fs.existsSync(projDir)) { try { fs.rmSync(projDir, { recursive: true, force: true }); } catch (e) {} }
    },
    mmdAiUpdateProjectConfig: ({ id, miniW, miniH }) => {
        const projects = loadAiProjectsJson();
        const p = projects.find(x => x.id === id);
        if (!p) return false;
        if (miniW !== undefined) p.miniW = miniW;
        if (miniH !== undefined) p.miniH = miniH;
        saveAiProjectsJson(projects);
        return true;
    },
    mmdAiReadFile: ({ id, file }) => {
        if (!mmdAiDir) return null;
        var p = path.join(mmdAiDir, String(id), file);
        if (!fs.existsSync(p)) return null;
        return fs.readFileSync(p, 'utf-8');
    },
    mmdAiWriteFile: ({ id, file, content }) => {
        if (!mmdAiDir) return;
        var dir = path.join(mmdAiDir, String(id));
        if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
        fs.writeFileSync(path.join(dir, file), content, 'utf-8');
    },
    mmdAiGetImageBase64: ({ id, name }) => {
        if (!mmdAiDir) return null;
        var p = path.join(mmdAiDir, String(id), 'images', name);
        if (!fs.existsSync(p)) return null;
        var buf = fs.readFileSync(p);
        var ext = path.extname(name).toLowerCase().replace('.', '');
        var mime = ext === 'gif' ? 'image/gif' : ext === 'png' ? 'image/png' : ext === 'webp' ? 'image/webp' : ext === 'bmp' ? 'image/bmp' : ext === 'ico' ? 'image/x-icon' : 'image/jpeg';
        return 'data:' + mime + ';base64,' + buf.toString('base64');
    },
    mmdAiAddImages: ({ id, imageBuffers }) => {
        if (!mmdAiDir) return [];
        var projDir = path.join(mmdAiDir, String(id));
        var imgDir = path.join(projDir, 'images');
        if (!fs.existsSync(imgDir)) fs.mkdirSync(imgDir, { recursive: true });
        var added = [];
        for (const ib of imageBuffers) {
            try {
                fs.writeFileSync(path.join(imgDir, ib.name), Buffer.from(ib.buffer));
                added.push(ib.name);
            } catch (e) {}
        }
        var projects = loadAiProjectsJson();
        var p = projects.find(x => x.id === id);
        if (p) { p.imageCount = (p.imageCount || 0) + added.length; saveAiProjectsJson(projects); }
        return added;
    },
    mmdGetUserDataPath: () => {
        try { return ipcRenderer.sendSync('get-user-data-path'); } catch (e) { return null; }
    },

    getSystemInfo: () => ipcRenderer.invoke('get-system-info'),
    shellSpawn: (opt) => ipcRenderer.invoke('shell-spawn', opt),
    cliExec: (opt) => ipcRenderer.invoke('cli-exec', opt),
    shellResize: (payload) => ipcRenderer.invoke('shell-resize', payload),
    shellClose: (shellId) => ipcRenderer.invoke('shell-close', { shellId }),
    onShellOutput: (callback) => ipcRenderer.on('shell-output', (event, data) => callback(data)),
    sshEnsure: () => ipcRenderer.invoke('ssh-ensure'),
    sshPickKey: () => ipcRenderer.invoke('ssh-pick-key'),
    sshSpawn: (opts) => ipcRenderer.invoke('ssh-spawn', opts),
    sshConnect: (opts) => ipcRenderer.invoke('ssh-connect', opts),
    sshDisconnect: (sessionId) => ipcRenderer.invoke('ssh-disconnect', sessionId),
    sshSftpList: (opt) => ipcRenderer.invoke('ssh-sftp-list', opt),
    sshSftpRealpath: (opt) => ipcRenderer.invoke('ssh-sftp-realpath', opt),
    sshSftpMkdir: (opt) => ipcRenderer.invoke('ssh-sftp-mkdir', opt),
    sshSftpRename: (opt) => ipcRenderer.invoke('ssh-sftp-rename', opt),
    sshSftpDelete: (opt) => ipcRenderer.invoke('ssh-sftp-delete', opt),
    sshSftpDownload: (opt) => ipcRenderer.invoke('ssh-sftp-download', opt),
    sshSftpUpload: (opt) => ipcRenderer.invoke('ssh-sftp-upload', opt),
    sshSftpRead: (opt) => ipcRenderer.invoke('ssh-sftp-read', opt),
    sshSftpWrite: (opt) => ipcRenderer.invoke('ssh-sftp-write', opt),
    sshLocalRoots: () => ipcRenderer.invoke('ssh-local-roots'),
    sshLocalHome: () => ipcRenderer.invoke('ssh-local-home'),
    sshLocalList: (opt) => ipcRenderer.invoke('ssh-local-list', opt),
    sshLocalMkdir: (opt) => ipcRenderer.invoke('ssh-local-mkdir', opt),
    sshLocalRename: (opt) => ipcRenderer.invoke('ssh-local-rename', opt),
    sshLocalDelete: (opt) => ipcRenderer.invoke('ssh-local-delete', opt),
    sshLocalRead: (opt) => ipcRenderer.invoke('ssh-local-read', opt),
    sshLocalWrite: (opt) => ipcRenderer.invoke('ssh-local-write', opt),
    sshLocalOpen: (opt) => ipcRenderer.invoke('ssh-local-open', opt),
    onSshTransfer: (callback) => ipcRenderer.on('ssh-transfer-progress', (event, data) => callback(data)),
    onSshSessionClosed: (callback) => ipcRenderer.on('ssh-session-closed', (event, data) => callback(data)),
    onSshSessionError: (callback) => ipcRenderer.on('ssh-session-error', (event, data) => callback(data)),
    llmEngineStatus: () => ipcRenderer.invoke('llm-engine-status'),
    llmEngineInstall: (opt) => ipcRenderer.invoke('llm-engine-install', opt),
    llmDownloadStatus: () => ipcRenderer.invoke('llm-download-status'),
    llmCancelDownload: () => ipcRenderer.invoke('llm-cancel-download'),
    llmPickModel: () => ipcRenderer.invoke('llm-pick-model'),
    llmListModels: () => ipcRenderer.invoke('llm-list-models'),
    llmDeleteModel: (opt) => ipcRenderer.invoke('llm-delete-model', opt),
    llmOpenFolder: (opt) => ipcRenderer.invoke('llm-open-folder', opt),
    llmSearchModels: (opt) => ipcRenderer.invoke('llm-search-models', opt),
    llmRepoFiles: (opt) => ipcRenderer.invoke('llm-repo-files', opt),
    llmDownloadModel: (opt) => ipcRenderer.invoke('llm-download-model', opt),
    llmServerStatus: () => ipcRenderer.invoke('llm-server-status'),
    llmStartServer: (opt) => ipcRenderer.invoke('llm-start-server', opt),
    llmStopServer: () => ipcRenderer.invoke('llm-stop-server'),
    llmTestChat: (opt) => ipcRenderer.invoke('llm-test-chat', opt),
    onLlmDownloadProgress: (callback) => ipcRenderer.on('llm-download-progress', (event, data) => callback(data)),
    onLlmServerStatus: (callback) => ipcRenderer.on('llm-server-status', (event, data) => callback(data)),
    onLlmServerLog: (callback) => ipcRenderer.on('llm-server-log', (event, data) => callback(data)),
});