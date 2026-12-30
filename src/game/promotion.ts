import type {
    Color,
    GameState,
    Piece,
    PromotionPiece,
    Rotation,
    Square,
} from "../types";

import {
    squareToPhysical,
} from "./rotation";

import {
    recordPosition,
    isFivefoldRepetition,
    isThreefoldRepetition,
    isFiftyMoveDraw,
    isInsufficientMaterial,
    isSeventyFiveMoveDraw,
} from "./draw";

import { getGameStatus } from "./rules";

export function isPromotionSquare(
    square: Square,
    color: Color,
    rotation: Rotation
): boolean {
    const physical =
        squareToPhysical(
            square,
            rotation
        );

    if (color === "white") {
        return physical.rankIndex === 0;
    }

    return physical.rankIndex === 7;
}




export function promotePawn(
    gameState: GameState,
    square: Square,
    promotionPiece: PromotionPiece
): GameState {
    /*
     * Replace the pawn with the selected promotion piece.
     */
    const pieces =
        gameState.pieces.map(
            (piece: Piece) => {
                if (
                    piece.square === square &&
                    piece.type === "pawn"
                ) {
                    return {
                        ...piece,
                        type: promotionPiece,
                    };
                }

                return piece;
            }
        );

    /*
     * Construct the promoted game state.
     */
    const promotedGameState: GameState = {
        ...gameState,
        pieces,
    };

    /*
     * Determine the resulting game status.
     */
    const resultingStatus =
        getGameStatus(promotedGameState);

    /*
     * Created by QWEN:
     *
     * makeMove() recorded this move before the promotion
     * choice existed. Now that the piece is known, fill in the
     * "=Piece" suffix (plus the check/mate suffix) on that
     * pending history record.
     */
    const history = gameState.moveHistory ?? [];

    let patchedHistory = history;

    for (let i = history.length - 1; i >= 0; i--) {
        const record = history[i];

        if (
            record.kind === "move" &&
            record.pendingPromotion
        ) {
            const suffix =
                resultingStatus === "checkmate"
                    ? "#"
                    : resultingStatus === "check"
                        ? "+"
                        : "";

            patchedHistory = [
                ...history.slice(0, i),
                {
                    ...record,
                    san:
                        record.san +
                        "=" +
                        promotionPiece.charAt(0).toUpperCase() +
                        suffix,
                    pendingPromotion: false,
                },
                ...history.slice(i + 1),
            ];

            break;
        }
    }

    const stateWithPromotionHistory: GameState = {
        ...promotedGameState,
        moveHistory: patchedHistory,
    };

    /*
     * Record the completed position in history.
     */
    const stateWithHistory =
        recordPosition({
            ...stateWithPromotionHistory,
            status: resultingStatus,
        });

    /*
     * Check automatic draw conditions.
     *
     * Checkmate and stalemate take precedence.
     */
const fivefoldRepetition =
    isFivefoldRepetition(stateWithHistory);

/* Created by QWEN: Normal Chess rooms use the standard
 * automatic draw rules — see makeMove() in rules.ts. */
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
    winner = gameState.turn === "white" ? "black" : "white";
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

return {
    ...stateWithHistory,
    status: isAutomaticDraw
        ? "draw"
        : resultingStatus,
    winner,
    endReason,
};
}

