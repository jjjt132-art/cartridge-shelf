// What Android and Fire TV need to list the app on the TV home screen
const fs = require('fs'), path = require('path');
const { withAndroidManifest, withAndroidStyles, withDangerousMod, AndroidConfig } = require('expo/config-plugins');

module.exports = config => {
  config = withAndroidManifest(config, c => {
    const { manifest } = c.modResults;
    const features = manifest['uses-feature'] = manifest['uses-feature'] || [];
    for (const name of ['android.software.leanback', 'android.hardware.touchscreen', 'android.hardware.gamepad']) {
      if (!features.some(f => f.$['android:name'] === name)) features.push({ $: { 'android:name': name, 'android:required': 'false' } });
    }
    const app = AndroidConfig.Manifest.getMainApplicationOrThrow(c.modResults);
    app.$['android:banner'] = '@drawable/tv_banner';
    const activity = AndroidConfig.Manifest.getMainActivityOrThrow(c.modResults);
    activity.$['android:banner'] = '@drawable/tv_banner';
    // Connecting a controller must not restart the app in the middle of a game
    activity.$['android:configChanges'] += '|navigation';
    const launcher = activity['intent-filter'].find(f => (f.category || []).some(k => k.$['android:name'] === 'android.intent.category.LAUNCHER'));
    if (!launcher) throw new Error('Launcher entry not found');
    launcher.category.push({ $: { 'android:name': 'android.intent.category.LEANBACK_LAUNCHER' } });
    return c;
  });
  // The page draws its own highlight, so Android's tint over the whole screen is turned off
  config = withAndroidStyles(config, c => {
    c.modResults = AndroidConfig.Styles.assignStylesValue(c.modResults, {
      add: true, parent: AndroidConfig.Styles.getAppThemeGroup(), name: 'android:defaultFocusHighlightEnabled', value: 'false', targetApi: '26',
    });
    return c;
  });
  return withDangerousMod(config, ['android', c => {
    const dir = path.join(c.modRequest.platformProjectRoot, 'app/src/main/res/drawable-xhdpi');
    fs.mkdirSync(dir, { recursive: true });
    fs.copyFileSync(path.join(c.modRequest.projectRoot, 'assets/tv-banner.png'), path.join(dir, 'tv_banner.png'));
    return c;
  }]);
};
