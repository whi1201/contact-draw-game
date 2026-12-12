import { isCleanWord, getPromptsForLetter } from "./words";

export interface Env {
  GAME_ROOMS: DurableObjectNamespace;
  MATCHMAKER: DurableObjectNamespace;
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

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
};

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }

    const url = new URL(request.url);

    // Public matchmaking endpoint
    if (url.pathname === "/public-match") {
      const mmId = env.MATCHMAKER.idFromName("GLOBAL_PUBLIC_QUEUE");
      const mmObj = env.MATCHMAKER.get(mmId);
      return mmObj.fetch(request);
    }

    if (url.pathname === "/ws") {
      const roomCode = (url.searchParams.get("room") || "").toUpperCase();
      if (roomCode.length !== 4) {
        return new Response("Invalid room code", { status: 400 });
      }
      const id = env.GAME_ROOMS.idFromName(roomCode);
      const roomObject = env.GAME_ROOMS.get(id);
      return roomObject.fetch(request);
    }

    return new Response("BUGGED server active", { status: 200, headers: CORS_HEADERS });
  },
};

// --- CENTRAL PUBLIC MATCHMAKER ---
export class Matchmaker implements DurableObject {
  private openRooms: Map<string, { code: string; count: number; max: number; updatedAt: number }> = new Map();

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname === "/update" && request.method === "POST") {
      const body = await request.json<{
        code: string;
        count: number;
        max: number;
        isPublic: boolean;
        phase: GamePhase;
      }>();

      if (!body.isPublic || body.phase !== "LOBBY" || body.count <= 0 || body.count >= body.max) {
        this.openRooms.delete(body.code);
      } else {
        this.openRooms.set(body.code, {
          code: body.code,
          count: body.count,
          max: body.max,
          updatedAt: Date.now(),
        });
      }
      return new Response("OK", { status: 200 });
    }

    // Prune stale entries (> 10 minutes without heartbeat)
    const now = Date.now();
    for (const [code, info] of this.openRooms.entries()) {
      if (now - info.updatedAt > 10 * 60 * 1000) {
        this.openRooms.delete(code);
      }
    }

    // Prefer a room that already has players waiting
    const available = Array.from(this.openRooms.values()).sort((a, b) => b.count - a.count);
    if (available.length > 0) {
      return Response.json(
        { code: available[0].code, mode: "join" },
        { headers: CORS_HEADERS }
      );
    }

    // Otherwise assign a fresh 4-letter public room code
    const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ";
    const freshCode = Array.from({ length: 4 }, () => chars[Math.floor(Math.random() * chars.length)]).join("");
    this.openRooms.set(freshCode, { code: freshCode, count: 0, max: 6, updatedAt: now });

    return Response.json(
      { code: freshCode, mode: "create", isPublic: true },
      { headers: CORS_HEADERS }
    );
  }
}

// --- INDIVIDUAL GAME ROOM ---
export class GameRoom implements DurableObject {
  private state: DurableObjectState;
  private env: Env;
  private sessions: Map<WebSocket, Player> = new Map();
  private groupSize: number = 4;
  private roomCode: string = "";
  private isPublic: boolean = false;

  // Game State
  private phase: GamePhase = "LOBBY";
  private guesserId: string | null = null;
  private secretWord: string = "";
  private revealedCount: number = 0;
  private roundNumber: number = 0;
  private phaseEndsAt: number = 0;
  private roundUnlockedLetter: boolean = false;
  private forcedAdvance: boolean = false;
  private stuckRoundsOnLetter: number = 0;
  private interceptorEmpAvailable: boolean = true;

  private drawings: Map<string, DrawingEntry> = new Map();
  private phaseTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(state: DurableObjectState, env: Env) {
    this.state = state;
    this.env = env;
  }

  async fetch(request: Request): Promise<Response> {
    if (request.headers.get("Upgrade") !== "websocket") {
      return new Response("Expected WebSocket", { status: 426 });
    }

    const url = new URL(request.url);
    const code = (url.searchParams.get("room") || "").toUpperCase();
    const mode = url.searchParams.get("mode") || "create";
    const publicFlag = url.searchParams.get("public") === "1";
    const name = (url.searchParams.get("name") || "Operator").slice(0, 16);
    const requestedSize = Number(url.searchParams.get("size"));

    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    server.accept();

    // Reject joining a room that does not exist yet
    if (mode === "join" && this.sessions.size === 0) {
      server.send(
        JSON.stringify({
          type: "ERROR",
          message: `Frequency "${code}" not found. Check the 4-letter code or open a new frequency.`,
        })
      );
      server.close(1008, "Room not found");
      return new Response(null, { status: 101, webSocket: client });
    }

    // Reject if room is already at capacity
    if (this.sessions.size >= this.groupSize) {
      server.send(
        JSON.stringify({
          type: "ERROR",
          message: `Frequency "${code}" is at full capacity (${this.groupSize}/${this.groupSize}).`,
        })
      );
      server.close(1008, "Room full");
      return new Response(null, { status: 101, webSocket: client });
    }

    const isHost = this.sessions.size === 0;
    if (isHost) {
      this.roomCode = code;
      this.isPublic = publicFlag;
      if (requestedSize >= 3 && requestedSize <= 12) {
        this.groupSize = requestedSize;
      }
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
    this.syncMatchmaker();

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
      this.syncMatchmaker();
    });

