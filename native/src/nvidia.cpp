#include "nvidia.hpp"

#include "util.hpp"

#include <algorithm>
#include <array>
#include <cstdio>
#include <memory>
#include <regex>
#include <stdexcept>
#include <string>
#include <vector>

#ifndef NOMINMAX
#define NOMINMAX
#endif
#ifndef WIN32_LEAN_AND_MEAN
#define WIN32_LEAN_AND_MEAN
#endif

#include <windows.h>

// MinGW lacks MSVC's SAL annotations; this shim keeps NVIDIA's own SAL
// bookkeeping from stripping them partway through nvapi.h. All standard
// headers must be included before it: the SAL macros are empty but still
// replace identically named internals in libstdc++.
#include "nvapi_sal_compat.h"
#include "nvapi.h"
#include "NvApiDriverSettings.h"

namespace lynx {
namespace {

constexpr NvU32 kQueryInterface = 0;
constexpr NvU32 kInitialize = 0x0150e828;
constexpr NvU32 kUnload = 0xd22bdd7e;
constexpr NvU32 kSysGetDriverAndBranchVersion = 0x2926aaad;
constexpr NvU32 kEnumPhysicalGpus = 0xe5ac921f;
constexpr NvU32 kGpuGetFullName = 0xceee8e9f;
constexpr NvU32 kGpuGetThermalSettings = 0xe3640a56;
constexpr NvU32 kGpuGetDynamicPstates = 0x60ded2ed;
constexpr NvU32 kGpuGetMemoryInfoEx = 0xc0599498;
constexpr NvU32 kDrsCreateSession = 0x0694d52e;
constexpr NvU32 kDrsDestroySession = 0xdad9cff8;
constexpr NvU32 kDrsLoadSettings = 0x375dbd6b;
constexpr NvU32 kDrsSaveSettings = 0xfcbc7e14;
constexpr NvU32 kDrsGetBaseProfile = 0xda8466a0;
constexpr NvU32 kDrsGetProfileInfo = 0x61cd6fd6;
constexpr NvU32 kDrsGetSetting = 0x73bf8338;
constexpr NvU32 kDrsSetSetting = 0x577dd202;
constexpr NvU32 kDrsDeleteProfileSetting = 0xe4a26362;
constexpr NvU32 kDrsRestoreProfileDefaultSetting = 0x53f0381e;

using PFN_QueryInterface = void* (__cdecl*)(NvU32);
using PFN_Initialize = NvAPI_Status (__cdecl*)();
using PFN_Unload = NvAPI_Status (__cdecl*)();
using PFN_SysGetDriverAndBranchVersion =
    NvAPI_Status (__cdecl*)(NvU32*, NvAPI_ShortString);
using PFN_EnumPhysicalGpus =
    NvAPI_Status (__cdecl*)(NvPhysicalGpuHandle*, NvU32*);
using PFN_GpuGetFullName = NvAPI_Status (__cdecl*)(NvPhysicalGpuHandle, NvAPI_ShortString);
using PFN_GpuGetThermalSettings =
    NvAPI_Status (__cdecl*)(NvPhysicalGpuHandle, NvU32, NV_GPU_THERMAL_SETTINGS*);
using PFN_GpuGetDynamicPstates =
    NvAPI_Status (__cdecl*)(NvPhysicalGpuHandle, NV_GPU_DYNAMIC_PSTATES_INFO_EX*);
using PFN_GpuGetMemoryInfoEx =
    NvAPI_Status (__cdecl*)(NvPhysicalGpuHandle, NV_GPU_MEMORY_INFO_EX*);

using PFN_DrsCreateSession = NvAPI_Status (__cdecl*)(NvDRSSessionHandle*);
using PFN_DrsDestroySession = NvAPI_Status (__cdecl*)(NvDRSSessionHandle);
using PFN_DrsLoadSettings = NvAPI_Status (__cdecl*)(NvDRSSessionHandle);
using PFN_DrsSaveSettings = NvAPI_Status (__cdecl*)(NvDRSSessionHandle);
using PFN_DrsGetBaseProfile =
    NvAPI_Status (__cdecl*)(NvDRSSessionHandle, NvDRSProfileHandle*);
using PFN_DrsGetProfileInfo =
    NvAPI_Status (__cdecl*)(NvDRSSessionHandle, NvDRSProfileHandle, NVDRS_PROFILE*);
using PFN_DrsGetSetting =
    NvAPI_Status (__cdecl*)(NvDRSSessionHandle, NvDRSProfileHandle, NvU32, NVDRS_SETTING*);
using PFN_DrsSetSetting =
    NvAPI_Status (__cdecl*)(NvDRSSessionHandle, NvDRSProfileHandle, NVDRS_SETTING*);
using PFN_DrsDeleteProfileSetting =
    NvAPI_Status (__cdecl*)(NvDRSSessionHandle, NvDRSProfileHandle, NvU32);
using PFN_DrsRestoreProfileDefaultSetting =
    NvAPI_Status (__cdecl*)(NvDRSSessionHandle, NvDRSProfileHandle, NvU32);

std::string statusName(NvAPI_Status status) {
    switch (status) {
        case NVAPI_OK:
            return "OK";
        case NVAPI_ERROR:
            return "NVAPI_ERROR";
        case NVAPI_LIBRARY_NOT_FOUND:
            return "NVAPI_LIBRARY_NOT_FOUND";
        case NVAPI_NO_IMPLEMENTATION:
            return "NVAPI_NO_IMPLEMENTATION";
        case NVAPI_API_NOT_INITIALIZED:
            return "NVAPI_API_NOT_INITIALIZED";
        case NVAPI_INVALID_ARGUMENT:
            return "NVAPI_INVALID_ARGUMENT";
        case NVAPI_NVIDIA_DEVICE_NOT_FOUND:
            return "NVAPI_NVIDIA_DEVICE_NOT_FOUND";
        case NVAPI_END_ENUMERATION:
            return "NVAPI_END_ENUMERATION";
        case NVAPI_INVALID_HANDLE:
            return "NVAPI_INVALID_HANDLE";
        case NVAPI_INCOMPATIBLE_STRUCT_VERSION:
            return "NVAPI_INCOMPATIBLE_STRUCT_VERSION";
        case NVAPI_HANDLE_INVALIDATED:
            return "NVAPI_HANDLE_INVALIDATED";
        case NVAPI_EXPECTED_PHYSICAL_GPU_HANDLE:
            return "NVAPI_EXPECTED_PHYSICAL_GPU_HANDLE";
        case NVAPI_NOT_SUPPORTED:
            return "NVAPI_NOT_SUPPORTED";
        case NVAPI_SETTING_NOT_FOUND:
            return "NVAPI_SETTING_NOT_FOUND";
        case NVAPI_ACCESS_DENIED:
            return "NVAPI_ACCESS_DENIED";
        default:
            return "NVAPI status " + std::to_string(static_cast<int>(status));
    }
}

struct NvApi {
    HMODULE module = nullptr;
    PFN_QueryInterface queryInterface = nullptr;
    PFN_Initialize initialize = nullptr;
    PFN_Unload unload = nullptr;
    PFN_SysGetDriverAndBranchVersion getDriverAndBranchVersion = nullptr;
    PFN_EnumPhysicalGpus enumPhysicalGpus = nullptr;
    PFN_GpuGetFullName getGpuFullName = nullptr;
    PFN_GpuGetThermalSettings getThermalSettings = nullptr;
    PFN_GpuGetDynamicPstates getDynamicPstates = nullptr;
    PFN_GpuGetMemoryInfoEx getMemoryInfoEx = nullptr;
    PFN_DrsCreateSession drsCreateSession = nullptr;
    PFN_DrsDestroySession drsDestroySession = nullptr;
    PFN_DrsLoadSettings drsLoadSettings = nullptr;
    PFN_DrsSaveSettings drsSaveSettings = nullptr;
    PFN_DrsGetBaseProfile drsGetBaseProfile = nullptr;
    PFN_DrsGetProfileInfo drsGetProfileInfo = nullptr;
    PFN_DrsGetSetting drsGetSetting = nullptr;
    PFN_DrsSetSetting drsSetSetting = nullptr;
    PFN_DrsDeleteProfileSetting drsDeleteProfileSetting = nullptr;
    PFN_DrsRestoreProfileDefaultSetting drsRestoreProfileDefaultSetting = nullptr;
    bool initialized = false;
    bool ready = false;
    std::string error;

