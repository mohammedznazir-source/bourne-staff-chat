# Bourne staff chat

Installable staff chat for Bourne Pharmacy, with a Chat page and a Settings page.
Live at https://drug-order-check.firebaseapp.com/ (Firebase Hosting site `drug-order-check`). The project's default
site and the old GitHub Pages address only show a "no longer in use" page.

Messages are kept in the Firebase project `bourne-staff-chat` (Firestore, London), never in this repository.
Join codes and the staff passcode are only in the database. Managers can set a standing join code, and make one-off QR codes
that work once, on one phone, for 24 hours. Each person picks their own passcode, kept scrambled on their phone only.

## Updating it

1. Edit `src/app.html` (the app) or `src/store.js` (saving and loading).
2. `npm install`, then `python3 build.py 1.0.1` with a new version number. This writes the site into `public/`.
3. Push to `main`. The Publish workflow puts `public/` live on Firebase Hosting (it signs in with GitHub's own
   short-lived token through Workload Identity Federation, so no keys are stored). Phones pick the new version up
   the next time the app is opened.

`firestore.rules` is the copy of the database's security rules. Changes to it only take effect once pasted into
Firebase console > Firestore > Rules and published.
