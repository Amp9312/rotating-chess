import {
    isThreefoldRepetition,
    isFiftyMoveDrawClaimable,
} from "../src/game/draw";
import { DurableObject } from "cloudflare:workers";

import {
    makeMove,
    promotePawn,
} from "../src/game/engine";

/* Created by QWEN: computer opponent for solo games */
import { chooseAiMove } from "../src/game/ai";

/* Created by QWEN: computer-opponent roster — which
 * character plays, and on which color. */
import { isBotId } from "../src/game/characters";

import type { BotId } from "../src/game/characters";

import { initialGameState } from "../src/initialGameState";

import type {
    Color,
    GameState,
    PlayerRole,
    PromotionPiece,
    Square,
} from "../src/types";

import type {
    ClientMessage,
    ServerMessage,
} from "../src/game/protocol";

type NewGameColorPreference = "alternate" | "keep";

interface PendingNewGame {
    requestedBy: Color;
    colorPreference: "alternate" | "keep";
    requestedAt: number;
}

interface RoomRecord {
    gameId: string;
    gameState: GameState;
    whiteToken: string;
    blackToken: string;
    spectatorTokens: string[];
    pendingPromotion: {
        square: Square;
        color: Color;
    } | null;
    pendingNewGame: PendingNewGame | null;
}

interface ConnectionAttachment {
    role: PlayerRole;
    color: Color | null;
    token: string | null;
}

interface CreateRoomRequest {
    gameId: string;
    playerToken: string;
    /* Created by QWEN: solo games vs the built-in bot */
    solo?: boolean;
    /* Created by QWEN: which character the solo creator
     * plays against, and which color the creator takes.
     * The bot plays the other color. */
    botId?: string;
    playerColor?: string;
    /* Created by QWEN: Normal Chess rooms — the board
     * never rotates and standard automatic draw rules
     * apply. */
    standardChess?: boolean;
}

interface JoinRoomRequest {
    playerToken: string;
}

const ROOM_STORAGE_KEY = "room";
//debug variant
//const ROOM_EXPIRATION_MS = 60 * 1000;
const ROOM_EXPIRATION_MS = 3 * 60 * 60 * 1000;

export class GameRoom extends DurableObject<Env> {
    private async getRoom(): Promise<RoomRecord | null> {
        const room = await this.ctx.storage.get<RoomRecord>(
            ROOM_STORAGE_KEY
        );

        return room ?? null;
    }

    private async saveRoom(room: RoomRecord): Promise<void> {
        await this.ctx.storage.put(ROOM_STORAGE_KEY, room);
    }

    private getConnectedPlayerColors(): Set<Color> {
    const connectedPlayers = new Set<Color>();

    for (const ws of this.ctx.getWebSockets()) {
        const attachment =
            ws.deserializeAttachment() as
                | ConnectionAttachment
                | null;

        if (
            attachment?.role === "player" &&
            attachment.color !== null
        ) {
            connectedPlayers.add(attachment.color);
        }
    }

    return connectedPlayers;
}

private async cancelRoomExpiration(): Promise<void> {
    await this.ctx.storage.deleteAlarm();
}

private async scheduleRoomExpirationIfNeeded(): Promise<void> {
    const room = await this.getRoom();

    // Do not schedule cleanup for a room that no longer exists.
    if (!room) {
        return;
    }

    const connectedPlayers = this.getConnectedPlayerColors();

    // At least one player is still connected.
    // Make sure no expiration alarm remains scheduled.
    if (connectedPlayers.size > 0) {
        await this.cancelRoomExpiration();
        return;
    }

    // Preserve an existing deadline rather than repeatedly
    // extending the expiration window.
    const existingAlarm = await this.ctx.storage.getAlarm();

    if (existingAlarm !== null) {
        return;
    }

    // Neither player is connected.
    await this.ctx.storage.setAlarm(
        Date.now() + ROOM_EXPIRATION_MS
    );
}