    ~NvApi() {
        if (initialized && unload != nullptr) unload();
        if (module != nullptr) FreeLibrary(module);
    }

    template <typename T>
    T resolve(NvU32 id, const char* name, std::vector<std::string>& missing) {
        void* address = queryInterface != nullptr ? queryInterface(id) : nullptr;
        if (address == nullptr) {
            missing.emplace_back(name);
            return nullptr;
        }
        return reinterpret_cast<T>(address);
    }

    bool load() {
        if (ready) return true;
        error.clear();

        module = LoadLibraryW(L"nvapi64.dll");
        if (module == nullptr) {
            error = "nvapi64.dll could not be loaded (" +
                    win32ErrorText(static_cast<unsigned long>(GetLastError())) + ").";
            return false;
        }

        queryInterface = reinterpret_cast<PFN_QueryInterface>(
            GetProcAddress(module, "nvapi_QueryInterface"));
        if (queryInterface == nullptr) {
            error = "nvapi64.dll does not export nvapi_QueryInterface.";
            return false;
        }

        std::vector<std::string> missing;
        initialize = resolve<PFN_Initialize>(kInitialize, "NvAPI_Initialize", missing);
        unload = resolve<PFN_Unload>(kUnload, "NvAPI_Unload", missing);
        getDriverAndBranchVersion = resolve<PFN_SysGetDriverAndBranchVersion>(
            kSysGetDriverAndBranchVersion, "NvAPI_SYS_GetDriverAndBranchVersion", missing);
        enumPhysicalGpus =
            resolve<PFN_EnumPhysicalGpus>(kEnumPhysicalGpus, "NvAPI_EnumPhysicalGPUs", missing);
        getGpuFullName =
            resolve<PFN_GpuGetFullName>(kGpuGetFullName, "NvAPI_GPU_GetFullName", missing);
        getThermalSettings = resolve<PFN_GpuGetThermalSettings>(
            kGpuGetThermalSettings, "NvAPI_GPU_GetThermalSettings", missing);
        getDynamicPstates = resolve<PFN_GpuGetDynamicPstates>(
            kGpuGetDynamicPstates, "NvAPI_GPU_GetDynamicPstatesInfoEx", missing);
        getMemoryInfoEx = resolve<PFN_GpuGetMemoryInfoEx>(
            kGpuGetMemoryInfoEx, "NvAPI_GPU_GetMemoryInfoEx", missing);
        drsCreateSession =
            resolve<PFN_DrsCreateSession>(kDrsCreateSession, "NvAPI_DRS_CreateSession", missing);
        drsDestroySession = resolve<PFN_DrsDestroySession>(
            kDrsDestroySession, "NvAPI_DRS_DestroySession", missing);
        drsLoadSettings =
            resolve<PFN_DrsLoadSettings>(kDrsLoadSettings, "NvAPI_DRS_LoadSettings", missing);
        drsSaveSettings =
            resolve<PFN_DrsSaveSettings>(kDrsSaveSettings, "NvAPI_DRS_SaveSettings", missing);
        drsGetBaseProfile = resolve<PFN_DrsGetBaseProfile>(
            kDrsGetBaseProfile, "NvAPI_DRS_GetBaseProfile", missing);
        drsGetProfileInfo = resolve<PFN_DrsGetProfileInfo>(
            kDrsGetProfileInfo, "NvAPI_DRS_GetProfileInfo", missing);
        drsGetSetting =
            resolve<PFN_DrsGetSetting>(kDrsGetSetting, "NvAPI_DRS_GetSetting", missing);
        drsSetSetting =
            resolve<PFN_DrsSetSetting>(kDrsSetSetting, "NvAPI_DRS_SetSetting", missing);
        drsDeleteProfileSetting = resolve<PFN_DrsDeleteProfileSetting>(
            kDrsDeleteProfileSetting, "NvAPI_DRS_DeleteProfileSetting", missing);
        drsRestoreProfileDefaultSetting = resolve<PFN_DrsRestoreProfileDefaultSetting>(
            kDrsRestoreProfileDefaultSetting, "NvAPI_DRS_RestoreProfileDefaultSetting", missing);

        if (!missing.empty()) {
            error = "NVAPI is missing interfaces: ";
            for (std::size_t index = 0; index < missing.size(); ++index) {
                if (index > 0) error += ", ";
                error += missing[index];
            }
            error += ".";
            return false;
        }

        const NvAPI_Status status = initialize();
        if (status != NVAPI_OK) {
            error = "NvAPI_Initialize failed: " + statusName(status) + ".";
            return false;
        }
        initialized = true;
        ready = true;
        return true;
    }
};

enum class SettingKind { Fps, Enum };

struct DriverOption {
    const char* label;
    NvU32 raw;
};

struct DriverSettingDef {
    const char* key;
    const char* group;
    NvU32 id;
    SettingKind kind;
    NvU32 defaultRaw;
    std::vector<DriverOption> options;
};

std::vector<DriverSettingDef> driverDefinitions() {
    return {
        {"Frame Rate Limiter",
         "Sync",
         FRL_FPS_ID,
         SettingKind::Fps,
         FRL_FPS_DISABLED,
         {{"Off", 0}, {"30 fps", 30}, {"60 fps", 60}, {"120 fps", 120}, {"144 fps", 144}, {"240 fps", 240}}},
        {"Power management mode",
         "Power",
         PREFERRED_PSTATE_ID,
         SettingKind::Enum,
         PREFERRED_PSTATE_OPTIMAL_POWER,
         {{"Adaptive", PREFERRED_PSTATE_ADAPTIVE},
          {"Prefer maximum performance", PREFERRED_PSTATE_PREFER_MAX},
          {"Driver controlled", PREFERRED_PSTATE_DRIVER_CONTROLLED},
          {"Prefer consistent performance", PREFERRED_PSTATE_PREFER_CONSISTENT_PERFORMANCE},
          {"Prefer minimum", PREFERRED_PSTATE_PREFER_MIN},
          {"Optimal power", PREFERRED_PSTATE_OPTIMAL_POWER}}},
        {"Vertical Sync",
         "Sync",
         VSYNCMODE_ID,
         SettingKind::Enum,
         VSYNCMODE_PASSIVE,
         {{"Application-controlled", VSYNCMODE_PASSIVE},
          {"Off", VSYNCMODE_FORCEOFF},
          {"On", VSYNCMODE_FORCEON},
          {"1/2 refresh rate", VSYNCMODE_FLIPINTERVAL2},
          {"1/3 refresh rate", VSYNCMODE_FLIPINTERVAL3},
          {"1/4 refresh rate", VSYNCMODE_FLIPINTERVAL4}}},
        {"Texture filtering - Quality",
         "Quality",
         QUALITY_ENHANCEMENTS_ID,
         SettingKind::Enum,
         QUALITY_ENHANCEMENTS_QUALITY,
         {{"High quality", QUALITY_ENHANCEMENTS_HIGHQUALITY},
          {"Quality", QUALITY_ENHANCEMENTS_QUALITY},
          {"Performance", QUALITY_ENHANCEMENTS_PERFORMANCE},
          {"High performance", QUALITY_ENHANCEMENTS_HIGHPERFORMANCE}}},
        {"Antialiasing - Mode",
         "Quality",
         AA_MODE_SELECTOR_ID,
         SettingKind::Enum,
         AA_MODE_SELECTOR_APP_CONTROL,
         {{"Application-controlled", AA_MODE_SELECTOR_APP_CONTROL},
          {"Override", AA_MODE_SELECTOR_OVERRIDE},
          {"Enhance", AA_MODE_SELECTOR_ENHANCE}}},
    };
}

const DriverSettingDef* findDefinition(
    const std::vector<DriverSettingDef>& definitions,
    const std::string& key) {
    for (const auto& definition : definitions) {
        if (key == definition.key) return &definition;
    }
    return nullptr;
}

std::string settingLabel(const DriverSettingDef& definition, NvU32 raw) {
    for (const auto& option : definition.options) {
        if (option.raw == raw) return option.label;
    }
    if (definition.kind == SettingKind::Fps) {
        if (raw == 0) return "Off";
        return std::to_string(raw) + " fps";
    }
    return hex32(raw) + " (unknown)";
}

bool parseSettingLabel(const DriverSettingDef& definition, const std::string& label, NvU32& raw) {
    for (const auto& option : definition.options) {
        if (label == option.label) {
            raw = option.raw;
            return true;
        }
    }
    if (definition.kind == SettingKind::Fps && label.size() > 4 &&
        label.compare(label.size() - 4, 4, " fps") == 0) {
        try {
            const auto numeric = std::stoul(label.substr(0, label.size() - 4));
            if (numeric <= FRL_FPS_MAX) {
                raw = static_cast<NvU32>(numeric);
                return true;
            }
        } catch (...) {
            return false;
        }
    }
    return false;
}

struct Reading {
    NvU32 raw = 0;
    bool present = false;
    bool predefined = false;
    std::string error;
};

std::string shortString(const NvAPI_ShortString& value) {
    return std::string(value);
}

std::wstring unicodeString(const NvAPI_UnicodeString& value) {
    return std::wstring(reinterpret_cast<const wchar_t*>(value));
}

struct Session {
    NvApi* api = nullptr;
    NvDRSSessionHandle handle = nullptr;
    NvDRSProfileHandle profile = nullptr;

