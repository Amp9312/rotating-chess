import type {
    Piece,
    Square,
    Rotation,
    // Created by QWEN: LastMove type, used for last-move highlighting
    LastMove,
} from "../types";

import {
    files,
    ranks,
    squareToCoordinates,
} from "../game/coordinates";

import {
    flipRotation,
    logicalToPhysical,
} from "../game/rotation";

/* Created by QWEN: useMemo + KeyboardEvent type,
 * used for keyboard navigation and screen-reader announcements */
import {
    useLayoutEffect,
    useMemo,
    useRef,
    useState,
} from "react";
import type {
    KeyboardEvent as ReactKeyboardEvent,
} from "react";


import "./ChessBoard.css";

interface ChessBoardProps {
    pieces: Piece[];
    selectedSquare?: Square | null;
    legalMoves?: Square[];
    readOnly?: boolean;
    rotation?: Rotation;
    /*
     * Created by QWEN:
     *
     * When true, the board is shown from the opposite
     * side (Black's perspective): the display is turned a
     * further 180 degrees on top of the game rotation.
     */
    flipped?: boolean;
    onSquareClick?: (
        square: Square
    ) => void;
    showCoordinates?: boolean;
    showRotationDebug?: boolean;
    // Created by QWEN: the most recent move, so its from/to
    // squares can be highlighted on the board
    lastMove?: LastMove | null;
    // Created by QWEN: human-readable game status (e.g.
    // "White to move"), announced to screen readers after
    // each move via the board's live region
    statusText?: string | null;
    endAnimationPhase: 
    | "idle"
    | "collapsing"
    | "result"
    | "restoring"
    | "complete";

onVortexComplete: () => void;
onRestoreComplete: () => void;
}

