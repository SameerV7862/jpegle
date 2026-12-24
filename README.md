# jpegle

A daily picture game: see an image, guess the **8 things people search most** about it.

- #1 = 800 pts … #8 = 100 pts. Three wrong guesses and the round ends.
- A new picture every day at local midnight (puzzle #1 = 2026-12-24). 🎲 plays a random practice picture.
- Results share as an emoji grid, and stats and streaks are kept in `localStorage`.

It's a static site (`index.html`, `styles.css`, `app.js`, `puzzles.js`, `img/`) with no build step or dependencies, so it can be hosted anywhere. It's live on GitHub Pages.

## Data

`build/build_puzzles.py` regenerates `puzzles.js` and `img/`:

- **Search terms:** Google Autocomplete suggestions for `"<subject> "`, queried in the US, UK, CA, AU, NZ and IE. Terms are ranked by combined position, must appear in at least 2 markets (this drops local-only noise), and near-duplicates are merged (`lego set` → `lego`, `toys` → `toy`). Autocomplete reflects search popularity, not exact volumes.
- **Pictures:** each subject's Wikipedia lead image, kept only if it's a free-licensed Wikimedia Commons file. Author, license and source are stored per puzzle and shown after each round.

```sh
python3 build/build_puzzles.py   # run from this folder; edit SUBJECTS to add pictures
python3 -m http.server 8000      # preview at http://localhost:8000
```
