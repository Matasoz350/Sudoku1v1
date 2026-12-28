# Sudoku1v1

Sudoku Duel is an invite-only two-player Sudoku race. Both players press Ready, see the same countdown, and receive the same puzzle. The server awards the win to the first player whose final correct entry it accepts. Each player gets a private board and a live count of their opponent’s correctly filled tiles.

The host chooses Easy, Medium, Hard, Expert, Master or Extreme. Select a tile to highlight its row, column, box and matching digits. Incorrect entries stay red. Pencil toggles candidate digits, Erase clears a tile, and Undo restores an edit. Mistakes still count after undo. Every third mistake triggers a personal cooldown of 10s, 30s, 1m, 1m30s, 2m, 3m, 4m, 5m, 10m, 15m, then 20m and five additional minutes per penalty after that. The result dialog compares both players’ correct tiles, mistakes and cooldowns. Refreshing or reconnecting in the same browser restores the seat, board and penalty. To play against yourself, use two different browser profiles or a private window.

## Puzzle difficulty

Each level draws from 32 independently generated, uniquely solvable puzzles. Shuffling digits, rows, columns and orientation preserves the logical steps. Grading runs offline so starting a game stays fast.

| Level | Hardest step used by the grader |
| --- | --- |
| Easy | Naked singles |
| Medium | Hidden singles |
| Hard | Locked candidates |
| Expert | Naked or hidden subsets |
| Master | Two rounds of advanced patterns such as X-Wings, kites or XY-Wings |
| Extreme | Four to six rounds of forcing chains |

The grader exhausts simpler moves before trying harder ones. It also limits the number of passes and filters out borderline puzzles. See `scripts/grade-puzzles.mjs` for the acceptance rules. Run `node scripts/build-puzzles.mjs` to regenerate the bank and `node --test test/difficulty.test.mjs` to verify it.

## Continue a solo game

Sign in with the same profile on both devices. Start a regular online solo puzzle on either device and choose **Continue game** on the other to resume the same board, notes and timer. Starting a new puzzle replaces the profile’s previous save. Completing the newest puzzle clears Continue without restoring an older puzzle.

For puzzles started before this update, open the home screen once on the original device while signed in. Guest and offline saves stay on their original device. Daily challenges and multiplayer rooms are separate from regular solo saves.

## Publish from this repository

1. In Cloudflare Workers & Pages, create a Worker by importing this GitHub repository. Use the Free plan and select the main branch.
2. Use the Worker name `sudoku-duel`. Leave the root directory at the repository root and the build command empty. Set the deploy command to `npx wrangler deploy`.
3. Deploy, open the resulting workers.dev address, choose **Challenge a friend**, and copy the invite link. The Worker serves the web page and the multiplayer room at the same address.

For a GitHub Pages address as well, set `window.SUDOKU_SERVER` in `docs/config.js` to your deployed Worker’s public HTTPS address. In GitHub Settings → Pages, publish from branch `main`, folder `/docs`. The server address is public and requires no API key.

## Run locally

With Node.js 22 or newer installed, run `npx wrangler dev` in the repository and open the local address it prints. Run `node --test` to check the competitive rules.

## Project layout

- `docs/` contains the responsive interface, keyboard controls and WebSocket client.
- `server/race.mjs` deals randomized transformations of unique-solution puzzles and applies the match rules.
- `server/worker.mjs` handles room connections, keeps the solution on the server and saves state in a SQLite-backed Durable Object.
- `wrangler.jsonc` configures the static files and the multiplayer service.
