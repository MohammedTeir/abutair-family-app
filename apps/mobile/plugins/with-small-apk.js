// Config plugin (DESIGN D50): a smaller APK for families who pay for every megabyte.
// 1. Phones only: arm64-v8a and armeabi-v7a (older 32-bit phones are common). x86 and x86_64 serve emulators.
// 2. For the GitHub APK only (EXPO_PUBLIC_SELF_UPDATE_URL set), native libraries are stored compressed. Android then
//    unpacks them at install: a download about half the size, at the cost of some storage on the phone. A Play build
//    leaves them uncompressed, because Play already sends each phone only its own libraries.
// R8 (code shrinking) is already on in the Expo template (android.enableMinifyInReleaseBuilds=true).
const { withGradleProperties } = require('expo/config-plugins');

function set(props, key, value) {
  const item = props.find((p) => p.type === 'property' && p.key === key);
  if (item) item.value = value; else props.push({ type: 'property', key, value });
}

module.exports = function withSmallApk(config) {
  return withGradleProperties(config, (cfg) => {
    set(cfg.modResults, 'reactNativeArchitectures', 'armeabi-v7a,arm64-v8a');
    if ((process.env.EXPO_PUBLIC_SELF_UPDATE_URL || '').startsWith('https://')) set(cfg.modResults, 'expo.useLegacyPackaging', 'true');
    return cfg;
  });
};
