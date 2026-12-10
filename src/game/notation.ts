/* ------------------------------------------------------------------
 * Created by QWEN
 *
 * Move notation: algebraic notation, move-history shaping for the
 * UI, and PGN/FEN export.
 *
 * SAN is written in LOGICAL square space. The logical squares never
 * rotate (only the display does), so standard SAN such as "Nf3"
 * stays unambiguous under rotation. Board orientation is supplied
 * separately by "rotation" records interleaved with the moves.
 * ------------------------------------------------------------------ */

import type {
    Color,
    GameStatus,
    GameState,
    MoveRecord,
    Piece,
    PieceType,
    PromotionPiece,
    Rotation,
    Square,
} from "../types";

import { files } from "./coordinates";

const PIECE_LETTERS: Record<PieceType, string> = {
    king: "K",
    queen: "Q",
    rook: "R",
    bishop: "B",
    knight: "N",
    pawn: "",
};

const FEN_LETTERS: Record<PieceType, string> = {
    king: "k",
    queen: "q",
    rook: "r",
    bishop: "b",
    knight: "n",
    pawn: "p",
};

function checkSuffix(status: GameStatus): string {
    if (status === "checkmate") return "#";
    if (status === "check") return "+";
    return "";
}

export interface MoveSanContext {
    movingPiece: Piece;
    from: Square;
    to: Square;
    isCapture: boolean;
    isCastling: boolean;
    /*
     * Other pieces of the same type and color that can legally
     * reach `to`. Used for SAN disambiguation (Nbd2 vs Nfd2).
     */
    otherPiecesReachingTarget: Piece[];
    /*
     * The piece chosen for a promotion, or null/undefined for
     * every other move.
     */
    promotion?: PromotionPiece | null;
    /*
     * Game status AFTER the move, for the "+" / "#" suffix.
     * For pending promotions this is unknown and passed as
     * "playing"; promotePawn() appends the real suffix later.
     */
    statusAfter: GameStatus;
}

/**
 * Builds standard algebraic notation for one move.
 */
export function buildMoveSan(
    context: MoveSanContext
): string {
    const {
        movingPiece,
        from,
        to,
        isCapture,
        isCastling,
        otherPiecesReachingTarget,
        promotion,
        statusAfter,
    } = context;

    const suffix = checkSuffix(statusAfter);

    if (isCastling) {
        // Kingside moves the king toward the h-file.
        const side =
            to.charCodeAt(0) > from.charCodeAt(0)
                ? "O-O"
                : "O-O-O";

        return side + suffix;
    }

    const promotionSuffix = promotion
        ? "=" + promotion.charAt(0).toUpperCase()
        : "";

    if (movingPiece.type === "pawn") {
        // Pawn captures are prefixed with the source file,
        // e.g. "exd5" (en passant included).
        return (
            (isCapture ? from[0] + "x" : "") +
            to +
            promotionSuffix +
            suffix
        );
    }

    /*
     * Disambiguate when another piece of the same type could
     * also move to the destination: use the file letter when
     * it is unique among the candidates, else the rank digit.
     */
    let disambiguation = "";

    if (otherPiecesReachingTarget.length > 0) {
        const sharesFile = otherPiecesReachingTarget.some(
            piece => piece.square[0] === from[0]
        );

        const sharesRank = otherPiecesReachingTarget.some(
            piece => piece.square[1] === from[1]
        );

        if (!sharesFile) {
            disambiguation = from[0];
        } else if (!sharesRank) {
            disambiguation = from[1];
        } else {
            disambiguation = from;
        }
    }

    return (
        PIECE_LETTERS[movingPiece.type] +
        disambiguation +
        (isCapture ? "x" : "") +
        to +
        promotionSuffix +
        suffix
    );
}

/* ------------------------------------------------------------------
 * Move-history shaping for the UI
 * ------------------------------------------------------------------ */

export type HistoryRow =
    | {
        kind: "move";
        number: number;
        white: string | null;
        black: string | null;
        /* Marks the cell holding the most recent move. */
        whiteIsLastMove?: boolean;
        blackIsLastMove?: boolean;
        /* The row's black move has not been played yet. */
        blackPending?: boolean;
    }
    | {
        kind: "rotation";
        rotation: Rotation;
    }
    | {
        kind: "pending";
        number: number;
        color: Color;
    };

/**
 * Groups the flat move history into display rows: numbered
 * white/black pairs, rotation separators, and a pending row for
 * the move currently to play.
 */
export function toHistoryRows(
    moveHistory: MoveRecord[],
    turn: Color,
    status: GameStatus
): HistoryRow[] {
    const rows: HistoryRow[] = [];

    /*
     * Index of the last "move" record, so the UI can highlight
     * the cell holding the most recent move.
     */
    let lastMoveIndex = -1;

    for (
        let i = moveHistory.length - 1;
        i >= 0;
        i--
    ) {
        if (moveHistory[i].kind === "move") {
            lastMoveIndex = i;
            break;
        }
    }

    let current: Extract<HistoryRow, { kind: "move" }> | null =
        null;

    let movesSeen = 0;

    for (let index = 0; index < moveHistory.length; index++) {
        const record = moveHistory[index];

        if (record.kind === "rotation") {
            rows.push({
                kind: "rotation",
                rotation: record.rotation,
            });

            current = null;
            continue;
        }

        const number = Math.floor(movesSeen / 2) + 1;

        if (!current || current.number !== number) {
            current = {
                kind: "move",
                number,
                white: null,
                black: null,
            };

            rows.push(current);
        }

        const isLastMove = index === lastMoveIndex;

        if (record.color === "white") {
            current.white = record.san;
            if (isLastMove) current.whiteIsLastMove = true;
        } else {
            current.black = record.san;
            if (isLastMove) current.blackIsLastMove = true;
        }

        movesSeen++;
    }

    /*
     * Show what move is coming next while the game is live.
     */
    const inProgress =
        status === "playing" || status === "check";

    if (inProgress) {
        if (movesSeen % 2 === 1 && current) {
            // White just moved; black's cell is next.
            current.blackPending = true;
        } else {
            rows.push({
                kind: "pending",
                number: Math.floor(movesSeen / 2) + 1,
                color: turn,
            });
        }
    }

    return rows;
}

