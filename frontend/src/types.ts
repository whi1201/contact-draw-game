import type { Stroke } from "./DrawingCanvas";

export interface Player {
  id: string;
  name: string;
  isHost: boolean;
  score: number;
  connected?: boolean;
}

export interface DrawingEntry {
  artistId: string;
  artistName: string;
  strokes: Stroke[];
  decodedByScorer: boolean;
  blockedByGuesser: boolean;
  prompt: string | null;
}

export interface GameState {
  serverTime?: number;
  phase: "LOBBY" | "PICK_WORD" | "DRAWING" | "GUESSING" | "ROUND_RESULT" | "GAME_OVER";
  gameMode?: "single" | "legacy";
  legacyRemaining?: number;
  legacyTotalRounds?: number;
  phaseEndsAt: number;
  players: Player[];
  groupSize: number;
  isPublic?: boolean;
  guesserId: string | null;
  revealedPrefix: string;
  secretWord: string | null;
  roundNumber: number;
  roundUnlockedLetter: boolean;
  forcedAdvance?: boolean;
  interceptorEmpAvailable?: boolean;
  readyPlayerIds?: string[];
  myPrompt: string | null;
  drawings: DrawingEntry[];
}

export interface FeedItem {
  id: string;
  playerName: string;
  isGuesser: boolean;
  text: string;
  highlight: boolean;
}

export type SoundEffect = "phase" | "receive" | "jam" | "tick" | "victory";