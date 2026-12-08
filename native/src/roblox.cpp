#include "roblox.hpp"

#include <algorithm>
#include <regex>
#include <stdexcept>
#include <system_error>

namespace lynx {
namespace {

constexpr std::uint64_t kMaxSettingsBytes = 1024 * 1024;
constexpr std::size_t kMaxValues = 200;

std::string stripBom(std::string value) {
    if (value.rfind("\xEF\xBB\xBF", 0) == 0) value.erase(0, 3);
    return value;
}

}  // namespace

RobloxService::RobloxService(std::filesystem::path dataDir, const Catalog& catalog)
    : dataDir_(std::move(dataDir)),
      backupDir_(dataDir_ / "roblox-backups"),
      catalog_(catalog) {}

std::vector<RobloxInstall> RobloxService::findInstalls() const {
    std::vector<RobloxInstall> installs;

    const auto local = localAppDataPath();
    if (local.empty()) return installs;
    const auto root = local / "Roblox" / "Versions";

    std::error_code code;
    std::filesystem::directory_iterator iterator(root, code);
    if (code) return installs;

    for (const auto& entry : iterator) {
        std::error_code entryCode;
        if (!entry.is_directory(entryCode) || entryCode) continue;

        const auto name = entry.path().filename().wstring();
        if (name.rfind(L"version-", 0) != 0) continue;

        const auto exe = entry.path() / L"RobloxPlayerBeta.exe";
        if (!pathExists(exe)) continue;

        RobloxInstall install;
        install.dir = entry.path();
        install.version = wideToUtf8(name.substr(8));
        install.studio = pathExists(entry.path() / L"RobloxStudioBeta.exe");
        install.modified = fileModifiedIso(exe);
        installs.push_back(std::move(install));
    }

    std::sort(
        installs.begin(),
        installs.end(),
        [](const RobloxInstall& left, const RobloxInstall& right) {
            return left.modified > right.modified;
        });
    return installs;
}

std::optional<RobloxInstall> RobloxService::currentInstall() const {
    const auto installs = findInstalls();
    if (installs.empty()) return std::nullopt;
    return installs.front();
}

std::filesystem::path RobloxService::settingsPathFor(const RobloxInstall& install) const {
    return install.dir / L"ClientSettings" / L"ClientAppSettings.json";
}

RobloxSettingsRead RobloxService::readSettings(const std::filesystem::path& file) const {
    RobloxSettingsRead result;

    if (!pathExists(file)) {
        result.ok = true;
        result.missing = true;
        result.values = Json::object();
        return result;
    }

    std::string raw;
    std::string error;
    if (!readFileUtf8(file, raw, error, kMaxSettingsBytes + 1)) {
        if (error == "File is larger than the allowed limit.") {
            result.error = "Configuration file is unexpectedly large; refusing to read it.";
        } else {
            result.error = "Could not read configuration: " + error;
        }
        return result;
    }
    if (raw.size() > kMaxSettingsBytes) {
        result.error = "Configuration file is unexpectedly large; refusing to read it.";
        return result;
    }

    try {
        const auto parsed = Json::parse(stripBom(raw));
        if (!parsed.is_object()) {
            result.error = "Configuration file is not a JSON object.";
            return result;
        }
        result.ok = true;
        result.values = parsed;
        result.modified = fileModifiedIso(file);
        result.bytes = raw.size();
        return result;
    } catch (const std::exception& exception) {
        result.error = std::string("Could not read configuration: ") + exception.what();
        return result;
    }
}

Json RobloxService::status() const {
    const auto installs = findInstalls();
    const auto install = installs.empty() ? std::nullopt : std::optional<RobloxInstall>(installs.front());

    Json installList = Json::array();
    for (const auto& entry : installs) {
        Json item;
        item["version"] = entry.version;
        item["dir"] = wideToUtf8(entry.dir.wstring());
        item["studio"] = entry.studio;
        item["modified"] = entry.modified;
        installList.push_back(std::move(item));
    }

    Json status;
    status["platform"] = "win32";
    status["supported"] = true;
    status["native"] = true;
    status["installs"] = std::move(installList);

    if (install.has_value()) {
        Json current;
        current["version"] = install->version;
        current["dir"] = wideToUtf8(install->dir.wstring());
        current["exe"] = wideToUtf8((install->dir / L"RobloxPlayerBeta.exe").wstring());
        status["install"] = std::move(current);
        status["settingsPath"] = wideToUtf8(settingsPathFor(*install).wstring());

        const auto read = readSettings(settingsPathFor(*install));
        Json settings;
        settings["accessible"] = read.ok;
        settings["exists"] = read.ok && !read.missing;
        settings["values"] = read.ok ? read.values : Json::object();
        if (read.ok) {
            if (read.missing) {
                settings["modified"] = nullptr;
            } else {
                settings["modified"] = read.modified;
            }
            settings["bytes"] = read.bytes;
        } else {
            settings["modified"] = nullptr;
            settings["error"] = read.error;
        }
        status["settings"] = std::move(settings);
    } else {
        status["install"] = nullptr;
        status["settingsPath"] = nullptr;
        status["settings"] = Json{
            {"accessible", true},
            {"exists", false},
            {"values", Json::object()},
            {"modified", nullptr},
        };
    }

    status["running"] = isProcessRunning(L"RobloxPlayerBeta.exe");
    status["scannedAt"] = nowIso8601();
    return status;
}

Json RobloxService::createBackup(const std::filesystem::path& target) const {
    std::error_code code;
    std::filesystem::create_directories(backupDir_, code);
    if (code) {
        throw std::runtime_error("Could not create the backup folder: " + code.message());
    }

    const auto id = backupId();
    const auto file = backupDir_ / (id + ".json");
    std::string error;

    if (pathExists(target)) {
        if (!copyFileNative(target, file, error)) {
            throw std::runtime_error("Could not back up the configuration: " + error);
        }
    } else if (!writeFileUtf8Atomic(file, "{}", error)) {
        throw std::runtime_error("Could not create the backup: " + error);
    }

    Json backup;
    backup["id"] = id;
    backup["file"] = wideToUtf8(file.wstring());
    backup["createdAt"] = nowIso8601();
    return backup;
}

Json RobloxService::apply(
    const Json& values,
    const std::string& source,
    const std::string& presetName,
    const std::string& reason) {
    if (!values.is_object()) throw std::runtime_error("Expected an object of flag values");
    if (values.empty()) throw std::runtime_error("No values to apply");
    if (values.size() > kMaxValues) throw std::runtime_error("Too many values in one operation");

    Json cleaned = Json::object();
    for (const auto& item : values.items()) {
        cleaned[item.key()] = validateFlagValue(catalog_.find(item.key()), item.key(), item.value());
    }

    const auto install = currentInstall();
    if (!install.has_value()) {
        throw std::runtime_error(
            "No Roblox player installation found under %LOCALAPPDATA%\\Roblox\\Versions.");
    }

    const auto target = settingsPathFor(*install);
    std::error_code code;
    std::filesystem::create_directories(target.parent_path(), code);
    if (code) {
        throw std::runtime_error("Could not create the ClientSettings folder: " + code.message());
    }

    auto existing = readSettings(target);
    if (!existing.ok) throw std::runtime_error(existing.error);
    if (!existing.values.is_object()) existing.values = Json::object();

    // Conflicting renderer preferences would leave an ambiguous file.
    std::vector<std::string> eraseKeys;
    for (const auto& item : cleaned.items()) {
        const FlagDef* known = catalog_.find(item.key());
        if (known == nullptr || !item.value().is_boolean() || !item.value().get<bool>()) continue;
        for (const auto& conflict : known->conflicts) {
            existing.values.erase(conflict);
            eraseKeys.push_back(conflict);
        }
    }
    for (const auto& key : eraseKeys) cleaned.erase(key);

    const auto backup = createBackup(target);

    Json merged = existing.values;
    for (const auto& item : cleaned.items()) merged[item.key()] = item.value();

    std::string error;
    if (!writeFileUtf8Atomic(target, merged.dump(2), error)) {
        throw std::runtime_error("Could not write the configuration: " + error);
    }

    Json keys = Json::array();
    for (const auto& item : cleaned.items()) keys.push_back(item.key());

    Json result;
    result["written"] = cleaned.size();
    result["keys"] = std::move(keys);
    result["path"] = wideToUtf8(target.wstring());
    result["backup"] = backup["id"];
    result["appliedAt"] = nowIso8601();
    result["source"] = source;
    if (!presetName.empty()) result["preset"] = presetName;
    if (!reason.empty()) result["reason"] = reason;
    result["note"] =
        "Written to ClientAppSettings.json. Roblox reads this file at launch; LYNX cannot verify "
        "the effect of individual flags.";
    return result;
}

Json RobloxService::applyPreset(const std::string& presetId) {
    const PresetDef* preset = catalog_.preset(presetId);
    if (preset == nullptr) throw std::runtime_error("Unknown preset \"" + presetId + "\"");
    if (preset->id == "custom") {
        throw std::runtime_error("The Custom preset has no fixed values");
    }
    return apply(preset->values, "preset", preset->name, "");
}

Json RobloxService::listBackups() const {
    Json backups = Json::array();

    std::error_code code;
    std::filesystem::directory_iterator iterator(backupDir_, code);
    if (code) return backups;

    for (const auto& entry : iterator) {
        std::error_code entryCode;
        if (!entry.is_regular_file(entryCode) || entryCode) continue;
        if (entry.path().extension() != L".json") continue;

        const auto id = wideToUtf8(entry.path().stem().wstring());
        std::string raw;
        std::string error;
        int keys = 0;
        if (readFileUtf8(entry.path(), raw, error, 4 * 1024 * 1024)) {
            try {
                const auto parsed = Json::parse(stripBom(raw));
                if (parsed.is_object()) keys = static_cast<int>(parsed.size());
            } catch (...) {
                // An unreadable backup is still listed; its key count is unknown.
            }
        }

        std::error_code sizeCode;
        const auto bytes = std::filesystem::file_size(entry.path(), sizeCode);

        Json item;
        item["id"] = id;
        item["createdAt"] = fileModifiedIso(entry.path());
        item["bytes"] = sizeCode ? 0 : bytes;
        item["keys"] = keys;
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

Json RobloxService::restoreBackup(const std::string& id) {
    static const std::regex safeId("^[A-Za-z0-9-]+$");
    if (!std::regex_match(id, safeId)) throw std::runtime_error("Invalid backup id");

    const auto file = backupDir_ / (id + ".json");
    if (!pathExists(file)) throw std::runtime_error("Backup not found");

    std::string raw;
    std::string error;
    if (!readFileUtf8(file, raw, error, 4 * 1024 * 1024)) {
        throw std::runtime_error("Could not read the backup: " + error);
    }

    Json parsed;
    try {
        parsed = Json::parse(stripBom(raw));
    } catch (const std::exception& exception) {
        throw std::runtime_error(std::string("Backup is not valid JSON: ") + exception.what());
    }
    if (!parsed.is_object()) throw std::runtime_error("Backup is not a JSON object");

    const auto install = currentInstall();
    if (!install.has_value()) {
        throw std::runtime_error(
            "No Roblox player installation found under %LOCALAPPDATA%\\Roblox\\Versions.");
    }

    const auto target = settingsPathFor(*install);
    const auto before = createBackup(target);

    if (!writeFileUtf8Atomic(target, parsed.dump(2), error)) {
        throw std::runtime_error("Could not restore the configuration: " + error);
    }

    Json result;
    result["id"] = id;
    result["keys"] = parsed.size();
    result["path"] = wideToUtf8(target.wstring());
    result["backupBeforeRestore"] = before["id"];
    return result;
}

Json RobloxService::exportPayload() const {
    Json values = Json::object();
    const auto install = currentInstall();
    if (install.has_value()) {
        const auto read = readSettings(settingsPathFor(*install));
        if (!read.ok) throw std::runtime_error(read.error);
        values = read.values;
    }

    Json payload;
    payload["format"] = "lynx.fflags/1";
    payload["exportedAt"] = nowIso8601();
    payload["values"] = std::move(values);
    return payload;
}

Json RobloxService::importPayload(const Json& payload) {
    if (!payload.is_object() || payload.value("format", "") != "lynx.fflags/1") {
        throw std::runtime_error(
            "Not a LYNX flag configuration (expected format lynx.fflags/1)");
    }
    const auto values = payload.find("values");
    if (values == payload.end() || !values->is_object()) {
        throw std::runtime_error("Configuration has no values object");
    }
    return apply(*values, "import", "", "imported file");
}

}  // namespace lynx
