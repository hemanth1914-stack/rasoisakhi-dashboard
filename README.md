# Rasoi-Sakhi — Smart Fridge Companion

**Rasoi-Sakhi** is a mobile-first smart fridge companion for Indian households. It pairs an **ESP32 sensor node** (temperature, humidity, MQ-135 gas, HX711 shelf weight, and OLED display) with a **React + Vite + Tailwind CSS web app**, **Firebase Realtime Database**, and a **Node.js + Express** backend powered by **Google Gemini** food recognition.

---

## Architecture (How Everything Connects)

```text
+-----------------------+         +-----------------------------------+
|  ESP32 Hardware Node  |         |       Firebase Cloud              |
|  - DHT22 (Temp/Hum)   |  HTTPS  |  - Realtime Database              |
|  - MQ-135 (Gas)       +-------->+    /readings/latest & /history    |
|  - HX711 (Weight)     | (30s/5m)|    /items, /events, /shopping     |
|  - SSD1306 OLED       |         |  - Authentication (Anon & Email)  |
+-----------------------+         +-----------------+-----------------+
                                                    ^
                                                    | Real-time sync
                                                    v
+-----------------------+   /api/identify   +-------+-----------------+
|  Phone / Laptop Web   +------------------>+  Express Server (/server)
|  React + Tailwind UI  |   (Vite proxy)    |  Holds GEMINI_API_KEY   |
+-----------------------+                   +-------+-----------------+
                                                    |
                                                    v
                                            +-------+-----------------+
                                            |   Google Gemini API     |
                                            |   (Food Recognition)    |
                                            +-------------------------+
```

---

## Folder Structure

```text
rasoisakhi-dashboard/
├── database.rules.json          # Firebase Realtime Database security rules
├── .env.example                 # Template for secret & Firebase keys
├── .gitignore                   # Keeps .env, secrets.h, and node_modules out of Git
├── index.html                   # Loads Figtree Google Font
├── package.json                 # Root scripts (npm run dev:all)
├── vite.config.js               # Vite + Tailwind + /api proxy to Express
├── server/
│   ├── index.js                 # Express API (POST /api/identify -> Gemini)
│   └── package.json
├── esp32/
│   └── rasoisakhi_esp32/
│       ├── rasoisakhi_esp32.ino # Arduino sketch with WiFiManager, NTP & Firebase
│       ├── secrets.example.h    # Template for ESP32 Firebase credentials
│       └── secrets.h            # Your real ESP32 Firebase credentials (ignored by Git)
└── src/
    ├── App.jsx                  # Main layout + weight-change prompt banner
    ├── index.css                # Design tokens, Figtree font, animations, focus styles
    ├── components/              # TopBar, BottomNav, FoodTile, CheckItemsPopup, ItemEditDialog
    ├── pages/                   # FoodListPage, ScanPage, RecipeResultsPage, FoodNotePage, FridgeHealthPage
    ├── lib/                     # firebase.js, db.js, freshness.js, recipes.js, foodNote.js, imageUtils.js
    └── data/                    # shelfLife.json, recipes.json
```

---

## Setup Steps

### 1. Create Your `.env` File
Copy `.env.example` to `.env` in the project root and fill in your values:

| Variable | Where it's used | Where to get it |
| --- | --- | --- |
| `VITE_FIREBASE_API_KEY` | Browser (`src/lib/firebase.js`) | Firebase Console → Project Settings → Your Web App |
| `VITE_FIREBASE_AUTH_DOMAIN` | Browser | Firebase Console → Project Settings → Your Web App |
| `VITE_FIREBASE_DATABASE_URL` | Browser | Firebase Console → Realtime Database → URL |
| `VITE_FIREBASE_PROJECT_ID` | Browser | Firebase Console → Project Settings → Your Web App |
| `VITE_FIREBASE_APP_ID` | Browser | Firebase Console → Project Settings → Your Web App |
| `GEMINI_API_KEY` | Server only (`server/index.js`) | Google AI Studio (`aistudio.google.com`) |

> **Important:** `GEMINI_API_KEY` is never exposed to the browser and `.env` is listed in `.gitignore`.

### 2. Enable Firebase Auth & Publish Database Rules
1. In **Firebase Console → Authentication → Sign-in method**, enable:
   - **Email/Password** (used by both the web app users and your ESP32 device user).
2. In **Firebase Console → Realtime Database → Rules**, replace the default test-mode rules with the contents of `database.rules.json`:
   ```json
   {
     "rules": {
       ".read": "auth != null",
       ".write": "auth != null"
     }
   }
   ```
   Click **Publish**.

### How Login & Private Data Work
- **Sign Up & Login:** Opening the app while signed out shows the **Login / Sign Up** screen. Creating an account creates `/users/{uid}/profile` and sends a verification email (`sendEmailVerification`). You can still use the app right away while unverified.
- **Private User Data:** Each user's food items (`/users/{uid}/items`), shopping list (`/users/{uid}/shopping`), and FoodNote history (`/users/{uid}/events`) are stored privately under their own `uid`.
- **Shared Hardware Readings:** ESP32 sensor readings stay at `/readings/latest` and `/readings/history` so **Fridge Health** shows live sensor data for the signed-in household.
- **Creating a New User:** Click **New here? Create an account** on the Login page, enter your email and a password (at least 8 characters), and click **Sign up**.