export function ChessBoard({
    pieces,
    selectedSquare,
    legalMoves = [],
    onSquareClick,
    rotation = 0,
    /* Created by QWEN: render from Black's side when
     * the seated player is Black. */
    flipped = false,
    showCoordinates = false,
    showRotationDebug = false,
    readOnly = false,
    // Created by QWEN: last-move highlighting
    lastMove = null,
    // Created by QWEN: screen-reader status announcements
    statusText = null,
    endAnimationPhase,
    onVortexComplete,
    onRestoreComplete,
}: ChessBoardProps) {

    /*
     * Created by QWEN:
     *
     * The rotation the display actually uses. Flipping the
     * board is a further 180-degree turn, so every visual
     * mapping below works off this value instead of the
     * game's raw rotation. (Board rotations compose, so
     * flipRotation(rotation) is exactly "rotate, then flip".)
     */
    const effectiveRotation: Rotation =
        flipped ? flipRotation(rotation) : rotation;

    const boardRef = useRef<HTMLDivElement>(null);
    const previousPositions = useRef<Map<string, DOMRect>>(new Map());
    const [isAnimating, setIsAnimating] = useState(false);
    const [isCollapsed, setIsCollapsed] = useState(false);

    /*
     * Created by QWEN:
     *
     * Keyboard navigation support.
     *
     * The board uses the "roving tabindex" pattern: exactly one
     * square carries tabIndex 0 (the current keyboard-focus
     * square) and every other square carries -1, so Tab enters
     * and leaves the board at a single stop. Arrow keys move
     * focus between squares in the direction they appear on
     * screen (physical space, so navigation stays intuitive
     * after a rotation), and Enter/Space activates the focused
     * square exactly like a click.
     */
    const [focusSquare, setFocusSquare] = useState<Square>("e2");
    const squareRefs = useRef<Map<Square, HTMLDivElement>>(new Map());

    const handleBoardKeyDown = (
        event: ReactKeyboardEvent<HTMLDivElement>
    ) => {
        const target = (event.target as HTMLElement).closest<HTMLElement>(
            ".board-square"
        );

        const square = target?.dataset.square as Square | undefined;

        if (!square) return;

        // Enter / Space activate the focused square, like a click.
        if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();

            if (readOnly || isAnimating) return;

            onSquareClick?.(square);
            return;
        }

        // Arrow keys move focus in on-screen directions.
        const deltas: Record<string, [number, number]> = {
            ArrowUp: [0, -1],
            ArrowDown: [0, 1],
            ArrowLeft: [-1, 0],
            ArrowRight: [1, 0],
        };

        const delta = deltas[event.key];

        if (!delta) return;

        event.preventDefault();

        const fromVisual = logicalToPhysical(
            squareToCoordinates(square),
            effectiveRotation
        );

        const targetFile = fromVisual.fileIndex + delta[0];
        const targetRow = fromVisual.rankIndex + delta[1];

        if (
            targetFile < 0 || targetFile > 7 ||
            targetRow < 0 || targetRow > 7
        ) {
            return;
        }

        // Find the logical square occupying that physical cell.
        for (const file of files) {
            for (const rank of ranks) {
                const candidate = `${file}${rank}` as Square;

                const visual = logicalToPhysical(
                    squareToCoordinates(candidate),
                    effectiveRotation
                );

                if (
                    visual.fileIndex === targetFile &&
                    visual.rankIndex === targetRow
                ) {
                    setFocusSquare(candidate);
                    squareRefs.current.get(candidate)?.focus();
                    return;
                }
            }
        }
    };

    /*
     * Created by QWEN:
     *
     * Text announced by screen readers through the polite live
     * region rendered below the board, whenever the selection
     * or the last move changes.
     */
    const announcement = useMemo(() => {
        if (selectedSquare) {
            const piece = pieces.find(
                p => p.square === selectedSquare
            );

            const moves =
                legalMoves.length > 0
                    ? legalMoves.join(", ")
                    : "none";

            return piece
                ? `${piece.color} ${piece.type} selected on ${selectedSquare}. Legal moves: ${moves}.`
                : `${selectedSquare} selected. Legal moves: ${moves}.`;
        }

        if (lastMove) {
            const movedPiece = pieces.find(
                p => p.square === lastMove.to
            );

            const name = movedPiece
                ? `${movedPiece.color} ${movedPiece.type}`
                : "Piece";

            // Castling is a king move of two files.
            const fileDistance = Math.abs(
                lastMove.to.charCodeAt(0) -
                lastMove.from.charCodeAt(0)
            );

            const base =
                movedPiece?.type === "king" && fileDistance === 2
                    ? `${name} castled ${lastMove.to.charCodeAt(0) > lastMove.from.charCodeAt(0) ? "kingside" : "queenside"}`
                    : `${name} moved from ${lastMove.from} to ${lastMove.to}`;

            return statusText ? `${base}. ${statusText}` : `${base}.`;
        }

        return statusText ?? "";
    }, [
        selectedSquare,
        lastMove,
        legalMoves,
        pieces,
        statusText,
    ]);
    useLayoutEffect(() => {
        const board = boardRef.current;
        if (!board) return;

        const squares = Array.from(
            board.querySelectorAll<HTMLElement>(".board-square")
        );

        const newPositions = new Map<string, DOMRect>();

        squares.forEach((square) => {
            const squareName = square.dataset.square;

            if (squareName) {
                newPositions.set(
                    squareName,
                    square.getBoundingClientRect()
                );
            }
        });

        const oldPositions = previousPositions.current;

        // Don't animate the initial render.
        if (oldPositions.size === 0) {
            previousPositions.current = newPositions;
            return;
        }

        // Respect reduced-motion preferences.
        if (
            window.matchMedia(
                "(prefers-reduced-motion: reduce)"
            ).matches
        ) {
            previousPositions.current = newPositions;
            return;
        }

        const animations: Animation[] = [];

        squares.forEach((square) => {
            const squareName = square.dataset.square;
            if (!squareName) return;

            const oldPosition = oldPositions.get(squareName);
            const newPosition = newPositions.get(squareName);

            if (!oldPosition || !newPosition) return;

            const deltaX = oldPosition.left - newPosition.left;
            const deltaY = oldPosition.top - newPosition.top;

            if (deltaX === 0 && deltaY === 0) return;

            const animation = square.animate(
                [
                    {
                        transform: `translate(${deltaX}px, ${deltaY}px)`,
                    },
                    {
                        transform: "translate(0, 0)",
                    },
                ],
                {
                    duration: 700,
                    easing: "ease-in-out",
                }
            );

            animations.push(animation);
        });

        previousPositions.current = newPositions;

        if (animations.length === 0) return;

        setIsAnimating(true);

        Promise.all(
            animations.map(animation => animation.finished)
        ).then(() => {
            setIsAnimating(false);
        }).catch(() => {
            setIsAnimating(false);
        });

        /*
     * Created by QWEN: keyed on the effective rotation so
     * toggling the board flip (Black's perspective) animates
     * the squares into their new positions just like a game
     * rotation does.
     */
}, [effectiveRotation]);
useLayoutEffect(() => {
    const board = boardRef.current;

    if (!board) return;

    // Wait for the existing rotation animation to finish.
    if (endAnimationPhase === "collapsing" && isAnimating) {
        return;
    }

    if (endAnimationPhase === "collapsing") {
        const squares = Array.from(
            board.querySelectorAll<HTMLElement>(".board-square")
        );

        // Reduced-motion users skip the vortex.
        if (
            window.matchMedia(
                "(prefers-reduced-motion: reduce)"
            ).matches
        ) {
            setIsCollapsed(true);
            onVortexComplete();
            return;
        }

        const boardRect = board.getBoundingClientRect();

        const centerX = boardRect.left + boardRect.width / 2;
        const centerY = boardRect.top + boardRect.height / 2;

        const animations: Animation[] = [];

        squares.forEach((square) => {
            const rect = square.getBoundingClientRect();

            const tileX = rect.left + rect.width / 2;
            const tileY = rect.top + rect.height / 2;

            const dx = centerX - tileX;
            const dy = centerY - tileY;

            const distance = Math.sqrt(dx * dx + dy * dy);
            const angle = Math.atan2(dy, dx);

            // Add a tangential offset to create the spiral.
            const tangentX = -Math.sin(angle) * distance * 0.35;
            const tangentY = Math.cos(angle) * distance * 0.35;

            const animation = square.animate(
                [
                    {
                        transform: "translate(0, 0) rotate(0deg) scale(1)",
                        opacity: 1,
                    },
                    {
                        transform: `
                            translate(
                                ${dx * 0.45 + tangentX}px,
                                ${dy * 0.45 + tangentY}px
                            )
                            rotate(180deg)
                            scale(0.65)
                        `,
                        opacity: 0.8,
                        offset: 0.55,
                    },
                    {
                        transform: `
                            translate(${dx}px, ${dy}px)
                            rotate(540deg)
                            scale(0)
                        `,
                        opacity: 0,
                    },
                ],
                {
                    duration: 1500,
                    delay: (distance / (boardRect.width * 0.71)) * 180,
                    easing: "cubic-bezier(0.45, 0, 0.8, 1)",
                    fill: "forwards",
                }
            );

            animations.push(animation);
        });

        Promise.all(
            animations.map(animation => animation.finished)
        ).then(() => {
            setIsCollapsed(true);

            // Remove the individual tile animations.
            animations.forEach(animation => animation.cancel());

            onVortexComplete();
        }).catch(() => {
            // Animation was interrupted.
        });

        return;
    }

    if (endAnimationPhase === "restoring") {
        setIsCollapsed(false);

        if (
            window.matchMedia(
                "(prefers-reduced-motion: reduce)"
            ).matches
        ) {
            onRestoreComplete();
            return;
        }

        const animation = board.animate(
            [
                { opacity: 0 },
                { opacity: 1 },
            ],
            {
                duration: 800,
                easing: "ease-out",
            }
        );

        animation.finished.then(() => {
            onRestoreComplete();
        }).catch(() => {
            // Animation was interrupted.
        });
    }

}, [
    endAnimationPhase,
    isAnimating,
    onVortexComplete,
    onRestoreComplete,
]);
    return (
        <>
<div
    /* Created by QWEN: keyboard navigation + screen readers */
    role="group"
    aria-label="Chess board. Use arrow keys to move between squares and Enter or Space to select."
    onKeyDown={handleBoardKeyDown}
    className={[
        "chess-board",
        isCollapsed ? "board-collapsed" : "",
    ].join(" ")}
    ref={boardRef}
    aria-busy={isAnimating}
>
            {ranks.flatMap((rank) =>
                files.map((file) => {
                    const square =
                        `${file}${rank}` as Square;

                    const {
                        fileIndex,
                        rankIndex,
                    } =
                        squareToCoordinates(
                            square
                        );

                    /*
                     * Determine the square's color
                     * from its LOGICAL coordinates.
                     *
                     * Rotation changes where the square
                     * appears, not what color the square is.
                     */
                    const isLightSquare =
                        (fileIndex + rankIndex) % 2 === 0;

                    /*
                     * Determine where this logical square
                     * should appear visually.
                     *
                     * Created by QWEN: uses the effective
                     * rotation so a flipped board (Black's
                     * perspective) maps squares correctly.
                     */
                    const visual =
                        logicalToPhysical(
                            {
                                fileIndex,
                                rankIndex,
                            },
                            effectiveRotation
                        );

                    const piece =
                        pieces.find(
                            piece =>
                                piece.square ===
                                square
                        );

                    const isSelected =
                        selectedSquare === square;

                    const isLegalMove =
                        legalMoves.includes(
                            square
                        );

                    /*
                     * Created by QWEN:
                     *
                     * True when this square is the source
                     * or destination of the most recent
                     * move, so it can receive the
                     * last-move highlight.
                     */
                    const isLastMove =
                        lastMove !== null &&
                        (lastMove.from === square ||
                            lastMove.to === square);
                    return (
                        <div
                            key={square}
                            data-square={square}
                            /* Created by QWEN: make each square a
                             * keyboard-focusable button with an
                             * accessible name describing the square
                             * and any piece on it (e.g. "e4, white
                             * pawn"), and use a roving tabindex so
                             * Tab visits the board exactly once. */
                            role="button"
                            tabIndex={
                                focusSquare === square ? 0 : -1
                            }
                            ref={element => {
                                if (element) {
                                    squareRefs.current.set(
                                        square,
                                        element
                                    );
                                } else {
                                    squareRefs.current.delete(
                                        square
                                    );
                                }
                            }}
                            aria-label={buildSquareLabel(
                                square,
                                piece,
                                isSelected,
                                isLegalMove,
                                isLastMove
                            )}
                            className={[
                                "board-square",

                                isLightSquare
                                    ? "light-square"
                                    : "dark-square",

                                // Created by QWEN: last-move highlight
                                isLastMove
                                    ? "last-move-square"
                                    : "",

                                isSelected
                                    ? "selected-square"
                                    : "",

                                isLegalMove
                                    ? "legal-move-square"
                                    : "",
                            ].join(" ")}
                            style={{
                                gridColumn:
                                    visual.fileIndex + 1,

                                gridRow:
                                    visual.rankIndex + 1,
                            }}
onClick={() => {
    /* Created by QWEN: keep the roving keyboard focus in
     * sync with mouse/touch interaction, so a keyboard user
     * can Tab back into the board at the last square that
     * was used. The focus ring itself only appears for
     * keyboard interaction (:focus-visible). */
    setFocusSquare(square);
    squareRefs.current.get(square)?.focus({
        preventScroll: true,
    });

    if (readOnly || isAnimating) return;
    onSquareClick?.(square);
}}
                        >
                            {showCoordinates && (
    <span
        /* Created by QWEN: the square name is already part
         * of the square's aria-label */
        aria-hidden="true"
        className="square-coordinate"
    >
        {square}
    </span>
)}

{showRotationDebug && (
    <span
        /* Created by QWEN: decorative debug overlay */
        aria-hidden="true"
        className="physical-coordinate"
    >
        {visual.fileIndex},{visual.rankIndex}
    </span>
)}

{piece && (
    <span
        /* Created by QWEN: hide the Unicode chess glyph from
         * screen readers (they announce glyphs inconsistently);
         * the square's aria-label already names the piece. */
        aria-hidden="true"
        /* Created by QWEN: the side class drives the
         * AA-compliant piece colors (see ChessBoard.css);
         * the glyph itself stays hidden from screen
         * readers. */
        className={`piece piece-${piece.color}`}
    >
        {getPieceSymbol(piece)}
    </span>
)}
                        </div>
                    );
                })
            )}
        </div>

        {/* Created by QWEN: polite live region so screen
         * readers announce piece selection, moves, castling
         * and check/status changes without stealing focus. */}
        <div
            className="visually-hidden"
            role="status"
            aria-live="polite"
            aria-atomic="true"
        >
            {announcement}
        </div>
        </>
    );
}

