# Alter + SmoothMotion Android

SmoothMotion now has two independent projects:

- **[Alter Chrome extension](chrome/README.md)** — the Manifest V3 desktop Chrome extension.
- **[SmoothMotion Android app](mobile/README.md)** — the separate native Kotlin app with its own in-app browser.

## Repository layout

```
chrome/   Existing Chrome extension and its rules/assets
mobile/   Android Studio project
```

## Important Android limitation

The Android app applies its protections only to pages opened inside the SmoothMotion app's built-in browser. It does not install into Android Chrome, intercept traffic from other apps, or provide system-wide ad blocking. The mobile implementation is a separate native app and is not a repackaged Chrome extension.

## Build the Android app

Open the `mobile/` folder in Android Studio to build and run locally. GitHub Actions also builds an installable debug APK; after a successful **Build Android APK** run, download the `SmoothMotion-Android-debug` artifact from the run's **Artifacts** section. See [mobile/README.md](mobile/README.md) for details.
