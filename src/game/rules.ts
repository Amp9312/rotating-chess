import type {
    Color,
    GameState,
    GameStatus,
    MoveRecord,
    Piece,
    Square,
    Rotation,
} from "../types";

import {
    getPseudoLegalMoves,
    isSquareAttacked,
} from "./movement";

import {
    isPromotionSquare,
} from "./promotion";

import {
    isEnPassantCapture,
} from "./enPassant";

import {
    getNextRotation,
    movePhysicalToSquare,
} from "./rotation";

import {
    getCastlingMoves,
} from "./castling";

import {
    recordPosition,
    isFivefoldRepetition,
    isThreefoldRepetition,
    isFiftyMoveDraw,
    isInsufficientMaterial,
    isSeventyFiveMoveDraw,
} from "./draw";

import { buildMoveSan } from "./notation";

export type MoveResult =
    | {
        type: "invalid";
    }
    | {
        type: "move";
        gameState: GameState;
    }
    | {
        type: "promotion";
        gameState: GameState;
        square: Square;
    };


export function isValidMove(
    gameState: GameState,
    from: Square,
    to: Square
): boolean {
    const movingPiece =
        gameState.pieces.find(
            (piece) => piece.square === from
        );

    if (!movingPiece) {
        return false;
    }

    if (
        movingPiece.color !==
        gameState.turn
    ) {
        return false;
    }

    const legalMoves =
        getLegalMoves(
            movingPiece,
            gameState
        );

    return legalMoves.includes(to);
}



/*
 * Created by QWEN:
 *
 * Options for makeMove(). All optional; the live game always
 * calls makeMove() without options.
 */
export interface MakeMoveOptions {
    /*
     * When true, the board NEVER rotates, even when five
     * rounds complete: the move is played with standard chess
     * geometry throughout (pawns always march toward their own
     * side of the logical board). Used by the PGN replay in
     * "standard chess" mode (rotateBoard off).
     */
    freezeRotation?: boolean;
}

