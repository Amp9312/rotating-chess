/* ------------------------------------------------------------------
 * Created by QWEN
 *
 * Tests for the character roster and the per-character AI
 * strength profiles: legality for each character (as White
 * and Black), terminal positions, self-play, free-material
 * capture rates, Joey's one-move hang avoidance, and
 * Gambit's reply search (mate in one, hang avoidance, and
 * the bait instinct).
 * ------------------------------------------------------------------ */

import { describe, expect, it } from "vitest";

import {
    BOT_CHARACTERS,
    getBotCharacter,
    isBotId,
} from "../src/game/characters";

import type { BotId } from "../src/game/characters";

import { chooseAiMove } from "../src/game/ai";

import { initialGameState } from "../src/initialGameState";

import {
    getLegalMoves,
    makeMove,
} from "../src/game/rules";

import { promotePawn } from "../src/game/promotion";

import type {
    Color,
    GameState,
    Piece,
    Square,
} from "../src/types";

const ALL_BOT_IDS: readonly BotId[] = BOT_CHARACTERS.map(
    character => character.id
);

function legalMoveSet(state: GameState): Set<string> {
    const set = new Set<string>();

    for (const piece of state.pieces) {
        for (const to of getLegalMoves(piece, state)) {
            set.add(`${piece.square}->${to}`);
        }
    }

    return set;
}

function piece(
    id: string,
    type: Piece["type"],
    color: Color,
    square: Square
): Piece {
    return { id, type, color, square, hasMoved: false };
}

describe("character roster", () => {
    it("lists unique, well-formed characters", () => {
        expect(BOT_CHARACTERS.length).toBeGreaterThan(0);

        const ids = new Set<BotId>();

        for (const character of BOT_CHARACTERS) {
            expect(ids.has(character.id)).toBe(false);
            ids.add(character.id);

            expect(character.name).toBeTruthy();
            expect(character.elo).toBeGreaterThan(0);
            expect(character.tagline).toBeTruthy();
            expect(character.nickname).toBeTruthy();
            expect(character.bio).toBeTruthy();
            expect(
                character.portraitUrl.startsWith("/")
            ).toBe(true);

            expect(isBotId(character.id)).toBe(true);

            expect(getBotCharacter(character.id)).toEqual(
                character
            );
        }
    });

    it("rejects unknown ids", () => {
        expect(isBotId("magnus")).toBe(false);
        expect(isBotId(undefined)).toBe(false);
        expect(getBotCharacter("magnus")).toBeNull();
        expect(getBotCharacter(null)).toBeNull();
        expect(getBotCharacter(undefined)).toBeNull();
    });
});

