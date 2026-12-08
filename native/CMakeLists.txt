cmake_minimum_required(VERSION 3.20)

project(lynx-core VERSION 0.0.1 LANGUAGES CXX)

set(CMAKE_CXX_STANDARD 20)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
set(CMAKE_CXX_EXTENSIONS OFF)

add_executable(lynx-core
  src/main.cpp
  src/util.cpp
  src/catalog.cpp
  src/roblox.cpp
  src/nvidia.cpp
)

target_include_directories(lynx-core PRIVATE
  src
  vendor
  vendor/nvapi
)

target_compile_definitions(lynx-core PRIVATE
  NOMINMAX
  WIN32_LEAN_AND_MEAN
  UNICODE
  _UNICODE
  LYNX_CORE_VERSION="${PROJECT_VERSION}"
)

target_link_libraries(lynx-core PRIVATE user32 advapi32)

if (MINGW)
  target_link_options(lynx-core PRIVATE
    -municode
    -static
    -static-libgcc
    -static-libstdc++
  )
endif()

set_target_properties(lynx-core PROPERTIES
  RUNTIME_OUTPUT_DIRECTORY "${CMAKE_CURRENT_SOURCE_DIR}/bin"
  OUTPUT_NAME "lynx-core"
)
