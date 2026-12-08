#pragma once

#include "catalog.hpp"
#include "util.hpp"

#include <filesystem>
#include <optional>
#include <string>
#include <vector>

namespace lynx {

struct RobloxInstall {
    std::filesystem::path dir;
    std::string version;
    bool studio = false;
    std::string modified;
};

struct RobloxSettingsRead {
    bool ok = false;
    bool missing = false;
    Json values = Json::object();
    std::string modified;
    std::string error;
    std::uint64_t bytes = 0;
};

class RobloxService {
public:
    RobloxService(std::filesystem::path dataDir, const Catalog& catalog);

    Json status() const;
    Json apply(
        const Json& values,
        const std::string& source,
        const std::string& presetName,
        const std::string& reason);
    Json applyPreset(const std::string& presetId);
    Json listBackups() const;
    Json restoreBackup(const std::string& id);
    Json exportPayload() const;
    Json importPayload(const Json& payload);

private:
    std::vector<RobloxInstall> findInstalls() const;
    std::optional<RobloxInstall> currentInstall() const;
    std::filesystem::path settingsPathFor(const RobloxInstall& install) const;
    RobloxSettingsRead readSettings(const std::filesystem::path& file) const;
    Json createBackup(const std::filesystem::path& target) const;

    std::filesystem::path dataDir_;
    std::filesystem::path backupDir_;
    const Catalog& catalog_;
};

}  // namespace lynx
