#pragma once

#include "pch.h"

#include "EXGLNativeContext.h"
#include "EXWebGLRenderer.h"

namespace expo {
namespace gl_cpp {

// Room for what GL answers of one parameter: of some it is several, and of a
// wrong one nothing. The first is given.
template<typename T>
struct Answer {
  T values[64] = {};
  T first() const { return values[0]; }
};

// As many as GL reads of an attribute, or of a colour
constexpr size_t FOUR = 4;
template<typename T>
inline std::vector<T> atLeastFour(std::vector<T> &&data) {
  data.resize(std::max(data.size(), FOUR));
  return std::move(data);
}

template<typename Func>
inline jsi::Value exglGetActiveInfo(
  EXGLContext *ctx,
  jsi::Runtime &runtime,
  EXGLObjectId fProgram,
  GLuint index,
  GLenum lengthParam,
  Func glFunc) {
  if (fProgram == 0) {
    return nullptr;
  }

  GLsizei length = 0;
  GLint size = 0;
  GLenum type = 0;
  std::string name;
  GLint maxNameLength = 0;

  ctx->addBlockingToNextBatch([&] {
    GLuint program = ctx->lookupObject(fProgram);
    glGetProgramiv(program, lengthParam, &maxNameLength);
    name.resize(maxNameLength);

    glFunc(program, index, maxNameLength, &length, &size, &type, &name[0]);
    name.resize(length);
  });

  if (name.size() == 0) { // name.length() may be larger
    return nullptr;
  }

  jsi::Object jsResult =
    createWebGLObject(runtime, EXWebGLClass::WebGLActiveInfo, {}).asObject(runtime);
  jsResult.setProperty(runtime, "name", jsi::String::createFromUtf8(runtime, name));
  jsResult.setProperty(runtime, "size", size);
  jsResult.setProperty(runtime, "type", static_cast<double>(type));
  return jsResult;
}

template<typename Func, typename... T>
inline jsi::Value exglCall(EXGLContext *ctx, Func func, T &&... args) {
  ctx->addToNextBatch([=, args = std::make_tuple(std::forward<T>(args)...)] {
    return std::apply(func, std::move(args));
  });
}

template<typename Func, typename T>
inline jsi::Value
exglUniformv(EXGLContext *ctx, Func func, GLuint uniform, size_t dim, std::vector<T> &&data) {
  ctx->addToNextBatch([=, data{std::move(data)}] {
    func(uniform, static_cast<int>(data.size() / dim), data.data());
  });
  return nullptr;
}

template<typename Func, typename T>
inline jsi::Value exglUniformMatrixv(
  EXGLContext *ctx,
  Func func,
  GLuint uniform,
  GLboolean transpose,
  size_t dim,
  std::vector<T> &&data) {
  ctx->addToNextBatch([=, data{std::move(data)}] {
    func(uniform, static_cast<int>(data.size() / dim), transpose, data.data());
  });
  return nullptr;
}

template<typename Func, typename T>
inline jsi::Value
exglVertexAttribv(EXGLContext *ctx, Func func, GLuint index, std::vector<T> &&data) {
  ctx->addToNextBatch([=, data{atLeastFour(std::move(data))}] { func(index, data.data()); });
  return nullptr;
}

inline jsi::Value
exglIsObject(EXGLContext *ctx, EXGLObjectId id, std::function<GLboolean(GLuint)> func) {
  GLboolean glResult = GL_FALSE;
  ctx->addBlockingToNextBatch([&] { glResult = func(ctx->lookupObject(id)); });
  return glResult == GL_TRUE;
}

inline jsi::Value exglGenObject(
  EXGLContext *ctx,
  jsi::Runtime &runtime,
  std::function<void(GLsizei, EXGLObjectId *)> func,
  EXWebGLClass webglClass) {
  auto id = ctx->addFutureToNextBatch(runtime, [=] {
    GLuint buffer;
    func(1, &buffer);
    return buffer;
  });
  return createWebGLObject(runtime, webglClass, {std::move(id)});
}

inline jsi::Value exglCreateObject(
  EXGLContext *ctx,
  jsi::Runtime &runtime,
  std::function<GLuint()> func,
  EXWebGLClass webglClass) {
  auto id = ctx->addFutureToNextBatch(runtime, [=] { return func(); });
  return createWebGLObject(runtime, webglClass, {std::move(id)});
}

inline jsi::Value
exglDeleteObject(EXGLContext *ctx, EXGLObjectId id, std::function<void(EXGLObjectId)> func) {
  ctx->addToNextBatch([=] { func(ctx->lookupObject(id)); });
  return nullptr;
}

inline jsi::Value exglDeleteObject(
  EXGLContext *ctx,
  EXGLObjectId id,
  std::function<void(GLsizei, const EXGLObjectId *)> func) {
  ctx->addToNextBatch([=] {
    GLuint buffer = ctx->lookupObject(id);
    func(1, &buffer);
  });
  return nullptr;
}

inline jsi::Value exglUnimplemented(std::string name) {
  throw std::runtime_error("EXGL: " + name + "() isn't implemented yet!");
}

} // namespace gl_cpp
} // namespace expo
