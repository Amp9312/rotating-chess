/* ------------------------------------------------------------------
 * Created by QWEN
 *
 * Turn-alert favicon — decision logic.
 *
 * When the opponent has moved and it is YOUR turn, the browser
 * tab's favicon gets a red dot over the regular logo, so the
 * game is visible even with the tab in the background.
 *
 * This file is PURE logic (no browser APIs): the Cloudflare
 * Worker's tsconfig also compiles src/game. The favicon
 * swapping itself lives in src/faviconAlert.ts.
 * ------------------------------------------------------------------ */

import type {
    Color,
    GameState,
    PlayerRole,
} from "../types";

/**
 * Decides whether the favicon should show the red "your turn"
 * dot for the local user.
 *
 * True only when ALL of these hold:
 *
 *   - a game is connected (`gameState` is not null),
 *   - the local user is a seated player, not a spectator,
 *   - the game is still active ("playing" or "check" — a
 *     finished game has no next turn to announce),
 *   - it is the player's own color to move.
 */
export function shouldShowTurnDot(
    gameState: GameState | null,
    playerRole: PlayerRole | null,
    playerColor: Color | null
): boolean {
    if (!gameState) {
        return false;
    }

    if (playerRole !== "player") {
        return false;
    }

    if (!playerColor) {
        return false;
    }

    if (
        gameState.status !== "playing" &&
        gameState.status !== "check"
    ) {
        return false;
    }

    return gameState.turn === playerColor;
}