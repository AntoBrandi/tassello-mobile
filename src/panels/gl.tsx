// 'tassello/gl' for a robot's code: a view it draws in through WebGL 2
// (android/gl), with three.js for one

import { useRef } from 'react';
import type { LayoutChangeEvent, StyleProp, ViewStyle } from 'react-native';

import GlSurfaceView from '../native/GlSurfaceNativeComponent';
import { parts } from './run';

// WebGL2RenderingContext, and endFrameEXP(), which shows what was drawn
export type GlContext = { endFrameEXP(): void };

declare const globalThis: { __EXGLContexts?: Record<number, GlContext> };

function GlSurface({
  style,
  onContext,
  onFailed,
  onLayout,
}: {
  style?: StyleProp<ViewStyle>;
  // Each time the view gets a surface: what was made with the one before is gone
  onContext: (context: GlContext) => void;
  onFailed?: (message: string) => void;
  onLayout?: (event: LayoutChangeEvent) => void;
}) {
  // One is told once, however late
  const told = useRef(0);
  return (
    <GlSurfaceView
      style={style}
      onLayout={onLayout}
      onReady={({ nativeEvent: { id } }) => {
        const context = globalThis.__EXGLContexts?.[id];
        if (context && id !== told.current) {
          told.current = id;
          // Kept by those who draw on it
          delete globalThis.__EXGLContexts?.[id];
          onContext(context);
        }
      }}
      onFailed={({ nativeEvent: { message } }) => onFailed?.(message)}
    />
  );
}

export const gl = parts('tassello/gl', { GlSurface });
