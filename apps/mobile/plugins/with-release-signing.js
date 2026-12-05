// Config plugin: signs Android release builds with the upload key from environment variables (CI secrets).
// Nothing secret is in this file or in the repo: the keystore and passwords exist only in GitHub secrets and on the
// owner's backup (scripts/setup-release-secrets.sh). Without ANDROID_KEYSTORE_PATH the release build stays debug-signed
// (local runs), and the release workflow refuses to publish such a build.
const { withAppBuildGradle } = require('expo/config-plugins');

const SIGNING = `
        release {
            if (System.getenv("ANDROID_KEYSTORE_PATH")) {
                storeFile file(System.getenv("ANDROID_KEYSTORE_PATH"))
                storePassword System.getenv("ANDROID_KEYSTORE_PASSWORD")
                keyAlias System.getenv("ANDROID_KEY_ALIAS")
                keyPassword System.getenv("ANDROID_KEY_PASSWORD")
            }
        }`;

module.exports = function withReleaseSigning(config) {
  return withAppBuildGradle(config, (cfg) => {
    let src = cfg.modResults.contents;
    if (src.includes('ANDROID_KEYSTORE_PATH')) return cfg;
    // 1) add a release signing config next to the debug one
    src = src.replace(/signingConfigs\s*\{/, (m) => `${m}${SIGNING}`);
    // 2) the release build type uses it when the keystore is provided, else stays on debug (local builds only)
    src = src.replace(/(buildTypes\s*\{[\s\S]*?release\s*\{[\s\S]*?)signingConfig\s+signingConfigs\.debug/,
      '$1signingConfig System.getenv("ANDROID_KEYSTORE_PATH") ? signingConfigs.release : signingConfigs.debug');
    if (!src.includes('signingConfigs.release')) throw new Error('with-release-signing: build.gradle layout changed; update the plugin');
    cfg.modResults.contents = src;
    return cfg;
  });
};
