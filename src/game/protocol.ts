
import type {
    Color,
    GameState,
    PlayerRole,
    PromotionPiece,
    Square,
} from "../types";

/**
 * Messages sent from a browser to the server.
 *
 * The server still validates every message at runtime.
 * TypeScript types alone do not provide security.
 */
export type ClientMessage =
    | {
          type: "authenticate";
          token: string;
      }
    | {
          type: "move";
          from: Square;
          to: Square;
      }
    | {
          type: "promote";
          piece: PromotionPiece;
      }
    | {
          type: "claim_draw";
      }
    | {
          type: "offer_draw";
      }
    | {
          type: "accept_draw";
      }
    | {
          type: "decline_draw";
      }
    | {
          type: "request_new_game";
          colorPreference: "alternate" | "keep";
      }
    | {
          type: "accept_new_game";
      }
    | {
          type: "decline_new_game";
      }
    | {
          type: "cancel_new_game";
      };

/**
 * Messages sent from the server to a browser.
 */
export type ServerMessage =
    | {
          type: "authenticated";
          role: PlayerRole;
          color: Color | null;
          gameState: GameState;
      }
    | {
          type: "game_state";
          gameState: GameState;
      }
    | {
          type: "promotion_required";
          square: Square;
          color: Color;
          gameState: GameState;
      }
    | {
          type: "player_joined";
          color: Color;
      }
    | {
          type: "new_game_request";
          requestedBy: Color;
          colorPreference: "alternate" | "keep";
      }
    | {
          type: "new_game_request_cleared";
          reason: "declined" | "cancelled";
      }
    | {
          type: "new_game_started";
          role: PlayerRole;
          color: Color | null;
          gameState: GameState;
      }
    | {
          type: "error";
          message: string;
      };
