/* ------------------------------------------------------------------
 * Created by QWEN
 *
 * PGN import and replay.
 *
 * Parses the PGN documents this app exports (see buildPgn() in
 * notation.ts) — and standard PGN movetext in general — then
 * replays it through the game engine so the board rotations
 * reproduce exactly.
 *
 * Design notes:
 *
 *   - SAN is resolved by enumerating the legal moves of the
 *     side to move and matching the notation against them. This
 *     reuses the engine's own rules (pins, castling, en passant,
 *     promotion) instead of duplicating them, so a move only
 *     replays if the engine considers it legal.
 *
 *   - Board rotations in this variant are recorded as inline
 *     comments: { board rotates to 90° }. The engine rotates on
 *     its own schedule (every five completed rounds), so the
 *     comments are not needed to PLAY the game back — they are
 *     used to VALIDATE the document: a comment that disagrees
 *     with the rotation the engine derived means the PGN does
 *     not describe a game this engine would produce.
 *
 *   - Supported: seven-tag-free headers (ignored), inline {..}
 *     comments, ; line comments, move numbers, NAGs ($1), and
 *     the result token. Rejected: variations (...) and [FEN]
 *     tags, because the engine always starts from the standard
 *     position and cannot branch.
 * ------------------------------------------------------------------ */

import type {
    GameState,
    PromotionPiece,
    Rotation,
    Square,
} from "../types";

import { initialGameState } from "../initialGameState";

import {
    makeMove,
    getLegalMoves,
} from "./rules";

import { promotePawn } from "./promotion";

/* ------------------------------------------------------------------
 * Parsing
 * ------------------------------------------------------------------ */

export type PgnEvent =
    | { kind: "move"; san: string }
    | { kind: "rotation"; rotation: Rotation };

export type PgnParseResult =
    | {
        ok: true;
        events: PgnEvent[];
        /* The result token ("1-0", "1/2-1/2", ...), if present. */
        result: string | null;
    }
    | {
        ok: false;
        error: string;
    };

/*
 * Matches the rotation comments this app exports, e.g.
 * "{ board rotates to 90° }". Whitespace is flexible and the
 * degree sign may be spelled out.
 */
const ROTATION_COMMENT =
    /^board rotates to\s+(0|90|180|270)\s*(?:\u00B0|degrees)?$/i;

const MOVE_NUMBER = /^\d+\.+$/;

const NAG = /^\$\d+$/;

const RESULT_TOKENS = new Set([
    "1-0",
    "0-1",
    "1/2-1/2",
    "*",
]);

/*
 * Characters that can never be part of a movetext token.
 */
const TOKEN_BREAKERS = new Set([
    "{",
    "}",
    ";",
    "(",
    ")",
]);

function isWhitespace(ch: string): boolean {
    return /\s/.test(ch);
}

/**
 * Parses a PGN document into an ordered event list: SAN moves
 * and rotation comments, in document order.
 */
export function parsePgn(
    text: string
): PgnParseResult {
    const events: PgnEvent[] = [];

    let result: string | null = null;

    let i = 0;

    const length = text.length;

    while (i < length) {
        const ch = text[i];

        if (isWhitespace(ch)) {
            i++;
            continue;
        }

        /*
         * Header tag section entry: [Name "value"]. Ignored,
         * except [FEN], which this replay cannot honour.
         */
        if (ch === "[") {
            const end = text.indexOf("]", i);

            if (end === -1) {
                return {
                    ok: false,
                    error:
                        "Unterminated header tag: missing ']'.",
                };
            }

            const tag = text.slice(i + 1, end);

            const nameMatch = tag.match(/^\s*(\w+)/);

            if (
                nameMatch &&
                nameMatch[1].toLowerCase() === "fen"
            ) {
                return {
                    ok: false,
                    error:
                        "[FEN] tags are not supported: " +
                        "replays always start from the " +
                        "standard chess position.",
                };
            }

            i = end + 1;
            continue;
        }

        /*
         * Comment. Comments may nest in PGN, so track depth.
         * Rotation comments become events; every other comment
         * is dropped.
         */
        if (ch === "{") {
            let depth = 0;

            let j = i;

            for (; j < length; j++) {
                if (text[j] === "{") depth++;
                else if (text[j] === "}") {
                    depth--;
                    if (depth === 0) break;
                }
            }

            if (j >= length) {
                return {
                    ok: false,
                    error: "Unterminated comment: missing '}'.",
                };
            }

            const body = text
                .slice(i + 1, j)
                .trim();

            const rotationMatch =
                body.match(ROTATION_COMMENT);

            if (rotationMatch) {
                events.push({
                    kind: "rotation",
                    rotation: Number(
                        rotationMatch[1]
                    ) as Rotation,
                });
            }

            i = j + 1;
            continue;
        }

        /* Semicolon comment: runs to end of line. */
        if (ch === ";") {
            while (i < length && text[i] !== "\n") i++;
            continue;
        }

        /*
         * Variations are legal PGN but cannot be replayed
         * here: the engine has no branching.
         */
        if (ch === "(") {
            return {
                ok: false,
                error:
                    "Variations (...) are not supported: " +
                    "a replay follows one single line.",
            };
        }

        if (ch === ")") {
            return {
                ok: false,
                error:
                    "Unexpected ')': unbalanced variation.",
            };
        }

        /*
         * Movetext token.
         */
        let j = i;

        while (
            j < length &&
            !isWhitespace(text[j]) &&
            !TOKEN_BREAKERS.has(text[j])
        ) {
            j++;
        }

        const token = text.slice(i, j);

        /*
         * A breaker character sitting exactly here (e.g. a
         * stray '}'): skip it so the scan always advances.
         */
        if (token === "") {
            i++;
            continue;
        }

        i = j;

        if (MOVE_NUMBER.test(token)) continue;

        if (NAG.test(token)) continue;

        if (RESULT_TOKENS.has(token)) {
            result = token;
            continue;
        }

        /*
         * Strip trailing positional annotations ("e4!",
         * "Nf3?"): they carry no move information.
         */
        const san = token.replace(/[!?]+$/g, "");

        if (san === "") continue;

        events.push({ kind: "move", san });
    }

    if (
        !events.some(event => event.kind === "move")
    ) {
        return {
            ok: false,
            error:
                "No moves found in the PGN. Paste a PGN " +
                "exported from this app, or any PGN with " +
                "standard algebraic moves.",
        };
    }

    return { ok: true, events, result };
}

