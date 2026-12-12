/* ------------------------------------------------------------------
 * Created by QWEN
 *
 * Move sound — decision logic.
 *
 * The sound plays for every move that lands on the board —
 * the player's own and the opponent's — like moves on a physical
 * board.
 *
 * This file is PURE logic (no browser APIs): the Cloudflare
 * Worker's tsconfig also compiles src/game, and DOM types are
 * not available there. The browser playback lives in
 * src/soundPlayer.ts.
 * ------------------------------------------------------------------ */

import type {
    GameState,
    MoveRecord,
} from "../types";

/**
 * Counts the move records in a history log, ignoring the
 * interleaved board-rotation records (a rotation is not a move
 * and must not trigger a second sound).
 */
export function countMoveRecords(
    history: MoveRecord[] | undefined
): number {
    return (history ?? []).filter(
        record => record.kind === "move"
    ).length;
}

/**
 * Decides whether receiving `next` should play a move sound,
 * given the state previously seen (`previous`).
 *
 * Plays only when a NEW move was recorded. Stays quiet for:
 *
 *   - the first state after connecting or joining mid-game
 *     (`previous` is null — the moves already happened),
 *   - a re-broadcast of the same state (reconnection),
 *   - promotion completion (the record is patched in place, so
 *     the move count does not grow),
 *   - a new game starting (the count resets to zero).
 */
export function shouldPlayMoveSound(
    previous: GameState | null,
    next: GameState
): boolean {
    if (!previous) {
        return false;
    }

    return (
        countMoveRecords(next.moveHistory) >
        countMoveRecords(previous.moveHistory)
    );
}