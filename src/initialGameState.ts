import { initialPosition } from "./initialPosition";
import type { GameState } from "./types";
import { getPositionKey } from "./game/draw";

export const initialGameState: GameState = {
    pieces: initialPosition,
    turn: "white",
    rotation: 0,
    completedRounds: 0,
    status: "playing",
    lastMove: null,
    halfMoveClock: 0,
    positionHistory: [],
    drawOffer: null,
    winner: null,
    endReason: null,
    /* Created by QWEN: move history starts empty */
    moveHistory: [],

    /* Created by QWEN: multiplayer by default */
    solo: false,

    /* Created by QWEN: no computer opponent until solo is
     * turned on; the worker sets both at room creation. */
    botId: null,
    botColor: null,

    /* Created by QWEN: rotating chess by default; the worker
     * turns standard chess on for Normal Chess rooms. */
    standardChess: false,
};

initialGameState.positionHistory = [
    getPositionKey(initialGameState),
];