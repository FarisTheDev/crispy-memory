# ToonsWorld Android App

A native Android WebView wrapper for ToonsWorld.

## Requirements

- Android Studio (latest)
- JDK 17+
- Android SDK 34

## Build

1. Open this `android/` folder in Android Studio
2. Wait for Gradle sync to finish
3. Connect a device or start an emulator
4. Click **Run ▶**

## Build a release APK

```bash
cd android
./gradlew assembleRelease
```

The APK will be at `app/build/outputs/apk/release/app-release-unsigned.apk`.

To sign it:
```bash
# Generate a keystore (one time)
keytool -genkey -v -keystore toonsworld.keystore -alias toonsworld -keyalg RSA -keysize 2048 -validity 10000

# Sign the APK
jarsigner -verbose -keystore toonsworld.keystore app/build/outputs/apk/release/app-release-unsigned.apk toonsworld

# Align
zipalign -v 4 app-release-unsigned.apk ToonsWorld.apk
```

## Supported versions

- **Minimum**: Android 4.4 KitKat (API 19)
- **Target**: Android 14 (API 34)

## Features

- Full WebView with hardware acceleration
- Cookie persistence for login sessions
- Dark status bar and navigation bar (#070B18)
- Back button navigation within the app
- External links open in the default browser
- Loading progress bar
- Splash screen with app icon