describe("character AI profiles", () => {
    for (const botId of ALL_BOT_IDS) {
        describe(botId, () => {
            it("always returns a legal move", () => {
                const legal = legalMoveSet(initialGameState);

                for (let i = 0; i < 40; i++) {
                    const move = chooseAiMove(
                        initialGameState,
                        botId
                    );

                    expect(move).not.toBeNull();

                    expect(
                        legal.has(`${move!.from}->${move!.to}`)
                    ).toBe(true);
                }
            });

            it("plays the White side correctly too", () => {
                // Black answers e4 with e5, so the bot's
                // next call faces the White side to move.
                const result = makeMove(
                    initialGameState,
                    "e2",
                    "e4"
                );

                expect(result.type).not.toBe("invalid");

                const reply = makeMove(
                    result.gameState,
                    "e7",
                    "e5"
                );

                expect(reply.type).not.toBe("invalid");

                const legal = legalMoveSet(reply.gameState);

                for (let i = 0; i < 20; i++) {
                    const move = chooseAiMove(
                        reply.gameState,
                        botId
                    );

                    expect(move).not.toBeNull();

                    expect(
                        legal.has(
                            `${move!.from}->${move!.to}`
                        )
                    ).toBe(true);
                }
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

                expect(
                    chooseAiMove(state, botId)
                ).toBeNull();
            });

            it("plays a clean self-play game", () => {
                let state = initialGameState;

                let plies = 0;

                while (
                    plies < 120 &&
                    (state.status === "playing" ||
                        state.status === "check")
                ) {
                    const move = chooseAiMove(
                        state,
                        botId
                    );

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

                /*
                 * Created by QWEN: the floor catches a
                 * bot that stalls immediately, not a
                 * short game. Random blunders can end a
                 * game early with a legitimate mate or
                 * stalemate — the stronger profiles do
                 * it often — so the threshold stays low
                 * enough to never flake.
                 */
                expect(plies).toBeGreaterThan(10);
            });

            it("takes a hanging queen most of the time", () => {
                // Black to move; the white queen sits
                // undefended on d5 and the black queen can
                // capture it.
                const state: GameState = {
                    ...initialGameState,
                    pieces: [
                        piece("wk", "king", "white", "e1"),
                        piece("wq", "queen", "white", "d5"),
                        piece("bk", "king", "black", "e8"),
                        piece("bq", "queen", "black", "d8"),
                    ],
                    turn: "black",
                    moveHistory: [],
                };

                const trials = 40;

                let taken = 0;

                for (let i = 0; i < trials; i++) {
                    const move = chooseAiMove(
                        state,
                        botId
                    );

                    if (move && move.to === "d5") {
                        taken++;
                    }
                }

                // Both characters live for free material;
                // the floor leaves wide statistical margin
                // (Joey's lower blunder rate only makes this
                // safer).
                expect(taken).toBeGreaterThanOrEqual(26);
            });
        });
    }

    it("avoids handing its queen to a cheaper attacker", () => {
        // Black to move. The black queen on d8 can reach g5
        // along the d8-h4 diagonal, but the white pawn on f4
        // attacks g5 — a free queen for a pawn.
        const state: GameState = {
            ...initialGameState,
            pieces: [
                piece("wk", "king", "white", "e1"),
                piece("wp", "pawn", "white", "f4"),
                piece("bk", "king", "black", "a8"),
                piece("bq", "queen", "black", "d8"),
            ],
            turn: "black",
            moveHistory: [],
        };

        // Sanity: g5 is reachable and attacked by the pawn.
        const queen = state.pieces.find(
            p => p.id === "bq"
        )!;

        expect(
            getLegalMoves(queen, state).includes("g5")
        ).toBe(true);

        const trials = 20;

        let hung = 0;

        for (let i = 0; i < trials; i++) {
            const move = chooseAiMove(state, "joey");

            if (move && move.to === "g5") {
                hung++;
            }
        }

        // Joey's hang check penalizes the giveaway by its
        // full value; only the occasional random blunder
        // (7% per move) may walk into it.
        expect(hung).toBeLessThanOrEqual(5);
    });

    /*
     * Created by QWEN: Gambit's two-ply search prices the
     * opponent's best reply, so a queen walk into a pawn is
     * seen two moves deep. Only the rare flower-pot blunder
     * (2.5%, and with no minor piece on the board the pool
     * falls back to any move) can play it.
     */
    it("gambit sees the reply — never walks its queen to a pawn", () => {
        // Black to move; the black queen on d8 can reach g5
        // along the d8-h4 diagonal, but the white pawn on f4
        // attacks g5 — a free queen for a pawn.
        const state: GameState = {
            ...initialGameState,
            pieces: [
                piece("wk", "king", "white", "e1"),
                piece("wp", "pawn", "white", "f4"),
                piece("bk", "king", "black", "a8"),
                piece("bq", "queen", "black", "d8"),
            ],
            turn: "black",
            moveHistory: [],
        };

        // Sanity: g5 is reachable and attacked by the pawn.
        const queen = state.pieces.find(
            p => p.id === "bq"
        )!;

        expect(
            getLegalMoves(queen, state).includes("g5")
        ).toBe(true);

        const trials = 20;

        let hung = 0;

        for (let i = 0; i < trials; i++) {
            const move = chooseAiMove(state, "gambit");

            if (move && move.to === "g5") {
                hung++;
            }
        }

        // The reply search scores Qg5 at roughly a full
        // queen down; only the blunder fallback may pick it
        // (about one move in twenty of the fallback pool).
        expect(hung).toBeLessThanOrEqual(2);
    });

    /*
     * Created by QWEN: the cat must see the mates it
     * delivers. Qg7# is scored at MATE_SCORE via the full
     * reply enumeration on checks; the 2.5% blunder (no
     * minor piece on the board, so the pool falls back to
     * any move) is the only source of misses.
     */
    it("gambit finds mate in one", () => {
        // Black to move: Qg1-g7 is mate — the king on h8
        // has no square (h7/g8 covered by the queen, and
        // Kxg7 is illegal against the king on f6).
        const state: GameState = {
            ...initialGameState,
            pieces: [
                piece("wk", "king", "white", "h8"),
                piece("bk", "king", "black", "f6"),
                piece("bq", "queen", "black", "g1"),
            ],
            turn: "black",
            moveHistory: [],
        };

        const trials = 30;

        let mates = 0;

        for (let i = 0; i < trials; i++) {
            const move = chooseAiMove(state, "gambit");

            if (move && move.to === "g7") {
                mates++;
            }
        }

        // Every non-blunder trial finds the mate
        // deterministically (100000 vs ~900); allow room
        // for the blunder fallback alone.
        expect(mates).toBeGreaterThanOrEqual(24);
    });

    /*
     * Created by QWEN: the bait instinct. The white pawn on
     * d4 is pinned by the black rook on d8 against the king
     * on d3, so d4xe5 is illegal — the "cheap attacker" of
     * e5 cannot actually take. The reply search therefore
     * never prices the candy, and the bait bonus (+30) plus
     * the center square (+10) makes Ne5 the deterministic
     * choice over every quiet alternative.
     */
    it("gambit offers candy that cannot be taken", () => {
        // Black to move. White: Kd3 + pinned pawn d4.
        // Black: Ka8, Rd8 (the pin), Nf7, Pf6 (defends e5).
        const state: GameState = {
            ...initialGameState,
            pieces: [
                piece("wk", "king", "white", "d3"),
                piece("wp", "pawn", "white", "d4"),
                piece("bk", "king", "black", "a8"),
                piece("br", "rook", "black", "d8"),
                piece("bn", "knight", "black", "f7"),
                piece("bp", "pawn", "black", "f6"),
            ],
            turn: "black",
            moveHistory: [],
        };

        // Sanity: the pawn attacks e5 but is pinned — the
        // capture is illegal — and the knight can reach it.
        const pawn = state.pieces.find(
            p => p.id === "wp"
        )!;
        const knight = state.pieces.find(
            p => p.id === "bn"
        )!;

        expect(
            getLegalMoves(pawn, state).includes("e5")
        ).toBe(false);

        expect(
            getLegalMoves(knight, state).includes("e5")
        ).toBe(true);

        const trials = 20;

        let baited = 0;

        for (let i = 0; i < trials; i++) {
            const move = chooseAiMove(state, "gambit");

            if (move && move.to === "e5") {
                baited++;
            }
        }

        // Ne5 outscores every quiet alternative by at least
        // the bait bonus minus the noise spread; even the
        // blunder pool contains only Ne5 (the only minor
        // landing a cheaper enemy piece attacks).
        expect(baited).toBeGreaterThanOrEqual(18);
    });

    it("keeps the default argument on the original profile", () => {
        // chooseAiMove(state) without a character must keep
        // working (old callers and persisted solo rooms).
        const move = chooseAiMove(initialGameState);

        expect(move).not.toBeNull();

        const legal = legalMoveSet(initialGameState);

        expect(
            legal.has(`${move!.from}->${move!.to}`)
        ).toBe(true);
    });
});