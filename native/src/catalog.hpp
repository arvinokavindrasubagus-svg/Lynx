#pragma once

#include <cstdint>
#include <filesystem>
#include <map>
#include <string>
#include <vector>

#include <nlohmann/json.hpp>

namespace lynx {

using Json = nlohmann::ordered_json;

struct FlagDef {
    std::string key;
    std::string name;
    std::string category;
    std::string type;
    std::string unit;
    std::string description;
    std::string status;
    bool hasMin = false;
    bool hasMax = false;
    double min = 0.0;
    double max = 0.0;
    std::vector<std::string> conflicts;
};

struct PresetDef {
    std::string id;
    std::string name;
    std::string description;
    Json values = Json::object();
};

class Catalog {
public:
    bool load(const std::filesystem::path& file, std::string& error);

    const FlagDef* find(const std::string& key) const;
    const PresetDef* preset(const std::string& id) const;

    const Json& document() const { return document_; }
    const std::vector<FlagDef>& flags() const { return flags_; }
    const std::vector<PresetDef>& presets() const { return presets_; }
    bool loaded() const { return loaded_; }

private:
    Json document_ = Json::object();
    std::vector<FlagDef> flags_;
    std::vector<PresetDef> presets_;
    std::map<std::string, std::size_t> flagIndex_;
    bool loaded_ = false;
};

// Validates one flag value against the shared catalog. Unknown keys are
// accepted only when they match Roblox's flag-name shape and hold a scalar
// value. Throws std::runtime_error with a user-facing message on failure.
Json validateFlagValue(const FlagDef* known, const std::string& key, const Json& value);

}  // namespace lynx
