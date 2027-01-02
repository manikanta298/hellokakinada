import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import type { ExpoConfig } from 'expo/config'
/* Firebase settings of the Android app: the variable holds either a file's path or the file's text (as set on expo.dev). */
let firebase = process.env.GOOGLE_SERVICES_JSON
if (firebase?.trim().startsWith('{')) { JSON.parse(firebase); writeFileSync(`${__dirname}/google-services.json`, firebase); firebase = './google-services.json' }
/* Links to a listing on the website open in the app once the site’s /.well-known files carry the app’s signing details. */
const site = new URL(process.env.EXPO_PUBLIC_WEB_URL ?? 'https://hellokakinada.in').hostname, real = /\./.test(site)
const plugins: NonNullable<ExpoConfig['plugins']> = ['expo-router', ['expo-secure-store', { faceIDPermission: false }], 'expo-font', 'expo-notifications', ['expo-splash-screen', { image: './assets/blank.png', backgroundColor: '#ffffff', imageWidth: 180 }], ['expo-image-picker', { photosPermission: 'Hello Kakinada uses your photos and videos only when you add them to a listing.', cameraPermission: false, microphonePermission: false }], ['expo-location', { locationWhenInUsePermission: 'Hello Kakinada uses your approximate location only to show what is near you first.', locationAlwaysPermission: false, locationAlwaysAndWhenInUsePermission: false, locationFullAccuracyPermission: false }], ['expo-audio', { microphonePermission: false, recordAudioAndroid: false, enableBackgroundPlayback: false }]]
/* The approximate position is enough to know the town. */
const blockedPermissions = ['android.permission.ACCESS_FINE_LOCATION', 'android.permission.ACCESS_BACKGROUND_LOCATION', 'android.permission.RECORD_AUDIO', 'android.permission.CAMERA', 'android.permission.SYSTEM_ALERT_WINDOW', 'android.permission.READ_EXTERNAL_STORAGE', 'android.permission.WRITE_EXTERNAL_STORAGE']
/* Updates sent over the internet carry screens and logic only. This mark changes by itself when a library, a plugin or a permission changes, so an installed app never gets an update that needs phone parts it does not have. */
const parts = createHash('sha256').update(JSON.stringify([JSON.parse(readFileSync(`${__dirname}/package.json`, 'utf8')).dependencies, plugins, blockedPermissions])).digest('hex').slice(0, 10)
const project = process.env.EAS_PROJECT_ID ?? '99b6e637-46e3-49e6-8fa3-6312da08b1c8'
export default { name: 'Hello Kakinada', slug: 'hellokakinada', owner: 'hellokakinadas-team', scheme: 'hellokakinada', version: '2.0.0', orientation: 'portrait', runtimeVersion: `2.0.0-${parts}`, updates: { url: `https://u.expo.dev/${project}`, checkAutomatically: 'ON_LOAD', fallbackToCacheTimeout: 0 }, icon: './assets/icon.png',
  /* Confirm the existing Play Store package name before the first build: an update must use the same one. */
  android: { ...(real && { intentFilters: [{ action: 'VIEW', autoVerify: true, data: [{ scheme: 'https', host: site, pathPrefix: '/listing/' }], category: ['BROWSABLE', 'DEFAULT'] }] }), package: process.env.ANDROID_PACKAGE ?? 'in.hellokakinada.app', ...(firebase && { googleServicesFile: firebase }), adaptiveIcon: { foregroundImage: './assets/adaptive.png', backgroundColor: '#ffffff' }, blockedPermissions },
  ios: { ...(real && { associatedDomains: [`applinks:${site}`] }), bundleIdentifier: process.env.IOS_BUNDLE_ID ?? 'in.hellokakinada.app', supportsTablet: true, config: { usesNonExemptEncryption: false } },
  web: { output: 'single', bundler: 'metro' },
  plugins,
  extra: { eas: { projectId: project } } } satisfies ExpoConfig