export function makeMove(
    gameState: GameState,
    from: Square,
    to: Square,
    options: MakeMoveOptions = {}
): MoveResult {
    /*
     * First make sure the requested move is legal.
     */
    if (!isValidMove(gameState, from, to)) {
        return {
            type: "invalid",
        };
    }

    /*
     * Find the piece being moved.
     */
    const movingPiece =
        gameState.pieces.find(
            piece => piece.square === from
        );

    if (!movingPiece) {
        return {
            type: "invalid",
        };
    }

    /*
     * Determine whether this move is an en passant capture.
     */
    const isEnPassant =
        isEnPassantCapture(
            gameState,
            movingPiece,
            to
        );

    const enPassantCapturedSquare =
        isEnPassant && gameState.lastMove
            ? gameState.lastMove.to
            : null;

    /*
     * Determine whether this move is castling.
     *
     * Created by QWEN: only treat the destination as castling
     * when it is among the king's legal castling moves. Without
     * this check, an ordinary king step onto g1/c1/g8/c8 would
     * also teleport the rook (getCastlingRookMove does not
     * validate castling legality).
     */
    const castlingRookMove =
        getCastlingMoves(
            movingPiece,
            gameState
        ).includes(to)
            ? getCastlingRookMove(
                movingPiece,
                to
            )
            : null;

    /*
     * Determine whether this move captures a piece.
     *
     * En passant is handled separately because
     * the captured pawn is not on the destination square.
     */
    const isCapture =
        gameState.pieces.some(
            piece =>
                piece.square === to &&
                piece.color !== movingPiece.color
        ) || Boolean(enPassantCapturedSquare);

    /*
     * Update the half-move clock.
     *
     * Pawn moves and captures reset the clock.
     * All other moves increment it.
     */
    const nextHalfMoveClock =
        movingPiece.type === "pawn" || isCapture
            ? 0
            : gameState.halfMoveClock + 1;

    /*
     * Move the pieces.
     */
    const updatedPieces =
        gameState.pieces
            .filter(piece => {
                // Remove a normally captured piece.
                if (piece.square === to) {
                    return false;
                }

                // Remove an en passant captured pawn.
                if (
                    enPassantCapturedSquare &&
                    piece.square === enPassantCapturedSquare
                ) {
                    return false;
                }

                return true;
            })
            .map(piece => {
                // Move the selected piece.
                if (piece.square === from) {
                    return {
                        ...piece,
                        square: to,
                        hasMoved: true,
                    };
                }

                // Move the rook if castling.
                if (
                    castlingRookMove &&
                    piece.square === castlingRookMove.from
                ) {
                    return {
                        ...piece,
                        square: castlingRookMove.to,
                        hasMoved: true,
                    };
                }

                return piece;
            });

    /*
     * Change whose turn it is.
     */
    const nextTurn =
        gameState.turn === "white"
            ? "black"
            : "white";

    /*
     * A round completes whenever Black finishes a move.
     */
    const roundCompleted =
        gameState.turn === "black";

    const nextCompletedRounds =
        roundCompleted
            ? gameState.completedRounds + 1
            : gameState.completedRounds;

    /*
     * Rotate the board after every fifth completed round —
     * unless rotation is frozen (PGN replay in standard-chess
     * mode, or a Normal Chess room). With a frozen rotation the
     * board stays at 0°, so every legality check below uses
     * standard chess geometry, and appendRotationRecord() adds
     * nothing.
     */
    const rotationFrozen =
        options.freezeRotation === true ||
        gameState.standardChess === true;

    const nextRotation =
        !rotationFrozen &&
        roundCompleted &&
        nextCompletedRounds % 5 === 0
            ? getNextRotation(gameState.rotation)
            : gameState.rotation;

    /*
     * Construct the new game state.
     */
    const newGameState: GameState = {
        ...gameState,

        pieces: updatedPieces,

        turn: nextTurn,

        completedRounds: nextCompletedRounds,

        rotation: nextRotation,

        halfMoveClock: nextHalfMoveClock,

        lastMove: {
            pieceId: movingPiece.id,
            from,
            to,
        },

        // A new move invalidates any outstanding draw offer.
        drawOffer: null,
    };

    /*
     * Check whether the pawn has reached its promotion edge.
     *
     * Do not record this position yet. The promotion
     * choice has not been finalized.
     */
    if (
        movingPiece.type === "pawn" &&
        isPromotionSquare(
            to,
            movingPiece.color,
            gameState.rotation
        )
    ) {
        /*
         * Created by QWEN:
         *
         * Record the move (plus any rotation it triggers)
         * before handing off to the promotion dialog. The SAN
         * lacks its "=Piece" and check suffixes, which
         * promotePawn() fills in once the piece is chosen.
         */
        const pendingRecord: MoveRecord = {
            kind: "move",
            san: buildMoveSan({
                movingPiece,
                from,
                to,
                isCapture,
                isCastling: Boolean(castlingRookMove),
                otherPiecesReachingTarget:
                    getPiecesReachingTarget(
                        gameState,
                        movingPiece,
                        to
                    ),
                statusAfter: "playing",
            }),
            color: movingPiece.color,
            pendingPromotion: true,
        };

        return {
            type: "promotion",
            gameState: {
                ...newGameState,
                moveHistory: appendRotationRecord(
                    [
                        ...(gameState.moveHistory ?? []),
                        pendingRecord,
                    ],
                    gameState.rotation,
                    nextRotation
                ),
            },
            square: to,
        };
    }

    /*
     * Record the completed position.
     */
const stateWithHistory =
    recordPosition(newGameState);

/*
 * Determine the resulting game status.
 *
 * Checkmate and stalemate take precedence over
 * automatic draw conditions.
 */
const resultingStatus =
    getGameStatus(stateWithHistory);

const fivefoldRepetition =
    isFivefoldRepetition(stateWithHistory);

/*
 * Created by QWEN:
 *
 * Normal Chess rooms follow the standard automatic draw
 * rules: threefold repetition and the 50-move rule end the
 * game without a claim. Rotating rooms keep their
 * claim-based thresholds (fivefold automatic, 75-move
 * automatic), checked below.
 */
const isStandardChess =
    gameState.standardChess === true;

const threefoldRepetition =
    isStandardChess &&
    isThreefoldRepetition(stateWithHistory);

const fiftyMoveDraw =
    isStandardChess &&
    isFiftyMoveDraw(stateWithHistory);

const insufficientMaterial =
    isInsufficientMaterial(stateWithHistory);

const seventyFiveMoveRule =
    isSeventyFiveMoveDraw(stateWithHistory);

let endReason: GameState["endReason"] = null;
let winner: Color | null = null;

if (resultingStatus === "checkmate") {
    endReason = "checkmate";
    winner = nextTurn === "white" ? "black" : "white";
} else if (resultingStatus === "stalemate") {
    endReason = "stalemate";
} else if (threefoldRepetition) {
    endReason = "threefold_repetition";
} else if (fiftyMoveDraw) {
    endReason = "fifty_move_rule";
} else if (fivefoldRepetition) {
    endReason = "fivefold_repetition";
} else if (insufficientMaterial) {
    endReason = "insufficient_material";
} else if (seventyFiveMoveRule) {
    endReason = "seventy_five_move_rule";
}

const isAutomaticDraw =
    endReason !== null &&
    endReason !== "checkmate" &&
    endReason !== "stalemate";

/*
 * Created by QWEN:
 *
 * Append this move to the move history, followed by a
 * rotation record when the move triggered a board turn.
 */
const moveRecord: MoveRecord = {
    kind: "move",
    san: buildMoveSan({
        movingPiece,
        from,
        to,
        isCapture,
        isCastling: Boolean(castlingRookMove),
        otherPiecesReachingTarget:
            getPiecesReachingTarget(
                gameState,
                movingPiece,
                to
            ),
        statusAfter: resultingStatus,
    }),
    color: movingPiece.color,
};

return {
    type: "move",
    gameState: {
        ...stateWithHistory,
        status: isAutomaticDraw
            ? "draw"
            : resultingStatus,
        winner,
        endReason,
        moveHistory: appendRotationRecord(
            [
                ...(gameState.moveHistory ?? []),
                moveRecord,
            ],
            gameState.rotation,
            nextRotation
        ),
    },
};
}

