/* ------------------------------------------------------------------
 * Created by QWEN
 *
 * Tests for PGN parsing and replay: the movetext parser, SAN
 * resolution against live positions, and the round trip
 * buildPgn() -> replayPgn() that must reproduce every
 * intermediate position — rotations included.
 * ------------------------------------------------------------------ */

import { describe, expect, it } from "vitest";

import { initialGameState } from "../src/initialGameState";

import { makeMove } from "../src/game/rules";

import { promotePawn } from "../src/game/promotion";

import { buildPgn } from "../src/game/notation";

import {
    parsePgn,
    resolveSan,
    replayPgn,
} from "../src/game/pgn";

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

    if (result.type === "promotion") {
        throw new Error(
            "unexpected pending promotion in test"
        );
    }

    return result.gameState;
}

/*
 * Twelve moves of the Italian Game: the first ten complete
 * five rounds (triggering the 90° rotation), and two more are
 * played under the rotated board.
 *
 * The post-rotation moves are KNIGHT moves on purpose: pawn
 * geometry follows the physical board in this variant, so a
 * pawn move after a rotation depends on the new orientation.
 * Knights keep their logical geometry throughout.
 */
const TWELVE_MOVES: Array<[Square, Square]> = [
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
    ["f3", "e5"], // Nxe5
    ["c6", "e5"], // Nxe5
];

function playTwelveMoves(): GameState[] {
    const frames: GameState[] = [initialGameState];

    let state = initialGameState;

    for (const [from, to] of TWELVE_MOVES) {
        state = play(state, from, to);
        frames.push(state);
    }

    return frames;
}

/* ------------------------------------------------------------------
 * parsePgn
 * ------------------------------------------------------------------ */

describe("parsePgn", () => {
    it("extracts moves, ignoring tags and move numbers", () => {
        const result = parsePgn(
            `[Date "2026.12.11"]\n[Result "1-0"]\n\n1. e4 e5 2. Nf3 Nc6`
        );

        expect(result.ok).toBe(true);

        if (!result.ok) return;

        expect(result.events).toEqual([
            { kind: "move", san: "e4" },
            { kind: "move", san: "e5" },
            { kind: "move", san: "Nf3" },
            { kind: "move", san: "Nc6" },
        ]);

        // The [Result] tag is ignored; no movetext result
        // token was present.
        expect(result.result).toBeNull();
    });

    it("turns rotation comments into rotation events", () => {
        const result = parsePgn(
            "1. e4 e5 { board rotates to 90° } 2. Nf3"
        );

        expect(result.ok).toBe(true);

        if (!result.ok) return;

        expect(result.events).toEqual([
            { kind: "move", san: "e4" },
            { kind: "move", san: "e5" },
            {
                kind: "rotation",
                rotation: 90,
            },
            { kind: "move", san: "Nf3" },
        ]);
    });

    it("accepts lenient rotation comment spellings", () => {
        const result = parsePgn(
            "1. e4 {board rotates to   180 degrees} e5"
        );

        expect(result.ok).toBe(true);

        if (!result.ok) return;

        expect(result.events).toContainEqual({
            kind: "rotation",
            rotation: 180,
        });
    });

    it("drops ordinary comments, NAGs and ; comments", () => {
        const result = parsePgn(
            `1. e4 { a nice game } $1 ; best by test\ne5 2. Nf3! Nc6?`
        );

        expect(result.ok).toBe(true);

        if (!result.ok) return;

        expect(result.events).toEqual([
            { kind: "move", san: "e4" },
            { kind: "move", san: "e5" },
            { kind: "move", san: "Nf3" },
            { kind: "move", san: "Nc6" },
        ]);
    });

    it("handles nested braces inside comments", () => {
        const result = parsePgn(
            "1. e4 { outer { inner } tail } e5"
        );

        expect(result.ok).toBe(true);

        if (!result.ok) return;

        expect(result.events).toHaveLength(2);
    });

    it("rejects variations", () => {
        const result = parsePgn("1. e4 (1. d4 d5) e5");

        expect(result.ok).toBe(false);

        if (result.ok) return;

        expect(result.error).toMatch(/[Vv]ariation/);
    });

    it("rejects [FEN] tags", () => {
        const result = parsePgn(
            `[FEN "8/8/8/8/8/8/8/8 w - - 0 1"]\n\n1. e4`
        );

        expect(result.ok).toBe(false);

        if (result.ok) return;

        expect(result.error).toMatch(/FEN/);
    });

    it("reports unterminated comments and tags", () => {
        expect(
            parsePgn("1. e4 { unterminated").ok
        ).toBe(false);

        expect(
            parsePgn('[Date "2026.12.11"\n1. e4').ok
        ).toBe(false);
    });

    it("rejects documents without moves", () => {
        expect(parsePgn("").ok).toBe(false);

        expect(
            parsePgn('[Date "2026.12.11"]\n[Result "*"]')
                .ok
        ).toBe(false);
    });
});

