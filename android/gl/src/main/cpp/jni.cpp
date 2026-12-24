// Gl.kt's

#include <jni.h>
#include <memory>

#include "EXGLNativeApi.h"

namespace {

JavaVM *vm = nullptr;

// Of the thread it is called on, which Java knows: JavaScript's, or one of
// GlContext's
JNIEnv *here() {
  JNIEnv *env = nullptr;
  vm->GetEnv(reinterpret_cast<void **>(&env), JNI_VERSION_1_6);
  return env;
}

} // namespace

extern "C" {

JNIEXPORT jint JNI_OnLoad(JavaVM *loader, void *) {
  vm = loader;
  return JNI_VERSION_1_6;
}

JNIEXPORT jint JNICALL Java_io_github_antobrandi_tassello_gl_Gl_create(JNIEnv *, jobject) {
  return static_cast<jint>(EXGLContextCreate());
}

JNIEXPORT void JNICALL Java_io_github_antobrandi_tassello_gl_Gl_prepare(JNIEnv *env, jobject, jlong runtime, jint id, jobject flusher) {
  jmethodID run = env->GetMethodID(env->GetObjectClass(flusher), "run", "()V");
  // Let go of with the context
  std::shared_ptr<_jobject> held(env->NewGlobalRef(flusher), [](jobject object) {
    if (JNIEnv *env = here()) {
      env->DeleteGlobalRef(object);
    }
  });
  EXGLContextPrepare(reinterpret_cast<void *>(runtime), static_cast<EXGLContextId>(id), [held, run] {
    if (JNIEnv *env = here()) {
      env->CallVoidMethod(held.get(), run);
    }
  });
}

JNIEXPORT void JNICALL Java_io_github_antobrandi_tassello_gl_Gl_perform(JNIEnv *, jobject, jint id) {
  EXGLContextFlush(static_cast<EXGLContextId>(id));
}

JNIEXPORT jboolean JNICALL Java_io_github_antobrandi_tassello_gl_Gl_isDrawn(JNIEnv *, jobject, jint id) {
  return EXGLContextNeedsRedraw(static_cast<EXGLContextId>(id));
}

JNIEXPORT void JNICALL Java_io_github_antobrandi_tassello_gl_Gl_shown(JNIEnv *, jobject, jint id) {
  EXGLContextDrawEnded(static_cast<EXGLContextId>(id));
}

JNIEXPORT void JNICALL Java_io_github_antobrandi_tassello_gl_Gl_destroy(JNIEnv *, jobject, jint id) {
  EXGLContextDestroy(static_cast<EXGLContextId>(id));
}

}
