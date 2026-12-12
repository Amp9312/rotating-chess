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
 * GAMBIT (~1000 flavor) — the house cat, and the first bot
 * that sees the reply: a two-ply minimax over material
 * (his move, the opponent's BEST answer). Loose pieces get
 * punished and one-move trades are counted, which is where
 * the ~1000 sits. Around that core:
 *
 *   - rare flower-pot blunders (2.5%, minors only — a knight
 *     shoved where a pawn can punish it, never the queen),
 *   - calmer paws: ±15cp of noise instead of ±35,
 *   - the bait instinct: a move that lands a piece on a
 *     square a CHEAPER enemy piece attacks, while our own
 *     piece defends it, earns a small bonus — and any reply
 *     that takes that defended candy is evaluated through
 *     the cat's best recapture. The poison is real: Gambit
 *     only offers what actually punishes the taker, and the
 *     bonus breaks ties between otherwise equal quiet moves.
 *
 * A cat, but a calculating one — and shallow by design: it
 * sees the checkmates it delivers and the poison in its own
 * candy, but not a mate waiting for it.
 *
 * The evaluation is orientation-invariant: legality runs
 * through the rotation-aware engine (pawn geometry included),
 * and the logical center squares d4/e4/d5/e5 map to themselves
 * under a 90° board rotation — so a bot of either color plays
 * correctly at any rotation without special cases.
 * ------------------------------------------------------------------ */

import {
    getLegalMoves,
    isKingInCheck,
    makeMove,
} from "./rules";

import {
    getAttackSquares,
} from "./movement";

import {
    isPromotionSquare,
} from "./promotion";

import type { BotId } from "./characters";

import type { MoveResult } from "./rules";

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

/* Created by QWEN: a flat, unreachable-by-material score for
 * the game ending on the bot's own move (checkmate). */
const MATE_SCORE = 100000;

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

    /* Created by QWEN: plies of search. 1 = one-move greedy
     * (score the material a move leaves behind); 2 = also
     * score the opponent's best reply to that move. */
    searchDepth: 1 | 2;

    /* Created by QWEN: bonus for offering "defended candy" —
     * landing a piece where a cheaper enemy piece can take
     * it while our own piece defends it. 0 disables the
     * instinct (see the bait notes in the file header). */
    baitBonus: number;

    /* Created by QWEN: castling bonus during the opening
     * (piece development stays +15 for every profile with
     * openingPrinciples). */
    castlingBonus: number;

    /* Created by QWEN: when true, the rare random blunder
     * only knocks over MINOR pieces (the flower pot), never
     * the queen. */
    blunderMinorOnly: boolean;
}

/* Created by QWEN: the original beginner model, verbatim. */
const NEO_STRENGTH: AiStrength = {
    blunderRate: 0.18,
    noise: 70,
    safetyCheck: false,
    openingPrinciples: false,
    searchDepth: 1,
    baitBonus: 0,
    castlingBonus: 25,
    blunderMinorOnly: false,
};

/* Created by QWEN: the kid trained by his grandfather. */
const JOEY_STRENGTH: AiStrength = {
    blunderRate: 0.07,
    noise: 35,
    safetyCheck: true,
    openingPrinciples: true,
    searchDepth: 1,
    baitBonus: 0,
    castlingBonus: 25,
    blunderMinorOnly: false,
};

/* Created by QWEN: the house cat. Two-ply search, steady
 * paws, rare minor-piece flower pots, and a taste for
 * defended candy. safetyCheck is unnecessary at depth 2 —
 * the opponent's best reply already prices in every hang. */
const GAMBIT_STRENGTH: AiStrength = {
    blunderRate: 0.025,
    noise: 15,
    safetyCheck: false,
    openingPrinciples: true,
    searchDepth: 2,
    baitBonus: 30,
    castlingBonus: 40,
    blunderMinorOnly: true,
};

const STRENGTH_BY_BOT: Record<BotId, AiStrength> = {
    neo: NEO_STRENGTH,
    joey: JOEY_STRENGTH,
    gambit: GAMBIT_STRENGTH,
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
    pieceType: PieceType,
    castlingBonus: number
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
        return castlingBonus;
    }

    return 0;
}