    ~Session() {
        if (handle != nullptr && api != nullptr && api->drsDestroySession != nullptr) {
            api->drsDestroySession(handle);
        }
    }
};

struct DriverInfo {
    bool ok = false;
    std::string version;
    std::string branch;
    std::string error;
};

DriverInfo readDriverInfo(NvApi& api) {
    DriverInfo info;
    if (!api.ready || api.getDriverAndBranchVersion == nullptr) {
        info.error = "NVAPI is not initialized.";
        return info;
    }
    NvU32 version = 0;
    NvAPI_ShortString branch{};
    const NvAPI_Status status = api.getDriverAndBranchVersion(&version, branch);
    if (status != NVAPI_OK) {
        info.error = "Could not read the driver version: " + statusName(status) + ".";
        return info;
    }
    char buffer[32]{};
    std::snprintf(buffer, sizeof(buffer), "%u.%02u", version / 100, version % 100);
    info.version = buffer;
    info.branch = shortString(branch);
    info.ok = true;
    return info;
}

std::unique_ptr<Session> openSession(NvApi& api) {
    if (!api.ready) throw std::runtime_error("NVAPI is not available: " + api.error);

    auto session = std::make_unique<Session>();
    session->api = &api;

    NvAPI_Status status = api.drsCreateSession(&session->handle);
    if (status != NVAPI_OK) {
        throw std::runtime_error("Could not open a DRS session: " + statusName(status) + ".");
    }
    status = api.drsLoadSettings(session->handle);
    if (status != NVAPI_OK) {
        throw std::runtime_error("Could not load driver settings: " + statusName(status) + ".");
    }
    status = api.drsGetBaseProfile(session->handle, &session->profile);
    if (status != NVAPI_OK) {
        throw std::runtime_error("Could not open the base profile: " + statusName(status) + ".");
    }
    return session;
}

Json profileJson(NvApi& api, Session& session, const std::vector<DriverSettingDef>& definitions) {
    NVDRS_PROFILE info{};
    info.version = NVDRS_PROFILE_VER;
    const NvAPI_Status infoStatus =
        api.drsGetProfileInfo(session.handle, session.profile, &info);
    if (infoStatus != NVAPI_OK) {
        throw std::runtime_error("Could not read the base profile: " + statusName(infoStatus) + ".");
    }

    Json settings = Json::array();
    for (const auto& definition : definitions) {
        Reading reading;
        reading.raw = definition.defaultRaw;

        NVDRS_SETTING setting{};
        setting.version = NVDRS_SETTING_VER;
        const NvAPI_Status status =
            api.drsGetSetting(session.handle, session.profile, definition.id, &setting);
        if (status == NVAPI_OK) {
            reading.raw = setting.u32CurrentValue;
            reading.present = true;
            reading.predefined = setting.isCurrentPredefined != 0;
        } else if (status != NVAPI_SETTING_NOT_FOUND && status != NVAPI_NOT_SUPPORTED) {
            reading.error = statusName(status);
        }

        Json item;
        item["key"] = definition.key;
        item["group"] = definition.group;
        item["id"] = hex32(definition.id);
        item["value"] = settingLabel(definition, reading.raw);
        item["raw"] = reading.raw;
        item["present"] = reading.present;
        item["predefined"] = reading.predefined;
        item["defaultValue"] = settingLabel(definition, definition.defaultRaw);
        item["defaultRaw"] = definition.defaultRaw;
        Json options = Json::array();
        bool currentListed = false;
        for (const auto& option : definition.options) {
            options.push_back(option.label);
            if (option.raw == reading.raw) currentListed = true;
        }
        if (!currentListed) options.push_back(settingLabel(definition, reading.raw));
        item["options"] = std::move(options);
        if (!reading.error.empty()) item["error"] = reading.error;
        settings.push_back(std::move(item));
    }

    Json result;
    result["profile"] = Json{
        {"name", wideToUtf8(unicodeString(info.profileName))},
        {"isPredefined", info.isPredefined != 0},
        {"numSettings", info.numOfSettings},
        {"numApps", info.numOfApps},
    };
    result["settings"] = std::move(settings);
    result["readAt"] = nowIso8601();
    return result;
}

Json gpuList(NvApi& api, const DriverInfo& driver) {
    Json gpus = Json::array();
    if (!api.ready) return gpus;

    NvPhysicalGpuHandle handles[NVAPI_MAX_PHYSICAL_GPUS]{};
    NvU32 count = 0;
    const NvAPI_Status status = api.enumPhysicalGpus(handles, &count);
    if (status != NVAPI_OK) return gpus;
    count = std::min<NvU32>(count, NVAPI_MAX_PHYSICAL_GPUS);

    for (NvU32 index = 0; index < count; ++index) {
        const NvPhysicalGpuHandle handle = handles[index];

        NvAPI_ShortString name{};
        if (api.getGpuFullName(handle, name) != NVAPI_OK || name[0] == '\0') continue;

        Json gpu;
        gpu["name"] = shortString(name);
        gpu["driver"] = driver.ok ? driver.version : "unknown";
        gpu["source"] = "nvapi";
        gpu["memoryTotalMB"] = nullptr;
        gpu["memoryUsedMB"] = nullptr;
        gpu["temperatureC"] = nullptr;
        gpu["utilizationPct"] = nullptr;

        NV_GPU_THERMAL_SETTINGS thermal{};
        thermal.version = NV_GPU_THERMAL_SETTINGS_VER;
        if (api.getThermalSettings(handle, 0, &thermal) == NVAPI_OK) {
            for (NvU32 sensor = 0; sensor < thermal.count; ++sensor) {
                if (thermal.sensor[sensor].target == NVAPI_THERMAL_TARGET_GPU) {
                    gpu["temperatureC"] = thermal.sensor[sensor].currentTemp;
                    break;
                }
            }
            if (gpu["temperatureC"].is_null() && thermal.count > 0) {
                gpu["temperatureC"] = thermal.sensor[0].currentTemp;
            }
        }

        NV_GPU_DYNAMIC_PSTATES_INFO_EX pstates{};
        pstates.version = NV_GPU_DYNAMIC_PSTATES_INFO_EX_VER;
        if (api.getDynamicPstates(handle, &pstates) == NVAPI_OK) {
            if (pstates.utilization[0].bIsPresent) {
                gpu["utilizationPct"] = pstates.utilization[0].percentage;
            }
        }

        NV_GPU_MEMORY_INFO_EX memory{};
        memory.version = NV_GPU_MEMORY_INFO_EX_VER;
        if (api.getMemoryInfoEx(handle, &memory) == NVAPI_OK) {
            const auto toMb = [](NvU64 bytes) { return static_cast<NvU64>(bytes / (1024ull * 1024ull)); };
            gpu["memoryTotalMB"] = toMb(memory.dedicatedVideoMemory);
            const NvU64 available = std::min<NvU64>(
                memory.curAvailableDedicatedVideoMemory, memory.dedicatedVideoMemory);
            gpu["memoryUsedMB"] = toMb(memory.dedicatedVideoMemory - available);
        }

        gpus.push_back(std::move(gpu));
    }
    return gpus;
}

}  // namespace

struct NvidiaService::Impl {
    explicit Impl(std::filesystem::path dataDir)
        : dataDir(std::move(dataDir)), backupDir(this->dataDir / "nvidia-backups") {}