/* ------------------------------------------------------------------
 * PGN / FEN export
 * ------------------------------------------------------------------ */

function pgnResult(gameState: GameState): string {
    if (gameState.status === "checkmate") {
        return gameState.winner === "white" ? "1-0" : "0-1";
    }

    if (
        gameState.status === "stalemate" ||
        gameState.status === "draw"
    ) {
        return "1/2-1/2";
    }

    return "*";
}

/**
 * Builds a FEN string for the current position.
 *
 * The en-passant target field is always "-": it cannot be
 * recovered reliably from the recorded game state, and a wrong
 * target would be worse than an absent one.
 */
export function buildFen(gameState: GameState): string {
    const rankRows: string[] = [];

    for (let rank = 8; rank >= 1; rank--) {
        let row = "";
        let emptyCount = 0;

        for (const file of files) {
            const square = `${file}${rank}` as Square;

            const piece = gameState.pieces.find(
                other => other.square === square
            );

            if (!piece) {
                emptyCount++;
                continue;
            }

            if (emptyCount > 0) {
                row += emptyCount;
                emptyCount = 0;
            }

            const letter = FEN_LETTERS[piece.type];

            row +=
                piece.color === "white"
                    ? letter.toUpperCase()
                    : letter;
        }

        if (emptyCount > 0) row += emptyCount;

        rankRows.push(row);
    }

    const unmovedPieceAt = (
        square: Square,
        type: PieceType,
        color: Color
    ): boolean =>
        gameState.pieces.some(
            piece =>
                piece.square === square &&
                piece.type === type &&
                piece.color === color &&
                !piece.hasMoved
        );

    let castling = "";

    if (
        unmovedPieceAt("e1", "king", "white") &&
        unmovedPieceAt("h1", "rook", "white")
    ) {
        castling += "K";
    }

    if (
        unmovedPieceAt("e1", "king", "white") &&
        unmovedPieceAt("a1", "rook", "white")
    ) {
        castling += "Q";
    }

    if (
        unmovedPieceAt("e8", "king", "black") &&
        unmovedPieceAt("h8", "rook", "black")
    ) {
        castling += "k";
    }

    if (
        unmovedPieceAt("e8", "king", "black") &&
        unmovedPieceAt("a8", "rook", "black")
    ) {
        castling += "q";
    }

    if (!castling) castling = "-";

    const moveCount = gameState.moveHistory.filter(
        record => record.kind === "move"
    ).length;

    return [
        rankRows.join("/"),
        gameState.turn === "white" ? "w" : "b",
        castling,
        "-",
        gameState.halfMoveClock,
        Math.floor(moveCount / 2) + 1,
    ].join(" ");
}

/**
 * Builds a PGN document for the game: standard tags, the
 * position FEN, and a movetext in which every board rotation
 * appears as an inline comment.
 */
export function buildPgn(gameState: GameState): string {
    /*
     * Created by QWEN:
     *
     * Only two tags are emitted, and each earns its place:
     *
     *   [Date]   archival context that cannot be derived
     *            from the movetext.
     *   [Result] what readers display, and the difference
     *            between an in-progress, drawn, or decided
     *            game.
     *
     * Deliberately omitted:
     *
     *   [Event]/[Site]/[White]/[Black]  placeholders with no
     *       information (the game has no player names).
     *   [FEN]  redundant: the movetext always starts from the
     *       initial position. (It was also spec-incorrect:
     *       [FEN] declares the STARTING position, and the
     *       final position was emitted here.)
     *   [RotationSequence]  redundant: the inline rotation
     *       comments pin the orientation at every move, which
     *       is strictly more precise than one sequence tag.
     */
    const tags = [
        `[Date "${new Date()
            .toISOString()
            .slice(0, 10)
            .replace(/-/g, ".")}"]`,
        `[Result "${pgnResult(gameState)}"]`,
    ];

    /*
     * Movetext, wrapped near 80 columns on move boundaries.
     */
    const lines: string[] = [];

    let current = "";

    const push = (token: string) => {
        if (
            current.length > 0 &&
            current.length + 1 + token.length > 80
        ) {
            lines.push(current);
            current = token;
            return;
        }

        current = current
            ? `${current} ${token}`
            : token;
    };

    let movesSeen = 0;

    for (const record of gameState.moveHistory) {
        if (record.kind === "rotation") {
            push(
                `{ board rotates to ${record.rotation}\u00B0 }`
            );
            continue;
        }

        if (record.color === "white") {
            push(
                `${Math.floor(movesSeen / 2) + 1}. ${record.san}`
            );
        } else {
            push(record.san);
        }

        movesSeen++;
    }

    if (current.length > 0) lines.push(current);

    return [...tags, "", ...lines, ""].join("\n");
}