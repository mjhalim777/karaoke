# Karaoke Android TV app

A tiny app that opens the karaoke TV page full screen on Android TV / Google TV boxes,
with autoplay sound allowed (no "Press OK"). It appears on the TV home screen with the Karaoke banner.

## Install on the TV
1. On the TV, install **Downloader** (by AFTVnews) from the Play Store.
2. Settings → Apps → Security / Restrictions (or Device Preferences → Security) → **Install unknown apps** → allow **Downloader**.
3. Open Downloader, type `mjhalim777.github.io/karaoke/apk`, press **Go**, then **Install**.

## Build
GitHub Actions (`.github/workflows/android-tv-app.yml`) builds and signs it and uploads
`karaoke-tv.apk` to the `tv-app` release. It needs two repository secrets:
- `KEYSTORE_BASE64`: the signing keystore, base64-encoded
- `KEYSTORE_PASSWORD`: its password

The keystore is kept outside the repo. Keep it safe: updates only install over the app if they are signed with the same key.
