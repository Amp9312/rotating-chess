# Move sound recording

Drop your chess-piece move sound here as:

    public/sounds/move.mp3

That exact path/name is used by the app (`src/soundPlayer.ts`).
Any browser-playable format works — if you prefer `.ogg` or
`.wav`, rename the file AND update `MOVE_SOUND_URL` in
`src/soundPlayer.ts`.

Until this file exists, the app plays a quiet synthesized
placeholder thud, so the feature is audible without it.
