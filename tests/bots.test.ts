/* ------------------------------------------------------------------
 * Created by QWEN
 *
 * Tests for the character roster and the per-character AI
 * strength profiles: legality for both characters (as White
 * and Black), terminal positions, self-play, free-material
 * capture rates, and Joey's one-move hang avoidance.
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

                expect(plies).toBeGreaterThan(20);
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