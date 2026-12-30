/*
 * Created by QWEN: computer-opponent identities for solo
 * games (pure data, no DOM — safe for the Worker build).
 */
import type { BotId } from "./game/characters";

/**
 * The two possible chess colors.
 *
 * TypeScript will now prevent us from accidentally
 * assigning something like "green" to a piece's color.
 */
export type Color = "white" | "black";

export type PlayerRole =
    | "player"
    | "spectator";

/**
 * The six types of chess pieces.
 */
export type PieceType =
    | "king"
    | "queen"
    | "rook"
    | "bishop"
    | "knight"
    | "pawn";


/**
 * A chess file is one of the eight vertical columns.
 */
export type File = "a" | "b" | "c" | "d" | "e" | "f" | "g" | "h";


/**
 * A chess rank is one of the eight horizontal rows.
 */
export type Rank = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8;

/**
 * A Square combines a file and rank.
 *
 * Examples:
 *
 * "a1"
 * "e4"
 * "h8"
 *
 * TypeScript will use this definition to catch
 * invalid chess coordinates.
 */
export type Square = `${File}${Rank}`;

export type Rotation = 0 | 90 | 180 | 270;

export type GameStatus =
    | "playing"
    | "check"
    | "checkmate"
    | "stalemate"
    | "draw";

export type PromotionPiece =
    | "queen"
    | "rook"
    | "bishop"
    | "knight";

export type GameEndReason =
    | "checkmate"
    | "stalemate"
    | "fivefold_repetition"
    | "insufficient_material"
    | "seventy_five_move_rule"
    | "threefold_repetition_claim"
    | "fifty_move_rule_claim"
    /* Created by QWEN: automatic draws in Normal Chess mode
     * (standard chess recognizes repetition and the 50-move
     * rule automatically, without a claim). */
    | "threefold_repetition"
    | "fifty_move_rule"
    | "agreement";

/**
 * Represents one chess piece on the board.
 */
export interface Piece {
    id: string;
    type: PieceType;
    color: Color;
    square: Square;
    hasMoved: boolean;
}

export interface LastMove {
    pieceId: string;
    from: Square;
    to: Square;
}

/* ------------------------------------------------------------------
 * Created by QWEN
 *
 * One entry in the game's move history.
 *
 * A "move" record stores standard algebraic notation in LOGICAL
 * square space (the logical squares never rotate, so SAN such as
 * "Nf3" is unambiguous regardless of board orientation).
 *
 * A "rotation" record is inserted at the moment the board turns,
 * so a reader can reconstruct the orientation every move was
 * played under. This is the orientation context the notation
 * design calls for: standard SAN plus explicit rotation markers.
 * ------------------------------------------------------------------ */
export type MoveRecord =
    | {
        kind: "move";
        san: string;
        color: Color;
        /*
         * Promotion moves are recorded before the player has
         * chosen the replacement piece; promotePawn() later
         * fills in the "=Q" suffix and clears this flag.
         */
        pendingPromotion?: boolean;
    }
    | {
        kind: "rotation";
        rotation: Rotation;
    };

export interface GameState {
    pieces: Piece[];
    turn: Color;
    rotation: Rotation;
    completedRounds: number;
    status: GameStatus;
    lastMove: LastMove | null;
    halfMoveClock: number;
    positionHistory: string[];
    drawOffer: Color | null;
    winner: Color | null;
    endReason: GameEndReason | null;
    /*
     * Created by QWEN: ordered log of moves and board
     * rotations, maintained by makeMove()/promotePawn().
     */
    moveHistory: MoveRecord[];

    /*
     * Created by QWEN: true when the game is played against
     * the built-in computer opponent instead of a second
     * human. Set by the worker at room creation.
     */
    solo: boolean;

    /*
     * Created by QWEN: which computer character plays a solo
     * game, and which color it plays. Optional so solo rooms
     * persisted before characters existed remain valid; a
     * missing botId/botColor means the original bot (Neo)
     * as Black.
     */
    botId?: BotId | null;
    botColor?: Color | null;

    /*
     * Created by QWEN: true when the room plays standard
     * chess ("Normal Chess" mode) — the board never rotates
     * and draws follow the standard automatic rules
     * (threefold repetition and the 50-move rule end the
     * game without a claim). Optional so rooms persisted
     * before the mode existed remain valid; a missing
     * standardChess means rotating chess. Set by the worker
     * at room creation.
     */
    standardChess?: boolean;
}