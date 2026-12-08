#include "util.hpp"

#ifndef NOMINMAX
#define NOMINMAX
#endif
#ifndef WIN32_LEAN_AND_MEAN
#define WIN32_LEAN_AND_MEAN
#endif

#include <windows.h>
#include <tlhelp32.h>

#include <algorithm>
#include <array>
#include <chrono>
#include <cstdio>
#include <random>
#include <system_error>

namespace lynx {
namespace {

std::string formatSystemTime(const SYSTEMTIME& value, bool milliseconds) {
    std::array<char, 40> buffer{};
    if (milliseconds) {
        std::snprintf(
            buffer.data(),
            buffer.size(),
            "%04u-%02u-%02uT%02u:%02u:%02u.%03uZ",
            static_cast<unsigned>(value.wYear),
            static_cast<unsigned>(value.wMonth),
            static_cast<unsigned>(value.wDay),
            static_cast<unsigned>(value.wHour),
            static_cast<unsigned>(value.wMinute),
            static_cast<unsigned>(value.wSecond),
            static_cast<unsigned>(value.wMilliseconds));
    } else {
        std::snprintf(
            buffer.data(),
            buffer.size(),
            "%04u-%02u-%02uT%02u:%02u:%02uZ",
            static_cast<unsigned>(value.wYear),
            static_cast<unsigned>(value.wMonth),
            static_cast<unsigned>(value.wDay),
            static_cast<unsigned>(value.wHour),
            static_cast<unsigned>(value.wMinute),
            static_cast<unsigned>(value.wSecond));
    }
    return std::string(buffer.data());
}

}  // namespace

std::string wideToUtf8(const std::wstring& value) {
    if (value.empty()) return {};
    const int needed = WideCharToMultiByte(
        CP_UTF8, WC_ERR_INVALID_CHARS, value.data(), static_cast<int>(value.size()), nullptr, 0,
        nullptr, nullptr);
    if (needed <= 0) return {};
    std::string out(static_cast<std::size_t>(needed), '\0');
    WideCharToMultiByte(
        CP_UTF8, WC_ERR_INVALID_CHARS, value.data(), static_cast<int>(value.size()), out.data(),
        needed, nullptr, nullptr);
    return out;
}

std::wstring utf8ToWide(const std::string& value) {
    if (value.empty()) return {};
    const int needed = MultiByteToWideChar(
        CP_UTF8, MB_ERR_INVALID_CHARS, value.data(), static_cast<int>(value.size()), nullptr, 0);
    if (needed <= 0) return {};
    std::wstring out(static_cast<std::size_t>(needed), L'\0');
    MultiByteToWideChar(
        CP_UTF8, MB_ERR_INVALID_CHARS, value.data(), static_cast<int>(value.size()), out.data(),
        needed);
    return out;
}

std::string nowIso8601() {
    SYSTEMTIME value{};
    GetSystemTime(&value);
    return formatSystemTime(value, true);
}

std::string fileModifiedIso(const std::filesystem::path& path) {
    WIN32_FILE_ATTRIBUTE_DATA data{};
    if (!GetFileAttributesExW(path.c_str(), GetFileExInfoStandard, &data)) return {};
    SYSTEMTIME value{};
    if (!FileTimeToSystemTime(&data.ftLastWriteTime, &value)) return {};
    return formatSystemTime(value, false);
}

bool pathExists(const std::filesystem::path& path) {
    const DWORD attributes = GetFileAttributesW(path.c_str());
    return attributes != INVALID_FILE_ATTRIBUTES;
}

std::string trimLine(std::string value) {
    while (!value.empty() && (value.back() == '\r' || value.back() == '\n' || value.back() == ' ' ||
                              value.back() == '\t')) {
        value.pop_back();
    }
    std::size_t start = 0;
    while (start < value.size() && (value[start] == ' ' || value[start] == '\t')) ++start;
    if (start > 0) value.erase(0, start);
    return value;
}

std::string win32ErrorText(unsigned long code) {
    wchar_t* buffer = nullptr;
    const DWORD length = FormatMessageW(
        FORMAT_MESSAGE_ALLOCATE_BUFFER | FORMAT_MESSAGE_FROM_SYSTEM |
            FORMAT_MESSAGE_IGNORE_INSERTS,
        nullptr,
        code,
        MAKELANGID(LANG_NEUTRAL, SUBLANG_DEFAULT),
        reinterpret_cast<wchar_t*>(&buffer),
        0,
        nullptr);
    if (length == 0 || buffer == nullptr) {
        return "Windows error " + std::to_string(code);
    }
    std::wstring message(buffer, length);
    LocalFree(buffer);
    while (!message.empty() && (message.back() == L'\r' || message.back() == L'\n' ||
                                message.back() == L' ')) {
        message.pop_back();
    }
    return wideToUtf8(message);
}

bool readFileUtf8(
    const std::filesystem::path& path,
    std::string& out,
    std::string& error,
    std::size_t maxBytes) {
    out.clear();
    error.clear();

    HANDLE handle = CreateFileW(
        path.c_str(),
        GENERIC_READ,
        FILE_SHARE_READ | FILE_SHARE_WRITE | FILE_SHARE_DELETE,
        nullptr,
        OPEN_EXISTING,
        FILE_ATTRIBUTE_NORMAL,
        nullptr);
    if (handle == INVALID_HANDLE_VALUE) {
        error = win32ErrorText(GetLastError());
        return false;
    }

    LARGE_INTEGER size{};
    if (!GetFileSizeEx(handle, &size)) {
        error = win32ErrorText(GetLastError());
        CloseHandle(handle);
        return false;
    }
    if (size.QuadPart < 0 || static_cast<std::uint64_t>(size.QuadPart) > maxBytes) {
        error = "File is larger than the allowed limit.";
        CloseHandle(handle);
        return false;
    }

    out.resize(static_cast<std::size_t>(size.QuadPart));
    std::size_t offset = 0;
    while (offset < out.size()) {
        const DWORD chunk = static_cast<DWORD>(
            std::min<std::size_t>(out.size() - offset, static_cast<std::size_t>(1 << 20)));
        DWORD read = 0;
        if (!ReadFile(handle, out.data() + offset, chunk, &read, nullptr)) {
            error = win32ErrorText(GetLastError());
            CloseHandle(handle);
            out.clear();
            return false;
        }
        if (read == 0) break;
        offset += read;
    }
    out.resize(offset);
    CloseHandle(handle);
    return true;
}

bool writeFileUtf8Atomic(
    const std::filesystem::path& path,
    const std::string& data,
    std::string& error) {
    error.clear();

    std::error_code code;
    const auto parent = path.parent_path();
    if (!parent.empty()) {
        std::filesystem::create_directories(parent, code);
        if (code) {
            error = "Could not create directory: " + code.message();
            return false;
        }
    }

    const auto temporary =
        path.wstring() + L".tmp-" + std::to_wstring(static_cast<unsigned long>(GetCurrentProcessId()));

    HANDLE handle = CreateFileW(
        temporary.c_str(),
        GENERIC_WRITE,
        0,
        nullptr,
        CREATE_ALWAYS,
        FILE_ATTRIBUTE_NORMAL,
        nullptr);
    if (handle == INVALID_HANDLE_VALUE) {
        error = win32ErrorText(GetLastError());
        return false;
    }

    std::size_t offset = 0;
    while (offset < data.size()) {
        const DWORD chunk = static_cast<DWORD>(
            std::min<std::size_t>(data.size() - offset, static_cast<std::size_t>(1 << 20)));
        DWORD written = 0;
        if (!WriteFile(handle, data.data() + offset, chunk, &written, nullptr)) {
            error = win32ErrorText(GetLastError());
            CloseHandle(handle);
            DeleteFileW(temporary.c_str());
            return false;
        }
        offset += written;
    }

    if (!FlushFileBuffers(handle)) {
        error = win32ErrorText(GetLastError());
        CloseHandle(handle);
        DeleteFileW(temporary.c_str());
        return false;
    }
    CloseHandle(handle);

    if (!MoveFileExW(
            temporary.c_str(),
            path.c_str(),
            MOVEFILE_REPLACE_EXISTING | MOVEFILE_WRITE_THROUGH)) {
        error = win32ErrorText(GetLastError());
        DeleteFileW(temporary.c_str());
        return false;
    }
    return true;
}

bool copyFileNative(
    const std::filesystem::path& from,
    const std::filesystem::path& to,
    std::string& error) {
    error.clear();
    if (!CopyFileW(from.c_str(), to.c_str(), FALSE)) {
        error = win32ErrorText(GetLastError());
        return false;
    }
    return true;
}

std::filesystem::path localAppDataPath() {
    std::array<wchar_t, 32768> buffer{};
    const DWORD length =
        GetEnvironmentVariableW(L"LOCALAPPDATA", buffer.data(), static_cast<DWORD>(buffer.size()));
    if (length > 0 && length < buffer.size()) return std::filesystem::path(buffer.data());

    const DWORD homeLength =
        GetEnvironmentVariableW(L"USERPROFILE", buffer.data(), static_cast<DWORD>(buffer.size()));
    if (homeLength > 0 && homeLength < buffer.size()) {
        return std::filesystem::path(buffer.data()) / "AppData" / "Local";
    }
    return {};
}

bool isProcessRunning(const std::wstring& exeName) {
    const HANDLE snapshot = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0);
    if (snapshot == INVALID_HANDLE_VALUE) return false;

