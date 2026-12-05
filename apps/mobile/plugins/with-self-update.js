// Config plugin (DESIGN D45): the in-app updater needs REQUEST_INSTALL_PACKAGES to hand a downloaded APK to
// Android's installer. Added only when EXPO_PUBLIC_SELF_UPDATE_URL is set at prebuild, which only the GitHub
// release build does. A Google Play build is made without it: Play forbids self-updating and restricts this
// permission, so that build must not carry either.
const { withAndroidManifest } = require('expo/config-plugins');

const PERMISSION = 'android.permission.REQUEST_INSTALL_PACKAGES';

module.exports = function withSelfUpdate(config) {
  if (!(process.env.EXPO_PUBLIC_SELF_UPDATE_URL || '').startsWith('https://')) return config;
  return withAndroidManifest(config, (cfg) => {
    const manifest = cfg.modResults.manifest;
    manifest['uses-permission'] = manifest['uses-permission'] || [];
    if (!manifest['uses-permission'].some((p) => p.$['android:name'] === PERMISSION)) {
      manifest['uses-permission'].push({ $: { 'android:name': PERMISSION } });
    }
    return cfg;
  });
};