### 3. Run Locally
```zsh
cd /Users/hemanths/Programs/rasoisakhi-dashboard
npm run dev:all
```
Open **`http://localhost:5173`** in your browser.
- Website runs on `http://localhost:5173`
- Express API server runs on `http://localhost:3001`

---

## Adding Real YouTube Video IDs to `src/data/recipes.json`

The 15 Indian recipes in `src/data/recipes.json` start with `"youtubeId": null` (showing a `"Video coming soon"` placeholder card). To link a real YouTube recipe video:

1. Open the recipe video on YouTube and copy its **11-character video ID** from the URL:
   - Example: `https://www.youtube.com/watch?v=dQw4w9WgXcQ` → ID is `dQw4w9WgXcQ`
2. Open `src/data/recipes.json`, find the recipe, and replace `null` with that string:
   ```json
   "youtubeId": "dQw4w9WgXcQ"
   ```
3. Save the file. Tapping that card will open the video in the built-in popup player.

---

## Deployment Guide (Free Hosting + HTTPS)

> **Why deploy?** On a phone, live camera preview (`getUserMedia`) only works over **HTTPS**. Once deployed to Firebase Hosting, live camera preview works directly on your phone!

### Part A: Deploy the `/server` Backend (Render — Free Tier)
1. Push your project to GitHub (make sure `.env` and `secrets.h` are **not** committed).
2. Go to [render.com](https://render.com) → **New +** → **Web Service** → connect your GitHub repo.
3. Configure:
   - **Root Directory:** `server`
   - **Build Command:** `npm install`
   - **Start Command:** `npm start`
4. Under **Environment Variables**, add:
   - Key: `GEMINI_API_KEY` | Value: *(paste your Gemini key)*
5. Deploy and copy your live server URL (e.g. `https://rasoisakhi-api.onrender.com`).

*(Alternative: Google Cloud Run — run `gcloud run deploy rasoisakhi-api --source ./server --set-env-vars GEMINI_API_KEY=your_key` from the project root.)*

### Part B: Deploy the Frontend (Firebase Hosting)
1. If your `/server` is on Render/Cloud Run, update `src/pages/ScanPage.jsx` (or add a `VITE_API_URL` env var) so `/api/identify` points to `https://your-server-url/api/identify`.
2. Install the Firebase CLI and log in:
   ```zsh
   npm install -g firebase-tools
   firebase login
   ```
3. Initialize Hosting in the project root:
   ```zsh
   firebase init hosting
   ```
   - Choose your existing Firebase project.
   - Public directory: **`dist`**
   - Configure as a single-page app (`index.html`): **Yes**
4. Build and deploy:
   ```zsh
   npm run build
   firebase deploy --only hosting
   ```

---

## Test Checklist

- [ ] **Scan 1 item:** Photograph or paste 1 tomato → popup says `"Check 1 item just put in the fridge"`, shows cropped thumbnail, saves to Food List.
- [ ] **Scan several items:** Photograph 3–4 items together → popup says `"Check N items just put in the fridge"` with sideways-scrolling squircle tiles.
- [ ] **Photo with no food:** Photograph an empty wall or keyboard → friendly `"No food items were found..."` message with **Retry** button.
- [ ] **Camera permission denied:** Block camera permission in browser → friendly permission error message appears (no crash), and **Upload photo** / **Paste photo** still work.
- [ ] **Device offline:** Disconnect ESP32 (or wait > 2 minutes after last reading) → Fridge Health badge turns gray `"Device offline"` or `"Device offline · Last seen ..."`.
- [ ] **Expired item:** Set an item's expiration date to yesterday in the Edit Dialog → orange dot appears on Food List tile, red overdue text in Edit Dialog, **Spoiling** count increases on Fridge Health, and an alert appears in the Alerts list.
- [ ] **Recipe ranking with expiring items:** Select items (including one expiring soon) → tap **Search for recipes** → recipes using the expiring-soon ingredient rank higher, and missing ingredients show as `"Missing: ..."` chips.

---

## Known Limitations
1. **Gas sensor accuracy:** The MQ-135 sensor detects general volatile organic compounds (VOCs) and alcohol/ammonia gases, not specific bacteria. Cold fridge air and door openings affect readings, so `GAS_BASELINE`, `GAS_RISE_WARN`, and `GAS_RISE_SPOIL` must be calibrated in your own fridge over 24–48 hours.
2. **Hidden items in camera view:** Gemini can only identify food that is clearly visible in the photo; items tucked behind containers or inside opaque boxes will not be detected automatically.
3. **Approximate expiry dates:** Shelf-life numbers in `src/data/shelfLife.json` are general estimates for typical Indian household storage. Actual freshness depends on fridge temperature, ripeness when bought, and packaging—always use the Edit Dialog to adjust dates when needed.
