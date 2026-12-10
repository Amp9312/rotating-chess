/* ------------------------------------------------------------------
 * Created by QWEN
 *
 * Tests for the beginner-strength computer opponent: legality,
 * free-material capture rate, terminal positions, and a
 * self-play smoke game.
 * ------------------------------------------------------------------ */

import { describe, expect, it } from "vitest";

import { initialGameState } from "../src/initialGameState";

import { chooseAiMove } from "../src/game/ai";

import {
    getLegalMoves,
    makeMove,
} from "../src/game/rules";

import { promotePawn } from "../src/game/promotion";

import type { GameState, Square } from "../src/types";

function legalMoveSet(state: GameState): Set<string> {
    const set = new Set<string>();

    for (const piece of state.pieces) {
        for (const to of getLegalMoves(piece, state)) {
            set.add(`${piece.square}->${to}`);
        }
    }

    return set;
}

describe("computer opponent", () => {
    it("always returns a legal move", () => {
        const legal = legalMoveSet(initialGameState);

        for (let i = 0; i < 60; i++) {
            const move = chooseAiMove(initialGameState);

            expect(move).not.toBeNull();

            expect(
                legal.has(`${move!.from}->${move!.to}`)
            ).toBe(true);
        }
    });

    it("takes a hanging queen most of the time", () => {
        // Black to move; the white queen sits undefended on
        // d5 and the black queen can capture it.
        const state: GameState = {
            ...initialGameState,
            pieces: [
                {
                    id: "wk",
                    type: "king",
                    color: "white",
                    square: "e1",
                    hasMoved: false,
                },
                {
                    id: "wq",
                    type: "queen",
                    color: "white",
                    square: "d5",
                    hasMoved: false,
                },
                {
                    id: "bk",
                    type: "king",
                    color: "black",
                    square: "e8",
                    hasMoved: false,
                },
                {
                    id: "bq",
                    type: "queen",
                    color: "black",
                    square: "d8",
                    hasMoved: false,
                },
            ],
            turn: "black",
            moveHistory: [],
        };

        const trials = 40;

        let taken = 0;

        for (let i = 0; i < trials; i++) {
            const move = chooseAiMove(state);

            if (move && move.to === "d5") {
                taken++;
            }
        }

        // With an 18% blunder rate over ~20 quiet queen
        // moves, the capture should still land in most
        // trials; the floor leaves wide statistical margin.
        expect(taken).toBeGreaterThanOrEqual(26);
    });

    it("returns null when there are no legal moves", () => {
        // Fool's mate: 1.f3 e5 2.g4 Qh4#
        let state = initialGameState;

        const seq: Array<[Square, Square]> = [
            ["f2", "f3"],
            ["e7", "e5"],
            ["g2", "g4"],
            ["d8", "h4"],
        ];

        for (const [from, to] of seq) {
            const result = makeMove(
                state,
                from,
                to
            );

            expect(result.type).not.toBe("invalid");

            state = result.gameState;
        }

        expect(state.status).toBe("checkmate");

        expect(chooseAiMove(state)).toBeNull();
    });

    it("plays a clean self-play game", () => {
        let state = initialGameState;

        let plies = 0;

        while (
            plies < 120 &&
            (state.status === "playing" ||
                state.status === "check")
        ) {
            const move = chooseAiMove(state);

            if (!move) {
                break;
            }

            const result = makeMove(
                state,
                move.from,
                move.to
            );

            expect(result.type).not.toBe("invalid");

            state = result.gameState;

            if (result.type === "promotion") {
                state = promotePawn(
                    state,
                    result.square,
                    "queen"
                );
            }

            plies++;
        }

        // 120 plies of beginner play should always produce
        // real games, never an immediate stall.
        expect(plies).toBeGreaterThan(20);
    });
});