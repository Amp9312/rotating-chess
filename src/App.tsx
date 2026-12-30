import {
    useCallback,
    useEffect,
    useRef,
    useState,
} from "react";

import ChessBoard from "./components/ChessBoard";
import PromotionDialog from "./components/PromotionDialog";

/* Created by QWEN: PGN replay viewer */
import { ReplayViewer } from "./components/ReplayViewer";

/* Created by QWEN: single-player setup panel */
import { SoloPicker } from "./components/SoloPicker";

/* Created by QWEN: information page */
import { InfoPanel } from "./components/InfoPanel";

/* Created by QWEN: computer-opponent roster */
import { getBotCharacter } from "./game/characters";

import type { BotId } from "./game/characters";

import {
    getLegalMoves,
} from "./game/rules";

import {
    createGame,
    joinGame,
    loadGameSession,
    saveGameSession,
    clearGameSession,
} from "./multiplayer/api";

import type {
    GameSession,
} from "./multiplayer/api";

import {
    GameConnection,
} from "./multiplayer/GameConnection";

import type {
    Color,
    GameState,
    PromotionPiece,
    PlayerRole,
    Square,
} from "./types";

import {
    isThreefoldRepetition,
    isFiftyMoveDrawClaimable,
} from "./game/draw";

/* Created by QWEN: move sound — plays when a new move
 * lands on the board (yours or the opponent's). The decision
 * logic is pure (src/game/sound); playback is browser glue
 * (src/soundPlayer, outside src/game so the Worker build stays
 * DOM-free). */
import {
    shouldPlayMoveSound,
} from "./game/sound";
import { playMoveSound } from "./soundPlayer";

/* Created by QWEN: turn-alert favicon — a red dot over the
 * logo while it is the seated player's turn. */
import {
    shouldShowTurnDot,
} from "./game/turnAlert";
import { updateTurnFavicon } from "./faviconAlert";

/* Created by QWEN: move-history panel (PGN export + rows) */
import {
    buildPgn,
    toHistoryRows,
} from "./game/notation";

import "./App.css";

/* ------------------------------------------------------------------
 * Created by QWEN
 *
 * Legacy clipboard fallback for contexts where
 * navigator.clipboard is unavailable or denied (plain-http
 * LAN play, background tabs). Used only when the Clipboard
 * API rejects.
 * ------------------------------------------------------------------ */
function fallbackCopy(text: string): boolean {
    const textarea = document.createElement("textarea");

    textarea.value = text;
    textarea.setAttribute("readonly", "");
    textarea.style.position = "fixed";
    textarea.style.opacity = "0";

    document.body.appendChild(textarea);
    textarea.select();

    let ok = false;

    try {
        ok = document.execCommand("copy");
    } catch {
        ok = false;
    }

    document.body.removeChild(textarea);

    return ok;
}

