# Rasoi-Sakhi Recipe Indexer

This Node.js tool reads a list of Indian cooking YouTube channels, collects their videos using the official **YouTube Data API v3**, extracts recipe ingredients using **Gemini**, normalises ingredient names (including regional Indian synonyms), and writes `public/data/recipeIndex.json`.

---

## 1. Setup

1. Copy `.env.example` to `.env` inside `scripts/recipe-indexer/`:
   ```zsh
   cp scripts/recipe-indexer/.env.example scripts/recipe-indexer/.env
   ```
2. Open `scripts/recipe-indexer/.env` and paste:
   - `YOUTUBE_API_KEY=` *(Google Cloud Console → APIs & Services → Credentials → Create API Key, with **YouTube Data API v3** enabled)*
   - `GEMINI_API_KEY=` *(Google AI Studio → Get API key)*
   *(This `.env` file and `cache/` are ignored by `.gitignore` and never used in website code.)*

---

## 2. How to Find a Channel's `@handle`

1. Open the cooking channel on YouTube.
2. Look under the channel name (or in the browser URL bar): it starts with `@`, for example `https://www.youtube.com/@KabitasKitchen` → handle is `@KabitasKitchen`.
3. Add it to `scripts/recipe-indexer/data/channels.json`:
   ```json
   [
     { "handle": "@KabitasKitchen", "language": "hi" }
   ]
   ```

---

## 3. Commands to Run

From the project root (`/Users/hemanths/Programs/rasoisakhi-dashboard`):

- **Test cheaply on 5 videos first:**
  ```zsh
  npm run recipes:test
  ```
- **Preview without calling Gemini (`--dry-run`):**
  ```zsh
  npm run recipes:index -- --dry-run
  ```
- **Full index run:**
  ```zsh
  npm run recipes:index
  ```
- **Monthly refresh (only new/changed videos, removes deleted ones):**
  ```zsh
  npm run recipes:refresh
  ```
- **Optional `--deep` mode (sends up to 30 low-confidence `needsReview` YouTube links to Gemini video understanding):**
  > **Cost warning:** Video understanding uses many more tokens than text-only extraction. Run `npm run recipes:index` first, check the report, and only use `--deep` if needed:
  ```zsh
  npm run recipes:index -- --deep
  ```

---

## 4. Output & Report

- **Web app index:** `public/data/recipeIndex.json`
- **Summary report:** `scripts/recipe-indexer/recipes-report.txt` (shows channels processed, videos found, recipes kept, skipped counts, quota used, and top 20 ingredients).