/*
 * Created by QWEN:
 *
 * Pieces of the same type and color (other than the mover)
 * that can legally reach the destination square. SAN uses
 * them for disambiguation, e.g. Nbd2 vs Nfd2.
 */
function getPiecesReachingTarget(
    gameState: GameState,
    movingPiece: Piece,
    to: Square
): Piece[] {
    if (
        movingPiece.type === "pawn" ||
        movingPiece.type === "king"
    ) {
        return [];
    }

    return gameState.pieces.filter(
        piece =>
            piece.id !== movingPiece.id &&
            piece.color === movingPiece.color &&
            piece.type === movingPiece.type &&
            getLegalMoves(
                piece,
                gameState
            ).includes(to)
    );
}

/*
 * Created by QWEN:
 *
 * Append the rotation record after a move when that move
 * turned the board.
 */
function appendRotationRecord(
    history: MoveRecord[],
    previousRotation: Rotation,
    nextRotation: Rotation
): MoveRecord[] {
    return nextRotation === previousRotation
        ? history
        : [
            ...history,
            {
                kind: "rotation",
                rotation: nextRotation,
            },
        ];
}


function findKing(
    color: Color,
    pieces: Piece[]
): Piece | undefined {
    return pieces.find(
        (piece) =>
            piece.type === "king" &&
            piece.color === color
    );
}


export function isKingInCheck(
    color: Color,
    pieces: Piece[],
    rotation: Rotation
): boolean {
    const king =
        findKing(
            color,
            pieces
        );

    if (!king) {
        return false;
    }

    const opponent =
        color === "white"
            ? "black"
            : "white";

    return isSquareAttacked(
        king.square,
        opponent,
        pieces,
        rotation
    );
}