    async fetch(request: Request): Promise<Response> {
        const url = new URL(request.url);

        if (
            request.method === "POST" &&
            url.pathname === "/internal/create"
        ) {
            return this.createRoom(request);
        }

        if (
            request.method === "POST" &&
            url.pathname === "/internal/join"
        ) {
            return this.joinRoom(request);
        }

        if (
            request.method === "GET" &&
            url.pathname === "/connect"
        ) {
            return this.connectWebSocket(request);
        }

        return new Response("Not found", { status: 404 });
    }

    private async createRoom(request: Request): Promise<Response> {
        let body: CreateRoomRequest;

        try {
            body = await request.json() as CreateRoomRequest;
        } catch {
            return Response.json(
                { error: "Invalid request body." },
                { status: 400 }
            );
        }

        if (
            typeof body.gameId !== "string" ||
            typeof body.playerToken !== "string" ||
            !body.gameId ||
            !body.playerToken
        ) {
            return Response.json(
                { error: "Missing game ID or player token." },
                { status: 400 }
            );
        }

        const existingRoom = await this.getRoom();

        if (existingRoom) {
            return Response.json(
                { error: "Game already exists." },
                { status: 409 }
            );
        }

        /* Created by QWEN:
         *
         * Solo games: validate the requested character and
         * work out the seats. The human's color choice
         * decides who holds which token — the bot takes the
         * other color, and a bot seat holds no session
         * token (an empty string never matches a real
         * session's UUID). Defaults match the old behavior:
         * first character, creator as White.
         */
        const solo = body.solo === true;

        if (
            solo &&
            body.botId !== undefined &&
            !isBotId(body.botId)
        ) {
            return Response.json(
                { error: "Unknown opponent." },
                { status: 400 }
            );
        }

        const botId: BotId | null =
            solo && isBotId(body.botId)
                ? body.botId
                : null;

        /* Created by QWEN: the color choice only exists in
         * solo games; a non-solo request carrying the
         * extras is ignored (the creator is always White
         * there, as before). */
        const humanColor: Color =
            solo && body.playerColor === "black"
                ? "black"
                : "white";

        const botColor: Color =
            humanColor === "white" ? "black" : "white";

        const creatorIsBlack =
            solo && humanColor === "black";

        const room: RoomRecord = {
            gameId: body.gameId,
            /* Created by QWEN: carry the solo flag into the
             * game state so clients and the bot scheduler
             * can see it — plus which character plays and
             * on which color. */
            gameState: {
                ...structuredClone(initialGameState),
                solo,
                botId,
                botColor: solo ? botColor : null,
                /* Created by QWEN: Normal Chess rooms never
                 * rotate the board; clients learn the mode
                 * from the game state. */
                standardChess: body.standardChess === true,
            },
            whiteToken: creatorIsBlack
                ? ""
                : body.playerToken,
            blackToken: creatorIsBlack
                ? body.playerToken
                : "",
            spectatorTokens: [],
            pendingPromotion: null,
            pendingNewGame: null,
        };

        await this.saveRoom(room);

        /* Created by QWEN: a bot playing White opens the
         * game itself. If this timer is ever lost to an
         * instance restart, authenticate() re-checks solo
         * games and picks the bot up. */
        if (solo && botColor === "white") {
            this.scheduleAiMove();
        }

        return Response.json({
            gameId: room.gameId,
            sessionToken: body.playerToken,
            role: "player",
            color: humanColor,
        });
    }

