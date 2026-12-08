#pragma once

#include <cstddef>
#include <cstdint>
#include <filesystem>
#include <string>

namespace lynx {

std::string wideToUtf8(const std::wstring& value);
std::wstring utf8ToWide(const std::string& value);

std::string nowIso8601();
std::string fileModifiedIso(const std::filesystem::path& path);
bool pathExists(const std::filesystem::path& path);

std::string trimLine(std::string value);
std::string win32ErrorText(unsigned long code);

bool readFileUtf8(
    const std::filesystem::path& path,
    std::string& out,
    std::string& error,
    std::size_t maxBytes = 4 * 1024 * 1024);

bool writeFileUtf8Atomic(
    const std::filesystem::path& path,
    const std::string& data,
    std::string& error);

bool copyFileNative(
    const std::filesystem::path& from,
    const std::filesystem::path& to,
    std::string& error);

std::filesystem::path localAppDataPath();
bool isProcessRunning(const std::wstring& exeName);

std::string randomIdSuffix(std::size_t length);
std::string backupId();
std::string hex32(std::uint32_t value);

}  // namespace lynx
