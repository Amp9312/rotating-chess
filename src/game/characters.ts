/* ------------------------------------------------------------------
 * Created by QWEN
 *
 * The roster of computer opponents for single-player games.
 *
 * Each character is a fictional playing personality with a
 * flavor ELO. The ELO numbers are labels for how the character
 * plays, not engine ratings: they describe the strength profile
 * selected in src/game/ai.ts.
 *
 * This file is PURE data (no browser APIs) so both the client
 * UI and the Cloudflare Worker (whose tsconfig compiles
 * src/game) can share it. Portraits live under /public/
 * portraits and are referenced by URL; see
 * public/portraits/README.md.
 * ------------------------------------------------------------------ */

/** The identity of a computer opponent. */
export type BotId = "neo" | "joey";

export interface BotCharacter {
    id: BotId;

    /** Display name shown in the picker and sidebar. */
    name: string;

    /*
     * Flavor rating. A label for the character's playing
     * strength, not a measured engine level.
     */
    elo: number;

    /*
     * A one-line playing personality. Shown as a tooltip on
     * the picker avatars; there is no dialog in the game
     * itself.
     */
    tagline: string;

    /** Portrait image URL (placeholder art until finalized). */
    portraitUrl: string;
}

/*
 * Ordered easiest first; the picker renders this array as-is.
 * Adding a character means adding an entry here plus a matching
 * strength profile in ai.ts.
 */
export const BOT_CHARACTERS: readonly BotCharacter[] = [
    {
        id: "neo",
        name: "Neo",
        elo: 300,
        tagline:
            "A goldfish with a chessboard — sees one square " +
            "ahead: the treat.",
        portraitUrl: "/portraits/neo.svg",
    },
    {
        id: "joey",
        name: "Joey",
        elo: 600,
        tagline:
            "Trained by his grandfather: knows the openings, " +
            "still drops pieces.",
        portraitUrl: "/portraits/joey.svg",
    },
];

/** Type guard for values arriving from request bodies. */
export function isBotId(value: unknown): value is BotId {
    return BOT_CHARACTERS.some(
        character => character.id === value
    );
}

/**
 * Looks up a character by id. Returns null for unknown or
 * missing ids (solo games persisted before a character existed
 * carry no botId).
 */
export function getBotCharacter(
    id: BotId | string | null | undefined
): BotCharacter | null {
    if (!id) {
        return null;
    }

    return (
        BOT_CHARACTERS.find(
            character => character.id === id
        ) ?? null
    );
}