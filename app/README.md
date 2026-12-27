# Hello Kakinada app

Android and iPhone app (React Native, Expo). It uses the same backend and accounts as the website, and holds no secret keys.

## Run it on your computer

Start the backend first. Copy `.env.example` to `.env`. For a real phone, set `EXPO_PUBLIC_API_URL` to your computer's network address, such as `http://192.168.1.10:4000`.

```bash
npm install
npx expo run:android     # needs Android Studio
```


## Build it

Decide `ANDROID_PACKAGE` first. If the app is already on the Play Store, use its package name and signing key. This can never change later.

```bash
npx eas-cli login
npx eas-cli init
npx eas-cli build --platform android --profile preview     # a test file for your phone
npx eas-cli build --platform all --profile production      # for the stores
```

The app is linked to its Expo project in `app.config.ts`. Add `ANDROID_PACKAGE`, `IOS_BUNDLE_ID` and `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID` in the Expo project's environment variables. The server addresses are already in `eas.json`.

Pushing to GitHub does not change phones. Each update needs a new build, sent to the stores.