/*
 * Created by QWEN:
 *
 * Gambit's bait instinct, part one. True when a piece of
 * `color` standing on `square` is defended by another piece
 * of the same color. `ignoreId` excludes one piece (by id) —
 * used when checking defenders of a piece that is about to
 * be captured, so the victim does not block its own
 * defenders' rays.
 */
function isSquareDefended(
    gameState: GameState,
    color: Color,
    square: Square,
    ignoreId?: string
): boolean {
    for (const piece of gameState.pieces) {
        if (piece.color !== color) continue;

        if (piece.square === square) continue;

        if (ignoreId && piece.id === ignoreId) continue;

        if (
            getAttackSquares(
                piece,
                gameState.pieces,
                gameState.rotation
            ).includes(square)
        ) {
            return true;
        }
    }

    return false;
}

/*
 * Created by QWEN:
 *
 * A pending promotion is worth the piece it will become;
 * the worker completes it as a queen. Counted for whichever
 * side promotes.
 */
function promotionAdjustment(
    result: MoveResult,
    color: Color
): number {
    if (result.type !== "promotion") {
        return 0;
    }

    const promoted = result.gameState.pieces.find(
        piece => piece.square === result.square
    );

    const delta =
        PIECE_VALUES.queen - PIECE_VALUES.pawn;

    return promoted?.color === color ? delta : -delta;
}

/*
 * Created by QWEN:
 *
 * Gambit's bait instinct, part two. The value of the
 * position after one opponent reply to the cat's move.
 *
 * Normally it is just the material balance. But when the
 * reply captures one of OUR pieces that was DEFENDED, the
 * line is extended through the cat's best recapture: that
 * is the moment the candy is eaten, and the cat knows
 * exactly what the taker is walking into. Offering candy
 * whose capture line punishes the taker is the trick; the
 * small bait bonus in chooseAiMove() then prefers such
 * offers between otherwise equal quiet moves.
 *
 * The extension scans only the pieces that can actually
 * recapture — the ones attacking the square the taker
 * stands on. (For en passant that square is not the
 * captured pawn's, so the taker is read from the reply's
 * own last move.)
 */
function replyLeafValue(
    reply: MoveResult,
    before: GameState,
    color: Color
): number {
    if (reply.type === "invalid") {
        return -Infinity;
    }

    /*
     * Did the opponent capture one of our pieces?
     */
    const captured = before.pieces.find(
        piece =>
            piece.color === color &&
            !reply.gameState.pieces.some(
                other => other.id === piece.id
            )
    );

    if (
        captured &&
        isSquareDefended(
            before,
            color,
            captured.square,
            captured.id
        )
    ) {
        const lastMove = reply.gameState.lastMove;

        const taker = lastMove
            ? reply.gameState.pieces.find(
                piece =>
                    piece.id === lastMove.pieceId
            )
            : undefined;

        if (taker) {
            let bestRecapture = -Infinity;

            let anyRecapture = false;

            for (const piece of reply.gameState.pieces) {
                if (piece.color !== color) {
                    continue;
                }

                if (
                    !getAttackSquares(
                        piece,
                        reply.gameState.pieces,
                        reply.gameState.rotation
                    ).includes(taker.square)
                ) {
                    continue;
                }

                for (const to of getLegalMoves(
                    piece,
                    reply.gameState
                )) {
                    if (to !== taker.square) {
                        continue;
                    }

                    const recapture = makeMove(
                        reply.gameState,
                        piece.square,
                        to
                    );

                    if (recapture.type === "invalid") {
                        continue;
                    }

                    anyRecapture = true;

                    const value =
                        materialBalance(
                            recapture.gameState,
                            color
                        ) +
                        promotionAdjustment(
                            recapture,
                            color
                        );

                    if (value > bestRecapture) {
                        bestRecapture = value;
                    }
                }
            }

            if (anyRecapture) {
                return bestRecapture;
            }
        }
    }

    return (
        materialBalance(reply.gameState, color) +
        promotionAdjustment(reply, color)
    );
}

