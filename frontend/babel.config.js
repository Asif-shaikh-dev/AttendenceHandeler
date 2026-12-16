module.exports = function (api) {
  api.cache(true);
  return {
    // babel-preset-expo adds the Reanimated plugin by itself
    presets: ['babel-preset-expo'],
  };
};
