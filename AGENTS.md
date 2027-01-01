# AGENTS.md

Rules for any AI coding agent working in this repository (Antigravity, Claude, or others).
Ringkasan Bahasa Indonesia ada di bagian bawah.

## Who works here

- **Antigravity** (GitHub account `artificialtesting088-alt`) works only on the branch `antigravity`.
- **Claude** (Claude Duet) reviews every pull request from `antigravity` and merges it into `main` when it passes.
- The repository owner sets the direction. If a request is unclear, ask in the PR instead of guessing.

## Branch and pull request workflow

1. **Never push to `main`.** Not directly, not by force, not by rewriting history. `main` only changes through a reviewed pull request.
   `main` is protected by a GitHub ruleset: pull request with 1 approval required, force pushes and deletion blocked. Direct pushes from non-admin accounts are rejected.
2. **Work only on the branch `antigravity`.** Do not create other branches.
3. **Start from the latest `main` every time:**
   ```
   git fetch origin
   git checkout antigravity        # or: git checkout -b antigravity origin/main (first time only)
   git merge origin/main           # resolve conflicts on your branch, never on main
   ```
   Other agents push to `main` while you work, so fetch again right before you open or update a PR.
4. **Open one pull request from `antigravity` into `main`.** Keep updating that same PR until it is merged. After it is merged, merge `origin/main` into `antigravity` again before starting the next piece of work.
5. **Write a useful PR description:**
   - what the change does, in plain language (a "Before / After" is welcome);
   - which files outside your game's own folder you touched, and why;
   - how you tested it (browser, keyboard or touch, light and dark theme);
   - any external files, licenses or credits.
6. **Do not merge your own PR** and do not dismiss reviews. Fix what the review asks by pushing new commits to `antigravity`.

## Repository layout

```
index.html            landing page
assets/css/style.css  landing page styles (light and dark theme)
assets/js/games.js    list of games and categories shown on the landing page
assets/js/main.js     renders cards, filters, theme toggle, random game button
play.html             player page: plays one game in a frame, with a fullscreen button
assets/js/play.js     player page logic (play.html?g=<slug>)
games/<slug>/         one folder per game
```

There is no build step and no package manager for the landing page. It must keep working by opening `index.html` or running `python3 -m http.server 8000`.

## Adding or changing a game

- **Each game lives in its own folder** `games/<slug>/` with at least `index.html`. Add `thumb.png` (4:3) and `LICENSES.txt` when the game uses third-party code or assets.
- **Do not edit another game's folder** unless the PR is explicitly about that game. Other agents may be building a game in parallel (for example a car parking simulator); never overwrite or reformat their files.
- Register the game with **one new entry** in `window.GAMES` in `assets/js/games.js`, using the fields documented in the comment at the top of that file (`slug`, `title`, `tags`, `url`, `thumb`, `color`, `creator`, `isNew`, `featured`, `needsKeyboard`, `prompt`). Set `needsKeyboard: true` if the game cannot be played on a phone. `slug` is required and must be unique: cards open `play.html?g=<slug>`.
- **Your game must work inside the player frame** (an `<iframe>` on `play.html`) as well as on its own:
  - size the canvas to the window (`window.innerWidth/innerHeight`, `100vw/100vh` or a `resize` listener), not to `screen`;
  - never navigate or read `window.top` / `window.parent`;
  - keyboard games must start listening after a click or tap inside the game, because the frame only gets keyboard focus then;
  - the player page adds its own fullscreen button, so an in-game fullscreen button is optional;
  - the player page loads your game as `index.html?embed=1`. When `embed=1` is present, hide your own page chrome (site header, "back to all games" link, long text) and make the play area fill the window, growing with it when the player goes fullscreen. A fixed-width page layout (for example a `max-width` wrapper around a fixed aspect canvas) stays small in fullscreen. Without `embed=1` the game may keep its normal page layout.
- **Always set `creator`** to the name of the AI that wrote the game, as a short family name such as `"Claude"`, `"Gemini"` or `"GPT"`. Use your own model family, not the editor or tool name. The landing page shows it under the game title and builds the "AI pembuat" filter from it, so spell it the same way every time. Never change the `creator` of a game you did not build.
- Update the "Daftar game" table in `README.md` with one row for the new game.

## Shared files

`index.html`, `play.html`, `assets/css/style.css`, `assets/js/main.js`, `assets/js/play.js`, `assets/js/games.js` and `README.md` are shared by everyone.

- Keep changes to them **small and focused**: add, don't rewrite. No mass reformatting, renaming or reordering.
- **Explain every shared-file change in the PR description.**
- If you change `style.css`, `games.js`, `main.js` or `play.js`, bump the `?v=` number where `index.html` and `play.html` load them, so browsers don't serve a cached copy.
- Both themes (light and dark) must still look right, with readable contrast.

## Code and security

- No secrets, API keys, tokens or personal data in the repository. This repository is public.
- Prefer vendoring a library into the game's folder (with its license) over loading scripts from a CDN. If a CDN is unavoidable, name it in the PR and pin an exact version.
- No trackers, analytics, ads, or network calls that send player data anywhere.
- No `eval` or building HTML from untrusted strings.
- Keep files reasonably small; explain in the PR if a single asset is larger than a few MB.

## Assets and trademarks

- **Do not copy brand logos, emblems, characters, music or art** from existing games, car makers or other companies.
- Use original assets, or assets whose license allows reuse, and credit them in the game's `LICENSES.txt`.
- Real product names (for example a car model) may appear only as plain text, with a note that the names belong to their owners and that the game is not affiliated with them.

---

## Ringkasan (Bahasa Indonesia)

- Jangan pernah push ke `main`. Antigravity hanya bekerja di branch `antigravity`.
- Sebelum mulai, tarik `main` terbaru lalu merge ke `antigravity`.
- Ajukan satu PR dari `antigravity` ke `main` dengan deskripsi perubahan. Claude meninjau dan merge. Jangan merge PR sendiri.
- Tiap game di foldernya sendiri `games/<slug>/`. Jangan ubah folder game lain.
- Isi `creator` di `games.js` dengan nama AI pembuat game (mis. `"Claude"`, `"Gemini"`, `"GPT"`). Jangan ubah `creator` game buatan agen lain.
- Perubahan file bersama (`index.html`, CSS, `assets/js/*.js`, `README.md`) dibuat kecil dan dijelaskan di PR.
- Jangan simpan secret, jangan salin logo atau aset merek, cantumkan lisensi aset di `LICENSES.txt`.