/*
 * Created by QWEN:
 *
 * Gambit's two-ply evaluation for one candidate move: the
 * material position after the cat's move, scored against
 * the opponent's BEST reply.
 *
 * Quiet replies change no material, so their leaf value
 * is always the post-move balance. Only replies that
 * change material — captures, promotions, en passant —
 * can worsen the position (or, through a poisoned
 * recapture, improve it). So normally just the pieces
 * that CAN change material are examined: those attacking
 * one of the cat's squares (a cheap raycast pre-filter),
 * plus pawns, which promote and capture en passant. A
 * move giving check enumerates the whole reply set
 * instead — that is where checkmate hides, and the cat
 * must see the mates it delivers.
 *
 * Stalemate stays exact: when no reply of any kind can
 * be found, the position is verified with a full move
 * count — a true stalemate scores as a flat draw (0),
 * which is worse than any winning quiet line when the cat
 * is ahead and better than any losing line when it is
 * behind. The count only runs on boards quiet enough to
 * reach that branch.
 */
function twoPlyScore(
    result: Exclude<MoveResult, { type: "invalid" }>,
    color: Color
): number {
    const opponent = getOpponent(color);

    const after = result.gameState;

    const balance = materialBalance(after, color);

    const checked = isKingInCheck(
        opponent,
        after.pieces,
        after.rotation
    );

    /* Squares the cat occupies: capture targets. */
    const catSquares = new Set<Square>();

    for (const piece of after.pieces) {
        if (piece.color === color) {
            catSquares.add(piece.square);
        }
    }

    /*
     * En passant only matters when the cat's last move
     * was a pawn move; the engine confirms per
     * destination. (Cheap proxy — avoids calling the
     * chatty isEnPassantCapture() per square.)
     */
    let enPassantPossible = false;

    const lastMove = after.lastMove;

    if (lastMove) {
        const lastPiece = after.pieces.find(
            piece => piece.id === lastMove.pieceId
        );

        enPassantPossible =
            lastPiece !== undefined &&
            lastPiece.color === color &&
            lastPiece.type === "pawn";
    }

    let worstReply = Infinity;

    let quietReplies = 0;

    let totalReplies = 0;

    for (const piece of after.pieces) {
        if (piece.color !== opponent) {
            continue;
        }

        if (!checked) {
            /*
             * Pre-filter: only pieces attacking one of
             * the cat's squares can capture; only pawns
             * can promote or capture en passant. Every
             * other reply is quiet — leaf value equals
             * the balance, covered by the floor below.
             */
            const canChangeMaterial =
                piece.type === "pawn" ||
                getAttackSquares(
                    piece,
                    after.pieces,
                    after.rotation
                ).some(square =>
                    catSquares.has(square)
                );

            if (!canChangeMaterial) {
                continue;
            }
        }

        for (const to of getLegalMoves(piece, after)) {
            totalReplies++;

            if (catSquares.has(to)) {
                /*
                 * Capture reply — priced through the
                 * recapture extension.
                 */
                const reply = makeMove(
                    after,
                    piece.square,
                    to
                );

                if (reply.type === "invalid") {
                    continue;
                }

                const value = replyLeafValue(
                    reply,
                    after,
                    color
                );

                if (value < worstReply) {
                    worstReply = value;
                }

                continue;
            }

            if (
                piece.type === "pawn" &&
                (isPromotionSquare(
                    to,
                    opponent,
                    after.rotation
                ) ||
                    enPassantPossible)
            ) {
                /*
                 * A promotion or a possible en passant:
                 * build the position to learn which.
                 */
                const reply = makeMove(
                    after,
                    piece.square,
                    to
                );

                if (reply.type === "invalid") {
                    continue;
                }

                if (
                    reply.type === "promotion" ||
                    reply.gameState.pieces.length <
                        after.pieces.length
                ) {
                    const value = replyLeafValue(
                        reply,
                        after,
                        color
                    );

                    if (value < worstReply) {
                        worstReply = value;
                    }
                } else {
                    quietReplies++;
                }

                continue;
            }

            quietReplies++;
        }
    }

    if (checked && totalReplies === 0) {
        /*
         * The cat's move delivered checkmate.
         */
        return MATE_SCORE;
    }

    if (quietReplies > 0 && balance < worstReply) {
        /*
         * Quiet replies hold the balance; they cap the
         * worst case from above... below. (In the
         * checked path every reply was enumerated, so
         * this is exact; in the normal path the
         * pre-filter assumes quiet replies exist.)
         */
        worstReply = balance;
    }

    if (worstReply === Infinity) {
        /*
         * No material-changing reply was found. The
         * pre-filter skipped pieces that attack none of
         * the cat's squares, so quiet replies may still
         * exist — but they may not. Verify before
         * calling it: a position where the opponent
         * truly has no reply at all is stalemate, a flat
         * draw (0); quiet replies hold the balance.
         */
        for (const piece of after.pieces) {
            if (piece.color !== opponent) {
                continue;
            }

            if (
                getLegalMoves(piece, after).length > 0
            ) {
                return (
                    balance +
                    promotionAdjustment(result, color)
                );
            }
        }

        return 0;
    }

    return worstReply + promotionAdjustment(result, color);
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

    /*
     * Simulate every candidate once. The simulations feed
     * both the (possibly minor-only) flower-pot blunder and
     * the scoring below, so no position is built twice.
     */
    const simulations: Array<{
        move: AiMove;
        result: Exclude<MoveResult, { type: "invalid" }>;
    }> = [];

    for (const piece of gameState.pieces) {
        if (piece.color !== color) continue;

        for (const to of getLegalMoves(
            piece,
            gameState
        )) {
            const result = makeMove(
                gameState,
                piece.square,
                to
            );

            if (result.type !== "invalid") {
                simulations.push({
                    move: { from: piece.square, to },
                    result,
                });
            }
        }
    }

    if (simulations.length === 0) {
        return null;
    }

    // The blunder move: ignore evaluation completely.
    if (Math.random() < strength.blunderRate) {
        let pool = simulations;

        /*
         * Created by QWEN: the flower pot. Gambit's rare
         * blunder only knocks over a MINOR piece onto a
         * square a cheaper enemy piece can punish — never
         * the queen. Falls back to any move when no such
         * pot sits on the board.
         */
        if (strength.blunderMinorOnly) {
            const pots = simulations.filter(
                ({ move, result }) => {
                    const landed =
                        result.gameState.pieces.find(
                            piece =>
                                piece.square ===
                                    move.to &&
                                piece.color === color
                        );

                    return (
                        landed !== undefined &&
                        PIECE_VALUES[landed.type] <=
                            PIECE_VALUES.bishop &&
                        hangingValue(
                            result.gameState,
                            color,
                            move.to
                        ) > 0
                    );
                }
            );

            if (pots.length > 0) {
                pool = pots;
            }
        }

        return pool[
            Math.floor(Math.random() * pool.length)
        ].move;
    }

    let bestScore = -Infinity;
    let bestMoves: AiMove[] = [];

    for (const {
        move: candidate,
        result,
    } of simulations) {
        let score: number;

        if (strength.searchDepth >= 2) {
            /*
             * Created by QWEN: the two-ply core — the
             * cat's move plus the opponent's best reply
             * (see twoPlyScore()).
             */
            score = twoPlyScore(result, color);
        } else {
            score =
                materialBalance(result.gameState, color) +
                promotionAdjustment(result, color);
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

        /*
         * Created by QWEN: Gambit's bait instinct. A move
         * that lands a piece where a CHEAPER enemy piece
         * can take it, while our own piece defends it, is
         * candy: the capture line punishes the taker (the
         * reply extension prices that in), and the small
         * bonus prefers the offer between otherwise equal
         * quiet moves. Capped below any real material
         * delta, so it can never override a genuine
         * material battle.
         */
        if (strength.baitBonus > 0) {
            const landed =
                result.gameState.pieces.find(
                    piece =>
                        piece.square === candidate.to &&
                        piece.color === color
                );

            if (
                landed &&
                hangingValue(
                    result.gameState,
                    color,
                    candidate.to
                ) > 0 &&
                isSquareDefended(
                    result.gameState,
                    color,
                    candidate.to
                )
            ) {
                score += strength.baitBonus;
            }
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
                movedPiece?.type ?? "pawn",
                strength.castlingBonus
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