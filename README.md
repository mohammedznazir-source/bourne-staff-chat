# Bourne staff chat

Installable staff chat for Bourne Pharmacy, with a Chat page and a Settings page.
Live at https://mohammedznazir-source.github.io/bourne-staff-chat/

Messages are kept in the Firebase project `bourne-staff-chat` (Firestore, London), never in this repository.
Join codes and the staff passcode are only in the database. Each join code works once, on one phone, for 24 hours.

## Updating it

1. Edit `src/app.html` (the app) or `src/store.js` (saving and loading).
2. `npm install`, then `python3 build.py 1.0.1` with a new version number.
3. Push to `main`. Phones pick the new version up the next time the app is opened.

`firestore.rules` is the copy of the database's security rules. Changes to it only take effect once pasted into
Firebase console > Firestore > Rules and published.
