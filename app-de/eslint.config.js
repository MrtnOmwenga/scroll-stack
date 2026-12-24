// https://docs.expo.dev/guides/using-eslint/
const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');

module.exports = defineConfig([
  expoConfig,
  {
    ignores: ['dist/*'],
  },
  {
    files: ['app.config.js', 'plugins/*.js'],
    languageOptions: { globals: { __dirname: 'readonly' } },
  },
  {
    // These check code for the React Compiler, which this app doesn't use. They reject the imperative style that
    // expo-video (player.currentTime = x) and PanResponder (handlers held in refs) are built around.
    rules: {
      'react-hooks/refs': 'off',
      'react-hooks/immutability': 'off',
      'react-hooks/purity': 'off',
      'react-hooks/set-state-in-effect': 'off',
      'react-hooks/preserve-manual-memoization': 'off',
    },
  },
]);
