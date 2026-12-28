import type { ExpoConfig, ConfigContext } from 'expo/config';

/**
 * Hot Take app config. Values that differ per environment come from env vars
 * (EAS secrets / .env.local) — never hardcode keys here.
 */
const IOS_BUNDLE_ID = process.env.IOS_BUNDLE_ID ?? 'com.tversky.hottake';
const ANDROID_PACKAGE = process.env.ANDROID_PACKAGE ?? 'com.tversky.hottake';
const WEB_HOST = (process.env.EXPO_PUBLIC_WEB_URL ?? 'https://hottakeunfiltered.com').replace(/^https?:\/\//, '');

export default ({ config }: ConfigContext): ExpoConfig => ({
  ...config,
  name: 'Hot Take',
  owner: 'tversky',
  slug: 'hottake',
  scheme: 'hottake',
  version: '0.1.0',
  orientation: 'portrait',
  icon: './assets/icon.png',
  userInterfaceStyle: 'dark',
  backgroundColor: '#000000',
  ios: {
    bundleIdentifier: IOS_BUNDLE_ID,
    supportsTablet: false,
    usesAppleSignIn: true,
    associatedDomains: [`applinks:${WEB_HOST}`],
    config: { usesNonExemptEncryption: false },
    infoPlist: {
      NSPhotoLibraryUsageDescription: 'Hot Take uses your photo library so you can add a profile picture or attach an image to a take.',
      NSCameraUsageDescription: 'Hot Take uses the camera so you can take a profile picture.',
    },
    privacyManifests: {
      // No IDFA, no ad SDKs, no cross-app tracking (see docs/APP_STORE.md).
      NSPrivacyTracking: false,
      NSPrivacyAccessedAPITypes: [
        { NSPrivacyAccessedAPIType: 'NSPrivacyAccessedAPICategoryUserDefaults', NSPrivacyAccessedAPITypeReasons: ['CA92.1'] },
      ],
    },
  },
  android: {
    package: ANDROID_PACKAGE,
    adaptiveIcon: {
      backgroundColor: '#000000',
      foregroundImage: './assets/android-icon-foreground.png',
      backgroundImage: './assets/android-icon-background.png',
      monochromeImage: './assets/android-icon-monochrome.png',
    },
    intentFilters: [
      {
        action: 'VIEW',
        autoVerify: true,
        data: [
          { scheme: 'https', host: WEB_HOST, pathPrefix: '/t/' },
          { scheme: 'https', host: WEB_HOST, pathPrefix: '/u/' },
          { scheme: 'https', host: WEB_HOST, pathPrefix: '/d/' },
        ],
        category: ['BROWSABLE', 'DEFAULT'],
      },
    ],
    predictiveBackGestureEnabled: false,
  },
  plugins: [
    'expo-router',
    'expo-status-bar',
    'expo-secure-store',
    'expo-image',
    'expo-font',
    'expo-web-browser',
    'expo-sharing',
    'expo-localization',
    'expo-apple-authentication',
    ['expo-splash-screen', { image: './assets/splash-icon.png', backgroundColor: '#000000', imageWidth: 180 }],
    ['expo-notifications', { color: '#FF1F2D' }],
    ['expo-image-picker', { photosPermission: 'Hot Take uses your photo library so you can add a profile picture or attach an image to a take.' }],
  ],
  experiments: { typedRoutes: true },
  extra: {
    // Public identifier of the EAS project (owner: tversky). Not a secret.
    eas: { projectId: process.env.EAS_PROJECT_ID ?? 'be4d08e8-0159-4d8f-92fb-d60ffa4317cc' },
  },
});
