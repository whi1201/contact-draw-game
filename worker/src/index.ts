import { isCleanWord, getPromptsForLetter } from "./words";

export interface Env {
  GAME_ROOMS: DurableObjectNamespace;
}

type GamePhase = "LOBBY" | "PICK_WORD" | "DRAWING" | "GUESSING" | "ROUND_RESULT" | "GAME_OVER";

interface Player {
  id: string;
  name: string;
  isHost: boolean;
  score: number;
}

export interface Stroke {
  color: string;
  points: { x: number; y: number }[];
}

interface DrawingEntry {
  artistId: string;
  artistName: string;
  prompt: string;
  strokes: Stroke[];
  decodedByScorer: boolean;
  blockedByGuesser: boolean;
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname === "/ws") {
      const roomCode = (url.searchParams.get("room") || "").toUpperCase();
      if (roomCode.length !== 4) {
        return new Response("Invalid room code", { status: 400 });
      }
      const id = env.GAME_ROOMS.idFromName(roomCode);
      const roomObject = env.GAME_ROOMS.get(id);
      return roomObject.fetch(request);
    }

    return new Response("Game server running!", { status: 200 });
  },
};

export class GameRoom implements DurableObject {
  private state: DurableObjectState;
  private sessions: Map<WebSocket, Player> = new Map();
  private groupSize: number = 4;

  // Game State
  private phase: GamePhase = "LOBBY";
  private guesserId: string | null = null;
  private secretWord: string = "";
  private revealedCount: number = 0;
  private roundNumber: number = 0;
  private phaseEndsAt: number = 0;
  private roundUnlockedLetter: boolean = false;

  // Active drawings for the current round
  private drawings: Map<string, DrawingEntry> = new Map();
  private phaseTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(state: DurableObjectState) {
    this.state = state;
  }

  async fetch(request: Request): Promise<Response> {
    if (request.headers.get("Upgrade") !== "websocket") {
      return new Response("Expected WebSocket", { status: 426 });
    }

    const url = new URL(request.url);
    const name = (url.searchParams.get("name") || "Player").slice(0, 16);
    const requestedSize = Number(url.searchParams.get("size"));

    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);

    server.accept();

    const isHost = this.sessions.size === 0;
    if (isHost && requestedSize >= 3 && requestedSize <= 12) {
      this.groupSize = requestedSize;
    }

    const player: Player = {
      id: crypto.randomUUID(),
      name,
      isHost,
      score: 0,
    };

    this.sessions.set(server, player);
    server.send(JSON.stringify({ type: "WELCOME", playerId: player.id }));
    this.broadcastGameState();

    server.addEventListener("message", (event) => {
      try {
        const msg = JSON.parse(String(event.data));
        this.handleClientMessage(player, msg, server);
      } catch {
        // Ignore malformed packets
      }
    });

    server.addEventListener("close", () => {
      const leaving = this.sessions.get(server);
      this.sessions.delete(server);

      if (leaving?.isHost && this.sessions.size > 0) {
        const nextPlayer = this.sessions.values().next().value;
        if (nextPlayer) nextPlayer.isHost = true;
      }

      if (this.sessions.size < 3 && this.phase !== "LOBBY") {
        this.resetToLobby();
      } else {
        this.broadcastGameState();
      }
    });

