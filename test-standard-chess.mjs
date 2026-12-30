/* ------------------------------------------------------------------
 * Created by QWEN
 *
 * End-to-end check of the Normal Chess easter egg flow, run
 * against a local `wrangler dev` server:
 *
 *   1. Create a room with standardChess: true.
 *   2. Join it with a second player.
 *   3. Both authenticate over WebSocket and see
 *      gameState.standardChess === true.
 *   4. Play five completed rounds (ten half-moves) — the
 *      board must NOT rotate (rotation stays 0, no rotation
 *      records), while completed rounds still count.
 *   5. Control: a regular room still carries
 *      standardChess: false and still rotates at five
 *      completed rounds.
 * ------------------------------------------------------------------ */

import WebSocket from "ws";

const BASE_URL = "http://localhost:8787";

/* Created by QWEN: every socket opened during the run, so
 * a failure partway through cannot leave an open
 * connection keeping the process alive. */
const openSockets = [];

let passed = 0;
let failed = 0;

function closeAllSockets() {
    for (const ws of openSockets) {
        try {
            ws.close();
        } catch {
            /* already closed */
        }
    }

    openSockets.length = 0;
}

function assert(condition, message) {
    if (!condition) {
        failed++;
        throw new Error(`FAIL: ${message}`);
    }

    passed++;
    console.log(`  ✓ ${message}`);
}

async function createGame(extraBody = {}) {
    const response = await fetch(
        `${BASE_URL}/api/games`,
        {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
            },
            body: JSON.stringify(extraBody),
        }
    );

    if (!response.ok) {
        throw new Error(
            `Create game failed: ${response.status} ${await response.text()}`
        );
    }

    return response.json();
}

async function joinGame(gameId) {
    const response = await fetch(
        `${BASE_URL}/api/games/${gameId}/join`,
        {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
            },
            body: JSON.stringify({}),
        }
    );

    if (!response.ok) {
        throw new Error(
            `Join game failed: ${response.status} ${await response.text()}`
        );
    }

    return response.json();
}

function waitForMessage(
    ws,
    predicate,
    description,
    timeout = 3000
) {
    return new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
            cleanup();

            reject(
                new Error(
                    `Timed out waiting for ${description}`
                )
            );
        }, timeout);

        function cleanup() {
            clearTimeout(timer);
            ws.off("message", handleMessage);
        }

        function handleMessage(data) {
            let message;

            try {
                message = JSON.parse(
                    data.toString()
                );
            } catch {
                return;
            }

            if (predicate(message)) {
                cleanup();
                resolve(message);
            }
        }

        ws.on("message", handleMessage);
    });
}

async function connectPlayer(
    gameId,
    token,
    expectedColor,
    name
) {
    const ws = new WebSocket(
        `ws://localhost:8787/api/games/${gameId}/connect`
    );

    openSockets.push(ws);

    await new Promise((resolve, reject) => {
        ws.once("open", resolve);
        ws.once("error", reject);
    });

    ws.send(
        JSON.stringify({
            type: "authenticate",
            token,
        })
    );

    const authenticated =
        await waitForMessage(
            ws,
            message =>
                message.type === "authenticated",
            `${name} authentication`
        );

    assert(
        authenticated.color === expectedColor,
        `${name} authenticated as ${expectedColor}`
    );

    return {
        ws,
        initialState: authenticated.gameState,
    };
}

/*
 * Play one legal move from the socket of the side to move
 * and wait until the move lands in both players'
 * game_state broadcasts. The predicate keys off the expected
 * minimum move-history length: each move appends one record,
 * plus a rotation record when a round completes in a
 * rotating room, so lengths are checked with >=. Returns
 * White's updated game state (states are identical for both
 * players).
 */
async function playMove(
    mover,
    opponent,
    from,
    to,
    expectedHistoryLength
) {
    const matches = gameState =>
        gameState.moveHistory.length >=
        expectedHistoryLength;

    const moverPromise = waitForMessage(
        mover.ws,
        message =>
            message.type === "game_state" &&
            matches(message.gameState),
        `move ${from}${to} (mover)`
    );

    const opponentPromise = waitForMessage(
        opponent.ws,
        message =>
            message.type === "game_state" &&
            matches(message.gameState),
        `move ${from}${to} (opponent)`
    );

    mover.ws.send(
        JSON.stringify({
            type: "move",
            from,
            to,
        })
    );

    const [moverUpdate, opponentUpdate] =
        await Promise.all([
            moverPromise,
            opponentPromise,
        ]);

    return moverUpdate.gameState;
}

