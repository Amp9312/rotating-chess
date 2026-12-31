/* ------------------------------------------------------------------
 * Created by QWEN
 *
 * Information panel.
 *
 * A general about page for the application, opened from the
 * home screen in place of the button list — the same inline
 * pattern as the replay viewer and the single-player picker.
 *
 * Contents: credits and version, how to play, the special
 * rules (everything that differs from standard chess), what
 * the PGN replay player is for, and the roster of computer
 * opponents with portraits, flavor ELOs, and bios. The bot
 * entries come from the shared roster
 * (src/game/characters.ts), so a new character appears here
 * automatically.
 * ------------------------------------------------------------------ */

import { BOT_CHARACTERS } from "../game/characters";

/* Created by QWEN: displayed on the information page. */
const APP_VERSION = "3.8";

interface InfoPanelProps {
    onExit: () => void;
}

export function InfoPanel({ onExit }: InfoPanelProps) {
    return (
        <section className="info-panel">
            <h2>Rotating Chess</h2>

            <p className="info-meta">
                Version {APP_VERSION} — developed by Amp
            </p>

            <div className="info-section">
                <h3>How to play</h3>

                <p>
                    Rotating Chess is chess with a twist: the
                    board turns a quarter turn clockwise (90°)
                    every five rounds. White moves first,
                    checkmate wins, and the pieces move like
                    their standard counterparts.
                </p>
            </div>

            <div className="info-section">
                <h3>Special rules</h3>

                <ul>
                    <li>
                        <strong>The board rotates.</strong>{" "}
                        Every five completed rounds (a round is
                        one White move plus one Black move) the
                        board makes a quarter turn clockwise and
                        the view shifts 90°. Square names never
                        change — only the view does.
                    </li>

                    <li>
                        <strong>Pieces stay true to the
                        squares.</strong> Knights, bishops,
                        rooks, queens, and kings always move by
                        standard chess geometry relative to the
                        board's squares, whatever the rotation.
                    </li>

                    <li>
                        <strong>Pawns follow the screen.</strong>{" "}
                        Pawns always advance toward the top of
                        the screen (White) or its bottom
                        (Black). After a rotation that no longer
                        points at the enemy camp — pawns can
                        march across the board relative to the
                        armies. Check where your pawns point
                        before pushing them.
                    </li>

                    <li>
                        <strong>Castling and en passant</strong>{" "}
                        work exactly as in standard chess, tied
                        to the squares rather than the view.
                    </li>

                    <li>
                        <strong>Draws</strong> follow the
                        standard rules — stalemate, insufficient
                        material, and the seventy-five-move rule
                        end a game automatically, and repetition
                        and fifty-move draws are recognized. In
                        matched play you can also offer a draw
                        to your opponent.
                    </li>
                </ul>

                <p className="info-hint">
                    A red dot appears on the browser tab while
                    it's your move.
                </p>
            </div>

            <div className="info-section">
                <h3>The PGN player</h3>

                <p>
                    The replay viewer steps through finished
                    games move by move on a read-only board.
                    Paste in a PGN exported from this app and it
                    replays exactly — rotations included. Games
                    from standard-chess sources replay with the
                    "Board rotation" toggle switched off.
                </p>
            </div>

            <div className="info-section">
                <h3>Computer opponents</h3>

                <ul className="info-bots">
                    {BOT_CHARACTERS.map(character => (
                        <li key={character.id}>
                            <img
                                src={character.portraitUrl}
                                alt=""
                                className="info-bot-portrait"
                            />

                            <div className="info-bot-text">
                                <p className="info-bot-name">
                                    {character.nickname}{" "}
                                    <span className="info-bot-elo">
                                        ≈{character.elo}
                                    </span>
                                </p>

                                <p className="info-bot-bio">
                                    {character.bio}
                                </p>
                            </div>
                        </li>
                    ))}
                </ul>

                <p className="info-hint">
                    ELO numbers are flavor labels describing
                    how each character plays, not official
                    ratings.
                </p>
            </div>

            {/* Created by QWEN: a whisper about Normal
                Chess — hints that classic play exists
                without saying where to find it. */}
            <p className="info-hint">
                Rumor has it the board does not always have
                to turn. A classic game waits somewhere in
                these pages, for those who know where to
                look.
            </p>

            {/* Created by QWEN: tip jar — a ko-fi link for
                anyone moved to fund a lesson. */}
            <p className="info-kofi-line">
                <a
                    className="info-kofi"
                    href="https://ko-fi.com/ajhake9312"
                >
                    Appreciative? Generous? Fund my next chess
                    lesson, my ELO sucks!
                </a>
            </p>

            <div className="info-actions">
                <button type="button" onClick={onExit}>
                    Back
                </button>
            </div>
        </section>
    );
}