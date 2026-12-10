/* ------------------------------------------------------------------
 * Created by QWEN
 *
 * Tests for the move-notation module: SAN generation, move-history
 * shaping, and PGN/FEN export.
 * ------------------------------------------------------------------ */

import { describe, expect, it } from "vitest";

import { initialGameState } from "../src/initialGameState";

import { makeMove } from "../src/game/rules";

import { promotePawn } from "../src/game/promotion";

import {
    buildFen,
    buildPgn,
    toHistoryRows,
} from "../src/game/notation";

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

function sans(state: GameState): string[] {
    return state.moveHistory
        .filter(record => record.kind === "move")
        .map(record => record.san);
}

describe("move notation", () => {
    it("starts with an empty move history and a standard FEN", () => {
        expect(initialGameState.moveHistory).toEqual([]);

        expect(buildFen(initialGameState)).toBe(
            "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/" +
            "RNBQKBNR w KQkq - 0 1"
        );
    });

    it("records simple moves in standard algebraic notation", () => {
        let state = play(initialGameState, "e2", "e4");
        state = play(state, "e7", "e5");
        state = play(state, "g1", "f3");
        state = play(state, "b8", "c6");

        expect(sans(state)).toEqual([
            "e4",
            "e5",
            "Nf3",
            "Nc6",
        ]);
    });

    it("prefixes pawn captures with the source file", () => {
        let state = play(initialGameState, "e2", "e4");
        state = play(state, "a7", "a6");
        state = play(state, "e4", "e5");
        state = play(state, "d7", "d5");
        state = play(state, "e5", "d6"); // en passant

        expect(sans(state)[4]).toBe("exd6");
    });

    it("disambiguates knights by file letter", () => {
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
                    id: "nb1",
                    type: "knight",
                    color: "white",
                    square: "b1",
                    hasMoved: false,
                },
                {
                    id: "nf3",
                    type: "knight",
                    color: "white",
                    square: "f3",
                    hasMoved: false,
                },
                {
                    id: "bk",
                    type: "king",
                    color: "black",
                    square: "e8",
                    hasMoved: false,
                },
            ],
            turn: "white",
            moveHistory: [],
        };

        expect(
            sans(play(state, "b1", "d2"))
        ).toEqual(["Nbd2"]);

        expect(
            sans(play(state, "f3", "d2"))
        ).toEqual(["Nfd2"]);
    });

    it("writes castling as O-O", () => {
        let state = play(initialGameState, "e2", "e4");
        state = play(state, "e7", "e5");
        state = play(state, "g1", "f3");
        state = play(state, "b8", "c6");
        state = play(state, "f1", "c4");
        state = play(state, "g8", "f6");
        state = play(state, "e1", "g1");

        expect(sans(state)[6]).toBe("O-O");
    });

    it("appends # to a mating move and + to a check", () => {
        let state = play(initialGameState, "e2", "e4");
        state = play(state, "e7", "e5");
        state = play(state, "f1", "c4");
        state = play(state, "b8", "c6");
        state = play(state, "d1", "h5");
        state = play(state, "g8", "f6");
        state = play(state, "h5", "f7"); // scholar's mate

        expect(sans(state)[6]).toBe("Qxf7#");
    });

    it("appends + to a checking move", () => {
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
                    id: "wr",
                    type: "rook",
                    color: "white",
                    square: "a1",
                    hasMoved: false,
                },
                {
                    id: "bk",
                    type: "king",
                    color: "black",
                    square: "e8",
                    hasMoved: false,
                },
            ],
            turn: "white",
            moveHistory: [],
        };

        // Ra8 checks the black king along the eighth rank.
        const next = play(state, "a1", "a8");

        expect(sans(next)).toEqual(["Ra8+"]);
        expect(next.status).toBe("check");
    });

    it("inserts a rotation record after the fifth round", () => {
        // Italian Game: 1.e4 e5 2.Nf3 Nc6 3.Bc4 Bc5
        //               4.O-O Nf6 5.d3 O-O
        const opening: Array<[Square, Square]> = [
            ["e2", "e4"],
            ["e7", "e5"],
            ["g1", "f3"],
            ["b8", "c6"],
            ["f1", "c4"],
            ["f8", "c5"],
            ["e1", "g1"],
            ["g8", "f6"],
            ["d2", "d3"],
            ["e8", "g8"],
        ];

        let state = initialGameState;

        for (const [from, to] of opening) {
            state = play(state, from, to);
        }

        expect(state.rotation).toBe(90);

        expect(state.moveHistory[10]).toEqual({
            kind: "rotation",
            rotation: 90,
        });
    });

    it("finishes a pending promotion SAN once the piece is chosen", () => {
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
                    id: "wp",
                    type: "pawn",
                    color: "white",
                    square: "e7",
                    hasMoved: true,
                },
                {
                    id: "bk",
                    type: "king",
                    color: "black",
                    square: "a1",
                    hasMoved: false,
                },
            ],
            turn: "white",
            moveHistory: [],
        };

        const result = makeMove(state, "e7", "e8");

        if (result.type !== "promotion") {
            throw new Error("expected a promotion");
        }

        const pending =
            result.gameState.moveHistory[0];

        expect(pending).toMatchObject({
            kind: "move",
            san: "e8",
            pendingPromotion: true,
        });

        const promoted = promotePawn(
            result.gameState,
            "e8",
            "queen"
        );

        expect(
            promoted.moveHistory[0]
        ).toMatchObject({
            kind: "move",
            san: "e8=Q",
            pendingPromotion: false,
        });
    });

    it("does not teleport a rook on an ordinary king step", () => {
        const state: GameState = {
            ...initialGameState,
            pieces: [
                {
                    id: "wk",
                    type: "king",
                    color: "white",
                    square: "f1",
                    hasMoved: true,
                },
                {
                    id: "wr",
                    type: "rook",
                    color: "white",
                    square: "h1",
                    hasMoved: false,
                },
                {
                    id: "bk",
                    type: "king",
                    color: "black",
                    square: "e8",
                    hasMoved: false,
                },
            ],
            turn: "white",
            moveHistory: [],
        };

        const next = play(state, "f1", "g1");

        expect(
            next.pieces.find(p => p.id === "wr")?.square
        ).toBe("h1");

        expect(sans(next)).toEqual(["Kg1"]);
    });

    it("groups history into display rows with a pending move", () => {
        let state = play(initialGameState, "e2", "e4");
        state = play(state, "e7", "e5");
        state = play(state, "g1", "f3");

        const rows = toHistoryRows(
            state.moveHistory,
            state.turn,
            state.status
        );

        expect(rows).toEqual([
            {
                kind: "move",
                number: 1,
                white: "e4",
                black: "e5",
            },
            {
                kind: "move",
                number: 2,
                white: "Nf3",
                black: null,
                whiteIsLastMove: true,
                blackPending: true,
            },
        ]);
    });

    it("exports a PGN with rotation comments", () => {
        const opening: Array<[Square, Square]> = [
            ["e2", "e4"],
            ["e7", "e5"],
            ["g1", "f3"],
            ["b8", "c6"],
            ["f1", "c4"],
            ["f8", "c5"],
            ["e1", "g1"],
            ["g8", "f6"],
            ["d2", "d3"],
            ["e8", "g8"],
        ];

        let state = initialGameState;

        for (const [from, to] of opening) {
            state = play(state, from, to);
        }

        const pgn = buildPgn(state);

        // Only the two earning tags remain.
        expect(pgn).toContain('[Date "');
        expect(pgn).toContain('[Result "*"]');
        expect(pgn).toContain("1. e4 e5 2. Nf3 Nc6");
        expect(pgn).toContain(
            "{ board rotates to 90\u00B0 }"
        );

        expect(pgn).not.toContain("[Event");
        expect(pgn).not.toContain("[Site");
        expect(pgn).not.toContain("[White");
        expect(pgn).not.toContain("[Black");
        expect(pgn).not.toContain("[FEN");
        expect(pgn).not.toContain("[RotationSequence");
    });
});