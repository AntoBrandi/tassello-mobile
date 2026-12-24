// app: the app's own tests. robot: against a real Tassello (npm run test:robot,
// see test/robot.test.ts).
const app = {
  preset: '@react-native/jest-preset',
  modulePathIgnorePatterns: ['<rootDir>/build/', '<rootDir>/.tassello/'],
  // Those that come as sources
  transformIgnorePatterns: ['node_modules/(?!((jest-)?react-native(-svg)?|@react-native(-community)?)/)'],
};

module.exports = {
  // The first test of a file loads the whole app, slowly where nothing is cached
  testTimeout: 30_000,
  projects: [
    { ...app, displayName: 'app', testMatch: ['<rootDir>/src/**/*.test.{ts,tsx}'] },
    { ...app, displayName: 'robot', testEnvironment: 'node', testMatch: ['<rootDir>/test/**/*.test.{ts,tsx}'] },
  ],
};
