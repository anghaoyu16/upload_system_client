// Win11 右键菜单应用扩展（App Extension）：IExplorerCommand 实现
// 仅对“单个选中的文件”显示「提交作业」，点击后调用作业上传系统 --submit="文件路径"
// 通过 MSIX 稀疏包 + windows.fileExplorerContextMenus 注册，进入 Win11 现代右键菜单（一级菜单）

#define WIN32_LEAN_AND_MEAN
#include <windows.h>
#include <shobjidl_core.h>
#include <shlwapi.h>
#include <strsafe.h>
#include <string>

static HMODULE g_hModule = nullptr;
static LONG g_cDllRef = 0;

// {7A1D4B9E-3C2F-4E6A-9B71-5D8F2C4A6E10}
static const CLSID CLSID_UploadSubmitCommand = { 0x7a1d4b9e, 0x3c2f, 0x4e6a, { 0x9b, 0x71, 0x5d, 0x8f, 0x2c, 0x4a, 0x6e, 0x10 } };

static std::wstring GetModuleDir()
{
    wchar_t path[MAX_PATH * 2] = { 0 };
    DWORD n = GetModuleFileNameW(g_hModule, path, (DWORD)(sizeof(path) / sizeof(path[0])));
    if (n == 0) return L"";
    std::wstring p(path, n);
    size_t pos = p.find_last_of(L"\\/");
    return pos == std::wstring::npos ? L"" : p.substr(0, pos);
}

static bool FileExists(const std::wstring& path)
{
    DWORD attr = GetFileAttributesW(path.c_str());
    return attr != INVALID_FILE_ATTRIBUTES && !(attr & FILE_ATTRIBUTE_DIRECTORY);
}

static std::wstring GetIniValue(const std::wstring& iniPath, const wchar_t* key)
{
    wchar_t buf[4096] = { 0 };
    DWORD n = GetPrivateProfileStringW(L"launch", key, L"", buf, (DWORD)(sizeof(buf) / sizeof(buf[0]) - 1), iniPath.c_str());
    if (n == 0) return L"";
    return std::wstring(buf, n);
}

// 应用内开关标志：%APPDATA%\upload-system-client\context-menu-enabled.txt
// 文件内容首字符为 '1' 时显示菜单项；缺失或其他值返回隐藏（关闭开关只写此文件，不重装应用包）
static bool IsSubmitMenuEnabled()
{
    wchar_t appData[MAX_PATH * 2] = { 0 };
    DWORD n = GetEnvironmentVariableW(L"APPDATA", appData, (DWORD)(sizeof(appData) / sizeof(appData[0])));
    if (n == 0 || n >= sizeof(appData) / sizeof(appData[0])) return false;
    std::wstring path(appData, n);
    path += L"\\upload-system-client\\context-menu-enabled.txt";
    HANDLE h = CreateFileW(path.c_str(), GENERIC_READ, FILE_SHARE_READ | FILE_SHARE_WRITE | FILE_SHARE_DELETE, nullptr, OPEN_EXISTING, FILE_ATTRIBUTE_NORMAL, nullptr);
    if (h == INVALID_HANDLE_VALUE) return false;
    char buf[8] = { 0 };
    DWORD rd = 0;
    BOOL ok = ReadFile(h, buf, sizeof(buf) - 1, &rd, nullptr);
    CloseHandle(h);
    return ok && rd > 0 && buf[0] == '1';
}

