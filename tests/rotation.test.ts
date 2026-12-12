import { describe, expect, it } from "vitest";

import {
    files,
    ranks,
} from "../src/game/coordinates";

import {
    flipRotation,
    logicalToPhysical,
    physicalToLogical,
    physicalToSquare,
    squareToPhysical,
} from "../src/game/rotation";

import type {
    Rotation,
    Square,
} from "../src/types";


const rotations: Rotation[] = [
    0,
    90,
    180,
    270,
];


describe("Board coordinate rotation", () => {

    it("converts every square to physical coordinates and back", () => {

        for (const rotation of rotations) {

            for (const file of files) {

                for (const rank of ranks) {

                    const square =
                        `${file}${rank}` as Square;

                    const physical =
                        squareToPhysical(
                            square,
                            rotation
                        );

                    const restored =
                        physicalToSquare(
                            physical,
                            rotation
                        );

                    expect(restored).toBe(square);
                }
            }
        }
    });


    it("converts every coordinate to physical coordinates and back", () => {

        for (const rotation of rotations) {

            for (let fileIndex = 0; fileIndex < 8; fileIndex++) {

                for (let rankIndex = 0; rankIndex < 8; rankIndex++) {

                    const physical =
                        logicalToPhysical(
                            {
                                fileIndex,
                                rankIndex,
                            },
                            rotation
                        );

                    const restored =
                        physicalToLogical(
                            physical,
                            rotation
                        );

                    expect(restored).toEqual({
                        fileIndex,
                        rankIndex,
                    });
                }
            }
        }
    });


    it("keeps coordinates unchanged at rotation 0", () => {

        const coordinate = {
            fileIndex: 3,
            rankIndex: 5,
        };

        expect(
            logicalToPhysical(
                coordinate,
                0
            )
        ).toEqual(coordinate);
    });


    it("rotates a square correctly at 180 degrees", () => {

        const physical =
            squareToPhysical(
                "a1",
                180
            );

        expect(physical).toEqual({
            fileIndex: 7,
            rankIndex: 0,
        });
    });


it("rotates a square correctly at 90 degrees", () => {

    const physical =
        squareToPhysical(
            "a1",
            90
        );

    expect(physical).toEqual({
        fileIndex: 0,
        rankIndex: 0,
    });
});


it("rotates a square correctly at 270 degrees", () => {

    const physical =
        squareToPhysical(
            "a1",
            270
        );

expect(physical).toEqual({
    fileIndex: 7,
    rankIndex: 7,
});
});

});

/* ------------------------------------------------------------------
 * Created by QWEN
 *
 * Tests for the board flip used to show the board from
 * Black's perspective.
 * ------------------------------------------------------------------ */

describe("Board flip (Black's perspective)", () => {

    it("maps every rotation to its 180-degree opposite", () => {
        expect(flipRotation(0)).toBe(180);
        expect(flipRotation(90)).toBe(270);
        expect(flipRotation(180)).toBe(0);
        expect(flipRotation(270)).toBe(90);
    });

    it("returns to the original rotation when flipped twice", () => {
        for (const rotation of rotations) {
            expect(
                flipRotation(flipRotation(rotation))
            ).toBe(rotation);
        }
    });

    it("composes with board rotation: rotating then flipping equals the flipped rotation", () => {
        /*
         * Rendering a flipped board must be identical to
         * running every square through logicalToPhysical()
         * with flipRotation(rotation), for every rotation
         * and every square.
         */
        for (const rotation of rotations) {

            const flipped = flipRotation(rotation);

            for (let fileIndex = 0; fileIndex < 8; fileIndex++) {

                for (let rankIndex = 0; rankIndex < 8; rankIndex++) {

                    const coordinate = {
                        fileIndex,
                        rankIndex,
                    };

                    const rotatedThenFlipped =
                        logicalToPhysical(
                            logicalToPhysical(
                                coordinate,
                                rotation
                            ),
                            180
                        );

                    expect(
                        logicalToPhysical(
                            coordinate,
                            flipped
                        )
                    ).toEqual(rotatedThenFlipped);
                }
            }
        }
    });

    it("puts Black's back rank at the bottom when flipped at rotation 0", () => {
        /*
         * Unflipped, rank 8 sits at the top of the grid
         * (White's perspective). Flipped, the rows swap:
         * Black's back-rank corners (a8, h8) must land in
         * the bottom grid row, and White's (a1, h1) in the
         * top one.
         *
         * Remember: ranks are indexed from 8, so rank 1 has
         * rankIndex 7 and rank 8 has rankIndex 0.
         */
        const flipped = flipRotation(0);

        // h8: top-right -> bottom-left.
        expect(
            logicalToPhysical(
                { fileIndex: 7, rankIndex: 0 },
                flipped
            )
        ).toEqual({ fileIndex: 0, rankIndex: 7 });

        // a8: top-left -> bottom-right.
        expect(
            logicalToPhysical(
                { fileIndex: 0, rankIndex: 0 },
                flipped
            )
        ).toEqual({ fileIndex: 7, rankIndex: 7 });

        // h1: bottom-right -> top-left.
        expect(
            logicalToPhysical(
                { fileIndex: 7, rankIndex: 7 },
                flipped
            )
        ).toEqual({ fileIndex: 0, rankIndex: 0 });
    });
});