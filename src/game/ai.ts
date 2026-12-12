/* ------------------------------------------------------------------
 * Created by QWEN
 *
 * Computer opponents for single-player games, one strength
 * profile per character in src/game/characters.ts.
 *
 * NEO (~300 flavor) — the original beginner model, unchanged:
 * score every legal move by the material balance it leaves
 * behind, add a small center bonus and heavy random noise, and
 * play a uniformly random legal move about one move in five.
 * Free material gets taken, pieces get hung, nothing is seen
 * past one move. A goldfish with a chessboard.
 *
 * JOEY (~600 flavor) — the kid trained by his grandfather. Same
 * material-first core, but grandpa's lessons show:
 *
 *   - fewer random blunders (7% instead of 18%) and calmer
 *     noise (±35cp instead of ±70),
 *   - a one-move hang check: a move that lands the piece on a
 *     square attacked by a CHEAPER enemy piece is penalized, so
 *     obvious giveaways (queen taken by a pawn) are avoided,
 *   - opening principles in the first six moves per side:
 *     knights and bishops come off the back rank, and the king
 *     castles early.
 *
 * Joey still misses deeper ideas and still blunders now and
 * then — the ELOs on the roster are flavor labels describing
 * these profiles, not engine ratings.
 *
 * The evaluation is orientation-invariant: legality runs
 * through the rotation-aware engine (pawn geometry included),
 * and the logical center squares d4/e4/d5/e5 map to themselves
 * under a 90° board rotation — so a bot of either color plays
 * correctly at any rotation without special cases.
 * ------------------------------------------------------------------ */

import { getLegalMoves, makeMove } from "./rules";

import {
    getAttackSquares,
} from "./movement";

import type { BotId } from "./characters";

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

/* ------------------------------------------------------------------
 * Strength profiles
 * ------------------------------------------------------------------ */

interface AiStrength {
    /* Chance of playing a uniformly random legal move instead
     * of the scored choice (the "blunder move"). */
    blunderRate: number;

    /* Half-width of the random noise added to every scored
     * move, in centipawns. */
    noise: number;

    /* Penalize moves that hang the piece to a cheaper enemy
     * attacker (one-move lookahead, no recapture simulation). */
    safetyCheck: boolean;

    /* Grandpa's opening lessons: development and castling
     * bonuses during the opening. */
    openingPrinciples: boolean;
}

/* Created by QWEN: the original beginner model, verbatim. */
const NEO_STRENGTH: AiStrength = {
    blunderRate: 0.18,
    noise: 70,
    safetyCheck: false,
    openingPrinciples: false,
};

/* Created by QWEN: the kid trained by his grandfather. */
const JOEY_STRENGTH: AiStrength = {
    blunderRate: 0.07,
    noise: 35,
    safetyCheck: true,
    openingPrinciples: true,
};

const STRENGTH_BY_BOT: Record<BotId, AiStrength> = {
    neo: NEO_STRENGTH,
    joey: JOEY_STRENGTH,
};

/* Moves per side that still count as the opening for Joey's
 * development and castling bonuses (6 moves each). */
const OPENING_MOVE_LIMIT = 12;

export interface AiMove {
    from: Square;
    to: Square;
}

function getOpponent(color: Color): Color {
    return color === "white" ? "black" : "white";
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

/*
 * Created by QWEN:
 *
 * Joey's one-move hang check. Returns the value of the piece
 * that would be handed over for free, or 0 when the move does
 * not hang material.
 *
 * A move "hangs" when the piece lands on a square the opponent
 * attacks with a strictly cheaper piece (kings excluded — they
 * cannot capture defended pieces, and penalizing checks made
 * next to the enemy king would be wrong). The penalty is the
 * full value of the hanging piece: weak play should not walk
 * a queen into a pawn.
 */
function hangingValue(
    gameState: GameState,
    color: Color,
    destination: Square
): number {
    const landed = gameState.pieces.find(
        piece =>
            piece.square === destination &&
            piece.color === color
    );

    if (!landed) {
        return 0;
    }

    const victimValue = PIECE_VALUES[landed.type];

    let cheapestAttacker = Infinity;

    const opponent = getOpponent(color);

    for (const piece of gameState.pieces) {
        if (
            piece.color !== opponent ||
            piece.type === "king"
        ) {
            continue;
        }

        if (
            getAttackSquares(
                piece,
                gameState.pieces,
                gameState.rotation
            ).includes(destination)
        ) {
            const value = PIECE_VALUES[piece.type];

            if (value < cheapestAttacker) {
                cheapestAttacker = value;
            }
        }
    }

    if (cheapestAttacker < victimValue) {
        return victimValue;
    }

    return 0;
}

/*
 * Created by QWEN:
 *
 * Joey's opening principles. Small bonuses, only during the
 * opening (the first OPENING_MOVE_LIMIT moves overall):
 *
 *   - a knight or bishop coming off its back rank: +15
 *   - castling (logical squares e1/e8 to g1/c1 or g8/c8 —
 *     castling geometry is rotation-independent): +25
 */
function openingBonus(
    gameState: GameState,
    color: Color,
    from: Square,
    to: Square,
    pieceType: PieceType
): number {
    const moveCount = gameState.moveHistory.filter(
        record => record.kind === "move"
    ).length;

    if (moveCount >= OPENING_MOVE_LIMIT) {
        return 0;
    }

    const backRank = color === "white" ? "1" : "8";

    if (
        (pieceType === "knight" || pieceType === "bishop") &&
        from.slice(1) === backRank
    ) {
        return 15;
    }

    if (
        pieceType === "king" &&
        from === `e${backRank}` &&
        (to === `g${backRank}` || to === `c${backRank}`)
    ) {
        return 25;
    }

    return 0;
}

/**
 * Picks a move for the side to play, using the strength
 * profile of the given character (default: Neo — the original
 * beginner bot, so callers without a character keep the old
 * behavior). Returns null when that side has no legal moves
 * (checkmate or stalemate).
 *
 * Works for either color: candidates and legality come from
 * the rotation-aware engine, and the side to play is read from
 * the game state.
 */
export function chooseAiMove(
    gameState: GameState,
    botId: BotId = "neo"
): AiMove | null {
    const strength =
        STRENGTH_BY_BOT[botId] ?? NEO_STRENGTH;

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
    if (Math.random() < strength.blunderRate) {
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

        /* Created by QWEN: Joey's lessons. */
        if (strength.safetyCheck) {
            score -= hangingValue(
                result.gameState,
                color,
                candidate.to
            );
        }

        if (strength.openingPrinciples) {
            const movedPiece = result.gameState.pieces.find(
                piece =>
                    piece.square === candidate.to &&
                    piece.color === color
            );

            score += openingBonus(
                gameState,
                color,
                candidate.from,
                candidate.to,
                movedPiece?.type ?? "pawn"
            );
        }

        score +=
            Math.random() * 2 * strength.noise -
            strength.noise;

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