    NvApi api;
    bool attempted = false;
    std::filesystem::path dataDir;
    std::filesystem::path backupDir;

    NvApi& ensureApi() {
        if (!attempted) {
            attempted = true;
            api.load();
        }
        return api;
    }

    std::vector<DriverSettingDef> definitions = driverDefinitions();

    Json definitionsJson(const std::string& error = {}) const {
        Json settings = Json::array();
        for (const auto& definition : definitions) {
            Json item;
            item["key"] = definition.key;
            item["group"] = definition.group;
            item["id"] = hex32(definition.id);
            item["value"] = settingLabel(definition, definition.defaultRaw);
            item["raw"] = definition.defaultRaw;
            item["present"] = false;
            item["predefined"] = false;
            item["defaultValue"] = settingLabel(definition, definition.defaultRaw);
            item["defaultRaw"] = definition.defaultRaw;
            Json options = Json::array();
            for (const auto& option : definition.options) options.push_back(option.label);
            item["options"] = std::move(options);
            if (!error.empty()) item["error"] = error;
            settings.push_back(std::move(item));
        }
        return settings;
    }

    Json createBackup() {
        const auto current = readProfile();
        const auto id = backupId();
        const auto file = backupDir / (id + ".json");

        Json settings = Json::array();
        for (const auto& setting : current["settings"]) {
            settings.push_back(Json{
                {"key", setting["key"]},
                {"id", setting["id"]},
                {"raw", setting["raw"]},
                {"present", setting["present"]},
            });
        }

        Json document;
        document["format"] = "lynx.nvidia-driver-backup/1";
        document["createdAt"] = nowIso8601();
        document["driver"] = current["driver"];
        document["profile"] = current["profile"];
        document["settings"] = std::move(settings);

        std::string error;
        if (!writeFileUtf8Atomic(file, document.dump(2), error)) {
            throw std::runtime_error("Could not write the NVIDIA settings backup: " + error);
        }

        Json backup;
        backup["id"] = id;
        backup["file"] = wideToUtf8(file.wstring());
        backup["createdAt"] = document["createdAt"];
        backup["settings"] = document["settings"].size();
        return backup;
    }

