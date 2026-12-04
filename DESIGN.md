# DailyDigits — Design Notes

## One-liner
A daily number-deduction game: everyone in the world gets the **same secret 4-digit code** each day, six tries to crack it, with Wordle-style per-digit feedback, a streak to protect, and an emoji result grid built for sharing.

## How to play
- The code is 4 **unique** digits (leading zero allowed — it's a code, not a number).
- Type a guess, hit Enter. Each digit is marked:
  - 🟩 right digit, right spot
  - 🟨 right digit, wrong spot
  - ⬛ not in the code
- Repeated digits in a guess are scored with the standard two-pass rule (matches are consumed first), so feedback is never misleading.
- Win in ≤6 tries to extend your streak; a loss resets it. New puzzle at local midnight.
- After the game, one tap copies a spoiler-free share text:

  ```
  DailyDigits 2026-12-04 · 4/6 · 🔥3
  🟨⬛🟩⬛
  🟩🟨⬛⬛
  🟩🟩🟨🟨
  🟩🟩🟩🟩
  ```

## Why this fits Reddit "Game of the Day"
- **Same puzzle for everyone, daily** — the date seed means the whole subreddit is solving one identical code, which is what makes comment threads ("got it in 3, the second digit was brutal") work.
- **1–3 minutes per session** — one board, one numpad, no instructions needed beyond three emoji.
- **Streak + share grid** — the two proven retention/virality mechanics of daily games, in a format native to Reddit posts.
- **Spoiler-free sharing** — the emoji grid reveals nothing, so posting results in the daily thread is safe.

## Current prototype (this folder)
- Pure static front end: `index.html` + `style.css` + `game.js`, no build step, no dependencies.
- Puzzle derived from the local date via FNV-1a hash + mulberry32 PRNG shuffle — deterministic, so every player on the same date gets the same code.
- Progress, stats (played / win % / streak / best streak / guess distribution) persist in `localStorage`; an unfinished game resumes on reload; a finished game is locked for the day.
- On-screen numpad + physical keyboard support; dark theme; 420px max width, phone-portrait friendly.

## Porting to Devvit Web — key points
1. **Same web bundle, new shell**: Devvit Web runs a standard web app inside a post webview. Keep `index.html/style.css/game.js` as the client; add the Devvit app scaffold (`devvit.json` / `@devvit/web`) and load the client in the webview entry point.
2. **Move the puzzle seed server-side**: generate the daily code on the Devvit server from the UTC date (same hash+PRNG algorithm) and serve it via an endpoint — never ship the answer logic's seed inputs alone to the client, or the answer is one `view-source` away. Client asks the server to score each guess (or receives a signed puzzle token), server returns 🟩🟨⬛ per digit.
3. **Replace localStorage with server state**: per-user game state, streaks and stats belong in Devvit **Redis** (keyed by user ID + date). This also prevents "clear storage, replay the day" streak farming.
4. **Use the Reddit identity**: Devvit provides the current user — display username/avatar in results, no separate login.
5. **Daily post automation**: a Devvit scheduler trigger creates the daily game post at midnight; results thread = the post's comments. The share button should offer "post my grid as a comment" (via Devvit API) in addition to clipboard copy.
6. **Leaderboard**: store finish results (win, #guesses, timestamp) in a Redis sorted set per day → "today's fastest solvers / solved in 1" flair in the post. Keep it optional and read-only for v1.
7. **Keep the client dumb and offline-tolerant**: webview posts can be opened on spotty connections; bundle everything (no external fonts/CDN), total payload stays tiny (~15 KB here).

## Demo video script outline (60–90 seconds)
- **0:00–0:08 — Hook.** Screen: the game post in a subreddit feed. VO/text: "What if the whole subreddit got ONE puzzle a day?" Tap the post, game opens full-screen.
- **0:08–0:25 — The game.** Type a first guess on the numpad; tiles flip 🟨⬛🟩⬛. Caption: "Four digits. Six tries. Green = right spot, yellow = wrong spot."
- **0:25–0:45 — The solve.** Two more guesses, narrowing down; final guess all 🟩. Confetti moment, "Solved in 4/6", streak flame ticks from 🔥2 to 🔥3.
- **0:45–1:00 — The share.** Tap Copy Result, paste the emoji grid into the post comments, next to other players' grids. Caption: "No spoilers. Just bragging rights."
- **1:00–1:15 — The loop.** Show the "Next in 07:42:10" countdown and a calendar of streaks. VO/text: "New code at midnight. Don't break the streak."
- **1:15–1:25 — Close.** Logo card: "DailyDigits — one code, everyone, every day." Subreddit name + "play today's puzzle" end card.

## Known prototype limitations (fine for v1 judging build)
- Answer is derivable from client code (acceptable locally; fixed by server-side scoring in the Devvit port, see above).
- Streak is per-device (localStorage) until the port.
- No sound/haptics yet; tile flip animation is a simple pop.