    return new Response(null, { status: 101, webSocket: client });
  }

  private async syncMatchmaker() {
    if (!this.roomCode) return;
    try {
      const mmId = this.env.MATCHMAKER.idFromName("GLOBAL_PUBLIC_QUEUE");
      const mmObj = this.env.MATCHMAKER.get(mmId);
      await mmObj.fetch("https://matchmaker/update", {
        method: "POST",
        body: JSON.stringify({
          code: this.roomCode,
          count: this.sessions.size,
          max: this.groupSize,
          isPublic: this.isPublic,
          phase: this.phase,
        }),
      });
    } catch {
      // Non-critical matchmaking update
    }
  }

  private clearTimer() {
    if (this.phaseTimer) {
      clearTimeout(this.phaseTimer);
      this.phaseTimer = null;
    }
  }

  // Normalized point unit (100-point match baseline regardless of cipher length)
  private getPointUnit(): number {
    const lettersToUnlock = Math.max(1, this.secretWord.length - 1);
    return 100 / lettersToUnlock;
  }

  private roundScore(val: number): number {
    return Math.round(val * 10) / 10;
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
      this.stuckRoundsOnLetter = 0;
      this.forcedAdvance = false;
      this.interceptorEmpAvailable = true;
      this.drawings.clear();
      this.broadcastGameState();
      this.syncMatchmaker();
    }

    // 2. Interceptor submits the secret cipher
    if (msg.type === "SUBMIT_SECRET_WORD" && player.id === this.guesserId && this.phase === "PICK_WORD") {
      const rawWord = String(msg.word || "").trim().toUpperCase();
      if (!isCleanWord(rawWord)) {
        ws.send(
          JSON.stringify({
            type: "ERROR",
            message: "Use 3–12 letters only (A–Z) and keep it clean!",
          })
        );
        return;
      }
      this.secretWord = rawWord;
      this.revealedCount = 1;
      this.stuckRoundsOnLetter = 0;
      this.forcedAdvance = false;
      this.interceptorEmpAvailable = true;
      this.startDrawingPhase();
    }

    // 3. Active Broadcaster streams a drawing stroke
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

    // 4. Active Broadcaster clears their canvas
    if (msg.type === "CLEAR_CANVAS" && this.phase === "DRAWING") {
      const entry = this.drawings.get(player.id);
      if (entry) {
        entry.strokes = [];
        this.broadcastRaw({ type: "CANVAS_CLEARED", artistId: player.id });
      }
    }

    // 5. Interceptor 1-Click EMP Pulse (available once per cipher in 7+ player rooms)
    if (
      msg.type === "USE_EMP" &&
      player.id === this.guesserId &&
      this.phase === "GUESSING" &&
      this.interceptorEmpAvailable &&
      this.sessions.size >= 7
    ) {
      const target = this.drawings.get(String(msg.artistId || ""));
      if (target && !target.blockedByGuesser) {
        target.blockedByGuesser = true;
        this.interceptorEmpAvailable = false;

        const unit = this.getPointUnit();
        const broadcasterCount = Math.max(1, this.sessions.size - 1);
        const activeDrawings = Math.max(1, this.drawings.size);
        const jamPts = 0.5 * (broadcasterCount / activeDrawings) * unit;
        player.score = this.roundScore(player.score + jamPts);

        this.broadcastRaw({
          type: "GUESS_FEED",
          playerName: player.name,
          isGuesser: true,
          text: `⚡ DEPLOYED EMP PULSE ON ${target.artistName.toUpperCase()}!`,
          highlight: true,
        });

        this.broadcastGameState();

        if (Array.from(this.drawings.values()).every((d) => d.blockedByGuesser)) {
          this.finishGuessingPhase();
        }
      }
    }

    // 6. Players submit rapid guesses during GUESSING phase
    if (msg.type === "SUBMIT_GUESS" && this.phase === "GUESSING") {
      const cleanGuess = String(msg.guess || "").trim().toUpperCase().replace(/[^A-Z]/g, "");
      if (!cleanGuess) return;

      const isGuesser = player.id === this.guesserId;
      const unit = this.getPointUnit();
      const broadcasterCount = Math.max(1, this.sessions.size - 1);
      const activeDrawings = Math.max(1, this.drawings.size);

      let stateChanged = false;
      let matchedAny = false;

      for (const entry of this.drawings.values()) {
        if (entry.artistId === player.id) continue;
        if (entry.blockedByGuesser) continue;

        if (this.isCloseMatch(cleanGuess, entry.prompt)) {
          matchedAny = true;
          if (isGuesser) {
            entry.blockedByGuesser = true;
            // 0.5x scaled by Broadcaster-to-Drawing ratio and normalized to cipher length
            const jamPts = 0.5 * (broadcasterCount / activeDrawings) * unit;
            player.score = this.roundScore(player.score + jamPts);
            stateChanged = true;
          } else if (!entry.decodedByScorer) {
            entry.decodedByScorer = true;
            // 1.0x normalized decoder bonus
            player.score = this.roundScore(player.score + 1.0 * unit);
            stateChanged = true;
          }
        }
      }

      this.broadcastRaw({
        type: "GUESS_FEED",
        playerName: player.name,
        isGuesser,
        text: matchedAny ? (isGuesser ? "JAMMED A TRANSMISSION!" : "RECEIVED A TRANSMISSION!") : cleanGuess,
        highlight: matchedAny,
      });

      if (stateChanged) {
        this.broadcastGameState();
        const allBlocked = Array.from(this.drawings.values()).every((d) => d.blockedByGuesser);
        if (allBlocked) {
          this.finishGuessingPhase();
        }
      }
    }

    // 7. Back to Lobby
    if (msg.type === "BACK_TO_LOBBY" && player.isHost) {
      this.resetToLobby();
      this.syncMatchmaker();
    }
  }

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
    // Cap at 2 drawings up to 8 players, 3 drawings for 9+ players
    const maxArtists = this.sessions.size >= 9 ? Math.min(3, scorers.length) : Math.min(2, scorers.length);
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

    const durationMs = 30_000;
    this.phaseEndsAt = Date.now() + durationMs;
    this.broadcastGameState();

    this.phaseTimer = setTimeout(() => {
      this.startGuessingPhase();
    }, durationMs);
  }

  private startGuessingPhase() {
    this.clearTimer();
    this.phase = "GUESSING";
    // Scale intercept window for larger rooms: 20s (3-5p), 24s (6-8p), 28s (9+p)
    const totalPlayers = this.sessions.size;
    const durationMs = totalPlayers >= 9 ? 28_000 : totalPlayers >= 6 ? 24_000 : 20_000;
    this.phaseEndsAt = Date.now() + durationMs;
    this.broadcastGameState();

    this.phaseTimer = setTimeout(() => {
      this.finishGuessingPhase();
    }, durationMs);
  }

  private finishGuessingPhase() {
    this.clearTimer();
    const unit = this.getPointUnit();
    let anySecured = false;

    // Award 2.0x survival points to Broadcasters whose decoded sketches survived unjammed
    for (const d of this.drawings.values()) {
      if (d.decodedByScorer && !d.blockedByGuesser) {
        anySecured = true;
        const artist = Array.from(this.sessions.values()).find((p) => p.id === d.artistId);
        if (artist) {
          artist.score = this.roundScore(artist.score + 2.0 * unit);
        }
      }
    }

    if (anySecured) {
      this.roundUnlockedLetter = true;
      this.forcedAdvance = false;
      this.stuckRoundsOnLetter = 0;
      this.revealedCount += 1;
    } else {
      this.stuckRoundsOnLetter += 1;
      if (this.stuckRoundsOnLetter >= 2) {
        // Anti-stalemate: force-reveal letter after 2 consecutive blocked rounds
        this.roundUnlockedLetter = true;
        this.forcedAdvance = true;
        this.stuckRoundsOnLetter = 0;
        this.revealedCount += 1;
      } else {
        this.roundUnlockedLetter = false;
        this.forcedAdvance = false;
      }
    }

    if (this.revealedCount >= this.secretWord.length) {
      this.phase = "GAME_OVER";
      this.phaseEndsAt = 0;
      this.broadcastGameState();
      return;
    }

    this.phase = "ROUND_RESULT";
    const durationMs = 5_000;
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
    this.stuckRoundsOnLetter = 0;
    this.forcedAdvance = false;
    this.interceptorEmpAvailable = true;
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
    const serverTime = Date.now();

    for (const [ws, recipient] of this.sessions.entries()) {
      const isGuesser = recipient.id === this.guesserId;
      const myDrawing = this.drawings.get(recipient.id);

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
        serverTime,
        phase: this.phase,
        phaseEndsAt: this.phaseEndsAt,
        players: playersList,
        groupSize: this.groupSize,
        isPublic: this.isPublic,
        guesserId: this.guesserId,
        revealedPrefix,
        secretWord: visibleSecretWord,
        roundNumber: this.roundNumber,
        roundUnlockedLetter: this.roundUnlockedLetter,
        forcedAdvance: this.forcedAdvance,
        interceptorEmpAvailable: this.interceptorEmpAvailable,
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