# expo-gl's core

The `common` folder of [expo-gl](https://github.com/expo/expo/tree/main/packages/expo-gl) 58.0.4,
MIT ([LICENSE](LICENSE)): WebGL 2 for JavaScript, over OpenGL ES 3. Without Expo, and for code of
others', a robot's, so changed in this:

- Textures come from pixels only, not from the phone's files (`localUri`): `EXGLImageUtils.cpp`,
  `EXWebGLMethodsTextures.cpp`. An image is `{ width, height, data }`.
- What is uploaded is as long as GL reads; `readPixels` writes as much as it has room for.
- `vertexAttribPointer` and the `drawElements` do nothing without a buffer bound, whose offsets
  would be addresses: `EXWebGLMethodsDraw.cpp`.
- `pixelStorei` takes all that says how pixels are unpacked.
- `bufferSubData` takes a part of an array, as WebGL 2's does.
- What an array says of itself is checked against its buffer: `EXTypedArrayApi.cpp`.
- What GL answers has room for the parameters that have several values, and what it does not
  answer is 0. Values shorter than GL reads are filled up.
- Without its worklets, whose runtime is an address JavaScript gives.