    private async joinRoom(request: Request): Promise<Response> {
        let body: JoinRoomRequest;

        try {
            body = await request.json() as JoinRoomRequest;
        } catch {
            return Response.json(
                { error: "Invalid request body." },
                { status: 400 }
            );
        }
 
        if (
            typeof body.playerToken !== "string" ||
            !body.playerToken
        ) {
            return Response.json(
                { error: "Missing player token." },
                { status: 400 }
            );
        }

        const room = await this.getRoom();

        if (!room) {
            return Response.json(
                { error: "Game does not exist." },
                { status: 404 }
            );
        }

        /*
         * Created by QWEN:
         *
         * The second session becomes Black — except in solo
         * games. There the bot owns its color seat (whose
         * token may be empty), and every joiner becomes a
         * spectator: nobody may hijack a solo game by
         * taking the bot's seat.
         */
        if (!room.gameState.solo && !room.blackToken) {
            room.blackToken = body.playerToken;

            await this.saveRoom(room);

            return Response.json({
                gameId: room.gameId,
                sessionToken: body.playerToken,
                role: "player",
                color: "black",
            });
        }

        // All subsequent sessions become spectators.
        room.spectatorTokens.push(body.playerToken);

        await this.saveRoom(room);

        return Response.json({
            gameId: room.gameId,
            sessionToken: body.playerToken,
            role: "spectator",
            color: null,
        });
    }

    private async connectWebSocket(
        request: Request
    ): Promise<Response> {
        if (
            request.headers.get("Upgrade")?.toLowerCase() !==
            "websocket"
        ) {
            return new Response(
                "Expected WebSocket upgrade.",
                { status: 426 }
            );
        }

        const room = await this.getRoom();

        if (!room) {
            return Response.json(
                { error: "Game does not exist." },
                { status: 404 }
            );
        }

        const pair = new WebSocketPair();
        const client = pair[0];
        const server = pair[1];

        this.ctx.acceptWebSocket(server);

        // No player identity is assigned until authentication succeeds.
        server.serializeAttachment({
            role: "spectator",
            color: null,
            token: null,
        } satisfies ConnectionAttachment);

        return new Response(null, {
            status: 101,
            webSocket: client,
        });
    }

    webSocketMessage(
        ws: WebSocket,
        message: string | ArrayBuffer
    ): void {
        void this.handleWebSocketMessage(ws, message);
    }

