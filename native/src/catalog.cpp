#include "catalog.hpp"

#include "util.hpp"

#include <cmath>
#include <limits>
#include <regex>
#include <stdexcept>

namespace lynx {
namespace {

std::string stringField(const Json& object, const char* name, const std::string& fallback = {}) {
    const auto found = object.find(name);
    if (found == object.end() || !found->is_string()) return fallback;
    return found->get<std::string>();
}

bool numberField(const Json& object, const char* name, double& out) {
    const auto found = object.find(name);
    if (found == object.end() || !found->is_number()) return false;
    out = found->get<double>();
    return true;
}

}  // namespace

bool Catalog::load(const std::filesystem::path& file, std::string& error) {
    error.clear();
    loaded_ = false;
    flags_.clear();
    presets_.clear();
    flagIndex_.clear();

    std::string raw;
    if (!readFileUtf8(file, raw, error, 8 * 1024 * 1024)) {
        error = "Could not read flag catalog: " + error;
        return false;
    }
    if (raw.rfind("\xEF\xBB\xBF", 0) == 0) raw.erase(0, 3);

    try {
        document_ = Json::parse(raw);
    } catch (const std::exception& exception) {
        error = std::string("Flag catalog is not valid JSON: ") + exception.what();
        return false;
    }

    if (!document_.is_object() || !document_.contains("flags") ||
        !document_["flags"].is_array() || !document_.contains("presets") ||
        !document_["presets"].is_array()) {
        error = "Flag catalog must contain flags and presets arrays.";
        return false;
    }

    for (const auto& rawFlag : document_["flags"]) {
        if (!rawFlag.is_object()) continue;
        FlagDef flag;
        flag.key = stringField(rawFlag, "key");
        flag.name = stringField(rawFlag, "name");
        flag.category = stringField(rawFlag, "category");
        flag.type = stringField(rawFlag, "type");
        flag.unit = stringField(rawFlag, "unit");
        flag.description = stringField(rawFlag, "description");
        flag.status = stringField(rawFlag, "status");
        if (flag.key.empty() || flag.type.empty()) continue;

        flag.hasMin = numberField(rawFlag, "min", flag.min);
        flag.hasMax = numberField(rawFlag, "max", flag.max);
        const auto conflicts = rawFlag.find("conflicts");
        if (conflicts != rawFlag.end() && conflicts->is_array()) {
            for (const auto& conflict : *conflicts) {
                if (conflict.is_string()) flag.conflicts.push_back(conflict.get<std::string>());
            }
        }

        flagIndex_[flag.key] = flags_.size();
        flags_.push_back(std::move(flag));
    }

    for (const auto& rawPreset : document_["presets"]) {
        if (!rawPreset.is_object()) continue;
        PresetDef preset;
        preset.id = stringField(rawPreset, "id");
        preset.name = stringField(rawPreset, "name");
        preset.description = stringField(rawPreset, "description");
        if (preset.id.empty()) continue;
        const auto values = rawPreset.find("values");
        if (values != rawPreset.end() && values->is_object()) preset.values = *values;
        presets_.push_back(std::move(preset));
    }

    if (flags_.empty()) {
        error = "Flag catalog contains no usable flags.";
        return false;
    }
    loaded_ = true;
    return true;
}

const FlagDef* Catalog::find(const std::string& key) const {
    const auto found = flagIndex_.find(key);
    if (found == flagIndex_.end()) return nullptr;
    return &flags_[found->second];
}

const PresetDef* Catalog::preset(const std::string& id) const {
    for (const auto& preset : presets_) {
        if (preset.id == id) return &preset;
    }
    return nullptr;
}

Json validateFlagValue(const FlagDef* known, const std::string& key, const Json& value) {
    if (known != nullptr) {
        if (known->type == "bool") {
            if (!value.is_boolean()) throw std::runtime_error(key + " expects a boolean");
            return value;
        }
        if (known->type == "int") {
            if (!value.is_number_integer()) throw std::runtime_error(key + " expects an integer");
            const auto numeric = value.get<std::int64_t>();
            const auto min = known->hasMin ? static_cast<std::int64_t>(known->min)
                                           : std::numeric_limits<std::int32_t>::min();
            const auto max = known->hasMax ? static_cast<std::int64_t>(known->max)
                                           : std::numeric_limits<std::int32_t>::max();
            if (numeric < min || numeric > max) {
                throw std::runtime_error(
                    key + " must be between " + std::to_string(min) + " and " +
                    std::to_string(max));
            }
            return value;
        }
        if (known->type == "float") {
            if (!value.is_number() || !std::isfinite(value.get<double>())) {
                throw std::runtime_error(key + " expects a number");
            }
            return value;
        }
        if (known->type == "string") {
            if (!value.is_string() || value.get<std::string>().size() > 512) {
                throw std::runtime_error(key + " expects a string of at most 512 characters");
            }
            return value;
        }
        throw std::runtime_error("Unsupported flag type for " + key);
    }

    static const std::regex customKey("^[A-Za-z][A-Za-z0-9_]{2,80}$");
    if (!std::regex_match(key, customKey)) {
        throw std::runtime_error("\"" + key + "\" is not a valid flag name");
    }
    if (value.is_boolean() || value.is_number_integer()) return value;
    if (value.is_number_float()) {
        if (!std::isfinite(value.get<double>())) {
            throw std::runtime_error("Unsupported value for custom flag " + key);
        }
        return value;
    }
    if (value.is_string()) {
        if (value.get<std::string>().size() > 512) {
            throw std::runtime_error("Unsupported value for custom flag " + key);
        }
        return value;
    }
    throw std::runtime_error("Unsupported value for custom flag " + key);
}

}  // namespace lynx
