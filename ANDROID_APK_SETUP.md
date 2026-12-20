# NEXORA Android APK Automated Build Setup

This repository includes a ready-to-run GitHub Actions workflow (`.github/workflows/build-android-apk.yml`) that uses **Bubblewrap TWA** to compile a genuine, signed, installable `NEXORA-app.apk` directly from the live PWA manifest.

## 1. Generate a Signing Keystore (One-Time)
Run on any computer with Java installed (or Google Cloud Shell):

```bash
keytool -genkey -v -keystore android.keystore \
  -alias nexora -keyalg RSA -keysize 2048 -validity 10000
```

Print the base64 string (keep it private, never commit `android.keystore`):

```bash
base64 -w 0 android.keystore
```

Also print the SHA-256 fingerprint for fullscreen mode (Step 4):

```bash
keytool -list -v -keystore android.keystore -alias nexora | grep SHA256
```

## 2. Add GitHub Actions Secrets
Open your GitHub repository → **Settings → Secrets and variables → Actions → New repository secret**, and add:

| Secret Name | Value |
| --- | --- |
| `SIGNING_KEY_BASE64` | Base64 output of `android.keystore` |
| `BUBBLEWRAP_KEYSTORE_PASSWORD` | Your keystore password |
| `BUBBLEWRAP_KEY_PASSWORD` | Your key password (usually the same) |

## 3. Build `NEXORA-app.apk`
1. Go to GitHub → **Actions → Build NEXORA Android APK → Run workflow**.
2. Optionally enter a **Release tag** like `apk-v1.0.0` to create a permanent direct download URL under **Releases**.
3. Wait for the build to finish and download `NEXORA-app.apk`.

## 4. Publish for One-Tap WhatsApp & Google Drive Sharing
1. Open the **NEXORA Admin Dashboard → Google Drive Backup & APK**.
2. Either upload `NEXORA-app.apk` directly via **Replace APK** (and tap **Sync to Google Drive** for permanent cloud hosting), **OR** paste your GitHub Release direct `.apk` download link.
3. Every shopper and admin now sees one-tap **Share APK on WhatsApp** and **Save APK to Google Drive** in English, বাংলা, and हिन्दी.

## 5. (Optional) Hide Browser Address Bar (Fullscreen TWA)
Replace `REPLACE_WITH_YOUR_KEYSTORE_SHA256_FINGERPRINT` in `public/.well-known/assetlinks.json` with your keystore's SHA-256 fingerprint and redeploy.
