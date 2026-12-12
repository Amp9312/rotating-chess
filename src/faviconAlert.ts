/* ------------------------------------------------------------------
 * Created by QWEN
 *
 * Turn-alert favicon — browser playback.
 *
 * Lives at the src root (NOT under src/game) because the
 * Cloudflare Worker's tsconfig also compiles src/game and has
 * no DOM types.
 *
 * How it works: the regular favicon (/favicon.svg) is fetched,
 * a red dot circle is injected just before its closing </svg>
 * tag, and the result is served to the <link rel="icon"> as a
 * Blob URL. Turning the dot off restores the original href.
 *
 * No new image assets are needed — the dot is drawn as SVG on
 * the fly, so it stays sharp at every favicon size and always
 * matches the current logo.
 * ------------------------------------------------------------------ */

const BASE_FAVICON = "/favicon.svg";

/*
 * The red dot, in the favicon's 2000x2000 viewBox: a circle in
 * the top-right corner with a white ring so it reads against
 * any logo background.
 */
const TURN_DOT_SVG =
    '<circle cx="1720" cy="280" r="230" ' +
    'fill="#e02424" stroke="#ffffff" stroke-width="70"/>';

let iconLink: HTMLLinkElement | null = null;

let baseHref: string | null = null;

let dotUrl: string | null = null;

let dotLoadFailed = false;

/*
 * The most recent updateTurnFavicon() call, so a slow dot
 * composition does not overwrite a newer "dot off" request.
 */
let wantDot = false;

function getIconLink(): HTMLLinkElement | null {
    if (!iconLink) {
        iconLink = document.querySelector(
            "link[rel~='icon']"
        );
    }

    return iconLink;
}

async function getDotUrl(): Promise<string | null> {
    if (dotUrl !== null || dotLoadFailed) {
        return dotUrl;
    }

    try {
        const response = await fetch(BASE_FAVICON);

        if (!response.ok) {
            dotLoadFailed = true;
            return null;
        }

        const svg = await response.text();

        if (!svg.includes("</svg>")) {
            dotLoadFailed = true;
            return null;
        }

        const withDot = svg.replace(
            "</svg>",
            `${TURN_DOT_SVG}</svg>`
        );

        dotUrl = URL.createObjectURL(
            new Blob([withDot], {
                type: "image/svg+xml",
            })
        );

        return dotUrl;
    } catch {
        /*
         * The dot is a garnish: on any failure the regular
         * favicon simply stays.
         */
        dotLoadFailed = true;
        return null;
    }
}

/**
 * Shows or hides the red "your turn" dot on the favicon.
 * Safe to call anywhere and any number of times; never throws.
 */
export function updateTurnFavicon(
    showDot: boolean
): void {
    if (typeof document === "undefined") {
        return;
    }

    const link = getIconLink();

    if (!link) {
        return;
    }

    wantDot = showDot;

    if (!showDot) {
        /*
         * Restore whatever index.html declared.
         */
        if (baseHref === null) {
            baseHref =
                link.getAttribute("href") ??
                BASE_FAVICON;
        }

        link.setAttribute("href", baseHref);

        return;
    }

    void getDotUrl().then(url => {
        /*
         * Only apply if this is still the latest request.
         */
        if (wantDot && url !== null) {
            link.setAttribute("href", url);
        }
    });
}