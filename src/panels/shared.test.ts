// The engine has no module for images: react-native-svg's would end it
jest.mock('react-native-svg/src/elements/Image', () => {
  throw new Error('Loaded the images');
});

test('what the robot’s code gets is there, and loads no images', () => {
  const { reactNative, shapes } = require('./shared') as typeof import('./shared');
  for (const [name, component] of Object.entries({ ...reactNative, ...shapes })) {
    expect([name, component]).toEqual([name, expect.anything()]);
  }
});