    private async handleWebSocketMessage(
        ws: WebSocket,
        message: string | ArrayBuffer
    ): Promise<void> {
        if (typeof message !== "string") {
            this.sendError(
                ws,
                "Binary WebSocket messages are not supported."
            );
            return;
        }

        let parsed: unknown;

        try {
            parsed = JSON.parse(message);
        } catch {
            this.sendError(ws, "Invalid JSON message.");
            return;
        }

        if (!this.isClientMessage(parsed)) {
            this.sendError(ws, "Invalid game message.");
            return;
        }

        // Authentication must happen before any game action.
        if (parsed.type === "authenticate") {
            await this.authenticate(ws, parsed.token);
            return;
        }

        const attachment =
            ws.deserializeAttachment() as
                ConnectionAttachment | null;

        if (!attachment) {
            this.sendError(ws, "You must authenticate first.");
            return;
        }

        // Enforce spectator restrictions on the server.
        if (attachment.role !== "player") {
            this.sendError(ws, "Spectators cannot make moves.");
            return;
        }

        if (!attachment.color) {
            this.sendError(ws, "You must authenticate first.");
            return;
        }

        if (parsed.type === "request_new_game") {
    await this.handleNewGameRequest(
        ws,
        attachment.color,
        parsed.colorPreference
    );
    return;
}

if (parsed.type === "accept_new_game") {
    await this.handleNewGameAcceptance(
        ws,
        attachment.color
    );
    return;
}

if (parsed.type === "decline_new_game") {
    await this.handleNewGameDecline(
        ws,
        attachment.color
    );
    return;
}

if (parsed.type === "cancel_new_game") {
    await this.handleNewGameCancellation(
        ws,
        attachment.color
    );
    return;
}

        if (parsed.type === "move") {
            await this.handleMove(
                ws,
                attachment.color,
                parsed.from,
                parsed.to
            );
            return;
        }

if (parsed.type === "promote") {
    await this.handlePromotion(
        ws,
        attachment.color,
        parsed.piece
    );
    return;
}

if (parsed.type === "claim_draw") {
    await this.handleDrawClaim(
        ws,
        attachment.color
    );
}

if (parsed.type === "offer_draw") {
    await this.handleDrawOffer(
        ws,
        attachment.color
    );
    return;
}

if (parsed.type === "accept_draw") {
    await this.handleDrawAcceptance(
        ws,
        attachment.color
    );
    return;
}

if (parsed.type === "decline_draw") {
    await this.handleDrawDecline(
        ws,
        attachment.color
    );
    return;
}
    }


private async authenticate(
    ws: WebSocket,
    token: string
): Promise<void> {
    const room = await this.getRoom();

    if (!room) {
        this.sendError(ws, "Game does not exist.");
        return;
    }

    let role: PlayerRole;
    let color: Color | null;

    if (token === room.whiteToken) {
        role = "player";
        color = "white";
    } else if (
        room.blackToken &&
        token === room.blackToken
    ) {
        role = "player";
        color = "black";
    } else if (room.spectatorTokens.includes(token)) {
        role = "spectator";
        color = null;
    } else {
        this.sendError(
            ws,
            "Invalid authentication token."
        );
        ws.close(4003, "Invalid authentication token");
        return;
    }

    // Close any older connection using this same session.
    // Do not remove the session token or the player's seat.
    for (const other of this.ctx.getWebSockets()) {
        if (other === ws) continue;

        const attachment =
            other.deserializeAttachment() as
                ConnectionAttachment | null;

        if (attachment?.token === token) {
            other.close(4001, "Session reconnected elsewhere");
        }
    }

    // Associate this connection with the existing session.
    ws.serializeAttachment({
        role,
        color,
        token,
    } satisfies ConnectionAttachment);

    // A successfully authenticated player has returned.
// Cancel any pending room expiration.
if (role === "player") {
    await this.cancelRoomExpiration();
}

    // Send the latest authoritative game state.
    this.send(ws, {
        type: "authenticated",
        role,
        color,
        gameState: room.gameState,
    });

    // Restore a promotion prompt if the player disconnected
    // after moving a pawn but before choosing a piece.
    if (room.pendingPromotion) {
        this.send(ws, {
            type: "promotion_required",
            square: room.pendingPromotion.square,
            color: room.pendingPromotion.color,
            gameState: room.gameState,
        });
    }

       // Restore a pending rematch request after reconnection.
    if (room.pendingNewGame) {
        this.send(ws, {
            type: "new_game_request",
            requestedBy: room.pendingNewGame.requestedBy,
            colorPreference: room.pendingNewGame.colorPreference,
        });
    } 

    /*
     * Created by QWEN:
     *
     * Self-heal for solo games. If the bot's timer was lost
     * to an instance restart, the game would sit on Black's
     * turn with nobody to move; picking the bot up here on
     * every authentication makes that impossible.
     */
    if (room.gameState.solo) {
        this.scheduleAiMove();
    }
}


    /*
     * Created by QWEN:
     *
     * Solo-game computer opponent. A short random timer makes
     * the bot's reply feel deliberate instead of instant. The
     * flag guards against double-scheduling within one
     * instance; authenticate() re-checks after a restart so a
     * lost timer can never strand the game on the bot's turn.
     */
    private aiMoveScheduled = false;

    private scheduleAiMove(): void {
        if (this.aiMoveScheduled) {
            return;
        }

        this.aiMoveScheduled = true;

        setTimeout(() => {
            this.aiMoveScheduled = false;
            void this.applyAiMove();
        }, 500 + Math.floor(Math.random() * 500));
    }

