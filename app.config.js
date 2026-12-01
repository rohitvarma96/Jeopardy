/**
 * Build-time additions to app.json for online sign-in (online plan, Phase 5). Account-specific values
 * come from the environment (an EAS build profile's `env`, or the shell), so none are committed:
 *
 * - APP_BUNDLE_ID: the final iOS bundle ID and Android package. Until it is chosen, builds use the
 *   QA-only `com.brainbrawl.app`.
 * - GOOGLE_IOS_URL_SCHEME: the reversed iOS OAuth client ID ("com.googleusercontent.apps.<id>").
 *   Google Sign-In's native plugin is added only when it is set.
 */
module.exports = ({ config }) => {
  const bundleId = process.env.APP_BUNDLE_ID || 'com.brainbrawl.app';
  const googleIosUrlScheme = process.env.GOOGLE_IOS_URL_SCHEME;
  return {
    ...config,
    ios: { ...config.ios, bundleIdentifier: bundleId, usesAppleSignIn: true },
    android: { ...config.android, package: bundleId },
    plugins: [
      ...(config.plugins ?? []),
      ...(googleIosUrlScheme ? [['@react-native-google-signin/google-signin', { iosUrlScheme: googleIosUrlScheme }]] : []),
    ],
  };
};
