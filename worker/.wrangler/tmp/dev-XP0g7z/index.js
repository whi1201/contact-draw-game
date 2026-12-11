var __defProp = Object.defineProperty;
var __name = (target, value) => __defProp(target, "name", { value, configurable: true });

// .wrangler/tmp/bundle-oAdsiU/strip-cf-connecting-ip-header.js
function stripCfConnectingIPHeader(input, init) {
  const request = new Request(input, init);
  request.headers.delete("CF-Connecting-IP");
  return request;
}
__name(stripCfConnectingIPHeader, "stripCfConnectingIPHeader");
globalThis.fetch = new Proxy(globalThis.fetch, {
  apply(target, thisArg, argArray) {
    return Reflect.apply(target, thisArg, [
      stripCfConnectingIPHeader.apply(null, argArray)
    ]);
  }
});

// src/words.ts
var WORD_BANK = {
  A: ["APPLE", "ANCHOR", "ASTRONAUT", "ALLIGATOR", "AIRPLANE", "ANT"],
  B: ["BANANA", "BICYCLE", "BRIDGE", "BUTTERFLY", "BALLOON", "BEAR"],
  C: ["CASTLE", "CACTUS", "CAMERA", "CROCODILE", "CLOUD", "CROWN"],
  D: ["DRAGON", "DOLPHIN", "DINOSAUR", "DIAMOND", "DRUM", "DUCK"],
  E: ["ELEPHANT", "EAGLE", "EARTH", "ENVELOPE", "EYE", "EGG"],
  F: ["FLAMINGO", "FIREWORKS", "FEATHER", "FROG", "FOUNTAIN", "FISH"],
  G: ["GIRAFFE", "GUITAR", "GHOST", "GLASSES", "GLOBE", "GRAPES"],
  H: ["HELICOPTER", "HAMBURGER", "HORSESHOE", "HAMMER", "HEART", "HAT"],
  I: ["IGLOO", "ISLAND", "ICECREAM", "INSECT", "IRON", "IVY"],
  J: ["JELLYFISH", "JUGGLER", "JACKET", "JEEP", "JAR", "JET"],
  K: ["KANGAROO", "KEY", "KITE", "KING", "KOALA", "KETTLE"],
  L: ["LIGHTHOUSE", "LION", "LADDER", "LEMON", "LEAF", "LAMP"],
  M: ["MOUNTAIN", "MONKEY", "MUSHROOM", "MOON", "MAGNET", "MERMAID"],
  N: ["NARWHAL", "NECKLACE", "NEST", "NINJA", "NOODLES", "NEEDLE"],
  O: ["OCTOPUS", "OWL", "ORANGE", "OSTRICH", "ONION", "OCEAN"],
  P: ["PENGUIN", "PIZZA", "PYRAMID", "PARACHUTE", "PANDA", "PENCIL"],
  Q: ["QUEEN", "QUILT", "QUESTION", "QUARTER", "QUAIL", "QUIVER"],
  R: ["ROCKET", "RAINBOW", "ROBOT", "RABBIT", "RING", "RIVER"],
  S: ["SUBMARINE", "SUNFLOWER", "SNOWMAN", "SHARK", "STAR", "SPIDER"],
  T: ["TURTLE", "TORNADO", "TELESCOPE", "TRAIN", "TREE", "TIGER"],
  U: ["UMBRELLA", "UNICORN", "UFO", "UNIFORM", "URCHIN", "UTENSIL"],
  V: ["VOLCANO", "VIOLIN", "VAMPIRE", "VASE", "VACUUM", "VULTURE"],
  W: ["WATERMELON", "WHALE", "WIZARD", "WINDMILL", "WOLF", "WATCH"],
  X: ["XYLOPHONE", "XRAY"],
  Y: ["YACHT", "YOYO", "YAK", "YOGURT", "YARN", "YETI"],
  Z: ["ZEBRA", "ZIPPER", "ZOMBIE", "ZOO", "ZIGZAG", "ZUCCHINI"]
};
var BLOCKED_WORDS = /* @__PURE__ */ new Set([
  "FUCK",
  "SHIT",
  "BITCH",
  "ASSHOLE",
  "DICK",
  "COCK",
  "PUSSY",
  "CUNT",
  "NIGGER",
  "FAGGOT",
  "SLUT",
  "WHORE",
  "RETARD",
  "PENIS",
  "VAGINA",
  "PORN"
]);
function isCleanWord(word) {
  const clean = word.trim().toUpperCase();
  if (!/^[A-Z]{3,12}$/.test(clean))
    return false;
  if (BLOCKED_WORDS.has(clean))
    return false;
  return true;
}
__name(isCleanWord, "isCleanWord");
function getPromptsForLetter(letter, count, excludeWord) {
  const upper = letter.toUpperCase();
  const pool = (WORD_BANK[upper] || ["APPLE", "STAR", "TREE"]).filter(
    (w) => w !== excludeWord.toUpperCase()
  );
  const shuffled = [...pool].sort(() => Math.random() - 0.5);
  return shuffled.slice(0, count);
}
__name(getPromptsForLetter, "getPromptsForLetter");

