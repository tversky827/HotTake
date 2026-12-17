import type { ExpoConfig, ConfigContext } from 'expo/config';

/**
 * Hot Take app config. Values that differ per environment come from env vars
 * (EAS secrets / .env.local) — never hardcode keys here.
 */
const IOS_BUNDLE_ID = process.env.IOS_BUNDLE_ID ?? 'app.hottake.ios';
const ANDROID_PACKAGE = process.env.ANDROID_PACKAGE ?? 'app.hottake.android';
const WEB_HOST = (process.env.EXPO_PUBLIC_WEB_URL ?? 'https://hottake.app').replace(/^https?:\/\//, '');

export default ({ config }: ConfigContext): ExpoConfig => ({
  ...config,
  name: 'Hot Take',
  slug: 'hottake',
  scheme: 'hottake',
  version: '0.1.0',
  orientation: 'portrait',
  icon: './assets/icon.png',
  userInterfaceStyle: 'dark',
  backgroundColor: '#0B0B0C',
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
      backgroundColor: '#0B0B0C',
      foregroundImage: './assets/android-icon-foreground.png',
      backgroundImage: './assets/android-icon-background.png',
      monochromeImage: './assets/android-icon-monochrome.png',
    },
    intentFilters: [
      {
        action: 'VIEW',
        autoVerify: true,
        data: [{ scheme: 'https', host: WEB_HOST, pathPrefix: '/t/' }, { scheme: 'https', host: WEB_HOST, pathPrefix: '/u/' }],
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
    ['expo-splash-screen', { image: './assets/splash-icon.png', backgroundColor: '#0B0B0C', imageWidth: 180 }],
    ['expo-notifications', { color: '#FF4D1A' }],
    ['expo-image-picker', { photosPermission: 'Hot Take uses your photo library so you can add a profile picture or attach an image to a take.' }],
  ],
  experiments: { typedRoutes: true },
  extra: {
    eas: { projectId: process.env.EAS_PROJECT_ID },
  },
});
