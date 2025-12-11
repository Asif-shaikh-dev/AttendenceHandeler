const { getDefaultConfig } = require('@expo/metro-config');

const config = getDefaultConfig(__dirname);

// Force Expo SDK 54 to use esbuild instead of missing metro-minify-terser
config.transformer.minifierPath = require.resolve('metro-minify-esbuild');

module.exports = config;