/* ------------------------------------------------------------------
 * resolveSan
 * ------------------------------------------------------------------ */

describe("resolveSan", () => {
    it("resolves a plain pawn move", () => {
        const resolved = resolveSan(
            initialGameState,
            "e4"
        );

        expect(resolved).toEqual({
            from: "e2",
            to: "e4",
            promotion: null,
        });
    });

    it("resolves castling in both spellings", () => {
        /*
         * Play up to the position just before White castles.
         */
        let state = initialGameState;

        for (const [from, to] of TWELVE_MOVES
            .slice(0, 8)) {
            state = play(state, from, to);
        }

        expect(resolveSan(state, "O-O")).toEqual({
            from: "e1",
            to: "g1",
            promotion: null,
        });

        expect(resolveSan(state, "0-0")).toEqual({
            from: "e1",
            to: "g1",
            promotion: null,
        });
    });

    it("uses disambiguation to pick the right piece", () => {
        /*
         * A bare position with knights on b1 and f3 and no
         * pawns: BOTH knights can reach d2, so bare "Nd2"
         * is ambiguous while file- and rank-disambiguated
         * notations are not.
         */
        const state: GameState = {
            ...initialGameState,
            pieces: [
                {
                    id: "white-king-e1",
                    type: "king",
                    color: "white",
                    square: "e1",
                    hasMoved: false,
                },
                {
                    id: "black-king-e8",
                    type: "king",
                    color: "black",
                    square: "e8",
                    hasMoved: false,
                },
                {
                    id: "white-knight-b1",
                    type: "knight",
                    color: "white",
                    square: "b1",
                    hasMoved: false,
                },
                {
                    id: "white-knight-f3",
                    type: "knight",
                    color: "white",
                    square: "f3",
                    hasMoved: true,
                },
            ],
            turn: "white",
        };

        expect(
            resolveSan(state, "Nbd2")?.from
        ).toBe("b1");

        expect(
            resolveSan(state, "Nfd2")?.from
        ).toBe("f3");

        expect(
            resolveSan(state, "N1d2")?.from
        ).toBe("b1");

        // Ambiguous: no single legal move matches.
        expect(resolveSan(state, "Nd2")).toBeNull();
    });

    it("returns null for illegal or malformed moves", () => {
        expect(
            resolveSan(initialGameState, "e5")
        ).toBeNull(); // No white piece can reach e5.

        // The queen is walled in by her own pawns.
        expect(
            resolveSan(initialGameState, "Qh5+")
        ).toBeNull();

        expect(
            resolveSan(initialGameState, "Qd3")
        ).toBeNull();

        expect(
            resolveSan(initialGameState, "notasan")
        ).toBeNull();
    });

    it("reads promotion pieces from the notation", () => {
        const state: GameState = {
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
                    id: "black-king-h5",
                    type: "king",
                    color: "black",
                    square: "h5",
                    hasMoved: true,
                },
            ],
            turn: "white",
        };

        expect(
            resolveSan(state, "a8=Q")
        ).toMatchObject({
            from: "a7",
            to: "a8",
            promotion: "queen",
        });

        // Lowercase promotion letters are accepted too.
        expect(
            resolveSan(state, "a8=r")?.promotion
        ).toBe("rook");

        // A bare arrival defaults to no explicit promotion.
        expect(
            resolveSan(state, "a8")?.promotion
        ).toBeNull();
    });
});

/* ------------------------------------------------------------------
 * replayPgn
 * ------------------------------------------------------------------ */

