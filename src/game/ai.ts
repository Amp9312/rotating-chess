/* ------------------------------------------------------------------
 * Created by QWEN
 *
 * Beginner-strength computer opponent (~300 ELO flavor).
 *
 * The model is deliberately simple: score every legal move by the
 * material balance it leaves behind, add a small center bonus and
 * heavy random noise, and occasionally (about one move in five)
 * ignore evaluation entirely and play a uniformly random legal
 * move. The noise and the blunder rate produce the shape of play
 * a ~300-rated human shows: free material gets taken most of the
 * time, pieces get hung now and then, and nothing is seen past
 * one move. This is a flavor of weak play, not an engine rating.
 * ------------------------------------------------------------------ */

import { getLegalMoves, makeMove } from "./rules";

import type {
    Color,
    GameState,
    PieceType,
    Square,
} from "../types";

const PIECE_VALUES: Record<PieceType, number> = {
    pawn: 100,
    knight: 320,
    bishop: 330,
    rook: 500,
    queen: 900,
    king: 0,
};

const CENTER_SQUARES = new Set<Square>([
    "d4",
    "e4",
    "d5",
    "e5",
]);

const CENTER_RING = new Set<Square>([
    "c3",
    "d3",
    "e3",
    "f3",
    "c4",
    "f4",
    "c5",
    "f5",
    "c6",
    "d6",
    "e6",
    "f6",
]);

/* Chance of playing a uniformly random legal move instead of
 * the scored choice (the "blunder move"). */
const BLUNDER_RATE = 0.18;

/* Half-width of the random noise added to every scored move, in
 * centipawns. Large on purpose: it is what makes the bot miss
 * traps and hang pieces like a beginner. */
const NOISE = 70;

export interface AiMove {
    from: Square;
    to: Square;
}

function materialBalance(
    gameState: GameState,
    color: Color
): number {
    let balance = 0;

    for (const piece of gameState.pieces) {
        const value = PIECE_VALUES[piece.type];

        balance +=
            piece.color === color
                ? value
                : -value;
    }

    return balance;
}

/**
 * Picks a move for the side to play. Returns null when that
 * side has no legal moves (checkmate or stalemate).
 */
export function chooseAiMove(
    gameState: GameState
): AiMove | null {
    const color = gameState.turn;

    const candidates: AiMove[] = [];

    for (const piece of gameState.pieces) {
        if (piece.color !== color) continue;

        for (const to of getLegalMoves(
            piece,
            gameState
        )) {
            candidates.push({
                from: piece.square,
                to,
            });
        }
    }

    if (candidates.length === 0) {
        return null;
    }

    // The blunder move: ignore evaluation completely.
    if (Math.random() < BLUNDER_RATE) {
        return candidates[
            Math.floor(Math.random() * candidates.length)
        ];
    }

    let bestScore = -Infinity;
    let bestMoves: AiMove[] = [];

    for (const candidate of candidates) {
        const result = makeMove(
            gameState,
            candidate.from,
            candidate.to
        );

        if (result.type === "invalid") {
            continue;
        }

        let score = materialBalance(
            result.gameState,
            color
        );

        // A pending promotion is worth the piece it will
        // become; the worker completes it as a queen.
        if (result.type === "promotion") {
            score +=
                PIECE_VALUES.queen - PIECE_VALUES.pawn;
        }

        if (CENTER_SQUARES.has(candidate.to)) {
            score += 10;
        } else if (CENTER_RING.has(candidate.to)) {
            score += 4;
        }

        score +=
            Math.random() * 2 * NOISE - NOISE;

        if (score > bestScore) {
            bestScore = score;
            bestMoves = [candidate];
        } else if (score === bestScore) {
            bestMoves.push(candidate);
        }
    }

    if (bestMoves.length === 0) {
        return null;
    }

    return bestMoves[
        Math.floor(Math.random() * bestMoves.length)
    ];
}