    private async applyAiMove(): Promise<void> {
        const room = await this.getRoom();

        if (!room) {
            return;
        }

        const gameState = room.gameState;

        if (!gameState.solo) {
            return;
        }

        if (room.pendingPromotion) {
            return;
        }

        if (
            gameState.status !== "playing" &&
            gameState.status !== "check"
        ) {
            return;
        }

        /*
         * Created by QWEN: the bot plays its roster color —
         * White when the human chose Black, Black otherwise.
         * Solo rooms persisted before characters existed
         * carry no botColor and default to Black.
         */
        const botColor = gameState.botColor ?? "black";

        if (gameState.turn !== botColor) {
            return;
        }

        const move = chooseAiMove(
            gameState,
            gameState.botId ?? "neo"
        );

        if (!move) {
            return;
        }

        const result = makeMove(
            gameState,
            move.from,
            move.to
        );

        if (result.type === "invalid") {
            // chooseAiMove only offers legal moves; this is
            // a belt-and-braces guard.
            return;
        }

        let next = result.gameState;

        if (result.type === "promotion") {
            // The bot always promotes to a queen.
            next = promotePawn(
                next,
                result.square,
                "queen"
            );
        }

        room.gameState = next;

        await this.saveRoom(room);

        this.broadcast({
            type: "game_state",
            gameState: room.gameState,
        });
    }


    private async handleMove(
        ws: WebSocket,
        color: Color,
        from: Square,
        to: Square
    ): Promise<void> {
        const room = await this.getRoom();

        if (!room) {
            this.sendError(ws, "Game does not exist.");
            return;
        }

        if (room.gameState.turn !== color) {
            this.sendError(ws, "It is not your turn.");
            return;
        }

        if (
            room.gameState.status === "checkmate" ||
            room.gameState.status === "stalemate" ||
            room.gameState.status === "draw"
        ) {
            this.sendError(ws, "The game has ended.");
            return;
        }

        if (room.pendingPromotion) {
            this.sendError(
                ws,
                "Finish pawn promotion first."
            );
            return;
        }

        const result = makeMove(
            room.gameState,
            from,
            to
        );

        if (result.type === "invalid") {
            this.sendError(ws, "Illegal move.");
            return;
        }

        room.gameState = result.gameState;

        if (result.type === "promotion") {
            room.pendingPromotion = {
                square: result.square,
                color,
            };

            await this.saveRoom(room);

            this.broadcast({
                type: "promotion_required",
                square: result.square,
                color,
                gameState: room.gameState,
            });

            return;
        }

        await this.saveRoom(room);

        this.broadcast({
            type: "game_state",
            gameState: room.gameState,
        });

        /* Created by QWEN: let the computer answer in solo
         * games. Promotion moves schedule from
         * handlePromotion() instead. */
        if (room.gameState.solo) {
            this.scheduleAiMove();
        }
    }