describe("replayPgn", () => {
    it("reproduces every position of a game with a rotation", () => {
        const frames = playTwelveMoves();

        const finalState =
            frames[frames.length - 1];

        const result = replayPgn(
            buildPgn(finalState)
        );

        expect(result.ok).toBe(true);

        if (!result.ok) return;

        // One frame per move, plus the starting position.
        expect(result.frames).toHaveLength(
            frames.length
        );

        for (let i = 0; i < frames.length; i++) {
            expect(result.frames[i]).toEqual(
                frames[i]
            );
        }

        // Sanity: the rotation really happened mid-game.
        expect(frames[10].rotation).toBe(90);
        expect(frames[12].rotation).toBe(90);
    });

    it("replays promotions end to end", () => {
        /*
         * A promotion game that respects the rules:
         *
         *   - white's f-pawn captures into the g-file after
         *     black's g-pawn moved out of the way,
         *   - black's g8 KNIGHT must leave first, because a
         *     pawn can never push into an occupied square
         *     (pawns cannot capture straight).
         */
        const result = replayPgn(
            "1. f4 g6 2. f5 Nf6 3. fxg6 a6 4. g7 h6 " +
            "5. g8=Q"
        );

        expect(result.ok).toBe(true);

        if (!result.ok) return;

        const final =
            result.frames[result.frames.length - 1];

        const queen = final.pieces.find(
            piece =>
                piece.color === "white" &&
                piece.type === "queen" &&
                piece.square === "g8"
        );

        expect(queen).toBeDefined();

        // The history records the promotion SAN.
        const lastRecord =
            final.moveHistory[
                final.moveHistory.length - 1
            ];

        expect(lastRecord).toMatchObject({
            kind: "move",
            san: "g8=Q",
        });
    });

    it("defaults a promotion without a piece to queen", () => {
        const result = replayPgn(
            "1. f4 g6 2. f5 Nf6 3. fxg6 a6 4. g7 h6 " +
            "5. g8"
        );

        expect(result.ok).toBe(true);

        if (!result.ok) return;

        const final =
            result.frames[result.frames.length - 1];

        expect(
            final.pieces.some(
                piece =>
                    piece.square === "g8" &&
                    piece.type === "queen"
            )
        ).toBe(true);
    });

    it("reports the first illegal move", () => {
        const result = replayPgn("1. e4 e5 2. Qd3");

        expect(result.ok).toBe(false);

        if (result.ok) return;

        expect(result.error).toMatch(
            /Move 3 .*Qd3.* not legal/
        );
    });

    it("rejects rotation comments that contradict the engine", () => {
        /*
         * Ten moves complete five rounds, so the board is at
         * 90° — a comment claiming 270° must be rejected.
         */
        const result = replayPgn(
            "1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 4. Ba4 Nf6 " +
            "5. O-O Be7 { board rotates to 270° } " +
            "6. Bxc6"
        );

        expect(result.ok).toBe(false);

        if (result.ok) return;

        expect(result.error).toMatch(
            /Rotation comment after move 10/
        );
    });

    it("accepts a rotation comment matching the engine", () => {
        const result = replayPgn(
            "1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 4. Ba4 Nf6 " +
            "5. O-O Be7 { board rotates to 90° } " +
            "6. Nxe5 Nxe5"
        );

        expect(result.ok).toBe(true);

        if (!result.ok) return;

        const final =
            result.frames[result.frames.length - 1];

        expect(final.rotation).toBe(90);
    });
});

/* ------------------------------------------------------------------
 * Engine cross-check: promotePawn patches the pending record
 * (the replay relies on this to complete promotion moves).
 * ------------------------------------------------------------------ */

describe("promotePawn history patching", () => {
    it("fills in the =Piece suffix on the move record", () => {
        const state: GameState = {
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
                    id: "black-king-h5",
                    type: "king",
                    color: "black",
                    square: "h5",
                    hasMoved: true,
                },
            ],
            turn: "white",
        };

        const moveResult = makeMove(
            state,
            "a7",
            "a8"
        );

        expect(moveResult.type).toBe("promotion");

        if (moveResult.type !== "promotion") return;

        const promoted = promotePawn(
            moveResult.gameState,
            "a8",
            "queen"
        );

        const record =
            promoted.moveHistory[
                promoted.moveHistory.length - 1
            ];

        expect(record).toMatchObject({
            kind: "move",
            san: "a8=Q",
            pendingPromotion: false,
        });
    });
});