function App() {
    /*
     * --------------------------------------------------
     * Multiplayer state
     * --------------------------------------------------
     */

    type EndAnimationPhase =
    | "idle"
    | "collapsing"
    | "result"
    | "restoring"
    | "complete";

    function getEndReasonLabel(reason: GameState["endReason"]): string {
    switch (reason) {
        case "checkmate":
            return "by checkmate";
        case "stalemate":
            return "by stalemate";
        case "fivefold_repetition":
            return "by fivefold repetition";
        case "insufficient_material":
            return "by insufficient material";
        case "seventy_five_move_rule":
            return "by the 75-move rule";
        case "threefold_repetition_claim":
            return "by a threefold repetition claim";
        case "fifty_move_rule_claim":
            return "by the 50-move rule claim";
        /* Created by QWEN: automatic draws in Normal Chess
         * mode. */
        case "threefold_repetition":
            return "by threefold repetition";
        case "fifty_move_rule":
            return "by the 50-move rule";
        case "agreement":
            return "by agreement";
        default:
            return "— game over";
    }
}

    const [gameState, setGameState] =
        useState<GameState | null>(null);

    const [playerColor, setPlayerColor] =
        useState<Color | null>(null);

    const [playerRole, setPlayerRole] =
        useState<PlayerRole | null>(null);

    const [gameId, setGameId] =
        useState<string | null>(null);


    const [endAnimationPhase, setEndAnimationPhase] =
        useState<EndAnimationPhase>("idle");

    const previousGameStatusRef =
        useRef<GameState["status"] | null>(null);

const handleVortexComplete = useCallback(() => {
    setEndAnimationPhase("result");
}, []);

const handleRestoreComplete = useCallback(() => {
    setEndAnimationPhase("complete");
}, []);

const [connectionStatus, setConnectionStatus] =
    useState<
        "disconnected" |
        "connecting" |
        "connected" |
        "reconnecting"
    >("disconnected");

    const [connectionError, setConnectionError] =
        useState<string | null>(null);
const [newGameRequest, setNewGameRequest] =
    useState<{
        requestedBy: Color;
        colorPreference: "alternate" | "keep";
    } | null>(null);

const [newGameColorPreference, setNewGameColorPreference] =
    useState<"alternate" | "keep">("alternate");

    /* Created by QWEN: PGN replay mode, reachable from the
     * home screen. */
    const [showReplay, setShowReplay] = useState(false);

    /* Created by QWEN: single-player setup panel, reachable
     * from the home screen. */
    const [showSoloPicker, setShowSoloPicker] =
        useState(false);

    /* Created by QWEN: information page, reachable from the
     * home screen. */
    const [showInfo, setShowInfo] = useState(false);

    /*
     * Created by QWEN:
     *
     * Normal Chess easter egg. Clicking the "Rotating" word
     * in the header swaps the home page to a standard-chess
     * variant; clicking "Normal" in the swapped header swaps
     * back. The mode is home-page UI only — it resets on
     * every page load, and it decides whether newly created
     * rooms (multiplayer and solo) freeze board rotation.
     */
    const [normalMode, setNormalMode] = useState(false);

    /*
     * Store the GameConnection outside React state.
     *
     * WebSocket objects are mutable objects and don't
     * belong in React's render state.
     */

    const connectionRef =
        useRef<GameConnection | null>(null);


    /*
     * --------------------------------------------------
     * Board/UI state
     * --------------------------------------------------
     */

    const [selectedSquare, setSelectedSquare] =
        useState<Square | null>(null);

    const [promotionSquare, setPromotionSquare] =
        useState<Square | null>(null);

    const [showRotationDebug, setShowRotationDebug] =
        useState(false);

    /*
     * Created by QWEN:
     *
     * The move-history panel is collapsed while the game is
     * being played (the record is reference material, not live
     * information) and expands automatically once the game
     * ends, so the full record is there when it matters.
     */
    const [showMoveHistory, setShowMoveHistory] =
        useState(false);

    const [pgnCopyState, setPgnCopyState] =
        useState<"idle" | "copied" | "failed">("idle");

    /* Created by QWEN: the inline join panel — replaces
     * the window.prompt flow with a styled form. */
    const [showJoinPanel, setShowJoinPanel] =
        useState(false);
    const [joinCode, setJoinCode] = useState("");
    const [joinError, setJoinError] =
        useState<string | null>(null);

    /* Created by QWEN: copy-feedback state for the room
     * code chip, mirroring the PGN copy button. */
    const [roomCodeCopyState, setRoomCodeCopyState] =
        useState<"idle" | "copied" | "failed">("idle");

    useEffect(() => {
        if (
            gameState &&
            gameState.status !== "playing"
        ) {
            setShowMoveHistory(true);
        }
    }, [gameState?.status]);

    const handleCopyPgn = useCallback(async () => {
        if (!gameState) return;

        const pgn = buildPgn(gameState);

        let ok = false;

        try {
            await navigator.clipboard.writeText(pgn);
            ok = true;
        } catch {
            /*
             * The Clipboard API can be unavailable or denied
             * (non-secure contexts, background tabs, synthetic
             * clicks). Fall back to a hidden textarea.
             */
            ok = fallbackCopy(pgn);
        }

        setPgnCopyState(ok ? "copied" : "failed");

        window.setTimeout(
            () => setPgnCopyState("idle"),
            2000
        );
    }, [gameState]);

    /*
     * Created by QWEN: copy the room code from the
     * session panel — same clipboard pattern as the PGN
     * copy, including the hidden-textarea fallback.
     */
    const handleCopyRoomCode = useCallback(async () => {
        if (!gameId) return;

        let ok = false;

        try {
            await navigator.clipboard.writeText(gameId);
            ok = true;
        } catch {
            ok = fallbackCopy(gameId);
        }

        setRoomCodeCopyState(ok ? "copied" : "failed");

        window.setTimeout(
            () => setRoomCodeCopyState("idle"),
            2000
        );
    }, [gameId]);

    /*
     * --------------------------------------------------
     * Connect to a game
     * --------------------------------------------------
     */

const connectToGame = useCallback((
    session: GameSession
) => {
    saveGameSession(session);
        /*
         * Close an existing connection before creating
         * another one.
         */
        setPromotionSquare(null);
setSelectedSquare(null);
previousGameStatusRef.current = null;
setEndAnimationPhase("idle");
setNewGameRequest(null);
setNewGameColorPreference("alternate");

        connectionRef.current?.close();

        setGameId(session.gameId);
        setPlayerColor(session.color);
        setConnectionError(null);
        setConnectionStatus("connecting");

        const connection =
            new GameConnection(
                session.gameId,
                session.sessionToken,
                {
                    onAuthenticated: (
                        role,
                        color,
                        state
                    ) => {
                        setPlayerRole(role);
                        setPlayerColor(color);
                        setGameState(state);
                        setConnectionStatus(
                            "connected"
                        );
                    },

                    onGameState: (
                        state
                    ) => {
                        setGameState(state);

                        /*
                         * A new authoritative state means
                         * our previous selection may no
                         * longer make sense.
                         */
                        setSelectedSquare(null);
                    },

                    onPromotionRequired: (
                        square,
                        color,
                        state
                    ) => {
                        setGameState(state);

                        /*
                         * Only the player who owns the
                         * promotion should see the dialog.
                         */
                        if (
                            color ===
                            session.color
                        ) {
                            setPromotionSquare(
                                square
                            );
                        }

                        setSelectedSquare(null);
                    },

                    onError: (
                        message
                    ) => {
                        setConnectionError(
                            message
                        );
                    },

                    onConnectionStatus: (status) => {
    setConnectionStatus(status);
},

                    onClose: () => {
                        setConnectionStatus(
                            "disconnected"
                        );
                    },
                    onNewGameRequest: (
    requestedBy,
    colorPreference
) => {
    setNewGameRequest({
        requestedBy,
        colorPreference,
    });
},

onNewGameRequestCleared: () => {
    setNewGameRequest(null);
},

onNewGameStarted: (
    role,
    color,
    state
) => {
    // The server is authoritative about the new assignment.
    setPlayerRole(role);
    setPlayerColor(color);
    setGameState(state);

    // Clear any state belonging to the previous game.
    setNewGameRequest(null);
    setNewGameColorPreference("alternate");
    setPromotionSquare(null);
    setSelectedSquare(null);
    setConnectionError(null);

    // Prevent the previous game's terminal status from
    // triggering the end-game animation again.
    previousGameStatusRef.current = state.status;
    setEndAnimationPhase("idle");
},
                }
            );

        connectionRef.current =
            connection;

        connection.connect();
    },[]);

    /*
     * --------------------------------------------------
     * Cleanup WebSocket when App unmounts
     * --------------------------------------------------
     */

useEffect(() => {
    const savedSession = loadGameSession();

    if (savedSession) {
        connectToGame(savedSession);
    }

    return () => {
        connectionRef.current?.close();
    };
}, [connectToGame]);

useEffect(() => {
    if (!gameState) {
        previousGameStatusRef.current = null;
        return;
    }

    const previousStatus =
        previousGameStatusRef.current;

    const wasActive =
        previousStatus === "playing" ||
        previousStatus === "check";

    const isEnded =
        gameState.status === "checkmate" ||
        gameState.status === "stalemate" ||
        gameState.status === "draw";

    if (wasActive && isEnded) {
        setEndAnimationPhase("collapsing");
    }

    previousGameStatusRef.current =
        gameState.status;

}, [gameState?.status]);

useEffect(() => {
    if (endAnimationPhase !== "result") {
        return;
    }

    const timeout = window.setTimeout(() => {
        setEndAnimationPhase("restoring");
    }, 2000);

    return () => window.clearTimeout(timeout);
}, [endAnimationPhase]);

    /*
     * Created by QWEN:
     *
     * Move sound. When a server state arrives with a new move
     * recorded (yours or the opponent's), play the click. The
     * ref holds the last seen state, so joining or
     * reconnecting mid-game, promotion completion, and new
     * game resets all stay silent.
     */
    const previousGameStateForSoundRef =
        useRef<GameState | null>(null);

    useEffect(() => {
        const previous =
            previousGameStateForSoundRef.current;

        if (
            gameState &&
            shouldPlayMoveSound(previous, gameState)
        ) {
            playMoveSound();
        }

        previousGameStateForSoundRef.current =
            gameState;
    }, [gameState]);

    /*
     * Created by QWEN:
     *
     * Turn-alert favicon. The red dot appears while the seated
     * player is to move in an active game (i.e. the opponent
     * has moved) and disappears otherwise — on the opponent's
     * turn, when the game ends, or when leaving the game.
     */
    useEffect(() => {
        updateTurnFavicon(
            shouldShowTurnDot(
                gameState,
                playerRole,
                playerColor
            )
        );
    }, [gameState, playerRole, playerColor]);

    /*
     * --------------------------------------------------
     * Create a new game
     * --------------------------------------------------
     */

    async function handleCreateGame() {
        try {
            setConnectionError(null);

            /* Created by QWEN: the Normal Chess easter egg
             * decides the room's rules — standard chess
             * with no board rotation. */
            const session =
                await createGame(false, undefined, normalMode);

            connectToGame(session);
        } catch (error) {
            setConnectionError(
                error instanceof Error
                    ? error.message
                    : "Failed to create game."
            );
        }
    }

    /*
     * Created by QWEN:
     *
     * Single player opens the setup panel; starting a game
     * from there creates a room against the chosen
     * character, with the human on the chosen color and the
     * bot on the other.
     */
    async function handlePlayCharacter(
        botId: BotId,
        color: Color
    ) {
        try {
            setConnectionError(null);

            /* Created by QWEN: solo games follow the home
             * page's mode too — the bot plays standard
             * chess on the Normal Chess page. */
            const session =
                await createGame(true, {
                    botId,
                    playerColor: color,
                }, normalMode);

            setShowSoloPicker(false);

            connectToGame(session);
        } catch (error) {
            setConnectionError(
                error instanceof Error
                    ? error.message
                    : "Failed to start single player game."
            );
        }
    }


    /*
     * --------------------------------------------------
     * Join an existing game
     * --------------------------------------------------
     */

    /*
     * Created by QWEN:
     *
     * The inline join panel's submit handler — replaces
     * the old window.prompt flow. Validates the shape
     * client-side first (the server wants exactly 8 hex
     * characters), then joins.
     */
    async function handleJoinSubmit(code: string) {
        const normalized = code.trim().toUpperCase();

        if (!/^[A-F0-9]{8}$/.test(normalized)) {
            setJoinError(
                "Room codes are 8 characters: 0-9 and A-F."
            );

            return;
        }

        setJoinError(null);

        try {
            const session =
                await joinGame(normalized);

            setJoinCode("");

            setShowJoinPanel(false);

            connectToGame(session);
        } catch (error) {
            setJoinError(
                error instanceof Error
                    ? error.message
                    : "Failed to join game."
            );
        }
    }


    /*
     * --------------------------------------------------
     * Legal moves
     * --------------------------------------------------
     */

    const selectedPiece =
        gameState &&
        selectedSquare
            ? gameState.pieces.find(
                piece =>
                    piece.square ===
                    selectedSquare
            )
            : undefined;

    const legalMoves =
        selectedPiece && gameState
            ? getLegalMoves(
                selectedPiece,
                gameState
            )
            : [];

const canClaimDraw =
    gameState !== null &&
    playerRole === "player" &&
    playerColor !== null &&
    playerColor === gameState.turn &&
    connectionStatus === "connected" &&
    promotionSquare === null &&
    (gameState.status === "playing" ||
        gameState.status === "check") &&
    (
        isThreefoldRepetition(gameState) ||
        isFiftyMoveDrawClaimable(gameState)
    );

const canOfferDraw =
    gameState !== null &&
    /* Created by QWEN: no draw offers against the
     * computer opponent. */
    !gameState.solo &&
    playerRole === "player" &&
    playerColor !== null &&
    playerColor === gameState.turn &&
    connectionStatus === "connected" &&
    promotionSquare === null &&
    (gameState.status === "playing" ||
        gameState.status === "check") &&
    gameState.drawOffer === null;

const canRespondToDraw =
    gameState !== null &&
    playerRole === "player" &&
    playerColor !== null &&
    connectionStatus === "connected" &&
    promotionSquare === null &&
    (gameState.status === "playing" ||
        gameState.status === "check") &&
    gameState.drawOffer !== null &&
    gameState.drawOffer !== playerColor;

    /*
     * --------------------------------------------------
     * Board interaction
     * --------------------------------------------------
     */

    function handleSquareClick(
        square: Square
    ) {
        if (!gameState) {
            return;
        }

if (playerRole !== "player" || !playerColor) {
    return;
}
        /*
         * Don't allow interaction until the WebSocket
         * connection is established.
         */

        if (
            connectionStatus !==
            "connected"
        ) {
            return;
        }

        /*
         * Don't allow the player to move while it
         * isn't their turn.
         */

        if (
            playerColor !==
            gameState.turn
        ) {
            return;
        }

        const clickedPiece =
            gameState.pieces.find(
                piece =>
                    piece.square ===
                    square
            );

        /*
         * Nothing is currently selected.
         */

        if (!selectedSquare) {
            if (!clickedPiece) {
                return;
            }

            if (
                clickedPiece.color !==
                playerColor
            ) {
                return;
            }

            setSelectedSquare(
                square
            );

            return;
        }

        /*
         * A piece is already selected.
         *
         * IMPORTANT:
         *
         * We do NOT call makeMove() here.
         *
         * The server is authoritative.
         */

        if (
            legalMoves.includes(square)
        ) {
            try {
                connectionRef.current?.sendMove(
                    selectedSquare,
                    square
                );

                /*
                 * Don't update gameState here.
                 *
                 * Wait for the server's
                 * game_state message.
                 */

                setSelectedSquare(null);

                return;
            } catch (error) {
                setConnectionError(
                    error instanceof Error
                        ? error.message
                        : "Failed to send move."
                );

                return;
            }
        }

        /*
         * The clicked square contains another
         * piece belonging to this player.
         *
         * Select that piece instead.
         */

        if (
            clickedPiece &&
            clickedPiece.color ===
                playerColor
        ) {
            setSelectedSquare(
                square
            );

            return;
        }

        /*
         * Otherwise clear the selection.
         */

        setSelectedSquare(null);
    }


    /*
     * --------------------------------------------------
     * Promotion
     * --------------------------------------------------
     */

function handleLeaveGame() {
    connectionRef.current?.close();
    connectionRef.current = null;

    clearGameSession();

    setGameState(null);
    setGameId(null);
    setPlayerColor(null);
    setPlayerRole(null);
    setSelectedSquare(null);
    setPromotionSquare(null);
    setConnectionError(null);
    setConnectionStatus("disconnected");
}

    function handlePromotion(
        promotionPiece: PromotionPiece
    ) {
        if (!promotionSquare) {
            return;
        }

        try {
            connectionRef.current?.promote(
                promotionPiece
            );

            /*
             * The server will broadcast the resulting
             * GameState. Don't mutate it locally.
             */

            setPromotionSquare(null);
        } catch (error) {
            setConnectionError(
                error instanceof Error
                    ? error.message
                    : "Failed to promote pawn."
            );
        }
    }

    function handleDrawClaim() {
    if (!canClaimDraw) {
        return;
    }

    try {
        connectionRef.current?.sendDrawClaim();
    } catch (error) {
        setConnectionError(
            error instanceof Error
                ? error.message
                : "Failed to claim draw."
        );
    }
}

function handleDrawOffer() {
    if (!canOfferDraw) {
        return;
    }

    try {
        connectionRef.current?.sendDrawOffer();
    } catch (error) {
        setConnectionError(
            error instanceof Error
                ? error.message
                : "Failed to offer a draw."
        );
    }
}

function handleAcceptDraw() {
    if (!canRespondToDraw) {
        return;
    }

    try {
        connectionRef.current?.acceptDrawOffer();
    } catch (error) {
        setConnectionError(
            error instanceof Error
                ? error.message
                : "Failed to accept draw offer."
        );
    }
}

function handleDeclineDraw() {
    if (!canRespondToDraw) {
        return;
    }

    try {
        connectionRef.current?.declineDrawOffer();
    } catch (error) {
        setConnectionError(
            error instanceof Error
                ? error.message
                : "Failed to decline draw offer."
        );
    }
}

function handleRequestNewGame() {
    if (
        !isGameOver ||
        playerRole !== "player" ||
        connectionStatus !== "connected" ||
        newGameRequest !== null
    ) {
        return;
    }

    try {
        connectionRef.current?.requestNewGame(
            newGameColorPreference
        );
    } catch (error) {
        setConnectionError(
            error instanceof Error
                ? error.message
                : "Failed to request a new game."
        );
    }
}

function handleAcceptNewGame() {
    if (!newGameRequest || newGameRequest.requestedBy === playerColor) {
        return;
    }

    try {
        connectionRef.current?.acceptNewGame();
    } catch (error) {
        setConnectionError(
            error instanceof Error
                ? error.message
                : "Failed to accept the new game."
        );
    }
}

function handleDeclineNewGame() {
    if (!newGameRequest || newGameRequest.requestedBy === playerColor) {
        return;
    }

    try {
        connectionRef.current?.declineNewGame();
    } catch (error) {
        setConnectionError(
            error instanceof Error
                ? error.message
                : "Failed to decline the new game."
        );
    }
}

function handleCancelNewGame() {
    if (!newGameRequest || newGameRequest.requestedBy !== playerColor) {
        return;
    }

    try {
        connectionRef.current?.cancelNewGame();
    } catch (error) {
        setConnectionError(
            error instanceof Error
                ? error.message
                : "Failed to cancel the new game request."
        );
    }
}
    /*
     * --------------------------------------------------
     * Render
     * --------------------------------------------------
     */

    const isGameOver =
        gameState !== null &&
        (
            gameState.status === "checkmate" ||
            gameState.status === "stalemate" ||
            gameState.status === "draw"
        );
    const isNewGameRequester =
    newGameRequest !== null &&
    newGameRequest.requestedBy === playerColor;

    const canRequestNewGame =
        isGameOver &&
        /* Created by QWEN: rematches against the computer
         * are started from the home screen instead. */
        gameState !== null &&
        !gameState.solo &&
        playerRole === "player" &&
        connectionStatus === "connected" &&
        newGameRequest === null;

    const canRespondToNewGame =
        isGameOver &&
        playerRole === "player" &&
        connectionStatus === "connected" &&
        newGameRequest !== null &&
        !isNewGameRequester;

    const resultMessage = gameState
        ? gameState.winner
            ? `${gameState.winner === "white" ? "White" : "Black"} wins`
            : "Draw"
        : "";

    const resultDetail = gameState
        ? getEndReasonLabel(gameState.endReason)
        : "";

    /*
     * Created by QWEN:
     *
     * Which word the header leads with. From the home
     * screen it follows the easter-egg toggle; during a
     * game it follows the room's authoritative mode, so a
     * joined Normal Chess room is labelled correctly even
     * if this tab opened on the rotating home page.
     */
    const titleWord = gameState
        ? gameState.standardChess === true
            ? "Normal"
            : "Rotating"
        : normalMode
            ? "Normal"
            : "Rotating";

    /*
     * Created by QWEN: the easter egg only exists on the
     * home screen — mid-game the title is a plain label,
     * never a mode switch.
     */
    const canToggleHomeMode =
        gameState === null && gameId === null;

    return (
        <main>
            <h1 className="app-title">
                <img
                    src="/favicon.svg"
                    alt=""
                    className="app-logo"
                />

                {/* The words are wrapped in one span so the
                    flex title keeps a single text child and
                    the invisible toggle never adds a gap. */}
                <span className="app-title-text">
                    {canToggleHomeMode ? (
                        <button
                            type="button"
                            className="title-easter-egg"
                            aria-label={
                                normalMode
                                    ? "Back to Rotating Chess"
                                    : "Normal Chess"
                            }
                            onClick={() =>
                                setNormalMode(
                                    mode => !mode
                                )
                            }
                        >
                            {titleWord}
                        </button>
                    ) : (
                        titleWord
                    )}

                    {" "}Chess
                </span>
            </h1>

            {!gameState && !gameId && !showReplay &&
             !showSoloPicker && !showInfo &&
             !showJoinPanel && (
                /* Created by QWEN: home menu. The two large
                 * solid buttons are the actions that need
                 * another player (create/join a match); the
                 * two smaller outlined pills are the functions
                 * that work solo (single player, replay).
                 * The shapes carry the distinction. */
                <section className="home-menu">
                    {/* Created by QWEN: a greeting in place
                        of the old "No game connected." —
                        warm, and orients a first-time
                        visitor to the rotation twist. The
                        buttons below carry the instructions,
                        so this line only needs to say
                        hello and hint at the spin. In
                        Normal Chess mode the greeting
                        becomes the standard-chess analogy
                        instead. */}
                    <p className="home-status">
                        {normalMode
                            ? "Welcome to the table. Classic chess. The board never turns."
                            : "Welcome to the table. The board rotates every five moves."}
                    </p>

                    <div className="home-group">
                        <button
                            className="home-primary-button"
                            onClick={handleCreateGame}
                        >
                            Create Game
                        </button>

                        <button
                            className="home-primary-button"
                            onClick={() =>
                                setShowJoinPanel(true)
                            }
                        >
                            Join Game
                        </button>
                    </div>

                    <div className="home-group home-group-solo">
                        {/* Created by QWEN: play the built-in
                            computer opponents — opens the
                            setup panel (color + character) */}
                        <button
                            className="home-solo-button"
                            onClick={() =>
                                setShowSoloPicker(true)
                            }
                        >
                            Play Single Player
                        </button>

                        {/* Created by QWEN: step through past
                            games from a PGN */}
                        <button
                            className="home-solo-button"
                            onClick={() =>
                                setShowReplay(true)
                            }
                        >
                            Watch Replay
                        </button>

                        {/* Created by QWEN: the about page —
                            rules, credits, and the opponent
                            roster. Full-width row: closes the
                            menu like a bottom "bun". */}
                        <button
                            className="home-solo-button home-solo-full"
                            onClick={() =>
                                setShowInfo(true)
                            }
                        >
                            Information
                        </button>
                    </div>
                </section>
            )}

            {/* Created by QWEN: the inline join panel —
                replaces the window.prompt flow with a
                styled form: auto-uppercasing monospace
                field, inline errors, touch-sized
                controls. Same dark panel conventions as
                the solo picker. */}
            {showJoinPanel && !gameState && !gameId && (
                <section className="join-panel">
                    <h2>Join a game</h2>

                    <p>
                        Enter the 8-character room code
                        your opponent shared.
                    </p>

                    <form
                        className="join-form"
                        onSubmit={event => {
                            event.preventDefault();

                            handleJoinSubmit(joinCode);
                        }}
                    >
                        <label htmlFor="join-code">
                            Room code
                        </label>

                        <input
                            id="join-code"
                            className="join-code-input"
                            value={joinCode}
                            onChange={event => {
                                setJoinError(null);

                                setJoinCode(
                                    event.target.value
                                        .toUpperCase()
                                        .slice(0, 8)
                                );
                            }}
                            placeholder="3F7A92C1"
                            autoComplete="off"
                            autoCapitalize="characters"
                            spellCheck={false}
                            inputMode="text"
                            autoFocus
                        />

                        <div className="join-actions">
                            <button
                                type="submit"
                                className="home-primary-button"
                                disabled={
                                    joinCode.trim().length
                                        === 0
                                }
                            >
                                Join Game
                            </button>

                            <button
                                type="button"
                                className="home-solo-button"
                                onClick={() => {
                                    setShowJoinPanel(false);

                                    setJoinError(null);
                                }}
                            >
                                Back
                            </button>
                        </div>
                    </form>

                    {joinError && (
                        <p
                            className="join-error"
                            role="alert"
                        >
                            {joinError}
                        </p>
                    )}
                </section>
            )}

            {/* Created by QWEN: single-player setup panel.
                Only reachable from the home screen, like the
                replay viewer. */}
            {showSoloPicker && !gameState && !gameId && (
                <SoloPicker
                    onStart={handlePlayCharacter}
                    onExit={() => setShowSoloPicker(false)}
                    normalMode={normalMode}
                />
            )}

            {/* Created by QWEN: information page. Only
                reachable from the home screen, like the
                replay viewer and the solo picker. */}
            {showInfo && !gameState && !gameId && (
                <InfoPanel onExit={() => setShowInfo(false)} />
            )}

            {/* Created by QWEN: PGN replay mode. Only
                reachable from the home screen, so it never
                competes with a live game. */}
            {showReplay && !gameState && !gameId && (
                <ReplayViewer
                    onExit={() => setShowReplay(false)}
                />
            )}

            {gameId && !gameState && (
                <p>
                    Reconnecting to game {gameId}...
                </p>
            )}

            {connectionError && (
                <p>
                    Error: {connectionError}
                </p>
            )}

            {gameState && (
                <div className="game-layout">

                    {/* LEFT COLUMN: BOARD */}

                    <section className="board-column">
                        <div className="board-stage">
                            {isGameOver && endAnimationPhase === "result" && (
                                <div className="end-result-reveal">
                                    <h2>{resultMessage}</h2>
                                    <p>{resultDetail}</p>
                                </div>
                            )}
                            {/* Rematch controls */}

{canRequestNewGame && (
    <section className="rematch-panel">
        <h2>Play Again?</h2>
        <p>Start another game with your opponent.</p>

        <label htmlFor="new-game-color-preference">
            Color preference
        </label>

        <select
            id="new-game-color-preference"
            value={newGameColorPreference}
            onChange={event =>
                setNewGameColorPreference(
                    event.target.value as "alternate" | "keep"
                )
            }
        >
            <option value="alternate">Alternate Colors</option>
            <option value="keep">Keep Colors</option>
        </select>

        <button
            className="rematch-primary-button"
            onClick={handleRequestNewGame}
        >
            Request New Game
        </button>
    </section>
)}

{newGameRequest && isNewGameRequester && (
    <section className="rematch-panel">
        <h2>Waiting for Opponent</h2>

        <p>
            Your new game request is pending.
        </p>

        <p>
            Color preference:{" "}
            <strong>
                {newGameRequest.colorPreference === "alternate"
                    ? "Alternate Colors"
                    : "Keep Colors"}
            </strong>
        </p>

        <button
            className="rematch-secondary-button"
            onClick={handleCancelNewGame}
        >
            Cancel Request
        </button>
    </section>
)}

{canRespondToNewGame && (
    <section className="rematch-panel">
        <h2>New Game Invitation</h2>

        <p>
            Your opponent wants to play again.
        </p>

        <p>
            Color preference:{" "}
            <strong>
                {newGameRequest.colorPreference === "alternate"
                    ? "Alternate Colors"
                    : "Keep Colors"}
            </strong>
        </p>

        <div className="rematch-actions">
            <button
                className="rematch-primary-button"
                onClick={handleAcceptNewGame}
            >
                Accept
            </button>

            <button
                className="rematch-secondary-button"
                onClick={handleDeclineNewGame}
            >
                Decline
            </button>
        </div>
    </section>
)}
                            <ChessBoard
                                pieces={gameState.pieces}
                                rotation={gameState.rotation}
                                /* Created by QWEN: show the
                                 * board from the seated
                                 * player's side — Black sees
                                 * the board flipped so their
                                 * pieces are at the bottom.
                                 * Spectators keep the standard
                                 * White perspective. */
                                flipped={
                                    playerRole === "player" &&
                                    playerColor === "black"
                                }
                                selectedSquare={selectedSquare}
                                legalMoves={legalMoves}
                                /* Created by QWEN: enable last-move highlighting */
                                lastMove={gameState.lastMove}
                                /* Created by QWEN: screen-reader
                                 * status announcements (turn, check,
                                 * game end) */
                                statusText={`${gameState.turn === "white" ? "White" : "Black"} to move${gameState.status === "check" ? ", check" : gameState.status !== "playing" ? `, ${gameState.status.replace(/_/g, " ")}` : ""}.`}
                                onSquareClick={handleSquareClick}
                                showCoordinates={showRotationDebug}
                                showRotationDebug={showRotationDebug}
                                readOnly={
                                    playerRole !== "player" ||
                                    connectionStatus !== "connected" ||
                                    isGameOver
                                }
                                endAnimationPhase={endAnimationPhase}
                                onVortexComplete={handleVortexComplete}
                                onRestoreComplete={handleRestoreComplete}
                            />
                        </div>

                        {/* Created by QWEN: the promotion
                         * dialog lives in the board column
                         * so it always appears below the
                         * board — as a sibling of the grid
                         * columns it was auto-placed under
                         * the sidebar's move history (and
                         * floated to the top on mobile). */}
                        {promotionSquare && (
                            <PromotionDialog
                                onSelect={handlePromotion}
                            />
                        )}

                        {/* Developer options. Created by
                            QWEN: hidden in Normal Chess
                            rooms — there is no rotation to
                            debug there. */}

                        {gameState.standardChess !== true && (
                        <div className="rotation-debug">
                            <label>
                                <input
                                    type="checkbox"
                                    checked={showRotationDebug}
                                    onChange={event =>
                                        setShowRotationDebug(
                                            event.target.checked
                                        )
                                    }
                                />

                                {" "}
                                Show rotation debug
                            </label>

                            {showRotationDebug && (
                                <div>
                                    <button
                                        onClick={() =>
                                            setGameState(current =>
                                                current
                                                    ? { ...current, rotation: 0 }
                                                    : current
                                            )
                                        }
                                    >
                                        0°
                                    </button>

                                    <button
                                        onClick={() =>
                                            setGameState(current =>
                                                current
                                                    ? { ...current, rotation: 90 }
                                                    : current
                                            )
                                        }
                                    >
                                        90°
                                    </button>

                                    <button
                                        onClick={() =>
                                            setGameState(current =>
                                                current
                                                    ? { ...current, rotation: 180 }
                                                    : current
                                            )
                                        }
                                    >
                                        180°
                                    </button>

                                    <button
                                        onClick={() =>
                                            setGameState(current =>
                                                current
                                                    ? { ...current, rotation: 270 }
                                                    : current
                                            )
                                        }
                                    >
                                        270°
                                    </button>
                                </div>
                            )}
                        </div>
                        )}
                    </section>

                    {/* RIGHT COLUMN: GAME INFORMATION */}

                    <aside className="game-sidebar">

                        {gameId && (
                            <section className="session-panel">
                                <div className="session-header">
                                    <div className="game-id-text">
                                        {/* Created by QWEN:
                                            label solo games
                                            for what they are,
                                            and shared rooms by
                                            their room code */}
                                        <span>
                                            {gameState?.solo
                                                ? "Single player"
                                                : "Room code"}
                                        </span>

                                        {/* Created by QWEN:
                                            the code as a
                                            shareable chip with
                                            a copy button — solo
                                            rooms have no code to
                                            share. */}
                                        <div className="room-code-row">
                                            <strong className="room-code-chip">{gameId}</strong>

                                            {!gameState?.solo && (
                                                <button
                                                    className="room-code-copy"
                                                    onClick={handleCopyRoomCode}
                                                >
                                                    {roomCodeCopyState === "copied"
                                                        ? "Copied!"
                                                        : roomCodeCopyState === "failed"
                                                        ? "Copy failed"
                                                        : "Copy"}
                                                </button>
                                            )}
                                        </div>
                                    </div>

                                    <div className="session-actions">
                                        {canOfferDraw && (
                                            <button
                                                className="offer-draw-button"
                                                onClick={handleDrawOffer}
                                            >
                                                Offer Draw
                                            </button>
                                        )}

                                        <button
                                            className="leave-game-button"
                                            onClick={handleLeaveGame}
                                        >
                                            Leave Game
                                        </button>
                                    </div>
                                </div>

                                <div className="session-center">
                                    <div
                                        className={`turn-piece ${gameState.turn}`}
                                        aria-label={`${gameState.turn} pawn`}
                                    >
                                        {gameState.turn === "white" ? "♙" : "♟"}
                                    </div>

                                    <div className="session-status-details">
                                        <strong>
                                            {gameState.turn === "white"
                                                ? "White to move"
                                                : "Black to move"}
                                        </strong>

                                        <span>
                                            {gameState.status === "playing"
                                                ? "Game in progress"
                                                : gameState.status === "check"
                                                    ? "Check"
                                                    : gameState.status.replace(/_/g, " ")}
                                        </span>

                                        <span className={`connection-indicator ${connectionStatus}`}>
                                            <span className="connection-dot" />
                                            {connectionStatus}
                                        </span>
                                    </div>
                                </div>

                                {playerColor && (
                                    <div className="session-player">
                                        Playing as: <strong>{playerColor}</strong>
                                    </div>
                                )}

                                {/* Created by QWEN: the
                                    computer opponent card —
                                    portrait, name, flavor
                                    ELO, and its side. Solo
                                    rooms from before
                                    characters existed have
                                    no botId and show a plain
                                    label. */}
                                {gameState?.solo && gameState?.botId && (() => {
                                    const bot =
                                        getBotCharacter(gameState.botId);

                                    if (!bot) {
                                        return null;
                                    }

                                    const botColor =
                                        gameState.botColor ?? "black";

                                    return (
                                        <div
                                            className="solo-opponent"
                                            title={bot.tagline}
                                        >
                                            <img
                                                src={bot.portraitUrl}
                                                alt=""
                                                className="solo-opponent-portrait"
                                            />

                                            <span className="solo-opponent-name">
                                                {bot.name} (≈{bot.elo})
                                            </span>

                                            <span className="solo-opponent-color">
                                                plays{" "}
                                                {botColor === "white"
                                                    ? "White"
                                                    : "Black"}
                                            </span>
                                        </div>
                                    );
                                })()}

                                {/* Created by QWEN: the
                                    rotation readout is a
                                    rotating-chess artifact —
                                    Normal Chess rooms show
                                    the move counter instead,
                                    where the rotation angle
                                    and round counter never
                                    mean anything. */}
                                {gameState.standardChess === true ? (
                                    <div className="game-info">
                                        <span>
                                            Moves played:{" "}
                                            <strong>
                                                {(gameState.moveHistory ?? []).filter(
                                                    record =>
                                                        record.kind === "move"
                                                ).length}
                                            </strong>
                                        </span>
                                    </div>
                                ) : (
                                <div className="game-info">
                                    <span>
                                        Rotation: <strong>{gameState.rotation}°</strong>
                                    </span>

                                    <span>
                                        Completed rounds:{" "}
                                        <strong>{gameState.completedRounds}</strong>
                                    </span>
                                </div>
                                )}
                            </section>
                        )}

                        {/* Created by QWEN: collapsible move
                            history. Collapsed during play,
                            auto-expanded once the game ends. */}

                        {gameId && gameState && (
                            <section className="move-history-panel">
                                <div className="move-history-header">
                                    <button
                                        className="move-history-toggle"
                                        aria-expanded={showMoveHistory}
                                        onClick={() =>
                                            setShowMoveHistory(
                                                visible => !visible
                                            )
                                        }
                                    >
                                        <span
                                            className="move-history-caret"
                                            aria-hidden="true"
                                        >
                                            {showMoveHistory
                                                ? "▾"
                                                : "▸"}
                                        </span>

                                        Move history
                                    </button>

                                    {showMoveHistory && (
                                        <button
                                            className="move-history-copy"
                                            onClick={handleCopyPgn}
                                        >
                                            {pgnCopyState === "copied"
                                                ? "Copied!"
                                                : pgnCopyState === "failed"
                                                    ? "Copy failed"
                                                    : "Copy PGN"}
                                        </button>
                                    )}
                                </div>

                                {showMoveHistory && (
                                    <div className="move-history-body">
                                        <table className="move-history-table">
                                            <thead>
                                                <tr>
                                                    <th>#</th>
                                                    <th>White</th>
                                                    <th>Black</th>
                                                </tr>
                                            </thead>

                                            <tbody>
                                                {toHistoryRows(
                                                    gameState.moveHistory ?? [],
                                                    gameState.turn,
                                                    gameState.status
                                                ).map((row, index) => {
                                                    if (
                                                        row.kind === "rotation"
                                                    ) {
                                                        return (
                                                            <tr
                                                                key={index}
                                                                className="rotation-row"
                                                            >
                                                                <td />
                                                                <td colSpan={2}>
                                                                    {"⟳ board rotates to "}
                                                                    {row.rotation}
                                                                    {"°"}
                                                                </td>
                                                            </tr>
                                                        );
                                                    }

                                                    if (
                                                        row.kind === "pending"
                                                    ) {
                                                        return (
                                                            <tr
                                                                key={index}
                                                                className="pending-row"
                                                            >
                                                                <td className="move-number">
                                                                    {row.number}.
                                                                </td>
                                                                <td className={row.color === "white" ? "pending" : undefined}>
                                                                    {row.color === "white" ? "…" : ""}
                                                                </td>
                                                                <td className={row.color === "black" ? "pending" : undefined}>
                                                                    {row.color === "black" ? "…" : ""}
                                                                </td>
                                                            </tr>
                                                        );
                                                    }

                                                    return (
                                                        <tr key={index}>
                                                            <td className="move-number">
                                                                {row.number}.
                                                            </td>
                                                            <td className={row.whiteIsLastMove ? "last-move" : undefined}>
                                                                {row.white ?? ""}
                                                            </td>
                                                            <td className={row.blackIsLastMove ? "last-move" : undefined}>
                                                                {row.black ??
                                                                    (row.blackPending
                                                                        ? "…"
                                                                        : "")}
                                                            </td>
                                                        </tr>
                                                    );
                                                })}
                                            </tbody>
                                        </table>
                                    </div>
                                )}
                            </section>
                        )}

                        {/* Draw controls */}

                        {canClaimDraw && (
                            <div className="draw-controls">
                                <button onClick={handleDrawClaim}>
                                    Claim Draw (Threefold Repetition / 50-Move Rule)
                                </button>
                            </div>
                        )}

                        {canRespondToDraw && (
                            <div className="draw-response">
                                <p>
                                    Your opponent has offered a draw.
                                </p>

                                <button onClick={handleAcceptDraw}>
                                    Accept Draw
                                </button>

                                <button onClick={handleDeclineDraw}>
                                    Decline Draw
                                </button>
                            </div>
                        )}

                        {/* Final game result */}

                        {isGameOver && endAnimationPhase === "complete" && (
                            <div className="end-result-panel">
                                <strong>{resultMessage}</strong>
                                <span>{resultDetail}</span>
                            </div>
                        )}

                    </aside>

                </div>
            )}
        </main>
    );
}

export default App;