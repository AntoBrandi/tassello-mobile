module.exports = {
  root: true,
  extends: '@react-native',
  ignorePatterns: ['dist/', 'build/', 'android/', 'src/contract/'],
  // void: a promise deliberately not waited for
  rules: { 'no-void': 'off' },
  overrides: [{ files: ['*.mjs'], parserOptions: { sourceType: 'module', ecmaVersion: 2022 } }],
};
