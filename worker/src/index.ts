import { isCleanWord, getPromptsForLetter, getRandomCipherWord } from "./words";

export interface Env {
  GAME_ROOMS: DurableObjectNamespace;
  MATCHMAKER: DurableObjectNamespace;
  TURNSTILE_SECRET_KEY?: string;
}

type GamePhase = "LOBBY" | "PICK_WORD" | "DRAWING" | "GUESSING" | "ROUND_RESULT" | "GAME_OVER";

interface Player {
  id: string;
  sessionToken: string;
  name: string;
  isHost: boolean;
  score: number;
  connected: boolean;
}

export interface Stroke {
  tool?: "pen" | "fill";
  color: string;
  size?: number;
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

async function verifyTurnstileToken(
  token: string | null,
  secret: string | undefined,
  ip: string | null
): Promise<boolean> {
  if (!secret) return true;
  if (!token) return false;

  const formData = new FormData();
  formData.append("secret", secret);
  formData.append("response", token);
  if (ip) formData.append("remoteip", ip);

  try {
    const res = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "POST",
      body: formData,
    });
    const outcome = await res.json<{ success: boolean }>();
    return outcome.success === true;
  } catch {
    return false;
  }
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }

    const url = new URL(request.url);
    const clientIp = request.headers.get("CF-Connecting-IP");

    if (url.pathname === "/public-match") {
      const token = url.searchParams.get("cf_token");
      const valid = await verifyTurnstileToken(token, env.TURNSTILE_SECRET_KEY, clientIp);
      if (!valid) {
        return Response.json(
          { error: "Bot check failed. Please refresh and try again." },
          { status: 403, headers: CORS_HEADERS }
        );
      }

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

    const now = Date.now();
    for (const [code, info] of this.openRooms.entries()) {
      if (now - info.updatedAt > 10 * 60 * 1000) {
        this.openRooms.delete(code);
      }
    }

    const available = Array.from(this.openRooms.values()).sort((a, b) => b.count - a.count);
    if (available.length > 0) {
      return Response.json({ code: available[0].code, mode: "join" }, { headers: CORS_HEADERS });
    }

    const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ";
    const freshCode = Array.from({ length: 4 }, () => chars[Math.floor(Math.random() * chars.length)]).join("");
    this.openRooms.set(freshCode, { code: freshCode, count: 0, max: 6, updatedAt: now });

    return Response.json(
      { code: freshCode, mode: "create", isPublic: true },
      { headers: CORS_HEADERS }
    );
  }
}

export class GameRoom implements DurableObject {
  private state: DurableObjectState;
  private env: Env;
  private sessions: Map<WebSocket, Player> = new Map();
  private playersById: Map<string, Player> = new Map();
  private disconnectTimers: Map<string, ReturnType<typeof setTimeout>> = new Map();
  private socketIpMap: Map<WebSocket, string> = new Map();
  private msgRateTracker: Map<string, { windowStart: number; count: number }> = new Map();

  private groupSize: number = 12;
  private roomCode: string = "";
  private isPublic: boolean = false;

  // Game State
  private phase: GamePhase = "LOBBY";
  private gameMode: "single" | "legacy" = "legacy";
  private legacyQueue: string[] = [];
  private legacyTotalRounds: number = 0;
  private guesserId: string | null = null;
  private interceptorRotationIndex: number = 0;
  private secretWord: string = "";
  private revealedCount: number = 0;
  private roundNumber: number = 0;
  private phaseEndsAt: number = 0;
  private roundUnlockedLetter: boolean = false;
  private forcedAdvance: boolean = false;
  private interceptorEmpAvailable: boolean = true;
  private readyPlayerIds: Set<string> = new Set();

  private usedWords: Set<string> = new Set();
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
    const sessionToken = url.searchParams.get("token") || "";
    const turnstileToken = url.searchParams.get("cf_token");
    const clientIp = request.headers.get("CF-Connecting-IP") || "unknown";

    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    server.accept();

    let sameIpCount = 0;
    for (const ip of this.socketIpMap.values()) {
      if (ip === clientIp) sameIpCount++;
    }
    if (sameIpCount >= 5) {
      server.send(JSON.stringify({ type: "ERROR", message: "Too many connections from this network." }));
      server.close(1008, "Rate limited");
      return new Response(null, { status: 101, webSocket: client });
    }

