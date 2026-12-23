// app: the app's own tests. robot: against a real Tassello (npm run test:robot,
// see test/robot.test.ts).
const app = { preset: '@react-native/jest-preset', modulePathIgnorePatterns: ['<rootDir>/build/'] };

module.exports = {
  projects: [
    { ...app, displayName: 'app', testMatch: ['<rootDir>/src/**/*.test.{ts,tsx}'] },
    { ...app, displayName: 'robot', testEnvironment: 'node', testMatch: ['<rootDir>/test/**/*.test.ts'] },
  ],
};
