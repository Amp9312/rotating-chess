/* ------------------------------------------------------------------
 * Created by QWEN
 *
 * Normal Chess mode: rooms created from the easter-egg home
 * page carry standardChess: true. The engine must then
 *   - never rotate the board, and
 *   - apply the standard automatic draw rules (threefold
 *     repetition and the 50-move rule end the game without a
 *     claim),
 * while rotating rooms keep their existing behavior.
 * ------------------------------------------------------------------ */

import {
    describe,
    expect,
    it,
} from "vitest";

import {
    initialGameState,
} from "../src/initialGameState";

import {
    makeMove,
} from "../src/game/rules";

import type {
    GameState,
} from "../src/types";


function standardState(): GameState {
    return {
        ...structuredClone(initialGameState),
        standardChess: true,
    };
}


function move(
    state: GameState,
    from: any,
    to: any
): GameState {

    const result =
        makeMove(
            state,
            from,
            to
        );

    expect(
        result.type
    ).toBe("move");

    if (result.type !== "move") {
        throw new Error(
            `Expected ${from} → ${to} to be legal`
        );
    }

    return result.gameState;
}


describe("Normal Chess board rotation", () => {

    it("never rotates, even after five completed rounds", () => {

        /*
         * Five completed rounds are about to finish: the
         * state is set up on Black's move with four rounds
         * already completed, so this Black move is the tenth
         * half-move of the fifth round.
         */
        let state =
            standardState();

        state = {
            ...state,
            turn: "black",
            completedRounds: 4,
        };

        state =
            move(
                state,
                "e7",
                "e5"
            );

        expect(
            state.completedRounds
        ).toBe(5);

        expect(
            state.rotation
        ).toBe(0);

        /*
         * No rotation records were appended either.
         */
        expect(
            state.moveHistory.filter(
                record => record.kind === "rotation"
            ).length
        ).toBe(0);
    });


    it("rotates a regular room at five completed rounds", () => {

        /* Control: the same setup without the flag still
         * turns the board. */
        let state = {
            ...structuredClone(initialGameState),
            turn: "black" as const,
            completedRounds: 4,
        };

        state =
            move(
                state,
                "e7",
                "e5"
            );

        expect(
            state.rotation
        ).toBe(90);
    });

});


describe("Normal Chess automatic draws", () => {

    /*
     * A knight shuffle (Nb1-c3-b1 / Nb8-c6-b8) restores the
     * initial position without touching castling rights, so
     * after the fourth Nb8-equivalent the initial position
     * has occurred three times.
     */
    function playKnightShuffle(state: GameState): GameState {
        let next = state;

        const shuffle: Array<[string, string]> = [
            ["b1", "c3"],
            ["b8", "c6"],
            ["c3", "b1"],
            ["c6", "b8"],
            ["b1", "c3"],
            ["b8", "c6"],
            ["c3", "b1"],
            ["c6", "b8"],
        ];

        for (const [from, to] of shuffle) {
            next = move(next, from, to);
        }

        return next;
    }


    it("draws automatically on threefold repetition", () => {

        const state =
            playKnightShuffle(
                standardState()
            );

        expect(
            state.status
        ).toBe("draw");

        expect(
            state.endReason
        ).toBe("threefold_repetition");
    });


    it("does not auto-draw a rotating room on threefold", () => {

        /* Control: the same shuffle in a regular room leaves
         * the game playable (threefold is claimable there,
         * not automatic). */
        const state =
            playKnightShuffle(
                structuredClone(initialGameState)
            );

        expect(
            state.status
        ).toBe("playing");

        expect(
            state.endReason
        ).toBe(null);
    });


    it("draws automatically at the 50-move threshold", () => {

        let state = {
            ...standardState(),
            halfMoveClock: 100,
        };

        /* A quiet knight move pushes the clock past 100. */
        state =
            move(
                state,
                "g1",
                "f3"
            );

        expect(
            state.status
        ).toBe("draw");

        expect(
            state.endReason
        ).toBe("fifty_move_rule");
    });


    it("does not auto-draw a rotating room at 50 moves", () => {

        /* Control: rotating rooms keep the claim-based
         * threshold (automatic only at 75 moves). */
        let state = {
            ...structuredClone(initialGameState),
            halfMoveClock: 100,
        };

        state =
            move(
                state,
                "g1",
                "f3"
            );

        expect(
            state.status
        ).toBe("playing");

        expect(
            state.endReason
        ).toBe(null);
    });

});