// src/index.ts
var src_default = {
  async fetch(request, env) {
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
  }
};
var GameRoom = class {
  state;
  sessions = /* @__PURE__ */ new Map();
  groupSize = 4;
  // Game State
  phase = "LOBBY";
  guesserId = null;
  secretWord = "";
  revealedCount = 0;
  roundNumber = 0;
  phaseEndsAt = 0;
  roundUnlockedLetter = false;
  // Active drawings for the current round
  drawings = /* @__PURE__ */ new Map();
  phaseTimer = null;
  constructor(state) {
    this.state = state;
  }
  async fetch(request) {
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
    const player = {
      id: crypto.randomUUID(),
      name,
      isHost,
      score: 0
    };
    this.sessions.set(server, player);
    server.send(JSON.stringify({ type: "WELCOME", playerId: player.id }));
    this.broadcastGameState();
    server.addEventListener("message", (event) => {
      try {
        const msg = JSON.parse(String(event.data));
        this.handleClientMessage(player, msg, server);
      } catch {
      }
    });
    server.addEventListener("close", () => {
      const leaving = this.sessions.get(server);
      this.sessions.delete(server);
      if (leaving?.isHost && this.sessions.size > 0) {
        const nextPlayer = this.sessions.values().next().value;
        if (nextPlayer)
          nextPlayer.isHost = true;
      }
      if (this.sessions.size < 3 && this.phase !== "LOBBY") {
        this.resetToLobby();
      } else {
        this.broadcastGameState();
      }
    });
    return new Response(null, { status: 101, webSocket: client });
  }
  clearTimer() {
    if (this.phaseTimer) {
      clearTimeout(this.phaseTimer);
      this.phaseTimer = null;
    }
  }
  handleClientMessage(player, msg, ws) {
    if (msg.type === "START_GAME" && player.isHost && this.sessions.size >= 3) {
      const allPlayers = Array.from(this.sessions.values());
      allPlayers.forEach((p) => p.score = 0);
      const randomGuesser = allPlayers[Math.floor(Math.random() * allPlayers.length)];
      this.guesserId = randomGuesser.id;
      this.phase = "PICK_WORD";
      this.secretWord = "";
      this.revealedCount = 0;
      this.roundNumber = 0;
      this.drawings.clear();
      this.broadcastGameState();
    }
    if (msg.type === "SUBMIT_SECRET_WORD" && player.id === this.guesserId && this.phase === "PICK_WORD") {
      const rawWord = String(msg.word || "").trim().toUpperCase();
      if (!isCleanWord(rawWord)) {
        ws.send(JSON.stringify({
          type: "ERROR",
          message: "Use 3\u201312 letters only (A\u2013Z) and keep it clean!"
        }));
        return;
      }
      this.secretWord = rawWord;
      this.revealedCount = 1;
      this.startDrawingPhase();
    }
    if (msg.type === "ADD_STROKE" && this.phase === "DRAWING") {
      const entry = this.drawings.get(player.id);
      if (entry && msg.stroke && Array.isArray(msg.stroke.points)) {
        entry.strokes.push(msg.stroke);
        this.broadcastRaw({
          type: "STROKE_ADDED",
          artistId: player.id,
          stroke: msg.stroke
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
    if (msg.type === "SUBMIT_GUESS" && this.phase === "GUESSING") {
      const cleanGuess = String(msg.guess || "").trim().toUpperCase().replace(/[^A-Z]/g, "");
      if (!cleanGuess)
        return;
      const isGuesser = player.id === this.guesserId;
      let stateChanged = false;
      let matchedAny = false;
      for (const entry of this.drawings.values()) {
        if (entry.artistId === player.id)
          continue;
        if (entry.blockedByGuesser)
          continue;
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
            if (artist)
              artist.score += 1;
            stateChanged = true;
          }
        }
      }
      this.broadcastRaw({
        type: "GUESS_FEED",
        playerName: player.name,
        isGuesser,
        text: matchedAny ? isGuesser ? "\u{1F6AB} BLOCKED A DRAWING!" : "\u2705 DECODED A DRAWING!" : cleanGuess,
        highlight: matchedAny
      });
      if (stateChanged) {
        this.broadcastGameState();
        const allBlocked = Array.from(this.drawings.values()).every((d) => d.blockedByGuesser);
        if (allBlocked) {
          this.finishGuessingPhase();
        }
      }
    }
    if (msg.type === "BACK_TO_LOBBY" && player.isHost) {
      this.resetToLobby();
    }
  }
  // Allows 1-letter typo tolerance for words 5+ letters long
  isCloseMatch(guess, target) {
    if (guess === target)
      return true;
    if (target.length < 5 || Math.abs(guess.length - target.length) > 1)
      return false;
    let diffs = 0;
    let i = 0;
    let j = 0;
    while (i < guess.length && j < target.length) {
      if (guess[i] !== target[j]) {
        diffs++;
        if (diffs > 1)
          return false;
        if (guess.length > target.length)
          i++;
        else if (target.length > guess.length)
          j++;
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
  startDrawingPhase() {
    this.clearTimer();
    this.phase = "DRAWING";
    this.roundNumber += 1;
    this.drawings.clear();
    const scorers = Array.from(this.sessions.values()).filter((p) => p.id !== this.guesserId);
    const maxArtists = Math.min(3, scorers.length);
    const offset = (this.roundNumber - 1) * maxArtists % scorers.length;
    const chosenArtists = [];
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
        blockedByGuesser: false
      });
    });
    const durationMs = 3e4;
    this.phaseEndsAt = Date.now() + durationMs;
    this.broadcastGameState();
    this.phaseTimer = setTimeout(() => {
      this.startGuessingPhase();
    }, durationMs);
  }
  startGuessingPhase() {
    this.clearTimer();
    this.phase = "GUESSING";
    const durationMs = 2e4;
    this.phaseEndsAt = Date.now() + durationMs;
    this.broadcastGameState();
    this.phaseTimer = setTimeout(() => {
      this.finishGuessingPhase();
    }, durationMs);
  }
  finishGuessingPhase() {
    this.clearTimer();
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
    const durationMs = 5e3;
    this.phaseEndsAt = Date.now() + durationMs;
    this.broadcastGameState();
    this.phaseTimer = setTimeout(() => {
      this.startDrawingPhase();
    }, durationMs);
  }
  resetToLobby() {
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
  broadcastRaw(data) {
    const str = JSON.stringify(data);
    for (const ws of this.sessions.keys()) {
      try {
        ws.send(str);
      } catch {
      }
    }
  }
  broadcastGameState() {
    const playersList = Array.from(this.sessions.values());
    const revealedPrefix = this.secretWord.slice(0, this.revealedCount);
    for (const [ws, recipient] of this.sessions.entries()) {
      const isGuesser = recipient.id === this.guesserId;
      const myDrawing = this.drawings.get(recipient.id);
      const sanitizedDrawings = Array.from(this.drawings.values()).map((d) => {
        const showPrompt = d.artistId === recipient.id || this.phase === "ROUND_RESULT" || this.phase === "GAME_OVER";
        return {
          artistId: d.artistId,
          artistName: d.artistName,
          strokes: d.strokes,
          decodedByScorer: d.decodedByScorer,
          blockedByGuesser: d.blockedByGuesser,
          prompt: showPrompt ? d.prompt : null
        };
      });
      const visibleSecretWord = isGuesser || this.phase === "GAME_OVER" ? this.secretWord : null;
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
        drawings: sanitizedDrawings
      };
      try {
        ws.send(JSON.stringify(payload));
      } catch {
      }
    }
  }
};
__name(GameRoom, "GameRoom");

// node_modules/wrangler/templates/middleware/middleware-ensure-req-body-drained.ts
var drainBody = /* @__PURE__ */ __name(async (request, env, _ctx, middlewareCtx) => {
  try {
    return await middlewareCtx.next(request, env);
  } finally {
    try {
      if (request.body !== null && !request.bodyUsed) {
        const reader = request.body.getReader();
        while (!(await reader.read()).done) {
        }
      }
    } catch (e) {
      console.error("Failed to drain the unused request body.", e);
    }
  }
}, "drainBody");
var middleware_ensure_req_body_drained_default = drainBody;

// node_modules/wrangler/templates/middleware/middleware-miniflare3-json-error.ts
function reduceError(e) {
  return {
    name: e?.name,
    message: e?.message ?? String(e),
    stack: e?.stack,
    cause: e?.cause === void 0 ? void 0 : reduceError(e.cause)
  };
}
__name(reduceError, "reduceError");
var jsonError = /* @__PURE__ */ __name(async (request, env, _ctx, middlewareCtx) => {
  try {
    return await middlewareCtx.next(request, env);
  } catch (e) {
    const error = reduceError(e);
    return Response.json(error, {
      status: 500,
      headers: { "MF-Experimental-Error-Stack": "true" }
    });
  }
}, "jsonError");
var middleware_miniflare3_json_error_default = jsonError;

// .wrangler/tmp/bundle-oAdsiU/middleware-insertion-facade.js
var __INTERNAL_WRANGLER_MIDDLEWARE__ = [
  middleware_ensure_req_body_drained_default,
  middleware_miniflare3_json_error_default
];
var middleware_insertion_facade_default = src_default;

// node_modules/wrangler/templates/middleware/common.ts
var __facade_middleware__ = [];
function __facade_register__(...args) {
  __facade_middleware__.push(...args.flat());
}
__name(__facade_register__, "__facade_register__");
function __facade_invokeChain__(request, env, ctx, dispatch, middlewareChain) {
  const [head, ...tail] = middlewareChain;
  const middlewareCtx = {
    dispatch,
    next(newRequest, newEnv) {
      return __facade_invokeChain__(newRequest, newEnv, ctx, dispatch, tail);
    }
  };
  return head(request, env, ctx, middlewareCtx);
}
__name(__facade_invokeChain__, "__facade_invokeChain__");
function __facade_invoke__(request, env, ctx, dispatch, finalMiddleware) {
  return __facade_invokeChain__(request, env, ctx, dispatch, [
    ...__facade_middleware__,
    finalMiddleware
  ]);
}
__name(__facade_invoke__, "__facade_invoke__");

// .wrangler/tmp/bundle-oAdsiU/middleware-loader.entry.ts
var __Facade_ScheduledController__ = class {
  constructor(scheduledTime, cron, noRetry) {
    this.scheduledTime = scheduledTime;
    this.cron = cron;
    this.#noRetry = noRetry;
  }
  #noRetry;
  noRetry() {
    if (!(this instanceof __Facade_ScheduledController__)) {
      throw new TypeError("Illegal invocation");
    }
    this.#noRetry();
  }
};
__name(__Facade_ScheduledController__, "__Facade_ScheduledController__");
function wrapExportedHandler(worker) {
  if (__INTERNAL_WRANGLER_MIDDLEWARE__ === void 0 || __INTERNAL_WRANGLER_MIDDLEWARE__.length === 0) {
    return worker;
  }
  for (const middleware of __INTERNAL_WRANGLER_MIDDLEWARE__) {
    __facade_register__(middleware);
  }
  const fetchDispatcher = /* @__PURE__ */ __name(function(request, env, ctx) {
    if (worker.fetch === void 0) {
      throw new Error("Handler does not export a fetch() function.");
    }
    return worker.fetch(request, env, ctx);
  }, "fetchDispatcher");
  return {
    ...worker,
    fetch(request, env, ctx) {
      const dispatcher = /* @__PURE__ */ __name(function(type, init) {
        if (type === "scheduled" && worker.scheduled !== void 0) {
          const controller = new __Facade_ScheduledController__(
            Date.now(),
            init.cron ?? "",
            () => {
            }
          );
          return worker.scheduled(controller, env, ctx);
        }
      }, "dispatcher");
      return __facade_invoke__(request, env, ctx, dispatcher, fetchDispatcher);
    }
  };
}
__name(wrapExportedHandler, "wrapExportedHandler");
function wrapWorkerEntrypoint(klass) {
  if (__INTERNAL_WRANGLER_MIDDLEWARE__ === void 0 || __INTERNAL_WRANGLER_MIDDLEWARE__.length === 0) {
    return klass;
  }
  for (const middleware of __INTERNAL_WRANGLER_MIDDLEWARE__) {
    __facade_register__(middleware);
  }
  return class extends klass {
    #fetchDispatcher = (request, env, ctx) => {
      this.env = env;
      this.ctx = ctx;
      if (super.fetch === void 0) {
        throw new Error("Entrypoint class does not define a fetch() function.");
      }
      return super.fetch(request);
    };
    #dispatcher = (type, init) => {
      if (type === "scheduled" && super.scheduled !== void 0) {
        const controller = new __Facade_ScheduledController__(
          Date.now(),
          init.cron ?? "",
          () => {
          }
        );
        return super.scheduled(controller);
      }
    };
    fetch(request) {
      return __facade_invoke__(
        request,
        this.env,
        this.ctx,
        this.#dispatcher,
        this.#fetchDispatcher
      );
    }
  };
}
__name(wrapWorkerEntrypoint, "wrapWorkerEntrypoint");
var WRAPPED_ENTRY;
if (typeof middleware_insertion_facade_default === "object") {
  WRAPPED_ENTRY = wrapExportedHandler(middleware_insertion_facade_default);
} else if (typeof middleware_insertion_facade_default === "function") {
  WRAPPED_ENTRY = wrapWorkerEntrypoint(middleware_insertion_facade_default);
}
var middleware_loader_entry_default = WRAPPED_ENTRY;
export {
  GameRoom,
  __INTERNAL_WRANGLER_MIDDLEWARE__,
  middleware_loader_entry_default as default
};
//# sourceMappingURL=index.js.map
