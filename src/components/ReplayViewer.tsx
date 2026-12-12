/* ------------------------------------------------------------------
 * Created by QWEN
 *
 * PGN replay viewer.
 *
 * Paste a PGN document (for example one exported from this
 * app), load it, and step through the game move by move on a
 * read-only board. Board rotations replay exactly, because the
 * moves are re-run through the same game engine the live game
 * uses (see src/game/pgn.ts).
 * ------------------------------------------------------------------ */

import { useState } from "react";

import ChessBoard from "./ChessBoard";

import { replayPgn } from "../game/pgn";

import type {
    GameStatus,
    GameState,
} from "../types";

interface ReplayViewerProps {
    onExit: () => void;
}

function statusLabel(
    status: GameStatus,
    turn: "white" | "black"
): string {
    switch (status) {
        case "playing":
            return `${turn === "white" ? "White" : "Black"} to move`;

        case "check":
            return `${turn === "white" ? "White" : "Black"} to move — check`;

        case "checkmate":
            return "Checkmate";

        case "stalemate":
            return "Stalemate";

        case "draw":
            return "Draw";
    }
}

export function ReplayViewer({
    onExit,
}: ReplayViewerProps) {
    const [pgnText, setPgnText] = useState("");

    /*
     * Created by QWEN:
     *
     * Game mode for the replay. On (the default): the game is a
     * rotating-chess game — the board turns 90° every five
     * completed rounds. Off: the game is an ordinary chess game
     * — the board never rotates and moves are validated with
     * standard chess geometry.
     */
    const [rotateBoard, setRotateBoard] =
        useState(true);

    const [frames, setFrames] =
        useState<GameState[] | null>(null);

    const [loadError, setLoadError] = useState<
        string | null
    >(null);

    const [frameIndex, setFrameIndex] = useState(0);

    const handleLoad = () => {
        const result = replayPgn(pgnText, {
            rotateBoard,
        });

        if (!result.ok) {
            setLoadError(result.error);
            setFrames(null);
            return;
        }

        setLoadError(null);
        setFrames(result.frames);
        setFrameIndex(0);
    };

    const handleLoadAnother = () => {
        setFrames(null);
        setFrameIndex(0);
        setLoadError(null);
    };

    /* ----------------------------------------------------------------
     * Input view
     * ---------------------------------------------------------------- */

    if (!frames) {
        return (
            <section className="replay-viewer">
                <h2>PGN Replay</h2>

                <p>
                    Paste a PGN document to step through a
                    game on the board. Rotating-chess games
                    exported from this app replay exactly,
                    rotations included — or turn board
                    rotation off to replay ordinary chess
                    games.
                </p>

                {/*
                 * Created by QWEN:
                 *
                 * Game-mode toggle. Default on, matching the
                 * app's own games.
                 */}
                <div className="replay-toggle">
                    <label htmlFor="replay-rotate">
                        <input
                            id="replay-rotate"
                            type="checkbox"
                            checked={rotateBoard}
                            onChange={event =>
                                setRotateBoard(
                                    event.target.checked
                                )
                            }
                        />
                        Board rotation
                    </label>

                    <p className="replay-toggle-help">
                        On: rotating-chess game — the board
                        turns 90° every five rounds. Off:
                        standard chess game — the board never
                        rotates.
                    </p>
                </div>

                <label htmlFor="pgn-input">PGN</label>

                <textarea
                    id="pgn-input"
                    className="pgn-input"
                    value={pgnText}
                    onChange={event =>
                        setPgnText(event.target.value)
                    }
                    placeholder={'[Date "2026.12.11"]\n[Result "*"]\n\n1. e4 e5 2. Nf3 Nc6 ...'}
                    rows={10}
                />

                {loadError && (
                    <p className="replay-error" role="alert">
                        {loadError}
                    </p>
                )}

                <div className="replay-input-actions">
                    <button
                        onClick={handleLoad}
                        disabled={
                            pgnText.trim().length === 0
                        }
                    >
                        Load Replay
                    </button>

                    <button onClick={onExit}>
                        Back
                    </button>
                </div>
            </section>
        );
    }

    /* ----------------------------------------------------------------
     * Playback view
     * ---------------------------------------------------------------- */

    const state = frames[frameIndex];

    const totalMoves = frames.length - 1;

    const canGoBack = frameIndex > 0;

    const canGoForward = frameIndex < totalMoves;

    return (
        <section className="replay-viewer">
            <h2>PGN Replay</h2>

            <p className="replay-position-info">
                Move {frameIndex} of {totalMoves} —{" "}
                {statusLabel(state.status, state.turn)} —{" "}
                {rotateBoard
                    ? `board at ${state.rotation}°`
                    : "standard chess, no rotation"}
            </p>

            <div className="replay-board">
                <ChessBoard
                    pieces={state.pieces}
                    rotation={state.rotation}
                    lastMove={state.lastMove}
                    readOnly
                    showCoordinates
                    endAnimationPhase="idle"
                    onVortexComplete={() => {}}
                    onRestoreComplete={() => {}}
                />
            </div>

            <div className="replay-controls">
                <button
                    onClick={() => setFrameIndex(0)}
                    disabled={!canGoBack}
                >
                    |« First
                </button>

                <button
                    onClick={() =>
                        setFrameIndex(index =>
                            Math.max(0, index - 1)
                        )
                    }
                    disabled={!canGoBack}
                >
                    ‹ Prev
                </button>

                <button
                    onClick={() =>
                        setFrameIndex(index =>
                            Math.min(
                                totalMoves,
                                index + 1
                            )
                        )
                    }
                    disabled={!canGoForward}
                >
                    Next ›
                </button>

                <button
                    onClick={() =>
                        setFrameIndex(totalMoves)
                    }
                    disabled={!canGoForward}
                >
                    Last »|
                </button>
            </div>

            {/* Move list: SAN moves with rotation markers,
                the current position highlighted. */}
            <ol className="replay-move-list">
                {state.moveHistory.map(
                    (record, index) => {
                        if (record.kind === "rotation") {
                            return (
                                <li
                                    key={index}
                                    className="replay-move-rotation"
                                >
                                    ↻ board rotates to{" "}
                                    {record.rotation}°
                                </li>
                            );
                        }

                        /*
                         * Moves are numbered by how many
                         * moves precede them.
                         */
                        const movesBefore = state
                            .moveHistory.slice(0, index)
                            .filter(
                                other =>
                                    other.kind === "move"
                            ).length;

                        const number =
                            Math.floor(movesBefore / 2) + 1;

                        const label =
                            record.color === "white"
                                ? `${number}. ${record.san}`
                                : `${number}... ${record.san}`;

                        const isCurrent =
                            /*
                             * The record whose move count
                             * equals frameIndex is the move
                             * that produced this frame.
                             */
                            movesBefore + 1 === frameIndex;

                        return (
                            <li
                                key={index}
                                className={
                                    isCurrent
                                        ? "replay-move-current"
                                        : undefined
                                }
                            >
                                {label}
                            </li>
                        );
                    }
                )}
            </ol>

            <div className="replay-secondary-actions">
                <button onClick={handleLoadAnother}>
                    Load another PGN
                </button>

                <button onClick={onExit}>
                    Back to menu
                </button>
            </div>
        </section>
        );
}

export default ReplayViewer;