/* ------------------------------------------------------------------
 * Created by QWEN
 *
 * Move sound — browser playback.
 *
 * Lives at the src root (NOT under src/game) because the
 * Cloudflare Worker's tsconfig also compiles src/game and has
 * no DOM types; this module is browser-only glue.
 *
 *   1. If a recording exists at /sounds/move.mp3, it plays that.
 *      (Drop a magnetic-piece recording there — e.g. from
 *      freesound.org or a self recording — and it is picked up
 *      automatically.)
 *   2. Until that file exists, a quiet synthesized "thud"
 *      placeholder plays so the feature is audible now.
 * ------------------------------------------------------------------ */

/* The user-supplied recording. Any file the browser can play
 * works; rename/extend this constant if the asset ends up as
 * .ogg or .wav instead of .mp3. */
const MOVE_SOUND_URL = "/sounds/move.mp3";

let fileSoundBroken = false;
let audioElement: HTMLAudioElement | null = null;
let audioContext: AudioContext | null = null;

function getFileAudio(): HTMLAudioElement {
    if (!audioElement) {
        audioElement = new Audio(MOVE_SOUND_URL);
        audioElement.volume = 0.6;
    }

    return audioElement;
}

/*
 * Placeholder click: a short, low sine thud, meant to stand in
 * for a magnetic piece being set down until the real recording
 * is added at public/sounds/move.mp3.
 */
function playSynthesizedThud(): void {
    if (typeof AudioContext === "undefined") {
        return;
    }

    if (!audioContext) {
        audioContext = new AudioContext();
    }

    const context = audioContext;

    if (context.state === "suspended") {
        void context.resume();
    }

    const now = context.currentTime;

    const oscillator = context.createOscillator();
    const gain = context.createGain();

    oscillator.type = "sine";
    oscillator.frequency.setValueAtTime(210, now);
    oscillator.frequency.exponentialRampToValueAtTime(
        85,
        now + 0.08
    );

    gain.gain.setValueAtTime(0.22, now);
    gain.gain.exponentialRampToValueAtTime(
        0.001,
        now + 0.1
    );

    oscillator.connect(gain);
    gain.connect(context.destination);

    oscillator.start(now);
    oscillator.stop(now + 0.12);
}

/**
 * Plays the move sound. Safe to call anywhere: it does nothing
 * outside the browser (e.g. in unit tests) and never throws —
 * audio is a garnish, not a game rule.
 */
export function playMoveSound(): void {
    if (typeof Audio === "undefined") {
        return;
    }

    if (fileSoundBroken) {
        playSynthesizedThud();
        return;
    }

    try {
        const audio = getFileAudio();

        audio.currentTime = 0;

        const playback = audio.play();

        if (playback !== undefined) {
            playback.catch(() => {
                /*
                 * The recording is missing or cannot be
                 * played. Fall back to the placeholder from
                 * now on, so a missing file does not re-probe
                 * (and 404) on every move.
                 */
                fileSoundBroken = true;
                playSynthesizedThud();
            });
        }
    } catch {
        fileSoundBroken = true;
        playSynthesizedThud();
    }
}