    Json readProfile() {
        auto& instance = ensureApi();
        if (!instance.ready) throw std::runtime_error("NVAPI is not available: " + instance.error);

        const auto driver = readDriverInfo(instance);
        auto session = openSession(instance);
        Json result = profileJson(instance, *session, definitions);
        result["driver"] = Json{
            {"version", driver.ok ? driver.version : "unknown"},
            {"branch", driver.branch},
        };
        return result;
    }

    Json applyEntries(const Json& entries, bool confirm) {
        if (!confirm) {
            throw std::runtime_error(
                "Explicit confirmation is required before writing to the NVIDIA driver.");
        }
        if (!entries.is_object() || entries.empty()) {
            throw std::runtime_error("Select at least one driver setting to apply.");
        }

        std::vector<std::pair<const DriverSettingDef*, NvU32>> resolved;
        for (const auto& item : entries.items()) {
            const DriverSettingDef* definition = findDefinition(definitions, item.key());
            if (definition == nullptr) {
                throw std::runtime_error("Unknown driver setting \"" + item.key() + "\".");
            }
            if (!item.value().is_string()) {
                throw std::runtime_error(item.key() + " expects a setting label.");
            }
            NvU32 raw = 0;
            if (!parseSettingLabel(*definition, item.value().get<std::string>(), raw)) {
                throw std::runtime_error(
                    "\"" + item.value().get<std::string>() + "\" is not a valid value for " +
                    item.key() + ".");
            }
            resolved.emplace_back(definition, raw);
        }

        const auto backup = createBackup();
        auto& instance = ensureApi();
        auto session = openSession(instance);

        for (const auto& [definition, raw] : resolved) {
            NVDRS_SETTING setting{};
            setting.version = NVDRS_SETTING_VER;
            setting.settingId = definition->id;
            setting.settingType = NVDRS_DWORD_TYPE;
            setting.u32CurrentValue = raw;
            const NvAPI_Status status =
                instance.drsSetSetting(session->handle, session->profile, &setting);
            if (status != NVAPI_OK) {
                throw std::runtime_error(
                    std::string("The driver rejected ") + definition->key + ": " +
                    statusName(status) + ". Nothing was saved.");
            }
        }

        const NvAPI_Status saved = instance.drsSaveSettings(session->handle);
        if (saved != NVAPI_OK) {
            std::string message = "The driver rejected the save: " + statusName(saved) + ".";
            if (saved == NVAPI_ACCESS_DENIED) {
                message += " Run LYNX as administrator and try again.";
            }
            throw std::runtime_error(message);
        }

        const auto verifiedProfile = readProfile();
        Json values = Json::object();
        Json applied = Json::array();
        for (const auto& [definition, raw] : resolved) {
            bool found = false;
            for (const auto& setting : verifiedProfile["settings"]) {
                if (setting.value("key", "") != definition->key) continue;
                found = true;
                if (setting.value("raw", 0u) != raw) {
                    throw std::runtime_error(
                        std::string("The driver accepted the write but read-back for ") +
                        definition->key + " did not match. Backup " + backup["id"].get<std::string>() +
                        " is available.");
                }
                break;
            }
            if (!found) {
                throw std::runtime_error(
                    std::string("Read-back did not include ") + definition->key + ". Backup " +
                    backup["id"].get<std::string>() + " is available.");
            }
            values[definition->key] = settingLabel(*definition, raw);
            applied.push_back(definition->key);
        }

        Json result;
        result["applied"] = std::move(applied);
        result["values"] = std::move(values);
        result["verified"] = true;
        result["backup"] = backup;
        result["profile"] = verifiedProfile["profile"];
        result["savedAt"] = nowIso8601();
        result["note"] =
            "Written to the NVIDIA base profile through NVAPI and read back from the driver.";
        return result;
    }