/* ------------------------------------------------------------------
 * Created by QWEN:
 *
 * Standard-chess replay mode (rotateBoard: false). The same
 * engine plays the game with rotation frozen at 0°, so pawn
 * geometry stays standard — the mode that makes ordinary
 * chess PGNs replayable.
 * ------------------------------------------------------------------ */

/*
 * The Spanish Exchange: 6.Bxc6 dxc6 7.d4. Move 12 (dxc6) is
 * a pawn capture played after five completed rounds — ILLEGAL
 * in rotating mode (the board has turned, so pawn geometry
 * follows the physical board) but perfectly legal in standard
 * chess. The perfect probe for the toggle.
 */
const STANDARD_GAME =
    "1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 4. Ba4 Nf6 " +
    "5. O-O Be7 6. Bxc6 dxc6 7. d4";

describe("standard-chess replay (rotateBoard off)", () => {
    it("refuses to guess: the same game fails with rotation on", () => {
        const result = replayPgn(STANDARD_GAME);

        expect(result.ok).toBe(false);

        if (result.ok) return;

        // Move 12 is the post-rotation pawn capture.
        expect(result.error).toMatch(
            /Move 12 .*dxc6.* not legal/
        );
    });

    it("replays the whole game with the board frozen at 0°", () => {
        const result = replayPgn(STANDARD_GAME, {
            rotateBoard: false,
        });

        expect(result.ok).toBe(true);

        if (!result.ok) return;

        // Initial position plus 13 moves.
        expect(result.frames).toHaveLength(14);

        // The board never turns.
        for (const frame of result.frames) {
            expect(frame.rotation).toBe(0);
        }

        // No rotation records in the history either.
        const final =
            result.frames[result.frames.length - 1];

        expect(final.moveHistory).toHaveLength(13);

        for (const record of final.moveHistory) {
            expect(record.kind).toBe("move");
        }
    });

    it("keeps rotating-mode behavior as the default", () => {
        /*
         * No options = rotation on. A rotating game must still
         * replay exactly as before.
         */
        const rotating = replayPgn(
            "1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 4. Ba4 Nf6 " +
            "5. O-O Be7 { board rotates to 90° } " +
            "6. Nxe5 Nxe5"
        );

        expect(rotating.ok).toBe(true);

        const withOption = replayPgn(
            "1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 4. Ba4 Nf6 " +
            "5. O-O Be7 { board rotates to 90° } " +
            "6. Nxe5 Nxe5",
            { rotateBoard: true }
        );

        expect(withOption.ok).toBe(true);

        if (!rotating.ok || !withOption.ok) return;

        expect(withOption.frames).toEqual(
            rotating.frames
        );
    });

    it("rejects rotation comments while rotation is off", () => {
        const result = replayPgn(
            "1. e4 e5 { board rotates to 90° } 2. Nf3",
            { rotateBoard: false }
        );

        expect(result.ok).toBe(false);

        if (result.ok) return;

        expect(result.error).toMatch(
            /rotation is turned off/
        );

        // The error points at the toggle by name.
        expect(result.error).toMatch(/Board rotation/);
    });
});

/* ------------------------------------------------------------------
 * Created by QWEN:
 *
 * The engine option behind standard-chess replay.
 * ------------------------------------------------------------------ */

describe("makeMove freezeRotation", () => {
    function playFrozen(
        state: GameState,
        from: Square,
        to: Square
    ): GameState {
        const result = makeMove(state, from, to, {
            freezeRotation: true,
        });

        if (result.type !== "move") {
            throw new Error(
                `expected a plain move for ${from}${to}`
            );
        }

        return result.gameState;
    }

    it("holds the board at 0° past the fifth round", () => {
        let state = initialGameState;

        for (const [from, to] of TWELVE_MOVES) {
            state = playFrozen(state, from, to);
        }

        // Twelve moves = six completed rounds: twice the
        // rotation trigger, yet the board never turned.
        expect(state.rotation).toBe(0);

        expect(state.moveHistory).toHaveLength(12);

        for (const record of state.moveHistory) {
            expect(record.kind).toBe("move");
        }
    });

    it("still rotates without the option (default)", () => {
        let state = initialGameState;

        for (const [from, to] of TWELVE_MOVES) {
            state = play(state, from, to);
        }

        expect(state.rotation).toBe(90);
    });
});