    return new Response(null, { status: 101, webSocket: client });
  }

  private clearTimer() {
    if (this.phaseTimer) {
      clearTimeout(this.phaseTimer);
      this.phaseTimer = null;
    }
  }

  private handleClientMessage(player: Player, msg: any, ws: WebSocket) {
    // 1. Host starts the game
    if (msg.type === "START_GAME" && player.isHost && this.sessions.size >= 3) {
      const allPlayers = Array.from(this.sessions.values());
      allPlayers.forEach((p) => (p.score = 0));
      const randomGuesser = allPlayers[Math.floor(Math.random() * allPlayers.length)];
      this.guesserId = randomGuesser.id;
      this.phase = "PICK_WORD";
      this.secretWord = "";
      this.revealedCount = 0;
      this.roundNumber = 0;
      this.drawings.clear();
      this.broadcastGameState();
    }

    // 2. Guesser submits the secret word
    if (msg.type === "SUBMIT_SECRET_WORD" && player.id === this.guesserId && this.phase === "PICK_WORD") {
      const rawWord = String(msg.word || "").trim().toUpperCase();
      if (!isCleanWord(rawWord)) {
        ws.send(JSON.stringify({
          type: "ERROR",
          message: "Use 3–12 letters only (A–Z) and keep it clean!"
        }));
        return;
      }
      this.secretWord = rawWord;
      this.revealedCount = 1;
      this.startDrawingPhase();
    }

    // 3. Active Artist streams a drawing stroke
    if (msg.type === "ADD_STROKE" && this.phase === "DRAWING") {
      const entry = this.drawings.get(player.id);
      if (entry && msg.stroke && Array.isArray(msg.stroke.points)) {
        entry.strokes.push(msg.stroke);
        this.broadcastRaw({
          type: "STROKE_ADDED",
          artistId: player.id,
          stroke: msg.stroke,
        });
      }
    }

    // 4. Active Artist clears their canvas
    if (msg.type === "CLEAR_CANVAS" && this.phase === "DRAWING") {
      const entry = this.drawings.get(player.id);
      if (entry) {
        entry.strokes = [];
        this.broadcastRaw({ type: "CANVAS_CLEARED", artistId: player.id });
      }
    }

    // 5. Players submit rapid guesses during GUESSING phase
    if (msg.type === "SUBMIT_GUESS" && this.phase === "GUESSING") {
      const cleanGuess = String(msg.guess || "").trim().toUpperCase().replace(/[^A-Z]/g, "");
      if (!cleanGuess) return;

      const isGuesser = player.id === this.guesserId;
      let stateChanged = false;
      let matchedAny = false;

      for (const entry of this.drawings.values()) {
        // Artists cannot guess their own drawing
        if (entry.artistId === player.id) continue;
        // Already blocked drawings cannot be changed
        if (entry.blockedByGuesser) continue;

        if (this.isCloseMatch(cleanGuess, entry.prompt)) {
          matchedAny = true;
          if (isGuesser) {
            entry.blockedByGuesser = true;
            player.score += 1;
            stateChanged = true;
          } else if (!entry.decodedByScorer) {
            entry.decodedByScorer = true;
            player.score += 1;
            const artist = Array.from(this.sessions.values()).find((p) => p.id === entry.artistId);
            if (artist) artist.score += 1;
            stateChanged = true;
          }
        }
      }

      // Broadcast feed item so everyone sees live guesses (mask exact prompt if matched!)
      this.broadcastRaw({
        type: "GUESS_FEED",
        playerName: player.name,
        isGuesser,
        text: matchedAny ? (isGuesser ? "🚫 BLOCKED A DRAWING!" : "✅ DECODED A DRAWING!") : cleanGuess,
        highlight: matchedAny,
      });

      if (stateChanged) {
        this.broadcastGameState();

        // Check if Guesser blocked ALL drawings early -> end guessing phase immediately!
        const allBlocked = Array.from(this.drawings.values()).every((d) => d.blockedByGuesser);
        if (allBlocked) {
          this.finishGuessingPhase();
        }
      }
    }

    // 6. Back to Lobby
    if (msg.type === "BACK_TO_LOBBY" && player.isHost) {
      this.resetToLobby();
    }
  }

  // Allows 1-letter typo tolerance for words 5+ letters long
  private isCloseMatch(guess: string, target: string): boolean {
    if (guess === target) return true;
    if (target.length < 5 || Math.abs(guess.length - target.length) > 1) return false;

    let diffs = 0;
    let i = 0;
    let j = 0;
    while (i < guess.length && j < target.length) {
      if (guess[i] !== target[j]) {
        diffs++;
        if (diffs > 1) return false;
        if (guess.length > target.length) i++;
        else if (target.length > guess.length) j++;
        else { i++; j++; }
      } else {
        i++;
        j++;
      }
    }
    return true;
  }

  private startDrawingPhase() {
    this.clearTimer();
    this.phase = "DRAWING";
    this.roundNumber += 1;
    this.drawings.clear();

    const scorers = Array.from(this.sessions.values()).filter((p) => p.id !== this.guesserId);
    const maxArtists = Math.min(3, scorers.length);
    const offset = ((this.roundNumber - 1) * maxArtists) % scorers.length;

    const chosenArtists: Player[] = [];
    for (let i = 0; i < maxArtists; i++) {
      chosenArtists.push(scorers[(offset + i) % scorers.length]);
    }

    const currentLetter = this.secretWord[this.revealedCount - 1];
    const prompts = getPromptsForLetter(currentLetter, chosenArtists.length, this.secretWord);

    chosenArtists.forEach((artist, idx) => {
      this.drawings.set(artist.id, {
        artistId: artist.id,
        artistName: artist.name,
        prompt: prompts[idx],
        strokes: [],
        decodedByScorer: false,
        blockedByGuesser: false,
      });
    });

    const durationMs = 30_000; // 30 seconds to draw
    this.phaseEndsAt = Date.now() + durationMs;
    this.broadcastGameState();

    this.phaseTimer = setTimeout(() => {
      this.startGuessingPhase();
    }, durationMs);
  }

  private startGuessingPhase() {
    this.clearTimer();
    this.phase = "GUESSING";
    const durationMs = 20_000; // 20 seconds to guess & block
    this.phaseEndsAt = Date.now() + durationMs;
    this.broadcastGameState();

    this.phaseTimer = setTimeout(() => {
      this.finishGuessingPhase();
    }, durationMs);
  }

  private finishGuessingPhase() {
    this.clearTimer();

    // Did at least one drawing get decoded by a Scorer AND survive unblocked?
    const anySecured = Array.from(this.drawings.values()).some(
      (d) => d.decodedByScorer && !d.blockedByGuesser
    );

    this.roundUnlockedLetter = anySecured;
    if (anySecured) {
      this.revealedCount += 1;
    }

    if (this.revealedCount >= this.secretWord.length) {
      this.phase = "GAME_OVER";
      this.phaseEndsAt = 0;
      this.broadcastGameState();
      return;
    }

    this.phase = "ROUND_RESULT";
    const durationMs = 5_000; // 5-second recap before next round
    this.phaseEndsAt = Date.now() + durationMs;
    this.broadcastGameState();

    this.phaseTimer = setTimeout(() => {
      this.startDrawingPhase();
    }, durationMs);
  }

  private resetToLobby() {
    this.clearTimer();
    this.phase = "LOBBY";
    this.guesserId = null;
    this.secretWord = "";
    this.revealedCount = 0;
    this.roundNumber = 0;
    this.phaseEndsAt = 0;
    this.drawings.clear();
    this.broadcastGameState();
  }

  private broadcastRaw(data: object) {
    const str = JSON.stringify(data);
    for (const ws of this.sessions.keys()) {
      try {
        ws.send(str);
      } catch {
        // Ignore closed sockets
      }
    }
  }

  private broadcastGameState() {
    const playersList = Array.from(this.sessions.values());
    const revealedPrefix = this.secretWord.slice(0, this.revealedCount);

    for (const [ws, recipient] of this.sessions.entries()) {
      const isGuesser = recipient.id === this.guesserId;
      const myDrawing = this.drawings.get(recipient.id);

      // Sanitize drawings so the Guesser (and other players during active rounds) CANNOT see secret prompts!
      const sanitizedDrawings = Array.from(this.drawings.values()).map((d) => {
        const showPrompt =
          d.artistId === recipient.id ||
          this.phase === "ROUND_RESULT" ||
          this.phase === "GAME_OVER";

        return {
          artistId: d.artistId,
          artistName: d.artistName,
          strokes: d.strokes,
          decodedByScorer: d.decodedByScorer,
          blockedByGuesser: d.blockedByGuesser,
          prompt: showPrompt ? d.prompt : null,
        };
      });

      const visibleSecretWord =
        isGuesser || this.phase === "GAME_OVER" ? this.secretWord : null;

      const payload = {
        type: "GAME_STATE",
        phase: this.phase,
        phaseEndsAt: this.phaseEndsAt,
        players: playersList,
        groupSize: this.groupSize,
        guesserId: this.guesserId,
        revealedPrefix,
        secretWord: visibleSecretWord,
        roundNumber: this.roundNumber,
        roundUnlockedLetter: this.roundUnlockedLetter,
        myPrompt: myDrawing?.prompt || null,
        drawings: sanitizedDrawings,
      };

      try {
        ws.send(JSON.stringify(payload));
      } catch {
        // Ignore closed sockets
      }
    }
  }
}