    let reconnectingPlayer: Player | undefined;
    if (sessionToken) {
      for (const p of this.playersById.values()) {
        if (p.sessionToken === sessionToken) {
          reconnectingPlayer = p;
          break;
        }
      }
    }

    if (reconnectingPlayer) {
      const pendingTimer = this.disconnectTimers.get(reconnectingPlayer.id);
      if (pendingTimer) {
        clearTimeout(pendingTimer);
        this.disconnectTimers.delete(reconnectingPlayer.id);
      }
      for (const [oldWs, p] of this.sessions.entries()) {
        if (p.id === reconnectingPlayer.id) {
          this.sessions.delete(oldWs);
          this.socketIpMap.delete(oldWs);
          try {
            oldWs.close();
          } catch {}
        }
      }

      reconnectingPlayer.connected = true;
      this.sessions.set(server, reconnectingPlayer);
      this.socketIpMap.set(server, clientIp);

      server.send(
        JSON.stringify({
          type: "WELCOME",
          playerId: reconnectingPlayer.id,
          sessionToken: reconnectingPlayer.sessionToken,
          reconnected: true,
        })
      );
      this.broadcastGameState();
      this.attachSocketListeners(server, reconnectingPlayer);
      return new Response(null, { status: 101, webSocket: client });
    }

    if (!publicFlag) {
      const valid = await verifyTurnstileToken(turnstileToken, this.env.TURNSTILE_SECRET_KEY, clientIp);
      if (!valid) {
        server.send(JSON.stringify({ type: "ERROR", message: "Bot verification failed. Refresh and try again." }));
        server.close(1008, "Bot check failed");
        return new Response(null, { status: 101, webSocket: client });
      }
    }

    if (mode === "join" && this.playersById.size === 0) {
      server.send(
        JSON.stringify({
          type: "ERROR",
          message: `Frequency "${code}" not found. Check the 4-letter code or open a new frequency.`,
        })
      );
      server.close(1008, "Room not found");
      return new Response(null, { status: 101, webSocket: client });
    }

    if (this.playersById.size >= this.groupSize) {
      server.send(
        JSON.stringify({
          type: "ERROR",
          message: `Frequency "${code}" is at full capacity (${this.groupSize}/${this.groupSize}).`,
        })
      );
      server.close(1008, "Room full");
      return new Response(null, { status: 101, webSocket: client });
    }

    const isHost = this.playersById.size === 0;
    if (isHost) {
      this.roomCode = code;
      this.isPublic = publicFlag;
      this.groupSize = publicFlag
        ? 6
        : requestedSize >= 3 && requestedSize <= 12
        ? requestedSize
        : 12;
    }

    const player: Player = {
      id: crypto.randomUUID(),
      sessionToken: crypto.randomUUID(),
      name,
      isHost,
      score: 0,
      connected: true,
    };

    this.playersById.set(player.id, player);
    this.sessions.set(server, player);
    this.socketIpMap.set(server, clientIp);

    server.send(
      JSON.stringify({
        type: "WELCOME",
        playerId: player.id,
        sessionToken: player.sessionToken,
      })
    );
    this.broadcastGameState();
    this.syncMatchmaker();
    this.attachSocketListeners(server, player);

