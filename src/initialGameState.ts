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
};

initialGameState.positionHistory = [
    getPositionKey(initialGameState),
];