async function run() {

    // ------------------------------------------------------
    // 1. Normal Chess room
    // ------------------------------------------------------

    console.log(
        "\n1. Creating a Normal Chess room..."
    );

    const standard = await createGame({
        standardChess: true,
    });

    const black = await joinGame(
        standard.gameId
    );

    assert(
        black.color === "black",
        "Second player joined as Black"
    );

    const white = await connectPlayer(
        standard.gameId,
        standard.sessionToken,
        "white",
        "White"
    );

    const blackPlayer =
        await connectPlayer(
            standard.gameId,
            black.sessionToken,
            "black",
            "Black"
        );

    assert(
        white.initialState.standardChess === true,
        "White sees standardChess: true on join"
    );

    assert(
        blackPlayer.initialState
            .standardChess === true,
        "Black sees standardChess: true on join"
    );

    // ------------------------------------------------------
    // 2. Five completed rounds, no rotation
    // ------------------------------------------------------

    console.log(
        "\n2. Playing five completed rounds..."
    );

    /* Ruy Lopez with slow pawns — all ten moves are quiet
     * standard-chess moves, so the board would rotate 90°
     * in a regular room at the end of this sequence. */
    const moves = [
        ["e2", "e4"],
        ["e7", "e5"],
        ["g1", "f3"],
        ["b8", "c6"],
        ["f1", "b5"],
        ["a7", "a6"],
        ["b5", "a4"],
        ["f8", "c5"],
        ["d2", "d3"],
        ["d7", "d6"],
    ];

    let state = white.initialState;

    for (let i = 0; i < moves.length; i++) {
        const [from, to] = moves[i];

        /* Moves alternate: even indices are White's, odd
         * indices are Black's. */
        const mover =
            i % 2 === 0 ? white : blackPlayer;

        const opponent =
            i % 2 === 0 ? blackPlayer : white;

        state = await playMove(
            mover,
            opponent,
            from,
            to,
            state.moveHistory.length + 1
        );
    }

    assert(
        state.completedRounds === 5,
        "Five rounds completed"
    );

    assert(
        state.rotation === 0,
        "Board did NOT rotate (rotation still 0°)"
    );

    assert(
        state.moveHistory.filter(
            record => record.kind === "rotation"
        ).length === 0,
        "No rotation records in the move history"
    );

    white.ws.close();
    blackPlayer.ws.close();

    // ------------------------------------------------------
    // 3. Control: regular rotating room
    // ------------------------------------------------------

    console.log(
        "\n3. Control: regular room still rotates..."
    );

    const regular = await createGame();

    const regularBlack =
        await joinGame(regular.gameId);

    const regularWhite =
        await connectPlayer(
            regular.gameId,
            regular.sessionToken,
            "white",
            "Regular White"
        );

    assert(
        regularWhite.initialState
            .standardChess === false,
        "Regular room carries standardChess: false"
    );

    /* Five rounds in a regular room: rotation happens in
     * makeMove() on the server, so play the same ten moves
     * and expect a 90° rotation at the end. */
    const regularBlackPlayer =
        await connectPlayer(
            regular.gameId,
            regularBlack.sessionToken,
            "black",
            "Regular Black"
        );

    let regularState = regularWhite.initialState;

    for (let i = 0; i < moves.length; i++) {
        const [from, to] = moves[i];

        const mover =
            i % 2 === 0
                ? regularWhite
                : regularBlackPlayer;

        const opponent =
            i % 2 === 0
                ? regularBlackPlayer
                : regularWhite;

        regularState = await playMove(
            mover,
            opponent,
            from,
            to,
            regularState.moveHistory.length + 1
        );
    }

    assert(
        regularState.rotation === 90,
        "Regular room rotated to 90° after five rounds"
    );

    regularWhite.ws.close();
    regularBlackPlayer.ws.close();

    // ------------------------------------------------------

    console.log(
        `\n${passed} passed, ${failed} failed`
    );

    if (failed > 0) {
        process.exitCode = 1;
    }
}

run()
    .catch(error => {
        console.error(error);
        process.exitCode = 1;
    })
    .finally(closeAllSockets);