    Json restore(const std::string& id) {
        static const std::regex safeId("^[A-Za-z0-9-]+$");
        if (!std::regex_match(id, safeId)) throw std::runtime_error("Invalid backup id");

        const auto file = backupDir / (id + ".json");
        if (!pathExists(file)) throw std::runtime_error("NVIDIA backup not found");

        std::string raw;
        std::string error;
        if (!readFileUtf8(file, raw, error, 4 * 1024 * 1024)) {
            throw std::runtime_error("Could not read the NVIDIA backup: " + error);
        }

        Json document;
        try {
            document = Json::parse(raw);
        } catch (const std::exception& exception) {
            throw std::runtime_error(std::string("NVIDIA backup is not valid JSON: ") + exception.what());
        }
        if (!document.is_object() || document.value("format", "") != "lynx.nvidia-driver-backup/1" ||
            !document.contains("settings") || !document["settings"].is_array()) {
            throw std::runtime_error("Not a LYNX NVIDIA driver backup.");
        }

        struct RestoreEntry {
            const DriverSettingDef* definition = nullptr;
            NvU32 raw = 0;
            bool present = false;
        };
        std::vector<RestoreEntry> entries;
        for (const auto& item : document["settings"]) {
            if (!item.is_object()) continue;
            const std::string key = item.value("key", "");
            const DriverSettingDef* definition = findDefinition(definitions, key);
            if (definition == nullptr) continue;
            RestoreEntry entry;
            entry.definition = definition;
            entry.present = item.value("present", false);
            entry.raw = item.value("raw", definition->defaultRaw);
            entries.push_back(entry);
        }
        if (entries.empty()) throw std::runtime_error("NVIDIA backup contains no managed settings.");

        const auto before = createBackup();
        auto& instance = ensureApi();
        auto session = openSession(instance);

        for (const auto& entry : entries) {
            NvAPI_Status status = NVAPI_OK;
            if (entry.present) {
                NVDRS_SETTING setting{};
                setting.version = NVDRS_SETTING_VER;
                setting.settingId = entry.definition->id;
                setting.settingType = NVDRS_DWORD_TYPE;
                setting.u32CurrentValue = entry.raw;
                status = instance.drsSetSetting(session->handle, session->profile, &setting);
            } else {
                status = instance.drsDeleteProfileSetting(
                    session->handle, session->profile, entry.definition->id);
                if (status == NVAPI_SETTING_NOT_FOUND) status = NVAPI_OK;
            }
            if (status != NVAPI_OK) {
                throw std::runtime_error(
                    std::string("The driver rejected the restore of ") + entry.definition->key +
                    ": " + statusName(status) + ". Nothing was saved.");
            }
        }

        const NvAPI_Status saved = instance.drsSaveSettings(session->handle);
        if (saved != NVAPI_OK) {
            std::string message = "The driver rejected the restore: " + statusName(saved) + ".";
            if (saved == NVAPI_ACCESS_DENIED) {
                message += " Run LYNX as administrator and try again.";
            }
            throw std::runtime_error(message);
        }

        const auto verified = readProfile();
        for (const auto& entry : entries) {
            for (const auto& setting : verified["settings"]) {
                if (setting.value("key", "") != entry.definition->key) continue;
                if (setting.value("raw", 0u) != entry.raw) {
                    throw std::runtime_error(
                        std::string("Restore read-back did not match for ") + entry.definition->key +
                        ". The pre-restore backup is " + before["id"].get<std::string>() + ".");
                }
                break;
            }
        }

        Json result;
        result["restored"] = id;
        result["settings"] = entries.size();
        result["backupBeforeRestore"] = before["id"];
        result["verified"] = true;
        result["restoredAt"] = nowIso8601();
        return result;
    }
};

NvidiaService::NvidiaService(std::filesystem::path dataDir)
    : impl_(std::make_unique<Impl>(std::move(dataDir))) {}

NvidiaService::~NvidiaService() = default;

Json NvidiaService::status() {
    auto& api = impl_->ensureApi();
    const auto driver = readDriverInfo(api);

    Json result;
    result["available"] = api.ready;
    result["source"] = "nvapi";
    result["nvidiaSmi"] = false;
    result["driverWriteSupported"] = false;
    Json nvapi;
    nvapi["ready"] = api.ready;
    nvapi["error"] = api.ready ? Json(nullptr) : Json(api.error);
    result["nvapi"] = std::move(nvapi);
    result["driver"] = Json{
        {"version", driver.ok ? driver.version : "unknown"},
        {"branch", driver.branch},
    };
    result["gpus"] = api.ready ? gpuList(api, driver) : Json::array();
    result["nvidiaGpus"] = result["gpus"];
    result["backups"] = listBackups();
    result["profile"] = nullptr;
    result["settings"] = impl_->definitionsJson();

    if (api.ready) {
        try {
            const auto profile = impl_->readProfile();
            result["profile"] = profile["profile"];
            result["settings"] = profile["settings"];
            result["driverWriteSupported"] = true;
            result["profileError"] = nullptr;
        } catch (const std::exception& exception) {
            result["profileError"] = exception.what();
        }
    }

    result["limitNote"] =
        "GPU telemetry and driver settings are read through NVAPI. Writes target the NVIDIA "
        "base profile, need explicit confirmation, and are backed up first.";
    return result;
}

Json NvidiaService::profileGet() {
    return impl_->readProfile();
}

Json NvidiaService::applyProfile(const Json& entries, bool confirm) {
    return impl_->applyEntries(entries, confirm);
}

Json NvidiaService::resetProfile(bool confirm) {
    if (!confirm) {
        throw std::runtime_error(
            "Explicit confirmation is required before writing to the NVIDIA driver.");
    }

    const auto backup = impl_->createBackup();
    auto& api = impl_->ensureApi();
    auto session = openSession(api);

    for (const auto& definition : impl_->definitions) {
        NvAPI_Status status = api.drsRestoreProfileDefaultSetting(
            session->handle, session->profile, definition.id);
        if (status == NVAPI_SETTING_NOT_FOUND || status == NVAPI_NOT_SUPPORTED) status = NVAPI_OK;
        if (status != NVAPI_OK) {
            throw std::runtime_error(
                std::string("The driver rejected the reset of ") + definition.key + ": " +
                statusName(status) + ". Nothing was saved.");
        }
    }

    const NvAPI_Status saved = api.drsSaveSettings(session->handle);
    if (saved != NVAPI_OK) {
        std::string message = "The driver rejected the reset: " + statusName(saved) + ".";
        if (saved == NVAPI_ACCESS_DENIED) {
            message += " Run LYNX as administrator and try again.";
        }
        throw std::runtime_error(message);
    }

    const auto verified = impl_->readProfile();
    Json result;
    result["reset"] = true;
    result["backup"] = backup;
    result["profile"] = verified["profile"];
    result["settings"] = verified["settings"];
    result["resetAt"] = nowIso8601();
    return result;
}

Json NvidiaService::listBackups() const {
    Json backups = Json::array();

    std::error_code code;
    std::filesystem::directory_iterator iterator(impl_->backupDir, code);
    if (code) return backups;

    for (const auto& entry : iterator) {
        std::error_code entryCode;
        if (!entry.is_regular_file(entryCode) || entryCode) continue;
        if (entry.path().extension() != L".json") continue;

        std::string raw;
        std::string error;
        std::size_t settings = 0;
        std::string driver;
        if (readFileUtf8(entry.path(), raw, error, 4 * 1024 * 1024)) {
            try {
                const auto parsed = Json::parse(raw);
                if (parsed.is_object()) {
                    if (parsed.contains("settings") && parsed["settings"].is_array()) {
                        settings = parsed["settings"].size();
                    }
                    if (parsed.contains("driver")) {
                        const auto& driverJson = parsed["driver"];
                        if (driverJson.is_object()) {
                            driver = driverJson.value("version", "");
                            if (driver.empty()) driver = driverJson.value("branch", "");
                        } else if (driverJson.is_string()) {
                            driver = driverJson.get<std::string>();
                        }
                    }
                }
            } catch (...) {
                // Keep unreadable backups listed.
            }
        }

        std::error_code sizeCode;
        const auto bytes = std::filesystem::file_size(entry.path(), sizeCode);

        Json item;
        item["id"] = wideToUtf8(entry.path().stem().wstring());
        item["createdAt"] = fileModifiedIso(entry.path());
        item["bytes"] = sizeCode ? 0 : bytes;
        item["settings"] = settings;
        item["driver"] = driver;
        backups.push_back(std::move(item));
    }

    std::sort(
        backups.begin(),
        backups.end(),
        [](const Json& left, const Json& right) {
            return left.value("id", "") > right.value("id", "");
        });
    return backups;
}

Json NvidiaService::restoreBackup(const std::string& id, bool confirm) {
    if (!confirm) {
        throw std::runtime_error(
            "Explicit confirmation is required before writing to the NVIDIA driver.");
    }
    return impl_->restore(id);
}

}  // namespace lynx
