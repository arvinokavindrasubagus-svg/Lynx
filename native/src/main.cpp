#include "catalog.hpp"
#include "nvidia.hpp"
#include "roblox.hpp"
#include "util.hpp"

#ifndef NOMINMAX
#define NOMINMAX
#endif
#ifndef WIN32_LEAN_AND_MEAN
#define WIN32_LEAN_AND_MEAN
#endif

#include <windows.h>

#include <fcntl.h>
#include <io.h>

#include <cstdio>
#include <exception>
#include <filesystem>
#include <iostream>
#include <optional>
#include <stdexcept>
#include <string>

#ifndef LYNX_CORE_VERSION
#define LYNX_CORE_VERSION "0.0.1"
#endif

namespace {

using lynx::Json;

struct Options {
    std::filesystem::path dataDir;
    std::filesystem::path catalogPath;
    bool catalogExplicit = false;
    bool help = false;
};

std::filesystem::path executablePath() {
    std::wstring buffer(32768, L'\0');
    const DWORD length =
        GetModuleFileNameW(nullptr, buffer.data(), static_cast<DWORD>(buffer.size()));
    if (length == 0) return {};
    buffer.resize(length);
    return std::filesystem::path(buffer);
}

Options parseOptions(int argc, wchar_t** argv) {
    Options options;
    for (int index = 1; index < argc; ++index) {
        const std::wstring argument = argv[index];
        if (argument == L"--help" || argument == L"-h") {
            options.help = true;
        } else if (argument == L"--data-dir" && index + 1 < argc) {
            options.dataDir = std::filesystem::path(argv[++index]);
        } else if (argument == L"--catalog" && index + 1 < argc) {
            options.catalogPath = std::filesystem::path(argv[++index]);
            options.catalogExplicit = true;
        }
    }

    if (!options.catalogExplicit) {
        const auto exeDir = executablePath().parent_path();
        const std::filesystem::path candidates[] = {
            exeDir / "fflags.json",
            exeDir / ".." / "fflags.json",
            exeDir / ".." / ".." / "src" / "shared" / "fflags.json",
        };
        for (const auto& candidate : candidates) {
            if (lynx::pathExists(candidate)) {
                options.catalogPath = candidate;
                break;
            }
        }
    }
    return options;
}

void printUsage() {
    std::fputs(
        "lynx-core " LYNX_CORE_VERSION
        "\nUsage: lynx-core --data-dir <path> [--catalog <fflags.json>]\n"
        "Speaks line-delimited JSON-RPC on stdin/stdout.\n",
        stderr);
}

void writeResponse(const Json& response) {
    const std::string line = response.dump();
    std::fwrite(line.data(), 1, line.size(), stdout);
    std::fputc('\n', stdout);
    std::fflush(stdout);
}

class Engine {
public:
    Engine(
        Options options,
        lynx::Catalog catalog,
        std::string catalogError,
        std::string catalogPath)
        : options_(std::move(options)),
          catalogError_(std::move(catalogError)),
          catalogPath_(std::move(catalogPath)),
          catalog_(std::move(catalog)),
          roblox_(options_.dataDir, catalog_),
          nvidia_(options_.dataDir),
          startedAt_(lynx::nowIso8601()) {}

    bool catalogReady() const { return catalog_.loaded(); }

    Json handle(const std::string& method, const Json& params) {
        if (method == "core.ping") return ping();
        if (method == "core.shutdown") {
            running_ = false;
            return Json{{"stopping", true}};
        }
        if (method == "fflags.catalog") {
            requireCatalog();
            return catalog_.document();
        }

        if (method.rfind("roblox.", 0) == 0) requireCatalog();

        if (method == "roblox.status") return roblox_.status();
        if (method == "roblox.apply") {
            const auto values = params.find("values");
            if (values == params.end()) throw std::runtime_error("Missing values object");
            return roblox_.apply(
                *values,
                params.value("source", "manual"),
                params.value("preset", ""),
                params.value("reason", "manual edit"));
        }
        if (method == "roblox.preset") {
            return roblox_.applyPreset(params.value("preset", ""));
        }
        if (method == "roblox.setFlag") {
            const auto key = params.find("key");
            const auto value = params.find("value");
            if (key == params.end() || !key->is_string() || value == params.end()) {
                throw std::runtime_error("setFlag requires a key and a value");
            }
            Json values = Json::object();
            values[key->get<std::string>()] = *value;
            return roblox_.apply(values, "manual", "", "custom flag");
        }
        if (method == "roblox.backups.list" || method == "roblox.backups") {
            return roblox_.listBackups();
        }
        if (method == "roblox.backups.restore") {
            return roblox_.restoreBackup(params.value("id", ""));
        }
        if (method == "roblox.export") return roblox_.exportPayload();
        if (method == "roblox.import") {
            const auto payload = params.find("payload");
            if (payload == params.end()) throw std::runtime_error("Missing payload object");
            return roblox_.importPayload(*payload);
        }

        if (method == "nvidia.status") return nvidia_.status();
        if (method == "nvidia.profile.get") return nvidia_.profileGet();
        if (method == "nvidia.profile.apply") {
            const auto entries = params.find("entries");
            if (entries == params.end()) throw std::runtime_error("Missing entries object");
            return nvidia_.applyProfile(*entries, params.value("confirm", false));
        }
        if (method == "nvidia.profile.reset") {
            return nvidia_.resetProfile(params.value("confirm", false));
        }
        if (method == "nvidia.backups.list" || method == "nvidia.backups") {
            return nvidia_.listBackups();
        }
        if (method == "nvidia.backups.restore") {
            return nvidia_.restoreBackup(
                params.value("id", ""), params.value("confirm", false));
        }

        throw std::runtime_error("Unknown method \"" + method + "\"");
    }