    PROCESSENTRY32W entry{};
    entry.dwSize = sizeof(entry);
    bool found = false;
    if (Process32FirstW(snapshot, &entry)) {
        do {
            if (_wcsicmp(entry.szExeFile, exeName.c_str()) == 0) {
                found = true;
                break;
            }
        } while (Process32NextW(snapshot, &entry));
    }
    CloseHandle(snapshot);
    return found;
}

std::string randomIdSuffix(std::size_t length) {
    static constexpr char alphabet[] = "abcdefghijklmnopqrstuvwxyz0123456789";
    std::random_device device;
    std::mt19937 generator(
        device() ^ static_cast<unsigned>(GetTickCount64()) ^
        static_cast<unsigned>(GetCurrentProcessId()));
    std::uniform_int_distribution<std::size_t> distribution(0, sizeof(alphabet) - 2);

    std::string out;
    out.reserve(length);
    for (std::size_t index = 0; index < length; ++index) {
        out.push_back(alphabet[distribution(generator)]);
    }
    return out;
}

std::string backupId() {
    SYSTEMTIME value{};
    GetSystemTime(&value);
    std::array<char, 48> buffer{};
    std::snprintf(
        buffer.data(),
        buffer.size(),
        "%04u-%02u-%02uT%02u-%02u-%02u-%03uZ",
        static_cast<unsigned>(value.wYear),
        static_cast<unsigned>(value.wMonth),
        static_cast<unsigned>(value.wDay),
        static_cast<unsigned>(value.wHour),
        static_cast<unsigned>(value.wMinute),
        static_cast<unsigned>(value.wSecond),
        static_cast<unsigned>(value.wMilliseconds));
    return std::string(buffer.data()) + "-" + randomIdSuffix(5);
}

std::string hex32(std::uint32_t value) {
    std::array<char, 16> buffer{};
    std::snprintf(buffer.data(), buffer.size(), "0x%08X", value);
    return std::string(buffer.data());
}

}  // namespace lynx