    return new Response(null, { status: 101, webSocket: client });
  }

  private removePlayerCompletely(playerId: string) {
    this.playersById.delete(playerId);
    this.msgRateTracker.delete(playerId);
    this.readyPlayerIds.delete(playerId);
    this.legacyQueue = this.legacyQueue.filter((id) => id !== playerId);

    const hasHost = Array.from(this.playersById.values()).some((p) => p.isHost);
    if (!hasHost && this.playersById.size > 0) {
      const nextPlayer = this.playersById.values().next().value;
      if (nextPlayer) nextPlayer.isHost = true;
    }

    if (this.playersById.size < 3 && this.phase !== "LOBBY") {
      this.resetToLobby();
    } else if (this.phase === "ROUND_RESULT") {
      this.checkAllPlayersReady();
      this.broadcastGameState();
    } else {
      this.broadcastGameState();
    }
    this.syncMatchmaker();
  }

  private attachSocketListeners(server: WebSocket, player: Player) {
    server.addEventListener("message", (event) => {
      const now = Date.now();
      const tracker = this.msgRateTracker.get(player.id) || { windowStart: now, count: 0 };
      if (now - tracker.windowStart > 1000) {
        tracker.windowStart = now;
        tracker.count = 1;
      } else {
        tracker.count += 1;
        if (tracker.count > 20) return;
      }
      this.msgRateTracker.set(player.id, tracker);

      try {
        const msg = JSON.parse(String(event.data));
        this.handleClientMessage(player, msg, server);
      } catch {
        // Ignore malformed packets
      }
    });

    server.addEventListener("close", () => {
      this.sessions.delete(server);
      this.socketIpMap.delete(server);
      player.connected = false;
      this.broadcastGameState();

      if (this.phase === "ROUND_RESULT") {
        this.checkAllPlayersReady();
      }

      const timer = setTimeout(() => {
        this.disconnectTimers.delete(player.id);
        if (!player.connected) {
          this.removePlayerCompletely(player.id);
        }
      }, 15_000);

      this.disconnectTimers.set(player.id, timer);
    });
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
          count: this.playersById.size,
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

  private getPointUnit(): number {
    const lettersToUnlock = Math.max(1, this.secretWord.length - 1);
    return 100 / lettersToUnlock;
  }

  private roundScore(val: number): number {
    return Math.round(val * 10) / 10;
  }

  private startNewCipherSeries(resetScores: boolean, mode?: "single" | "legacy") {
    const allPlayers = Array.from(this.playersById.values());
    if (mode) {
      this.gameMode = mode;
    }

    if (resetScores) {
      allPlayers.forEach((p) => (p.score = 0));
      if (this.gameMode === "legacy") {
        const ids = allPlayers.map((p) => p.id);
        for (let i = ids.length - 1; i > 0; i--) {
          const j = Math.floor(Math.random() * (i + 1));
          [ids[i], ids[j]] = [ids[j], ids[i]];
        }
        this.legacyQueue = ids;
        this.legacyTotalRounds = ids.length;
      } else {
        this.legacyQueue = [];
        this.legacyTotalRounds = 0;
        this.interceptorRotationIndex = Math.floor(Math.random() * allPlayers.length);
      }
    }

    if (this.gameMode === "legacy") {
      let nextId: string | undefined;
      while (this.legacyQueue.length > 0 && !nextId) {
        const candidate = this.legacyQueue.shift()!;
        if (this.playersById.has(candidate)) {
          nextId = candidate;
        }
      }
      this.guesserId = nextId || allPlayers[0].id;
    } else {
      if (!resetScores) {
        this.interceptorRotationIndex = (this.interceptorRotationIndex + 1) % allPlayers.length;
      }
      this.guesserId = allPlayers[this.interceptorRotationIndex].id;
    }

    this.phase = "PICK_WORD";
    this.secretWord = "";
    this.revealedCount = 0;
    this.roundNumber = 0;
    this.forcedAdvance = false;
    this.interceptorEmpAvailable = true;
    this.readyPlayerIds.clear();
    this.drawings.clear();
    this.broadcastGameState();
    this.syncMatchmaker();
  }

  private checkAllPlayersReady() {
    if (this.phase !== "ROUND_RESULT") return;
    const activePlayers = Array.from(this.playersById.values()).filter((p) => p.connected);
    if (activePlayers.length === 0) return;

    const allReady = activePlayers.every((p) => this.readyPlayerIds.has(p.id));
    if (allReady) {
      this.readyPlayerIds.clear();
      this.startDrawingPhase();
    }
  }

  private handleClientMessage(player: Player, msg: any, ws: WebSocket) {
    if (msg.type === "START_GAME" && player.isHost && this.playersById.size >= 3) {
      this.usedWords.clear();
      const chosenMode = msg.gameMode === "single" ? "single" : "legacy";
      this.startNewCipherSeries(true, chosenMode);
    }

    if (
      msg.type === "NEXT_ROUND" &&
      player.isHost &&
      this.phase === "GAME_OVER" &&
      this.playersById.size >= 3
    ) {
      this.startNewCipherSeries(false);
    }

    if (
      msg.type === "NEW_GAME" &&
      player.isHost &&
      this.phase === "GAME_OVER" &&
      this.playersById.size >= 3
    ) {
      this.usedWords.clear();
      this.startNewCipherSeries(true, this.gameMode);
    }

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
      this.forcedAdvance = false;
      this.interceptorEmpAvailable = true;
      this.startDrawingPhase();
    }

    if (msg.type === "RANDOM_CIPHER" && player.id === this.guesserId && this.phase === "PICK_WORD") {
      ws.send(
        JSON.stringify({
          type: "CIPHER_SUGGESTION",
          word: getRandomCipherWord(),
        })
      );
    }

    if (msg.type === "ADD_STROKE" && this.phase === "DRAWING") {
      const entry = this.drawings.get(player.id);
      if (
        entry &&
        msg.stroke &&
        Array.isArray(msg.stroke.points) &&
        msg.stroke.points.length <= 600 &&
        entry.strokes.length < 150
      ) {
        const sanitizedStroke: Stroke = {
          tool: msg.stroke.tool === "fill" ? "fill" : "pen",
          color: String(msg.stroke.color || "#0f172a"),
          size: Number(msg.stroke.size) || 4,
          points: msg.stroke.points,
        };
        entry.strokes.push(sanitizedStroke);
        this.broadcastRaw({
          type: "STROKE_ADDED",
          artistId: player.id,
          stroke: sanitizedStroke,
        });
      }
    }

    if (msg.type === "UNDO_STROKE" && this.phase === "DRAWING") {
      const entry = this.drawings.get(player.id);
      if (entry && entry.strokes.length > 0) {
        entry.strokes.pop();
        this.broadcastRaw({
          type: "STROKE_UNDONE",
          artistId: player.id,
        });
      }
    }

    if (msg.type === "CLEAR_CANVAS" && this.phase === "DRAWING") {
      const entry = this.drawings.get(player.id);
      if (entry) {
        entry.strokes = [];
        this.broadcastRaw({ type: "CANVAS_CLEARED", artistId: player.id });
      }
    }

    if (
      msg.type === "USE_EMP" &&
      player.id === this.guesserId &&
      this.phase === "GUESSING" &&
      this.interceptorEmpAvailable &&
      this.playersById.size >= 7
    ) {
      const target = this.drawings.get(String(msg.artistId || ""));
      if (target && !target.blockedByGuesser) {
        target.blockedByGuesser = true;
        this.interceptorEmpAvailable = false;

        const unit = this.getPointUnit();
        const broadcasterCount = Math.max(1, this.playersById.size - 1);
        const activeDrawings = Math.max(1, this.drawings.size);
        const jamPts = 1.25 * (broadcasterCount / activeDrawings) * unit;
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

    if (msg.type === "SUBMIT_GUESS" && this.phase === "GUESSING") {
      const cleanGuess = String(msg.guess || "").trim().toUpperCase().replace(/[^A-Z]/g, "");
      if (!cleanGuess) return;

      const isGuesser = player.id === this.guesserId;
      const unit = this.getPointUnit();
      const broadcasterCount = Math.max(1, this.playersById.size - 1);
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
            const jamPts = 1.25 * (broadcasterCount / activeDrawings) * unit;
            player.score = this.roundScore(player.score + jamPts);
            stateChanged = true;
          } else if (!entry.decodedByScorer) {
            entry.decodedByScorer = true;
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

    // Player clicks READY during the ROUND_RESULT standings intermission
    if (msg.type === "READY_NEXT_ROUND" && this.phase === "ROUND_RESULT") {
      this.readyPlayerIds.add(player.id);
      this.broadcastGameState();
      this.checkAllPlayersReady();
    }

    // Player voluntarily leaves room via Home button
    if (msg.type === "LEAVE_ROOM") {
      const pendingTimer = this.disconnectTimers.get(player.id);
      if (pendingTimer) {
        clearTimeout(pendingTimer);
        this.disconnectTimers.delete(player.id);
      }
      this.sessions.delete(ws);
      this.socketIpMap.delete(ws);
      this.removePlayerCompletely(player.id);
      try {
        ws.close(1000, "Left room");
      } catch {}
    }

    if (msg.type === "KICK_PLAYER" && player.isHost && this.phase === "LOBBY") {
      const targetId = String(msg.targetId || "");
      if (targetId && targetId !== player.id && this.playersById.has(targetId)) {
        const pendingTimer = this.disconnectTimers.get(targetId);
        if (pendingTimer) {
          clearTimeout(pendingTimer);
          this.disconnectTimers.delete(targetId);
        }

        for (const [wsClient, p] of this.sessions.entries()) {
          if (p.id === targetId) {
            this.sessions.delete(wsClient);
            this.socketIpMap.delete(wsClient);
            try {
              wsClient.send(
                JSON.stringify({
                  type: "ERROR",
                  message: "You were removed from the frequency by the Lead.",
                })
              );
              wsClient.close(1008, "Kicked by host");
            } catch {}
          }
        }

        this.removePlayerCompletely(targetId);
      }
    }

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
        else {
          i++;
          j++;
        }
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
    this.readyPlayerIds.clear();
    this.drawings.clear();

    const scorers = Array.from(this.playersById.values()).filter((p) => p.id !== this.guesserId);
    const maxArtists = this.playersById.size >= 9 ? Math.min(3, scorers.length) : Math.min(2, scorers.length);
    const offset = ((this.roundNumber - 1) * maxArtists) % scorers.length;

    const chosenArtists: Player[] = [];
    for (let i = 0; i < maxArtists; i++) {
      chosenArtists.push(scorers[(offset + i) % scorers.length]);
    }

    const currentLetter = this.secretWord[this.revealedCount - 1];
    const prompts = getPromptsForLetter(
      currentLetter,
      chosenArtists.length,
      this.secretWord,
      this.usedWords
    );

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
    const totalPlayers = this.playersById.size;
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

    for (const d of this.drawings.values()) {
      if (d.decodedByScorer && !d.blockedByGuesser) {
        anySecured = true;
        const artist = this.playersById.get(d.artistId);
        if (artist) {
          artist.score = this.roundScore(artist.score + 2.0 * unit);
        }
      }
    }

    if (anySecured) {
      this.roundUnlockedLetter = true;
      this.forcedAdvance = false;
      this.revealedCount += 1;
    } else {
      // Award Interceptor a defense bonus when zero signals survive, and advance after 1 blocked wave
      const interceptor = this.guesserId ? this.playersById.get(this.guesserId) : undefined;
      if (interceptor) {
        interceptor.score = this.roundScore(interceptor.score + 0.75 * unit);
      }
      this.roundUnlockedLetter = true;
      this.forcedAdvance = true;
      this.revealedCount += 1;
    }

    if (this.revealedCount >= this.secretWord.length) {
      this.phase = "GAME_OVER";
      this.phaseEndsAt = 0;
      this.broadcastGameState();
      return;
    }

    this.phase = "ROUND_RESULT";
    this.readyPlayerIds.clear();
    // 60s safety fallback in case a player steps away; otherwise advances immediately when all press READY
    const fallbackMs = 60_000;
    this.phaseEndsAt = Date.now() + fallbackMs;
    this.broadcastGameState();

    this.phaseTimer = setTimeout(() => {
      this.readyPlayerIds.clear();
      this.startDrawingPhase();
    }, fallbackMs);
  }

  private resetToLobby() {
    this.clearTimer();
    this.phase = "LOBBY";
    this.legacyQueue = [];
    this.legacyTotalRounds = 0;
    this.guesserId = null;
    this.secretWord = "";
    this.revealedCount = 0;
    this.roundNumber = 0;
    this.phaseEndsAt = 0;
    this.forcedAdvance = false;
    this.interceptorEmpAvailable = true;
    this.readyPlayerIds.clear();
    this.usedWords.clear();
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
    const playersList = Array.from(this.playersById.values()).map((p) => ({
      id: p.id,
      name: p.name,
      isHost: p.isHost,
      score: p.score,
      connected: p.connected,
    }));
    const revealedPrefix = this.secretWord.slice(0, this.revealedCount);
    const serverTime = Date.now();
    const readyIdsArray = Array.from(this.readyPlayerIds);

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
        gameMode: this.gameMode,
        legacyRemaining: this.legacyQueue.length,
        legacyTotalRounds: this.legacyTotalRounds,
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
        readyPlayerIds: readyIdsArray,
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