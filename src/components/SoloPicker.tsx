/* ------------------------------------------------------------------
 * Created by QWEN
 *
 * Single-player setup panel.
 *
 * Opens from the home screen in place of the button list. The
 * player picks a side (White or Black — the computer takes the
 * other) and a character from the roster grid, in any order.
 * The Start button only enables once both selections are
 * made. Character portraits, names, and flavor ELOs come from
 * the shared roster (src/game/characters.ts); the taglines
 * ride along as tooltips.
 * ------------------------------------------------------------------ */

import { useState } from "react";

import { BOT_CHARACTERS } from "../game/characters";

import type { BotId } from "../game/characters";

import type { Color } from "../types";

interface SoloPickerProps {
    /* Called with the chosen character and the human's
     * color; the parent creates the game. */
    onStart: (botId: BotId, color: Color) => void;
    onExit: () => void;
    /* Created by QWEN: true on the Normal Chess home
     * page — solo games started here freeze board
     * rotation, so the intro text must not promise a
     * turning board. */
    normalMode: boolean;
}

function colorLabel(color: Color | ""): string {
    return color === "white"
        ? "White"
        : color === "black"
            ? "Black"
            : "";
}

export function SoloPicker({
    onStart,
    onExit,
    normalMode,
}: SoloPickerProps) {
    /*
     * Both selections start empty: the player may pick the
     * color or the character first, and Start stays disabled
     * until both are chosen.
     */
    const [color, setColor] = useState<Color | "">("");

    const [selectedBotId, setSelectedBotId] =
        useState<BotId | null>(null);

    const selectedBot =
        BOT_CHARACTERS.find(
            character => character.id === selectedBotId
        ) ?? null;

    const canStart =
        color !== "" && selectedBot !== null;

    const handleStart = () => {
        if (!canStart || !selectedBot) {
            return;
        }

        onStart(selectedBot.id, color as Color);
    };

    const statusText = !canStart
        ? color === "" && selectedBot === null
            ? "Choose a color and an opponent to start."
            : color === ""
                ? "Now choose a color."
                : "Now choose an opponent."
        : `You play ${colorLabel(color)} against ` +
          `${selectedBot!.name} (≈${selectedBot!.elo}).`;

    return (
        <section className="solo-picker">
            <h2>Single Player</h2>

            {/* Created by QWEN: the intro follows the home
                page's mode — Normal Chess rooms never turn
                the board, so the rotation promise only
                belongs on the rotating page. */}
            <p>
                {normalMode
                    ? "Pick your side and an opponent. The " +
                      "computer plays the other color; " +
                      "standard chess. The board never " +
                      "turns, just like in matched play " +
                      "with other players."
                    : "Pick your side and an opponent. The " +
                      "computer plays the other color; the " +
                      "board turns 90° every five completed " +
                      "rounds, just like in matched play " +
                      "with other players."}
            </p>

            <div className="solo-picker-color">
                <label htmlFor="solo-color">
                    Play as
                </label>

                <select
                    id="solo-color"
                    value={color}
                    onChange={event =>
                        setColor(
                            event.target.value as
                                | Color
                                | ""
                        )
                    }
                >
                    <option value="">
                        Choose a color…
                    </option>
                    <option value="white">
                        White (moves first)
                    </option>
                    <option value="black">Black</option>
                </select>
            </div>

            <div
                className="solo-picker-grid"
                role="group"
                aria-label="Opponents"
            >
                {BOT_CHARACTERS.map(character => {
                    const selected =
                        character.id === selectedBotId;

                    return (
                        <button
                            key={character.id}
                            type="button"
                            className={
                                selected
                                    ? "solo-avatar solo-avatar-selected"
                                    : "solo-avatar"
                            }
                            aria-pressed={selected}
                            title={character.tagline}
                            onClick={() =>
                                setSelectedBotId(
                                    character.id
                                )
                            }
                        >
                            <img
                                src={character.portraitUrl}
                                alt=""
                                className="solo-avatar-portrait"
                            />

                            <span className="solo-avatar-name">
                                {character.name}
                            </span>

                            <span className="solo-avatar-elo">
                                ≈{character.elo}
                            </span>
                        </button>
                    );
                })}
            </div>

            <p
                className="solo-picker-status"
                aria-live="polite"
            >
                {statusText}
            </p>

            <div className="solo-picker-actions">
                <button
                    type="button"
                    disabled={!canStart}
                    onClick={handleStart}
                >
                    Start Game
                </button>

                <button
                    type="button"
                    onClick={onExit}
                >
                    Back
                </button>
            </div>
        </section>
    );
}