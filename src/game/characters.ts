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
export type BotId = "neo" | "joey" | "gambit";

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

    /*
     * A short epithet tag, name included ("Neo the Clown
     * Fish"). Shown on the information page in place of the
     * plain name, so the name is never repeated.
     */
    nickname: string;

    /*
     * A longer biography for the information page. Expands
     * on the tagline without changing the character.
     */
    bio: string;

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
        nickname: "Neo the Clown Fish",
        bio:
            "Took the red pill, chose the free pawn. Neo " +
            "views the board the way a goldfish views its " +
            "tank: one square ahead, and that square is " +
            "usually a treat. He will walk a queen into a " +
            "pawn's mouth if a defended knight sits one " +
            "move further. Beat him early, beat him often — " +
            "he never learns, and he never will.",
        portraitUrl: "/portraits/neo.svg",
    },
    {
        id: "joey",
        name: "Joey",
        elo: 600,
        tagline:
            "Trained by his grandfather: knows the openings, " +
            "still drops pieces.",
        nickname: "Joey the Kid",
        bio:
            "Trained from age six by his grandfather, who " +
            "believes every great player is made in the " +
            "opening. Joey develops his knights, castles " +
            "early, and will remind you whose idea that was. " +
            "He also still leaves pieces hanging on squares " +
            "a first-grader would never touch — grandpa's " +
            "lessons only dig so deep. A dangerous opponent " +
            "below 1000, a humbling one above it.",
        portraitUrl: "/portraits/joey.svg",
    },
    {
        id: "gambit",
        name: "Gambit",
        elo: 1000,
        tagline:
            "Silent but deadly: offers candy, keeps the " +
            "recapture. You'll know too late.",
        nickname: "Gambit the Cat",
        bio:
            "Gambit does not hunt; Gambit arranges. The cat " +
            "sits beside the board as if he has all afternoon " +
            "— because he does — and offers a knight here, a " +
            "pawn there, candy still in its wrapper. You never " +
            "know you're his prey until it's too late: the " +
            "recapture is always waiting, silent as fur on a " +
            "hardwood floor. House trained, so not merciless — " +
            "the flower pot gets knocked over now and then, " +
            "but never on purpose. Or so you'd like to believe.",
        portraitUrl: "/portraits/gambit.svg",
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