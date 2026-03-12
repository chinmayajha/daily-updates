# Second Brain Notes (Firebase + GitHub Pages)

A production-ready **personal note-taking web app** for quick notes, to-do lists, and distraction-free brain dumps. Built with pure HTML/CSS/JavaScript (no bundlers), designed for GitHub Pages, Firebase Free Tier, and PWA installability.

## Features

- Google Sign-In (Firebase Authentication)
- User-specific note storage in Firestore
- Note types:
  - Quick Note
  - To-Do List with checklist, due date, and progress
  - Brain Dump mode (minimal, distraction-free editor)
- Create / edit / delete notes
- Auto-save while typing
- Pin/unpin notes
- Tags + search (text or `#tag`)
- Type filters: All / Todo / Dump / Notes
- Newest-first sorting with pinned notes first
- Pagination (`Load more`)
- Real-time sync for the latest notes
- Dark mode (default) + light mode toggle
- Mobile-first responsive UI
- PWA-ready (`manifest.json` + `service-worker.js`)

## Project Files

- `index.html`
- `styles.css`
- `app.js`
- `firebase-config.js`
- `manifest.json`
- `service-worker.js`
- `icons/icon-192.svg`
- `icons/icon-512.svg`

---

## 1) Create a Firebase Project

1. Open [Firebase Console](https://console.firebase.google.com/)
2. Click **Create a project**
3. Enter a project name (example: `second-brain-notes`)
4. Continue with default settings (Spark/free plan)
5. After project creation, click **Add app** and select **Web (`</>`)**
6. Register app name (example: `second-brain-web`)
7. Copy the Firebase config object shown on screen

---

## 2) Enable Firestore Database

1. In Firebase Console, open **Build → Firestore Database**
2. Click **Create database**
3. Choose **Start in production mode** (recommended)
4. Pick a region near your users
5. Add security rules so each user can read/write only their own notes:

```txt
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /users/{userId}/notes/{noteId} {
      allow read, write: if request.auth != null && request.auth.uid == userId;
    }
  }
}
```

6. Create Firestore indexes if prompted by Firebase for `orderBy(updatedAt)` queries.

---

## 3) Enable Google Authentication

1. In Firebase Console, open **Build → Authentication**
2. Click **Get started**
3. Open **Sign-in method** tab
4. Enable **Google** provider
5. Add your support email and save

---

## 4) Paste Firebase Config Keys

Open `firebase-config.js` and replace placeholders:

```js
export const firebaseConfig = {
  apiKey: "YOUR_API_KEY",
  authDomain: "YOUR_AUTH_DOMAIN",
  projectId: "YOUR_PROJECT_ID",
  storageBucket: "YOUR_STORAGE_BUCKET",
  messagingSenderId: "YOUR_MESSAGING_SENDER_ID",
  appId: "YOUR_APP_ID"
};
```

Use exact values from your Firebase Web App settings.

---

## 5) Local Test (Optional)

Because this app uses ES modules and service workers, run it from a local server:

```bash
python3 -m http.server 8080
```

Then open `http://localhost:8080`.

---

## 6) Deploy to GitHub Pages

1. Push this project to a GitHub repository.
2. Go to **Repo → Settings → Pages**.
3. Under **Build and deployment**, set:
   - **Source**: Deploy from a branch
   - **Branch**: `main` (or your default branch), folder `/ (root)`
4. Save.
5. After deployment, your app URL will look like:
   - `https://<username>.github.io/<repo-name>/`

### Important Firebase Auth domain setup

For Google sign-in to work on GitHub Pages:

1. In Firebase Console → **Authentication → Settings → Authorized domains**
2. Add your domain:
   - `<username>.github.io`

If using custom domain, add that too.

---

## Notes for Production

- This app is static-hosted and uses Firebase Spark free tier services only.
- Firestore offline persistence is enabled when browser supports it.
- Service worker caches static assets for offline loading.
- Keep your Firestore rules strict (per-user path access only).
- No Node.js, no bundlers, no paid libraries required.
