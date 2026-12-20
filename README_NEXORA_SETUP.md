# NEXORA — The Future of Shopping (Setup & Deployment Guide)

## 1. Environment Variables
Copy `.env.example` to `.env` and fill in your credentials:
- `ADMIN_USERNAME`: Administrator login username (e.g. set securely in your server environment)
- `ADMIN_INITIAL_PASSWORD`: Initial administrator password (must be changed after first sign-in)
- `SESSION_SECRET`: Random 32+ byte secret for signing admin session tokens
- `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`: Optional for live Razorpay payments & webhooks
- `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `WHATSAPP_API_TOKEN`: Optional for live Email/WhatsApp notifications

## 2. Local Development
```bash
npm install
npm run dev
```
The full-stack Express + Vite server runs on `http://localhost:3000`.

## 3. Production Build & Start
```bash
npm run build
npm start
```

## 4. Firebase Setup
- `firebase-applet-config.json` configures Firestore & Auth.
- Deploy security rules from `firestore.rules`: `firebase deploy --only firestore:rules`
- Enable Email/Password and Phone OTP providers in the Firebase Console if desired alongside Google Sign-In.
- Optional Cloud Functions source is located in `firebase-functions/index.ts`.

## 5. Google Drive App Backup
In the Admin Dashboard, open **Save Complete App to Google Drive**:
1. Click **Connect Google Drive** to grant Drive file & metadata permissions.
2. Choose or create a destination folder in your Drive.
3. Use **CREATE NEW BACKUP**, **DOWNLOAD COMPLETE APP ZIP**, or **SAVE COMPLETE APP TO GOOGLE DRIVE**.
All secrets (`.env`, `.data/`, keys) are automatically excluded from ZIP archives; `.env.example` is included instead.