// 启动上传程序：优先读同目录 UploadContextMenu.ini 的 [launch] exe/app（开发/测试用），
// 否则使用同目录的「作业上传系统.exe」
static bool LaunchSubmitApp(const std::wstring& filePath)
{
    std::wstring dir = GetModuleDir();
    if (dir.empty()) return false;
    std::wstring iniPath = dir + L"\\UploadContextMenu.ini";
    std::wstring exe = GetIniValue(iniPath, L"exe");
    std::wstring app = GetIniValue(iniPath, L"app");
    if (exe.empty()) {
        exe = dir + L"\\作业上传系统.exe";
    }
    if (!FileExists(exe)) return false;

    std::wstring args;
    if (!app.empty()) {
        args += L"\"";
        args += app;
        args += L"\" ";
    }
    args += L"--submit=\"";
    args += filePath;
    args += L"\"";

    std::wstring cmd = L"\"" + exe + L"\" " + args;
    std::wstring workDir = dir;

    STARTUPINFOW si = { 0 };
    si.cb = sizeof(si);
    PROCESS_INFORMATION pi = { 0 };
    std::wstring mutableCmd = cmd;
    BOOL ok = CreateProcessW(
        exe.c_str(),
        &mutableCmd[0],
        nullptr,
        nullptr,
        FALSE,
        0,
        nullptr,
        workDir.c_str(),
        &si,
        &pi);
    if (!ok) return false;
    CloseHandle(pi.hThread);
    CloseHandle(pi.hProcess);
    return true;
}

class UploadSubmitCommand final : public IExplorerCommand
{
public:
    UploadSubmitCommand() : m_ref(1) { InterlockedIncrement(&g_cDllRef); }
    ~UploadSubmitCommand() { InterlockedDecrement(&g_cDllRef); }

    // IUnknown
    IFACEMETHODIMP QueryInterface(REFIID riid, void** ppv) override
    {
        if (!ppv) return E_POINTER;
        *ppv = nullptr;
        if (riid == IID_IUnknown || riid == __uuidof(IExplorerCommand)) {
            *ppv = static_cast<IExplorerCommand*>(this);
            AddRef();
            return S_OK;
        }
        return E_NOINTERFACE;
    }
    IFACEMETHODIMP_(ULONG) AddRef() override { return (ULONG)InterlockedIncrement(&m_ref); }
    IFACEMETHODIMP_(ULONG) Release() override
    {
        ULONG ref = (ULONG)InterlockedDecrement(&m_ref);
        if (ref == 0) delete this;
        return ref;
    }

    // IExplorerCommand
    IFACEMETHODIMP GetTitle(IShellItemArray*, PWSTR* ppszName) override
    {
        if (!ppszName) return E_POINTER;
        return SHStrDupW(L"提交作业", ppszName);
    }

    IFACEMETHODIMP GetIcon(IShellItemArray*, PWSTR* ppszIcon) override
    {
        if (!ppszIcon) return E_POINTER;
        std::wstring dir = GetModuleDir();
        if (dir.empty()) return E_FAIL;
        std::wstring icon = dir + L"\\UploadContextMenu.dll,-101";
        return SHStrDupW(icon.c_str(), ppszIcon);
    }

    IFACEMETHODIMP GetToolTip(IShellItemArray*, PWSTR* ppszInfotip) override
    {
        if (ppszInfotip) *ppszInfotip = nullptr;
        return E_NOTIMPL;
    }

    IFACEMETHODIMP GetCanonicalName(GUID* pguidCommandName) override
    {
        if (!pguidCommandName) return E_POINTER;
        *pguidCommandName = CLSID_UploadSubmitCommand;
        return S_OK;
    }

    IFACEMETHODIMP GetState(IShellItemArray* psiItemArray, BOOL, EXPCMDSTATE* pCmdState) override
    {
        if (!pCmdState) return E_POINTER;
        *pCmdState = ECS_HIDDEN;
        if (!psiItemArray) return S_OK;

        DWORD count = 0;
        if (FAILED(psiItemArray->GetCount(&count)) || count != 1) {
            *pCmdState = ECS_HIDDEN; // 仅单选文件
            return S_OK;
        }
        IShellItem* item = nullptr;
        if (FAILED(psiItemArray->GetItemAt(0, &item)) || !item) {
            *pCmdState = ECS_HIDDEN;
            return S_OK;
        }
        SFGAOF attrs = 0;
        HRESULT hr = item->GetAttributes((SFGAO_FOLDER | SFGAO_FILESYSTEM), &attrs);
        if (SUCCEEDED(hr) && !(attrs & SFGAO_FOLDER) && (attrs & SFGAO_FILESYSTEM)) {
            // 仅在应用内开关开启时显示（关闭开关时隐藏菜单，但应用扩展包保持已注册，切换即时生效）
            *pCmdState = IsSubmitMenuEnabled() ? ECS_ENABLED : ECS_HIDDEN;
        }
        item->Release();
        return S_OK;
    }