    bool running() const { return running_; }

private:
    Json ping() const {
        Json result;
        result["name"] = "lynx-core";
        result["version"] = LYNX_CORE_VERSION;
        result["protocol"] = 1;
        result["native"] = true;
        result["pid"] = static_cast<unsigned long>(GetCurrentProcessId());
        result["startedAt"] = startedAt_;
        result["dataDir"] = lynx::wideToUtf8(options_.dataDir.wstring());
        result["catalogPath"] = catalogPath_;
        result["catalogReady"] = catalog_.loaded();
        if (!catalog_.loaded()) result["catalogError"] = catalogError_;
        result["nvapi"] = "loaded on demand";
        return result;
    }

    void requireCatalog() const {
        if (!catalog_.loaded()) {
            throw std::runtime_error("Flag catalog is unavailable: " + catalogError_);
        }
    }

    Options options_;
    std::string catalogError_;
    std::string catalogPath_;
    lynx::Catalog catalog_;
    lynx::RobloxService roblox_;
    lynx::NvidiaService nvidia_;
    std::string startedAt_;
    bool running_ = true;
};

}  // namespace

int wmain(int argc, wchar_t** argv) {
    _setmode(_fileno(stdin), _O_BINARY);
    _setmode(_fileno(stdout), _O_BINARY);

    Options options = parseOptions(argc, argv);
    if (options.help) {
        printUsage();
        return 0;
    }
    if (options.dataDir.empty()) {
        printUsage();
        return 2;
    }

    lynx::Catalog catalog;
    std::string catalogError;
    if (options.catalogPath.empty()) {
        catalogError = "No flag catalog was found.";
    } else {
        catalog.load(options.catalogPath, catalogError);
    }

    const std::string catalogPath = lynx::wideToUtf8(options.catalogPath.wstring());
    std::fprintf(
        stderr,
        "lynx-core %s | data=%s | catalog=%s\n",
        LYNX_CORE_VERSION,
        lynx::wideToUtf8(options.dataDir.wstring()).c_str(),
        catalogPath.empty() ? "(none)" : catalogPath.c_str());

    Engine engine(options, std::move(catalog), catalogError, catalogPath);

    std::string line;
    while (engine.running() && std::getline(std::cin, line)) {
        line = lynx::trimLine(std::move(line));
        if (line.empty()) continue;

        Json id = nullptr;
        Json response;

        try {
            Json request = Json::parse(line);
            if (!request.is_object()) throw std::runtime_error("Request must be a JSON object");
            if (request.contains("id")) id = request["id"];

            const auto method = request.find("method");
            if (method == request.end() || !method->is_string()) {
                throw std::runtime_error("Request is missing a method");
            }

            Json params = Json::object();
            const auto foundParams = request.find("params");
            if (foundParams != request.end() && foundParams->is_object()) params = *foundParams;

            response["id"] = id;
            response["ok"] = true;
            response["result"] = engine.handle(method->get<std::string>(), params);
        } catch (const std::exception& exception) {
            response = Json::object();
            response["id"] = id;
            response["ok"] = false;
            response["error"] = exception.what();
        } catch (...) {
            response = Json::object();
            response["id"] = id;
            response["ok"] = false;
            response["error"] = "Unknown native core failure";
        }

        writeResponse(response);
    }

    return 0;
}
