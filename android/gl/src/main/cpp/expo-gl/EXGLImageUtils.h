#pragma once

#include "pch.h"

namespace expo {
namespace gl_cpp {

GLuint bytesPerPixel(GLenum type, GLenum format);

void flipPixels(GLubyte *pixels, size_t bytesPerRow, size_t rows);

// A texture's pixels: a typed array or an ArrayBuffer, or { width, height,
// data } of one, whose size is told
std::vector<uint8_t> pixelsOf(
  facebook::jsi::Runtime &runtime,
  const facebook::jsi::Object &source,
  GLsizei *width,
  GLsizei *height);

// [GL thread] Whether GL reads no more than there is, as it unpacks it now
bool uploadFits(size_t size, GLsizei width, GLsizei height, GLsizei depth, GLenum type, GLenum format);

// Whether there are as many tight rows as to turn over
bool flippable(size_t size, GLsizei width, GLsizei height, GLsizei depth, GLuint pixel);
} // namespace gl_cpp
} // namespace expo
