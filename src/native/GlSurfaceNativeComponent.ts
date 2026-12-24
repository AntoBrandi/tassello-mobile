// A view a robot's code draws in through WebGL 2 (android/gl), from which React
// Native generates the Android side's interface

import { codegenNativeComponent, type CodegenTypes, type ViewProps } from 'react-native';

export interface NativeProps extends ViewProps {
  // Its context is global.__EXGLContexts[id]: another each time the view gets a
  // surface
  onReady?: CodegenTypes.DirectEventHandler<Readonly<{ id: CodegenTypes.Int32 }>>;
  onFailed?: CodegenTypes.DirectEventHandler<Readonly<{ message: string }>>;
}

export default codegenNativeComponent<NativeProps>('TasselloGlSurface');
