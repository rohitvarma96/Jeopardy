/**
 * Keeps Android release builds inside the free EAS builder (4 CPUs, 16 GB). Unlimited, Gradle runs
 * R8 (code shrinking), the Kotlin compiler and the C++ builds of Skia, Reanimated and Worklets side
 * by side, the machine runs out of memory and kills the build ("Gradle build daemon disappeared").
 * Fewer tasks at once and a capped Kotlin compiler fix that; the build takes a little longer.
 */
const { withGradleProperties } = require('expo/config-plugins');

const LIMITS = {
  'org.gradle.workers.max': '2',
  'kotlin.daemon.jvmargs': '-Xmx2g -XX:MaxMetaspaceSize=512m',
};

module.exports = function withAndroidBuildLimits(config) {
  return withGradleProperties(config, (gradle) => {
    for (const [key, value] of Object.entries(LIMITS)) {
      gradle.modResults = gradle.modResults.filter((entry) => !(entry.type === 'property' && entry.key === key));
      gradle.modResults.push({ type: 'property', key, value });
    }
    return gradle;
  });
};