/* ------------------------------------------------------------------
 * SAN resolution
 * ------------------------------------------------------------------ */

/*
 * Standard move, with optional piece letter, disambiguation
 * (file, rank, or both), capture marker, destination,
 * promotion, and check/mate suffix:
 *
 *   [KQRBN] [file] [rank] [x] [a-h][1-8] [=QRBN] [+#]
 *
 * Piece letters are uppercase per PGN; promotion letters are
 * accepted in either case.
 */
const SAN_PATTERN =
    /^([KQRBN])?([a-h])?([1-8])?(x)?([a-h][1-8])(?:=([QRBNqrbn]))?([+#])?$/;

const CASTLING_KINGSIDE = new Set(["O-O", "0-0"]);

const CASTLING_QUEENSIDE = new Set(["O-O-O", "0-0-0"]);

/*
 * Maps the promotion letter from the notation (=Q, =R, =B,
 * =N — upper- or lowercase) to the engine's piece names.
 */
const PROMOTION_PIECES: Record<string, PromotionPiece> = {
    q: "queen",
    r: "rook",
    b: "bishop",
    n: "knight",
};

export interface ResolvedSan {
    from: Square;
    to: Square;
    /* Null for every move except promotions. */
    promotion: PromotionPiece | null;
}

function fileIndexOf(square: Square): number {
    return square.charCodeAt(0) - "a".charCodeAt(0);
}

/**
 * Resolves one SAN token against the position it was played
 * in. Returns null when the token is malformed or matches no
 * single legal move (including ambiguous cases).
 */
export function resolveSan(
    gameState: GameState,
    san: string
): ResolvedSan | null {
    /*
     * Castling: the king travels two files. Kingside moves
     * toward the h-file, queenside toward the a-file.
     */
    if (
        CASTLING_KINGSIDE.has(san) ||
        CASTLING_QUEENSIDE.has(san)
    ) {
        const kingside =
            CASTLING_KINGSIDE.has(san);

        const king = gameState.pieces.find(
            piece =>
                piece.type === "king" &&
                piece.color === gameState.turn
        );

        if (!king) return null;

        for (
            const destination of getLegalMoves(
                king,
                gameState
            )
        ) {
            const delta =
                fileIndexOf(destination) -
                fileIndexOf(king.square);

            if (
                Math.abs(delta) === 2 &&
                (kingside
                    ? delta > 0
                    : delta < 0)
            ) {
                return {
                    from: king.square,
                    to: destination,
                    promotion: null,
                };
            }
        }

        return null;
    }

    const match = san.match(SAN_PATTERN);

    if (!match) return null;

    const [,
        pieceLetter,
        disambiguationFile,
        disambiguationRank,
        ,
        destination,
        promotionLetter,
    ] = match;

    const to = destination as Square;

    const promotion: PromotionPiece | null =
        promotionLetter
            ? PROMOTION_PIECES[
                promotionLetter.toLowerCase()
            ]
            : null;

    const expectedType =
        pieceLetter === "N"
            ? "knight"
            : pieceLetter === "Q"
                ? "queen"
                : pieceLetter === "R"
                    ? "rook"
                    : pieceLetter === "B"
                        ? "bishop"
                        : pieceLetter === "K"
                            ? "king"
                            : "pawn";

    /*
     * Enumerate every legal move of the side to move and keep
     * the ones the notation could describe.
     */
    const candidates: ResolvedSan[] = [];

    for (const piece of gameState.pieces) {
        if (piece.color !== gameState.turn) continue;

        if (piece.type !== expectedType) continue;

        for (
            const legalDestination of getLegalMoves(
                piece,
                gameState
            )
        ) {
            if (legalDestination !== to) continue;

            /* Disambiguation, when present. */
            if (
                disambiguationFile &&
                piece.square[0] !== disambiguationFile
            ) {
                continue;
            }

            if (
                disambiguationRank &&
                piece.square[1] !== disambiguationRank
            ) {
                continue;
            }

            candidates.push({
                from: piece.square,
                to,
                promotion,
            });
        }
    }

    /*
     * Exactly one candidate means the notation is
     * unambiguous. Zero means illegal; more than one means
     * the notation failed to disambiguate.
     */
    if (candidates.length !== 1) return null;

    return candidates[0];
}

/* ------------------------------------------------------------------
 * Replay
 * ------------------------------------------------------------------ */

export type ReplayResult =
    | {
        ok: true;
        /*
         * One frame per played move: frames[0] is the
         * starting position, frames[k] the position after
         * k moves. Rotation comments annotate frames; they
         * do not create them.
         */
        frames: GameState[];
        result: string | null;
    }
    | {
        ok: false;
        error: string;
    };

function cloneInitialState(): GameState {
    return {
        ...initialGameState,
        pieces: initialGameState.pieces.map(
            piece => ({ ...piece })
        ),
        positionHistory: [
            ...initialGameState.positionHistory,
        ],
    };
}

/*
 * Created by QWEN:
 *
 * Options for replayPgn().
 */
export interface ReplayPgnOptions {
    /*
     * Default true.
     *
     * true:  replay as a ROTATING-CHESS game — the board turns
     *        90° after every five completed rounds and rotation
     *        comments are validated against the engine's
     *        rotations.
     *
     * false: replay as a STANDARD CHESS game — the board never
     *        rotates, so every move is played with standard
     *        chess geometry. This is how PGNs from ordinary
     *        chess games play back. Rotation comments become
     *        an error: they describe a game this replay is not
     *        running.
     */
    rotateBoard?: boolean;
}

/**
 * Parses and replays a PGN document through the game engine.
 *
 * Every move is validated by the engine itself, and every
 * rotation comment is checked against the rotation the engine
 * derived. The first inconsistency ends the replay with an
 * explanatory error.
 *
 * With `rotateBoard: false` the game replays under standard
 * chess rules instead (see ReplayPgnOptions).
 */
export function replayPgn(
    pgn: string,
    options: ReplayPgnOptions = {}
): ReplayResult {
    const rotateBoard =
        options.rotateBoard ?? true;

    const parsed = parsePgn(pgn);

    if (!parsed.ok) {
        return { ok: false, error: parsed.error };
    }

    let state = cloneInitialState();

    const frames: GameState[] = [state];

    let movesPlayed = 0;

    for (const event of parsed.events) {
        if (event.kind === "rotation") {
            /*
             * Standard-chess replay: the board never turns, so
             * a rotation comment contradicts the whole mode.
             */
            if (!rotateBoard) {
                return {
                    ok: false,
                    error:
                        `This PGN rotates the board ` +
                        `(comment after move ` +
                        `${movesPlayed}), but board ` +
                        `rotation is turned off. Turn ` +
                        `"Board rotation" on to replay ` +
                        `rotating-chess games.`,
                };
            }

            /*
             * The engine rotates by itself after every five
             * completed rounds; a comment may only DESCRIBE
             * that, never change it.
             */
            if (state.rotation !== event.rotation) {
                return {
                    ok: false,
                    error:
                        `Rotation comment after move ` +
                        `${movesPlayed} says ` +
                        `${event.rotation}\u00B0, but the ` +
                        `board is at ${state.rotation}\u00B0.`,
                };
            }

            continue;
        }

        const resolution = resolveSan(
            state,
            event.san
        );

        if (!resolution) {
            /*
             * Created by QWEN:
             *
             * A move that was legal when played but is illegal
             * here usually means a mode mismatch: a standard
             * chess game replayed with rotation on stops at
             * the first move after the board turned. Point at
             * the toggle.
             */
            const modeHint =
                rotateBoard && state.rotation !== 0
                    ? " If this is a standard chess game, " +
                      "turn board rotation off."
                    : "";

            return {
                ok: false,
                error:
                    `Move ${movesPlayed + 1} ` +
                    `("${event.san}") is not legal in ` +
                    `the current position.${modeHint}`,
            };
        }

        const moveResult = makeMove(
            state,
            resolution.from,
            resolution.to,
            { freezeRotation: !rotateBoard }
        );

        if (moveResult.type === "invalid") {
            /*
             * Cannot happen: resolveSan() only returns moves
             * the engine considers legal. Kept as a guard.
             */
            return {
                ok: false,
                error:
                    `Move ${movesPlayed + 1} ` +
                    `("${event.san}") was rejected by ` +
                    `the game engine.`,
            };
        }

        if (moveResult.type === "promotion") {
            /*
             * The pawn's arrival is complete; apply the
             * promotion the notation asked for. A missing
             * piece defaults to queen, the common shorthand.
             */
            state = promotePawn(
                moveResult.gameState,
                resolution.to,
                resolution.promotion ?? "queen"
            );
        } else {
            state = moveResult.gameState;
        }

        movesPlayed++;

        frames.push(state);
    }

    return {
        ok: true,
        frames,
        result: parsed.result,
    };
}