/* ------------------------------------------------------------------
 * Created by QWEN
 *
 * Tests for the turn-alert favicon decision logic. The DOM
 * side (swapping the <link rel="icon"> href) is not exercised
 * here — the environment is node — but the trigger rules are
 * pure and fully covered.
 * ------------------------------------------------------------------ */

import { describe, expect, it } from "vitest";

import { initialGameState } from "../src/initialGameState";

import { shouldShowTurnDot } from "../src/game/turnAlert";

import type { GameStatus } from "../src/types";

function withStatus(
    status: GameStatus
): typeof initialGameState {
    return {
        ...initialGameState,
        status,
    };
}

describe("turn-alert favicon", () => {
    it("stays off with no game connected", () => {
        expect(
            shouldShowTurnDot(null, "player", "white")
        ).toBe(false);
    });

    it("stays off for spectators", () => {
        expect(
            shouldShowTurnDot(
                initialGameState,
                "spectator",
                "white"
            )
        ).toBe(false);

        expect(
            shouldShowTurnDot(
                initialGameState,
                "spectator",
                null
            )
        ).toBe(false);
    });

    it("stays off when the player has no color", () => {
        expect(
            shouldShowTurnDot(
                initialGameState,
                "player",
                null
            )
        ).toBe(false);
    });

    it("lights up on the player's turn while active", () => {
        /*
         * initialGameState: White to move.
         */
        expect(
            shouldShowTurnDot(
                initialGameState,
                "player",
                "white"
            )
        ).toBe(true);

        expect(
            shouldShowTurnDot(
                withStatus("check"),
                "player",
                "white"
            )
        ).toBe(true);
    });

    it("stays off while the opponent is to move", () => {
        /*
         * initialGameState has White to move, so a seated
         * Black player sees no dot until White (the opponent)
         * has moved.
         */
        expect(
            shouldShowTurnDot(
                initialGameState,
                "player",
                "black"
            )
        ).toBe(false);
    });

    it("stays off when the game has ended", () => {
        for (const status of [
            "checkmate",
            "stalemate",
            "draw",
        ] as GameStatus[]) {
            expect(
                shouldShowTurnDot(
                    withStatus(status),
                    "player",
                    "white"
                )
            ).toBe(false);
        }
    });
});