#pragma once

#include "catalog.hpp"

#include <filesystem>
#include <memory>
#include <string>

namespace lynx {

class NvidiaService {
public:
    explicit NvidiaService(std::filesystem::path dataDir);
    ~NvidiaService();

    NvidiaService(const NvidiaService&) = delete;
    NvidiaService& operator=(const NvidiaService&) = delete;

    Json status();
    Json profileGet();
    Json applyProfile(const Json& entries, bool confirm);
    Json resetProfile(bool confirm);
    Json listBackups() const;
    Json restoreBackup(const std::string& id, bool confirm);

private:
    struct Impl;
    std::unique_ptr<Impl> impl_;
};

}  // namespace lynx
