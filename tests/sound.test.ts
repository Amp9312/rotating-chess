/* ------------------------------------------------------------------
 * Created by QWEN
 *
 * Tests for the move-sound decision logic. The browser
 * playback side (AudioContext / HTMLAudioElement) is not
 * exercised here — the environment is node — but the trigger
 * rules are pure and fully covered.
 * ------------------------------------------------------------------ */

import { describe, expect, it } from "vitest";

import { initialGameState } from "../src/initialGameState";

import { makeMove } from "../src/game/rules";

import { promotePawn } from "../src/game/promotion";

import {
    countMoveRecords,
    shouldPlayMoveSound,
} from "../src/game/sound";

import type {
    GameState,
    Square,
} from "../src/types";

function play(
    state: GameState,
    from: Square,
    to: Square
): GameState {
    const result = makeMove(state, from, to);

    if (result.type === "invalid") {
        throw new Error(`illegal move ${from}${to}`);
    }

    return result.gameState;
}

/*
 * Plays the first five rounds of the Italian Game, which is
 * exactly enough completed rounds (5) to trigger the first
 * board rotation.
 */
function playFiveRounds(): GameState {
    let state = initialGameState;

    const moves: Array<[Square, Square]> = [
        ["e2", "e4"],
        ["e7", "e5"],
        ["g1", "f3"],
        ["b8", "c6"],
        ["f1", "b5"],
        ["a7", "a6"],
        ["b5", "a4"],
        ["g8", "f6"],
        ["e1", "g1"], // O-O
        ["f8", "e7"],
    ];

    for (const [from, to] of moves) {
        state = play(state, from, to);
    }

    return state;
}

/*
 * A minimal position with a white pawn one step from promoting:
 * white Ke1 + pawn a7 vs black Ke8.
 */
function promotionSetup(): GameState {
    return {
        ...initialGameState,
        pieces: [
            {
                id: "white-king-e1",
                type: "king",
                color: "white",
                square: "e1",
                hasMoved: true,
            },
            {
                id: "white-pawn-a7",
                type: "pawn",
                color: "white",
                square: "a7",
                hasMoved: true,
            },
            {
                id: "black-king-e8",
                type: "king",
                color: "black",
                square: "e8",
                hasMoved: true,
            },
        ],
        turn: "white",
        rotation: 0,
        completedRounds: 0,
        status: "playing",
        lastMove: null,
        halfMoveClock: 0,
        positionHistory: [],
        drawOffer: null,
        winner: null,
        endReason: null,
        moveHistory: [],
        solo: false,
    };
}

describe("move sound", () => {
    it("counts only move records, not rotation records", () => {
        expect(countMoveRecords([])).toBe(0);
        expect(countMoveRecords(undefined)).toBe(0);

        const state = playFiveRounds();

        // 10 moves plus the rotation record appended by the
        // fifth completed round.
        expect(state.moveHistory.length).toBe(11);
        expect(countMoveRecords(state.moveHistory)).toBe(10);
    });

    it("stays quiet before any state has been seen", () => {
        /*
         * Joining or reconnecting mid-game delivers a state
         * full of moves that already happened; those must not
         * click.
         */
        expect(
            shouldPlayMoveSound(null, initialGameState)
        ).toBe(false);

        expect(
            shouldPlayMoveSound(null, playFiveRounds())
        ).toBe(false);
    });

    it("stays quiet when the same state is re-broadcast", () => {
        const state = play(initialGameState, "e2", "e4");

        expect(
            shouldPlayMoveSound(state, state)
        ).toBe(false);
    });

    it("plays when a new move arrives", () => {
        expect(
            shouldPlayMoveSound(
                initialGameState,
                play(initialGameState, "e2", "e4")
            )
        ).toBe(true);
    });

    it("plays exactly once for a move that also rotates the board", () => {
        /*
         * The tenth move appends TWO records (the move and
         * the rotation), but the sound decision counts moves
         * only, so this is a single "move arrived" event.
         */
        const moves: Array<[Square, Square]> = [
            ["e2", "e4"],
            ["e7", "e5"],
            ["g1", "f3"],
            ["b8", "c6"],
            ["f1", "b5"],
            ["a7", "a6"],
            ["b5", "a4"],
            ["g8", "f6"],
            ["e1", "g1"],
            ["f8", "e7"],
        ];

        let state = initialGameState;

        for (const [from, to] of moves) {
            const previous = state;
            state = play(state, from, to);

            expect(
                shouldPlayMoveSound(previous, state)
            ).toBe(true);
        }

        // The final state is rotated.
        expect(state.rotation).toBe(90);
    });

    it("stays quiet while a promotion is completed", () => {
        const before = promotionSetup();

        const promotionResult = makeMove(
            before,
            "a7",
            "a8"
        );

        if (promotionResult.type !== "promotion") {
            throw new Error("expected a promotion result");
        }

        // The pawn's arrival is a move: it clicks.
        expect(
            shouldPlayMoveSound(
                before,
                promotionResult.gameState
            )
        ).toBe(true);

        // Choosing the piece patches the record in place —
        // no new move, no sound.
        const promoted = promotePawn(
            promotionResult.gameState,
            "a8",
            "queen"
        );

        expect(
            shouldPlayMoveSound(
                promotionResult.gameState,
                promoted
            )
        ).toBe(false);
    });

    it("stays quiet when a new game resets the history", () => {
        const finished = playFiveRounds();

        expect(
            shouldPlayMoveSound(
                finished,
                initialGameState
            )
        ).toBe(false);
    });
});