    private async handlePromotion(
        ws: WebSocket,
        color: Color,
        piece: PromotionPiece
    ): Promise<void> {
        const room = await this.getRoom();

        if (!room) {
            this.sendError(ws, "Game does not exist.");
            return;
        }

        if (!room.pendingPromotion) {
            this.sendError(
                ws,
                "No promotion is currently pending."
            );
            return;
        }

        if (room.pendingPromotion.color !== color) {
            this.sendError(
                ws,
                "You cannot complete this promotion."
            );
            return;
        }

        room.gameState = promotePawn(
            room.gameState,
            room.pendingPromotion.square,
            piece
        );

        room.pendingPromotion = null;

        await this.saveRoom(room);

        this.broadcast({
            type: "game_state",
            gameState: room.gameState,
        });

        /* Created by QWEN: the bot may now move in solo games
         * (the pending promotion blocked it until now). */
        if (room.gameState.solo) {
            this.scheduleAiMove();
        }
    }
private async handleDrawClaim(
    ws: WebSocket,
    color: Color
): Promise<void> {
    const room = await this.getRoom();

    if (!room) {
        this.sendError(ws, "Game does not exist.");
        return;
    }

    // A draw can only be claimed while the game is active.
    if (
        room.gameState.status === "checkmate" ||
        room.gameState.status === "stalemate" ||
        room.gameState.status === "draw"
    ) {
        this.sendError(ws, "The game has already ended.");
        return;
    }

    // Only the player whose turn it is may claim.
    if (room.gameState.turn !== color) {
        this.sendError(
            ws,
            "You can only claim a draw on your turn."
        );
        return;
    }

    // A pending promotion must be completed first.
    if (room.pendingPromotion) {
        this.sendError(
            ws,
            "Finish pawn promotion first."
        );
        return;
    }

// Verify that at least one valid draw claim condition exists.
const canClaimThreefold =
    isThreefoldRepetition(room.gameState);

const canClaimFiftyMove =
    isFiftyMoveDrawClaimable(room.gameState);

if (!canClaimThreefold && !canClaimFiftyMove) {
    this.sendError(
        ws,
        "No valid draw claim condition exists."
    );
    return;
}

    // The server ends the game.
room.gameState = {
    ...room.gameState,
    status: "draw",
    winner: null,
    endReason: canClaimThreefold
        ? "threefold_repetition_claim"
        : "fifty_move_rule_claim",
    drawOffer: null,
};
    await this.saveRoom(room);

    this.broadcast({
        type: "game_state",
        gameState: room.gameState,
    });
}

private async handleDrawOffer(
    ws: WebSocket,
    color: Color
): Promise<void> {
    const room = await this.getRoom();

    if (!room) {
        this.sendError(ws, "Game does not exist.");
        return;
    }

    if (
        room.gameState.status !== "playing" &&
        room.gameState.status !== "check"
    ) {
        this.sendError(ws, "The game has ended.");
        return;
    }

    if (room.gameState.turn !== color) {
        this.sendError(ws, "You can only offer a draw on your turn.");
        return;
    }

    if (room.pendingPromotion) {
        this.sendError(ws, "Finish pawn promotion first.");
        return;
    }

    if (room.gameState.drawOffer !== null) {
        this.sendError(ws, "A draw offer is already pending.");
        return;
    }

    /* Created by QWEN: the computer opponent does not
     * negotiate. (Clients also hide the button in solo
     * games; this is the server-side guard.) */
    if (room.gameState.solo) {
        this.sendError(ws, "The computer declines draw offers.");
        return;
    }

    room.gameState = {
        ...room.gameState,
        drawOffer: color,
    };

    await this.saveRoom(room);

    this.broadcast({
        type: "game_state",
        gameState: room.gameState,
    });
}

private async handleDrawAcceptance(
    ws: WebSocket,
    color: Color
): Promise<void> {
    const room = await this.getRoom();

    if (!room) {
        this.sendError(ws, "Game does not exist.");
        return;
    }

    if (
        room.gameState.status !== "playing" &&
        room.gameState.status !== "check"
    ) {
        this.sendError(ws, "The game has ended.");
        return;
    }

    if (
        !room.gameState.drawOffer ||
        room.gameState.drawOffer === color
    ) {
        this.sendError(ws, "There is no draw offer from your opponent.");
        return;
    }

room.gameState = {
    ...room.gameState,
    status: "draw",
    winner: null,
    endReason: "agreement",
    drawOffer: null,
};

    await this.saveRoom(room);

    this.broadcast({
        type: "game_state",
        gameState: room.gameState,
    });
}

private async handleDrawDecline(
    ws: WebSocket,
    color: Color
): Promise<void> {
    const room = await this.getRoom();

    if (!room) {
        this.sendError(ws, "Game does not exist.");
        return;
    }

    if (
        !room.gameState.drawOffer ||
        room.gameState.drawOffer === color
    ) {
        this.sendError(ws, "There is no draw offer from your opponent.");
        return;
    }

    room.gameState = {
        ...room.gameState,
        drawOffer: null,
    };

    await this.saveRoom(room);

    this.broadcast({
        type: "game_state",
        gameState: room.gameState,
    });
}

private async handleNewGameRequest(
    ws: WebSocket,
    color: Color,
    colorPreference: NewGameColorPreference
): Promise<void> {
    const room = await this.getRoom();

    if (!room) {
        this.sendError(ws, "Game does not exist.");
        return;
    }

    // A rematch can only be requested after the current game ends.
    if (
        room.gameState.status !== "checkmate" &&
        room.gameState.status !== "stalemate" &&
        room.gameState.status !== "draw"
    ) {
        this.sendError(
            ws,
            "A new game can only be requested after the current game ends."
        );
        return;
    }

    if (room.pendingNewGame) {
        this.sendError(
            ws,
            "A new game request is already pending."
        );
        return;
    }

    // Both players must currently be connected.
    const connectedPlayers = this.getConnectedPlayerColors();

    if (
        !connectedPlayers.has("white") ||
        !connectedPlayers.has("black")
    ) {
        this.sendError(
            ws,
            "Both players must be connected to request a new game."
        );
        return;
    }

    room.pendingNewGame = {
        requestedBy: color,
        colorPreference,
        requestedAt: Date.now(),
    };

    await this.saveRoom(room);

    this.broadcast({
        type: "new_game_request",
        requestedBy: color,
        colorPreference,
    });
}


private async handleNewGameAcceptance(
    ws: WebSocket,
    color: Color
): Promise<void> {
    const room = await this.getRoom();

    if (!room) {
        this.sendError(ws, "Game does not exist.");
        return;
    }

    const pending = room.pendingNewGame;

    if (!pending) {
        this.sendError(ws, "There is no pending new game request.");
        return;
    }

    if (pending.requestedBy === color) {
        this.sendError(ws, "You cannot accept your own request.");
        return;
    }

    // Both players must still be connected.
    const connectedPlayers = this.getConnectedPlayerColors();

    if (
        !connectedPlayers.has("white") ||
        !connectedPlayers.has("black")
    ) {
        this.sendError(
            ws,
            "Both players must be connected to start a new game."
        );
        return;
    }

    // Confirm the existing game is still over.
    if (
        room.gameState.status !== "checkmate" &&
        room.gameState.status !== "stalemate" &&
        room.gameState.status !== "draw"
    ) {
        this.sendError(ws, "The current game has not ended.");
        return;
    }

    // Alternate the players' colors if requested.
    if (pending.colorPreference === "alternate") {
        const previousWhiteToken = room.whiteToken;

        room.whiteToken = room.blackToken;
        room.blackToken = previousWhiteToken;
    }

    // Initialize a fresh game in the existing room.
    room.gameState = {
        ...structuredClone(initialGameState),
        /* Created by QWEN: a solo room stays solo across
         * rematches — including the opponent's identity
         * and color. */
        solo: room.gameState.solo,
        botId: room.gameState.botId ?? null,
        botColor: room.gameState.botColor ?? null,
        /* Created by QWEN: a Normal Chess room stays
         * standard chess across rematches. */
        standardChess: room.gameState.standardChess === true,
    };
    room.pendingPromotion = null;
    room.pendingNewGame = null;

    /* Created by QWEN: if the bot opens a rematch as White,
     * schedule its first move. (Solo rematches normally
     * start from the home screen, but this guards the
     * in-room path too.) */
    if (
        room.gameState.solo &&
        (room.gameState.botColor ?? "black") === "white"
    ) {
        this.scheduleAiMove();
    }

    await this.saveRoom(room);

    // Update every connected client's assigned color and
    // send the new authoritative game state.
    for (const clientSocket of this.ctx.getWebSockets()) {
        const attachment =
            clientSocket.deserializeAttachment() as
                | ConnectionAttachment
                | null;

        if (!attachment?.token) {
            continue;
        }

        let updatedColor: Color | null = null;

        if (attachment.role === "player") {
            if (attachment.token === room.whiteToken) {
                updatedColor = "white";
            } else if (attachment.token === room.blackToken) {
                updatedColor = "black";
            } else {
                continue;
            }
        }

        const updatedAttachment: ConnectionAttachment = {
            ...attachment,
            color: updatedColor,
        };

        clientSocket.serializeAttachment(updatedAttachment);

        this.send(clientSocket, {
            type: "new_game_started",
            role: updatedAttachment.role,
            color: updatedColor,
            gameState: room.gameState,
        });
    }
}

private async handleNewGameDecline(
    ws: WebSocket,
    color: Color
): Promise<void> {
    const room = await this.getRoom();

    if (!room) {
        this.sendError(ws, "Game does not exist.");
        return;
    }

    const pending = room.pendingNewGame;

    if (!pending) {
        this.sendError(ws, "There is no pending new game request.");
        return;
    }

    if (pending.requestedBy === color) {
        this.sendError(ws, "You cannot decline your own request.");
        return;
    }

    room.pendingNewGame = null;

    await this.saveRoom(room);

    this.broadcast({
        type: "new_game_request_cleared",
        reason: "declined",
    });
}

private async handleNewGameCancellation(
    ws: WebSocket,
    color: Color
): Promise<void> {
    const room = await this.getRoom();

    if (!room) {
        this.sendError(ws, "Game does not exist.");
        return;
    }

    const pending = room.pendingNewGame;

    if (!pending) {
        this.sendError(ws, "There is no pending new game request.");
        return;
    }

    if (pending.requestedBy !== color) {
        this.sendError(ws, "Only the requester can cancel this request.");
        return;
    }

    room.pendingNewGame = null;

    await this.saveRoom(room);

    this.broadcast({
        type: "new_game_request_cleared",
        reason: "cancelled",
    });
}


async webSocketClose(
    ws: WebSocket,
    code: number,
    reason: string,
    wasClean: boolean
): Promise<void> {
    // These values are not needed for expiration handling.
    void ws;
    void code;
    void reason;
    void wasClean;

    await this.scheduleRoomExpirationIfNeeded();
}

async alarm(): Promise<void> {
    const room = await this.getRoom();

    // The room may already have been deleted.
    if (!room) {
        await this.ctx.storage.deleteAlarm();
        return;
    }

    const connectedPlayers = this.getConnectedPlayerColors();

    // A player reconnected before the alarm fired.
    // Preserve the room.
    if (connectedPlayers.size > 0) {
        await this.cancelRoomExpiration();
        return;
    }

    // No authenticated players are connected.
    // The three-hour expiration has elapsed.
    await this.ctx.storage.delete(ROOM_STORAGE_KEY);

    await this.ctx.storage.deleteAlarm();
}

