#include "EXGLImageUtils.h"

#include "EXJsiUtils.h"

namespace jsi = facebook::jsi;

namespace expo {
namespace gl_cpp {

GLuint bytesPerPixel(GLenum type, GLenum format) {
  GLuint bytesPerComponent = 0;
  switch (type) {
    case GL_UNSIGNED_BYTE:
    case GL_BYTE:
      bytesPerComponent = 1;
      break;
    case GL_FLOAT:
    case GL_INT:
    case GL_UNSIGNED_INT:
      bytesPerComponent = 4;
      break;
    case GL_HALF_FLOAT:
    case GL_SHORT:
    case GL_UNSIGNED_SHORT:
      bytesPerComponent = 2;
      break;
    case GL_UNSIGNED_SHORT_5_6_5:
    case GL_UNSIGNED_SHORT_4_4_4_4:
    case GL_UNSIGNED_SHORT_5_5_5_1:
      return 2;
    case GL_UNSIGNED_INT_2_10_10_10_REV:
    case GL_UNSIGNED_INT_10F_11F_11F_REV:
    case GL_UNSIGNED_INT_5_9_9_9_REV:
    case GL_UNSIGNED_INT_24_8:
      return 4;
  }

  switch (format) {
    case GL_LUMINANCE:
    case GL_ALPHA:
    case GL_RED:
    case GL_RED_INTEGER:
    case GL_DEPTH_COMPONENT:
      return 1 * bytesPerComponent;
    case GL_LUMINANCE_ALPHA:
    case GL_RG:
    case GL_RG_INTEGER:
      return 2 * bytesPerComponent;
    case GL_RGB:
    case GL_RGB_INTEGER:
      return 3 * bytesPerComponent;
    case GL_RGBA:
    case GL_RGBA_INTEGER:
      return 4 * bytesPerComponent;
  }
  return 0;
}

void flipPixels(GLubyte *pixels, size_t bytesPerRow, size_t rows) {
  if (!pixels) {
    return;
  }

  GLuint middle = (GLuint) rows / 2;
  GLuint intsPerRow = (GLuint) bytesPerRow / sizeof(GLuint);
  GLuint remainingBytes = (GLuint) bytesPerRow - intsPerRow * sizeof(GLuint);

  for (GLuint rowTop = 0, rowBottom = (GLuint) rows - 1; rowTop < middle; ++rowTop, --rowBottom) {
    // Swap in packs of sizeof(GLuint) bytes
    GLuint *iTop = (GLuint *) (pixels + rowTop * bytesPerRow);
    GLuint *iBottom = (GLuint *) (pixels + rowBottom * bytesPerRow);
    GLuint iTmp;
    for (GLuint n = intsPerRow; n > 0; --n) {
      iTmp = *iTop;
      *iTop++ = *iBottom;
      *iBottom++ = iTmp;
    }

    // Swap remainder bytes
    GLubyte *bTop = (GLubyte *) iTop;
    GLubyte *bBottom = (GLubyte *) iBottom;
    GLubyte bTmp;
    switch (remainingBytes) {
      case 3:
        bTmp = *bTop;
        *bTop++ = *bBottom;
        *bBottom++ = bTmp;
      case 2:
        bTmp = *bTop;
        *bTop++ = *bBottom;
        *bBottom++ = bTmp;
      case 1:
        bTmp = *bTop;
        *bTop = *bBottom;
        *bBottom = bTmp;
    }
  }
}

std::vector<uint8_t> pixelsOf(jsi::Runtime &runtime, const jsi::Object &source, GLsizei *width, GLsizei *height) {
  if (source.isArrayBuffer(runtime) || isTypedArray(runtime, source)) {
    return rawTypedArray(runtime, source);
  }
  auto data = source.getProperty(runtime, "data");
  if (!data.isObject()) {
    throw std::runtime_error("EXGL: a texture is made of pixels: an array, or { width, height, data }");
  }
  *width = static_cast<GLsizei>(source.getProperty(runtime, "width").asNumber());
  *height = static_cast<GLsizei>(source.getProperty(runtime, "height").asNumber());
  return rawTypedArray(runtime, data.getObject(runtime));
}

bool uploadFits(size_t size, GLsizei width, GLsizei height, GLsizei depth, GLenum type, GLenum format) {
  GLint alignment = 4, rowLength = 0, imageHeight = 0, skipPixels = 0, skipRows = 0, skipImages = 0, buffer = 0;
  glGetIntegerv(GL_PIXEL_UNPACK_BUFFER_BINDING, &buffer);
  glGetIntegerv(GL_UNPACK_ALIGNMENT, &alignment);
  glGetIntegerv(GL_UNPACK_ROW_LENGTH, &rowLength);
  glGetIntegerv(GL_UNPACK_IMAGE_HEIGHT, &imageHeight);
  glGetIntegerv(GL_UNPACK_SKIP_PIXELS, &skipPixels);
  glGetIntegerv(GL_UNPACK_SKIP_ROWS, &skipRows);
  glGetIntegerv(GL_UNPACK_SKIP_IMAGES, &skipImages);
  uint64_t pixel = bytesPerPixel(type, format);
  if (width <= 0 || height <= 0 || depth <= 0) {
    return width == 0 || height == 0 || depth == 0;
  }
  uint64_t row = (static_cast<uint64_t>(rowLength > 0 ? rowLength : width) * pixel + alignment - 1) / alignment * alignment;
  uint64_t rows = imageHeight > 0 ? imageHeight : height;
  uint64_t needed = (static_cast<uint64_t>(skipImages + depth - 1) * rows + skipRows + height - 1) * row +
    static_cast<uint64_t>(skipPixels + width) * pixel;
  if (buffer != 0 || pixel == 0 || needed > size) {
    EXGLSysLog("A texture of %d x %d x %d was not uploaded: it takes %llu bytes, not %zu",
      width, height, depth, static_cast<unsigned long long>(needed), size);
    return false;
  }
  return true;
}

bool flippable(size_t size, GLsizei width, GLsizei height, GLsizei depth, GLuint pixel) {
  return width > 0 && height > 0 && depth > 0 && static_cast<uint64_t>(width) * height * depth * pixel <= size;
}
} // namespace gl_cpp
} // namespace expo
