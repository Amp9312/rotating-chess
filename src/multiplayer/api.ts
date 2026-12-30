import type {
    Color,
    PlayerRole,
} from "../types";

/* Created by QWEN: computer-opponent identities for solo
 * games. */
import type { BotId } from "../game/characters";

export interface GameSession {
    gameId: string;
    sessionToken: string;
    role: PlayerRole;
    color: Color | null;
}

const API_BASE = "";

const SESSION_KEY = "rotating-chess-session";

export function saveGameSession(
    session: GameSession
): void {
    sessionStorage.setItem(
        SESSION_KEY,
        JSON.stringify(session)
    );
}

export function loadGameSession(): GameSession | null {
    const stored = sessionStorage.getItem(SESSION_KEY);

    if (!stored) return null;

    try {
        return JSON.parse(stored) as GameSession;
    } catch {
        sessionStorage.removeItem(SESSION_KEY);
        return null;
    }
}

export function clearGameSession(): void {
    sessionStorage.removeItem(SESSION_KEY);
}

async function request<T>(
    url: string,
    options?: RequestInit
): Promise<T> {
    const response = await fetch(
        `${API_BASE}${url}`,
        {
            headers: {
                "Content-Type": "application/json",
                ...(options?.headers ?? {}),
            },
            ...options,
        }
    );

    if (!response.ok) {
        let message =
            `Request failed: ${response.status}`;

        try {
            const body =
                await response.json();

            if (
                body &&
                typeof body.error === "string"
            ) {
                message = body.error;
            }
        } catch {
            // Keep the HTTP status message.
        }

        throw new Error(message);
    }

    return response.json() as Promise<T>;
}

export async function createGame(
    /* Created by QWEN: true starts a game against the
     * built-in computer opponent instead of waiting for
     * a second human. */
    solo = false,
    /* Created by QWEN: single-player extras — which
     * character to play against, and which color the human
     * takes (the bot plays the other). Ignored for
     * regular games. */
    soloOptions?: {
        botId?: BotId;
        playerColor?: Color;
    },
    /* Created by QWEN: true opens a Normal Chess room —
     * standard chess with no board rotation. The room's
     * mode is stored server-side, so joiners pick it up
     * from the game state automatically. */
    standardChess = false
): Promise<GameSession> {
    return request<GameSession>(
        "/api/games",
        {
            method: "POST",
            body: JSON.stringify({
                solo,
                standardChess,
                ...(solo ? soloOptions ?? {} : {}),
            }),
        }
    );
}

export async function joinGame(
    gameId: string
): Promise<GameSession> {
    return request<GameSession>(
        `/api/games/${encodeURIComponent(gameId)}/join`,
        {
            method: "POST",
            body: JSON.stringify({}),
        }
    );
}