    IFACEMETHODIMP Invoke(IShellItemArray* psiItemArray, IBindCtx*) override
    {
        if (!psiItemArray) return E_INVALIDARG;
        DWORD count = 0;
        if (FAILED(psiItemArray->GetCount(&count)) || count != 1) return E_INVALIDARG;
        IShellItem* item = nullptr;
        if (FAILED(psiItemArray->GetItemAt(0, &item)) || !item) return E_FAIL;
        PWSTR pszPath = nullptr;
        HRESULT hr = item->GetDisplayName(SIGDN_FILESYSPATH, &pszPath);
        item->Release();
        if (FAILED(hr) || !pszPath) return E_FAIL;
        std::wstring filePath(pszPath);
        CoTaskMemFree(pszPath);

        if (!LaunchSubmitApp(filePath)) return HRESULT_FROM_WIN32(GetLastError());
        return S_OK;
    }

    IFACEMETHODIMP GetFlags(EXPCMDFLAGS* pFlags) override
    {
        if (!pFlags) return E_POINTER;
        *pFlags = ECF_DEFAULT;
        return S_OK;
    }

    IFACEMETHODIMP EnumSubCommands(IEnumExplorerCommand** ppEnum) override
    {
        if (ppEnum) *ppEnum = nullptr;
        return E_NOTIMPL;
    }

private:
    LONG m_ref;
};

class UploadSubmitCommandFactory final : public IClassFactory
{
public:
    UploadSubmitCommandFactory() : m_ref(1) {}
    ~UploadSubmitCommandFactory() {}

    IFACEMETHODIMP QueryInterface(REFIID riid, void** ppv) override
    {
        if (!ppv) return E_POINTER;
        *ppv = nullptr;
        if (riid == IID_IUnknown || riid == IID_IClassFactory) {
            *ppv = static_cast<IClassFactory*>(this);
            AddRef();
            return S_OK;
        }
        return E_NOINTERFACE;
    }
    IFACEMETHODIMP_(ULONG) AddRef() override { return (ULONG)InterlockedIncrement(&m_ref); }
    IFACEMETHODIMP_(ULONG) Release() override
    {
        ULONG ref = (ULONG)InterlockedDecrement(&m_ref);
        if (ref == 0) delete this;
        return ref;
    }

    IFACEMETHODIMP CreateInstance(IUnknown* pUnkOuter, REFIID riid, void** ppv) override
    {
        if (pUnkOuter) return CLASS_E_NOAGGREGATION;
        if (!ppv) return E_POINTER;
        *ppv = nullptr;
        UploadSubmitCommand* cmd = new (std::nothrow) UploadSubmitCommand();
        if (!cmd) return E_OUTOFMEMORY;
        HRESULT hr = cmd->QueryInterface(riid, ppv);
        cmd->Release();
        return hr;
    }
    IFACEMETHODIMP LockServer(BOOL fLock) override
    {
        if (fLock) InterlockedIncrement(&g_cDllRef);
        else InterlockedDecrement(&g_cDllRef);
        return S_OK;
    }

private:
    LONG m_ref;
};

STDAPI DllGetClassObject(REFCLSID rclsid, REFIID riid, void** ppv)
{
    if (!ppv) return E_POINTER;
    *ppv = nullptr;
    if (rclsid != CLSID_UploadSubmitCommand) return CLASS_E_CLASSNOTAVAILABLE;
    UploadSubmitCommandFactory* factory = new (std::nothrow) UploadSubmitCommandFactory();
    if (!factory) return E_OUTOFMEMORY;
    HRESULT hr = factory->QueryInterface(riid, ppv);
    factory->Release();
    return hr;
}

STDAPI DllCanUnloadNow()
{
    return (g_cDllRef == 0) ? S_OK : S_FALSE;
}

BOOL APIENTRY DllMain(HMODULE hModule, DWORD reason, LPVOID)
{
    if (reason == DLL_PROCESS_ATTACH) {
        g_hModule = hModule;
        DisableThreadLibraryCalls(hModule);
    }
    return TRUE;
}
