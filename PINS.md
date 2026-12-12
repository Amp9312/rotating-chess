# Pinned questions

Open questions parked during feature development, awaiting answers.
Development on a pinned feature stays paused until the question is answered.

---

## PIN 1 — Navicon turn indicator — ✅ RESOLVED & IMPLEMENTED

**Original question:** the app has no navicon (hamburger menu); did you
mean the favicon, or should a menu be built?

**Answer (2026-12-11):** "i did mean favicon (navicon was a freudian
slip)." Desired look: "just like a red dot over the regular favicon."

**Implementation:**
- No new image asset was needed: `src/faviconAlert.ts` fetches the
  existing `public/favicon.svg`, injects a red dot (white-ringed
  circle, top-right corner) before its closing tag, and serves the
  result to `<link rel="icon">` as a Blob URL. Restores the original
  href when the dot is not wanted.
- `src/game/turnAlert.ts` holds the pure decision logic
  (`shouldShowTurnDot`, tested in `tests/turnAlert.test.ts`):
  dot shows only when a game is connected, the local user is a seated
  player (not a spectator), the game is active ("playing" or "check"),
  and it is the player's color to move.
- Edge-case note (no-pin decision): when you are seated as White and
  create the game, the dot shows immediately — it IS your turn, even
  though the opponent has not moved yet. As Black (or any joiner), the
  dot appears exactly when the opponent has moved. Single player: the
  dot shows whenever it is the human's (White's) turn.

---

## Decisions made without pinning (veto welcome)

These were ambiguous but had an obvious default, so they were
implemented rather than parked:

- **Move sound asset:** drop your recording at
  `public/sounds/move.mp3`. Until a file exists, a quiet synthesized
  "thud" placeholder plays so the feature is demoable now. The sound
  plays for *every* move (yours and the opponent's), matching a
  physical board. Promotion completion is silent (the pawn-arrival
  move already made a sound).
- **Board flip scope:** the flip applies to the player seated as
  Black. Spectators and the PGN replay view keep the standard
  White-at-the-bottom perspective (no player color to orient around).
  Single-player games were unaffected at the time (the human was
  always White) — **amended 2026-12-11:** the solo picker now lets
  the human choose Black, and the flip follows the seated color
  there too, exactly as in ranked play.
- **Replay scope (amended 2026-12-11):** reachable from the home
  screen only; supports the app's own PGN export (rotation comments
  validated, variations and `[FEN]` tags rejected since the engine
  always starts from the standard position).
  - **Game-mode toggle:** per your request, the replay viewer has a
    "Board rotation" toggle, **on by default**.
    - **On:** rotating-chess replay — board turns 90° every five
      completed rounds; rotation comments validated.
    - **Off:** standard-chess replay — the board never rotates and
      every move is validated with standard chess geometry, so
      ordinary chess PGNs play back. Implemented by freezing the
      engine's rotation (`makeMove` option `freezeRotation`), reusing
      the engine's own rules instead of duplicating them.
    - Mismatch guidance: a rotating PGN loaded with the toggle off
      errors at the rotation comment ("Turn 'Board rotation' on");
      a standard game loaded with the toggle on stops at the first
      post-rotation move and the error suggests turning rotation off.
  - **Caveat:** PGNs from *standard* chess sources replay fine in
    rotating mode only up to the first rotation (move 10). After the
    board turns 90°, pawn geometry follows the *physical* board, so
    ordinary moves like "dxc6" may be illegal there — use the toggle.
    The app's own exports always replay exactly, rotations included.
- **Solo opponents are characters with flavor ELOs (2026-12-11):**
  the single-player picker offers a roster (`src/game/characters.ts`)
  — Neo (≈300, the original goldfish model, byte-for-byte the old
  behavior) and Joey (≈600, "trained by his grandfather"). The ELO
  numbers are flavor labels for hand-tuned strength profiles in
  `src/game/ai.ts`, not engine ratings; no rating math anywhere.
  - **Joey's model:** 7% blunder rate (vs Neo's 18%), ±35cp noise
    (vs ±70), a one-move hang check (a move landing on a square
    attacked by a *cheaper* enemy piece is penalized by the full
    piece value), and opening principles for the first six moves
    per side (knights/bishops off the back rank, early castling —
    all on logical squares, so color- and rotation-safe).
  - **Color choice:** the human picks White or Black in the picker;
    the bot takes the other side and opens the game itself when it
    is White (timer scheduled at room creation; the authenticate
    self-heal covers lost timers). A bot seat holds no session
    token — a real UUID can never match the empty bot token.
  - **Seat-theft fix:** joining a solo room used to hand the second
    session the empty Black seat, letting an outsider hijack the
    bot's game. Solo joiners are now spectators, always.
  - **Portraits:** placeholder SVGs ship at `public/portraits/`
    (see its README). When the asprite art lands, drop files at the
    same paths or update each character's `portraitUrl` — one field
    per character, nothing else to touch.
  - **Taglines** (the dispositions) live as tooltips on the picker
    avatars and the in-game opponent card; no other UI real estate.