function getEnPassantMoves(
    piece: Piece,
    gameState: GameState
): Square[]{

    if (piece.type !== "pawn") {
        return [];
    }

    const forward =
        piece.color === "white"
            ? -1
            : 1;

    const moves: Square[] = [];

    for (const fileOffset of [-1, 1]) {
        const target =
            movePhysicalToSquare(
                piece.square,
                gameState.rotation,
                fileOffset,
                forward
            );

        if (!target) {
            continue;
        }

        if (
            isEnPassantCapture(
                gameState,
                piece,
                target
            )
        ) {
            moves.push(target);
        }
    }

    return moves;
}
export function getLegalMoves(
    piece: Piece,
    gameState: GameState
): Square[] {
    // --------------------------------------------------
    // 1. Get normal movement options.
    // --------------------------------------------------

const pseudoLegalMoves =
    getPseudoLegalMoves(
        piece,
        gameState.pieces,
        gameState.rotation
    );

const enPassantMoves =
    getEnPassantMoves(
        piece,
        gameState
    );

    // --------------------------------------------------
    // 3. Get castling options.
    // --------------------------------------------------

    const castlingMoves =
        getCastlingMoves(
            piece,
            gameState
        );

    // --------------------------------------------------
    // 4. Combine all possible moves.
    // --------------------------------------------------

    const candidateMoves = [
        ...pseudoLegalMoves,
        ...enPassantMoves,
        ...castlingMoves,
    ];

    const legalMoves: Square[] = [];

    // --------------------------------------------------
    // 5. Test every candidate move.
    // --------------------------------------------------

    for (
        const destination of candidateMoves
    ) {

        // A king is never captured.
// The game ends through checkmate instead.
const targetPiece = gameState.pieces.find(
    otherPiece => otherPiece.square === destination
);

if (targetPiece?.type === "king") {
    continue;
}

        // --------------------------------------------------
        // Determine whether this candidate is en passant.
        // --------------------------------------------------

        const isEnPassant =
            isEnPassantCapture(
                gameState,
                piece,
                destination
            );

        const enPassantCapturedSquare =
            isEnPassant &&
            gameState.lastMove
                ? gameState.lastMove.to
                : null;

        // --------------------------------------------------
        // Determine whether this candidate is castling.
        // --------------------------------------------------

        /*
         * Created by QWEN: gate on the legal castling moves so
         * an ordinary king step onto a castling destination
         * does not also move the rook.
         */
        const castlingRookMove =
            castlingMoves.includes(destination)
                ? getCastlingRookMove(
                    piece,
                    destination
                )
                : null;

        // --------------------------------------------------
        // Create a hypothetical board representing
        // what the position would look like AFTER
        // this move.
        // --------------------------------------------------

        const hypotheticalPieces =
            gameState.pieces
                .filter((otherPiece) => {

                    // Normal capture:
                    //
                    // If another piece occupies the
                    // destination square, remove it.
                    if (
                        otherPiece.square ===
                        destination
                    ) {
                        return false;
                    }

                    // En-passant capture:
                    //
                    // The captured pawn is NOT on the
                    // destination square. It is on the
                    // square recorded by lastMove.
                    if (
                        enPassantCapturedSquare &&
                        otherPiece.square ===
                            enPassantCapturedSquare
                    ) {
                        return false;
                    }

                    return true;
                })
                .map((otherPiece) => {

                    // --------------------------------------------------
                    // Move the selected piece.
                    // --------------------------------------------------

                    if (
                        otherPiece.square ===
                        piece.square
                    ) {
                        return {
                            ...otherPiece,
                            square: destination,
                            hasMoved: true,
                        };
                    }

                    // --------------------------------------------------
                    // If this is castling, move the rook too.
                    // --------------------------------------------------

                    if (
                        castlingRookMove &&
                        otherPiece.square ===
                            castlingRookMove.from
                    ) {
                        return {
                            ...otherPiece,
                            square:
                                castlingRookMove.to,
                            hasMoved: true,
                        };
                    }

                    return otherPiece;
                });

        // --------------------------------------------------
        // Finally, make sure this hypothetical position
        // does not leave our own king in check.
        // --------------------------------------------------

        const kingInCheck = isKingInCheck(
    piece.color,
    hypotheticalPieces,
    gameState.rotation
);

if (!kingInCheck) {
    legalMoves.push(destination);
}
    }

    return legalMoves;
}


export function hasLegalMoves(
    gameState: GameState,
    color: Color
): boolean {
    const playerPieces =
        gameState.pieces.filter(
            (piece) =>
                piece.color === color
        );

    for (
        const piece of playerPieces
    ) {
        const legalMoves =
            getLegalMoves(
                piece,
                gameState
            );

        if (
            legalMoves.length > 0
        ) {
            return true;
        }
    }

    return false;
}


export function getGameStatus(
    gameState: GameState
): GameStatus {
    const playerToMove =
        gameState.turn;

    const inCheck =
        isKingInCheck(
            playerToMove,
            gameState.pieces,
            gameState.rotation
        );

    const canMove =
        hasLegalMoves(
            gameState,
            playerToMove
        );

    if (
        inCheck &&
        !canMove
    ) {
        return "checkmate";
    }

    if (
        !inCheck &&
        !canMove
    ) {
        return "stalemate";
    }

    if (inCheck) {
        return "check";
    }

    return "playing";
}

function getCastlingRookMove(
    piece: Piece,
    destination: Square
): {
    from: Square;
    to: Square;
} | null {
    if (piece.type !== "king") {
        return null;
    }

    if (
        piece.color === "white" &&
        destination === "g1"
    ) {
        return {
            from: "h1",
            to: "f1",
        };
    }

    if (
        piece.color === "white" &&
        destination === "c1"
    ) {
        return {
            from: "a1",
            to: "d1",
        };
    }

    if (
        piece.color === "black" &&
        destination === "g8"
    ) {
        return {
            from: "h8",
            to: "f8",
        };
    }

    if (
        piece.color === "black" &&
        destination === "c8"
    ) {
        return {
            from: "a8",
            to: "d8",
        };
    }

    return null;
}
