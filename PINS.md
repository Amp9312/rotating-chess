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
  behavior, byte-for-byte the old
  behavior) and Joey (≈600, "trained by his grandfather"); Gambit
  (≈1000) is documented below. The ELO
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
- **Information page (2026-12-11):** the home menu's "Information"
  pill opens an about page (credits — developed by Amp, version 3.0,
  how to play, special rules, the PGN player, and the opponent
  roster with bios). Bios live in the roster's `bio` field beside
  the `tagline`, so a new character shows up there automatically.
  Rule text was verified against the engine: non-pawns move by
  standard geometry on the logical squares (rotation-invariant);
  pawns advance in screen space (top for White, bottom for Black),
  so after a rotation they can march across the board relative to
  the armies.
- **Home menu layout (2026-12-11):** the Information pill is a
  full-width row closing the solo group at every screen size —
  title on top, matched-play pair, solo pair, Information as a
  "bottom bun". The two solo buttons share a row (wrapping flex),
  so the wide button always gets its own line. The PGN-player
  paragraph does not pre-warn about the rotation-on failure mode;
  the replay error message already teaches the toggle. Characters
  also carry a `nickname` epithet tag ("Neo the Clown Fish",
  "Joey the Kid"), shown on the information page in place of
  the plain name (never twice). The page closes with a ko-fi
  tip-jar link — the author's ask, not a revenue feature.
  - **Hot patch (2026-12-12, v3.1):** on narrow screens
    (<560px) the Information button rendered as a third
    column — the bare `.home-solo-full` rule (0,1,0) lost
    the specificity battle against `.home-group-solo >
    button` (0,1,1). The full-width rule now carries the
    parent selector and wins at every width; the desktop
    media-query duplicate was removed as redundant.
- **Gambit the Cat (2026-12-12):** the third solo character,
  flavor ELO ≈1000 — "reasonably challenging, without needing
  grandmaster or Stockfish expertise." Hand-tuned profile in
  `src/game/ai.ts`:
  - **Two-ply search:** scores the cat's move plus the
    opponent's BEST reply (minimax over material). Checkmate
    scores as a flat win (100000) and stalemate as a flat draw
    (0), both exact — a check enumerates every reply; quiet
    positions verify "no reply at all" with a full count.
  - **Performance:** quiet replies change no material, so
    their leaf is just the post-move balance (no simulation);
    capture replies are pre-filtered by raycast to pieces that
    can actually capture; promotions and en passant are priced
    explicitly. A self-play game runs ~4x faster than the naive
    enumeration.
  - **Flower-pot mercy:** 2.5% blunder rate, but the blunder
    may only knock over a MINOR piece (≤ bishop) onto a square
    a cheaper enemy piece punishes — never the queen. With no
    such pot on the board it falls back to any move.
  - **Bait instinct:** +30 for landing a piece where a cheaper
    enemy piece can take it while our own piece defends it —
    candy with the recapture waiting. The reply extension
    prices defended captures through the cat's best recapture,
    so the offer is only "sweet" when the line truly is.
  - Inherits Joey's opening principles; castling bonus +40
    (vs 25), noise ±15cp. `safetyCheck` is unnecessary at
    depth 2 — the reply search prices hangs itself.
  - Placeholder portrait at `public/portraits/gambit.svg`
    awaits the final art (same swap rule as the others).
  - Tests: data-driven roster/legality/self-play coverage plus
    three behavior tests — mate-in-one discovery, reply-search
    hang avoidance, and the bait instinct (pinned candy).
- **Versioning policy (2026-12-12):** `APP_VERSION` in
  `src/components/InfoPanel.tsx` tracks every shipped fix as a
  patch bump (3.1, 3.2, …) — each fix commit bumps it; no
  separate chore commits. The author decides when the number
  breaks into a new major/minor point; until told otherwise,
  fixes bump the patch digit only.
- **Promotion dialog placement (2026-12-12, v3.2):** the dialog
  is rendered inside `.board-column`, directly under the board
  stage. As a sibling of the two `.game-layout` columns it was
  grid-auto-placed into row 2 — under the taller sidebar's move
  history on desktop — and the mobile flex `order` values moved
  it away from the board entirely. Column membership fixes both
  layouts at once; the mobile max-width/wrap rules were already
  descendant-based and needed no changes.
- **Room-code sharing (2026-12-12, v3.4):** the server already
  mints 8-char uppercase hex room codes ("Short room code for
  users to share"), but the sharing UX was a plain sidebar label
  plus a `window.prompt` popup. Two client-only fixes:
  - **Room-code chip + Copy:** the session panel relabels
    "Game ID" → "Room code" for matched games and renders the
    code as a monospace chip with a Copy button (the PGN copy's
    clipboard pattern, fallback included). Solo rooms keep the
    "Single player" label and get no copy button — their codes
    are not joinable for play.
  - **Inline join panel:** the home menu's "Join Game" opens a
    styled panel (solo-picker conventions): auto-uppercasing
    monospace input (1.3rem — no mobile zoom), client-side
    shape validation matching the server regex, inline
    `role="alert"` errors, solid primary Join + outlined pill
    Back. The invite-link idea (`?game=CODE`) was considered
    and deferred; spoken-alphabet codes were rejected as
    unnecessary backend churn.
- **Accessibility audit (2026-12-12, v3.5):** full WCAG
  2.1 AA contrast pass over every color pair in the app
  (index.css, App.css, ChessBoard.css, board rendering).
  Root cause of the "black title on mobile" bug: the Vite
  scaffold's index.css styled `h1`/`h2` with `var(--text-h)`,
  which is near-black (#08060d) under a light-mode OS —
  1.24:1 on the app's dark #202020 background. The app is
  dark in every theme; only the headings followed the OS.
  Fixes, all measured after the change:
  - headings inherit the app's white again (scaffold color
    rule removed): 16.29:1 on the page, 12.63:1 on panels;
  - rematch panel restyled from the scaffold's translucent
    `--social-bg`/`--accent` vars (a light-mode OS turned it
    into a gray slab: white text 3.47:1, purple primary
    button 4.39:1 light / 2.64:1 dark, purple focus ring
    1.23:1) to the app's panel conventions — #333 background,
    white text, #aaa labels, #444 solid primary + outlined
    secondary, #888 focus rings and select border;
  - pieces: both sides render the solid Unicode glyph set
    (shape codepoints are color-agnostic) — white = #fff
    fill + #111 text-stroke outline (the classic white-
    piece look), black = #111 fill; they previously
    inherited white, and the hollow white glyphs the AA
    stroke was applied to measured 1.37:1 on light squares.
    Outline/fill measures 13.76:1 vs light squares,
    5.99:1 vs dark ones;
  - interactive control borders standardized at #888 (4.60:1
    on the page, 3.56:1 on panels; the old #555/#666/#777
    ranged 1.69–2.84:1 vs the 3:1 SC 1.4.11 minimum). Leave
    Game keeps its red identity at #b87373 (3.45:1). Panel
    and list container borders stay #555 — containers are
    not controls;
  - rotation-toggle checkbox accent #1e3a8a → #3b82f6
    (checked fill 1.57:1 → 4.43:1);
  - board square coordinates (debug-only overlays,
    aria-hidden) left as-is and documented in
    ChessBoard.css: 4.5:1 is unreachable on the dark squares
    (pure white caps at 3.15:1 against #b58863).
  Everything else passed and was left alone: secondary grays
  #999–#ddd (4.6–12:1), error reds (7.4:1), rotation blues
  (7.3–9.6:1), connection dots (3.7–6.8:1), placeholder
  (4.60:1), and the four documented board highlights
  (3.03–13.76:1).