    private broadcast(message: ServerMessage): void {
        const encoded = JSON.stringify(message);

        for (const ws of this.ctx.getWebSockets()) {
            try {
                ws.send(encoded);
            } catch {
                // Ignore sockets that have already disconnected.
            }
        }
    }

    private send(
        ws: WebSocket,
        message: ServerMessage
    ): void {
        ws.send(JSON.stringify(message));
    }

    private sendError(
        ws: WebSocket,
        message: string
    ): void {
        this.send(ws, {
            type: "error",
            message,
        });
    }

    private isClientMessage(
        value: unknown
    ): value is ClientMessage {
        if (
            typeof value !== "object" ||
            value === null ||
            !("type" in value)
        ) {
            return false;
        }

        const message = value as Record<string, unknown>;

        switch (message.type) {
            case "authenticate":
                return typeof message.token === "string";

            case "move":
                return (
                    typeof message.from === "string" &&
                    typeof message.to === "string"
                );

            case "promote":
                return (
                    message.piece === "queen" ||
                    message.piece === "rook" ||
                    message.piece === "bishop" ||
                    message.piece === "knight"
                );
            case "claim_draw":
            case "offer_draw":
            case "accept_draw":
            case "decline_draw":
                return true;
            case "request_new_game":
    return (
        message.colorPreference === "alternate" ||
        message.colorPreference === "keep"
    );

case "accept_new_game":
case "decline_new_game":
case "cancel_new_game":
    return true;
            default:
                return false;
        }
    }
}