/*
 * Created by QWEN:
 *
 * Builds a square's accessible name, e.g.:
 *
 *   "e4, empty"
 *   "e2, white pawn"
 *   "e2, white pawn, selected"
 *   "e3, empty, legal move"
 *   "e2, empty, last move"
 *
 * This is what a screen reader reads when the square receives
 * keyboard focus, so a user with a screen reader learns whether
 * a piece occupies the tile and which piece it is.
 */
function buildSquareLabel(
    square: Square,
    piece: Piece | undefined,
    isSelected: boolean,
    isLegalMove: boolean,
    isLastMove: boolean
): string {
    const parts = [
        square,
        piece
            ? `${piece.color} ${piece.type}`
            : "empty",
    ];

    if (isSelected) parts.push("selected");
    if (isLegalMove) parts.push("legal move");
    if (isLastMove) parts.push("last move");

    return parts.join(", ");
}

/**
 * Converts our internal piece representation into
 * something the browser can display.
 */
function getPieceSymbol(
    piece: Piece
): string {

    /* Created by QWEN: both sides now use the SOLID glyph
     * set (♚♛♜♝♞♟). Unicode chess codepoints choose the
     * shape only — color comes from the .piece-white /
     * .piece-black classes — so white pieces render as a
     * filled white body with a dark edge, like a real
     * chess set. The old hollow white glyphs (♔♕♖♗♘♙)
     * were thin outlines that the AA contrast stroke
     * visually swallowed. */
    const symbols = {
        king: "♚",
        queen: "♛",
        rook: "♜",
        bishop: "♝",
        knight: "♞",
        pawn: "♟",
    };

    return symbols[piece.type];
}

export default ChessBoard;