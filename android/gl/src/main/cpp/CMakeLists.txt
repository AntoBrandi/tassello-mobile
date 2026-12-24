cmake_minimum_required(VERSION 3.22.1)
project(tassello-gl)

set(CMAKE_CXX_STANDARD 20)
find_package(ReactAndroid REQUIRED CONFIG)

file(GLOB EXPO_GL CONFIGURE_DEPENDS expo-gl/*.cpp)
add_library(tassello-gl SHARED jni.cpp ${EXPO_GL})
target_include_directories(tassello-gl PRIVATE expo-gl)
target_precompile_headers(tassello-gl PRIVATE expo-gl/pch.h)
target_compile_options(tassello-gl PRIVATE -O2 -fexceptions -frtti -Wall)
# Android 15's 16 KB pages
target_link_options(tassello-gl PRIVATE -Wl,-z,max-page-size=16384)
target_link_libraries(tassello-gl ReactAndroid::jsi GLESv3 EGL android log)
