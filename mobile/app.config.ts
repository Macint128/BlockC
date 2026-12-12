import type { ExpoConfig } from 'expo/config';

const projectId = process.env.EXPO_EAS_PROJECT_ID;

const config: ExpoConfig = {
  name: 'BlockC',
  slug: 'blockc-ios',
  version: '1.0.0',
  orientation: 'portrait',
  userInterfaceStyle: 'dark',
  scheme: 'blockc',
  platforms: ['ios'],
  backgroundColor: '#081525',
  ios: {
    bundleIdentifier: process.env.BLOCKC_IOS_BUNDLE_IDENTIFIER || 'app.blockc.mobile',
    supportsTablet: true,
    infoPlist: {
      ITSAppUsesNonExemptEncryption: false,
      NSAppTransportSecurity: { NSAllowsArbitraryLoads: false },
    },
  },
  plugins: [
    ['expo-file-system', { supportsOpeningDocumentsInPlace: true, enableFileSharing: false }],
  ],
  extra: projectId ? { eas: { projectId } } : {},
};

export default config;
