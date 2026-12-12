// Expanded dictionary of concrete, easily sketchable nouns across all 26 letters
const DRAWABLE_WORDS: Record<string, string[]> = {
  A: ["ANCHOR", "APPLE", "AIRPLANE", "ALLIGATOR", "ANTENNA", "ASTRONAUT", "AXE", "ACORN", "AMBULANCE", "ARCHERY", "AVOCADO", "ANGEL", "AQUARIUM", "ARMOR", "ARROW", "ARTIST", "ASTEROID", "ATOM", "ANT", "ALBATROSS", "ACCORDION", "ANVIL", "APRON", "ALMOND", "ALARM", "ALPS", "AMETHYST", "ANTEATER", "ANTELOPE", "APPLEPIE", "ARCADE", "ARMADILLO", "ARTICHOKE", "ASPARAGUS", "ATLAS", "ATTIC", "AVALANCHE", "AWNING"],
  B: ["BALLOON", "BANANA", "BICYCLE", "BRIDGE", "BUTTERFLY", "BUCKET", "BOMB", "CASTLE", "BAT", "BATTERY", "BEACH", "BEAR", "BEAVER", "BED", "BEE", "BELL", "BELT", "BENCH", "BISON", "BLIMP", "BOAT", "BONE", "BOOK", "BOOMERANG", "BOOT", "BOTTLE", "BOWL", "BOX", "BRAIN", "BREAD", "BROOM", "BRUSH", "BUBBLE", "BULB", "BULL", "BURGER", "BUS", "BUSH", "BUTTON"],
  C: ["CACTUS", "CAMERA", "CANDLE", "CASTLE", "CAT", "CATERPILLAR", "CHAIN", "CHAIR", "CHEESE", "CHERRY", "CHESS", "CHICKEN", "CLOCK", "CLOUD", "CLOWN", "COBRA", "COFFEE", "COIN", "COMPASS", "COMPUTER", "COOKIE", "CORN", "COW", "COWBOY", "CRAB", "CRANE", "CRAYON", "CROCODILE", "CROWN", "CUPCAKE", "CYCLOPS"],
  D: ["DIAMOND", "DINOSAUR", "DOG", "DOLPHIN", "DONUT", "DOOR", "DRAGON", "DRAGONFLY", "DRUM", "DUCK", "DUMBBELL", "DYNAMITE", "DART", "DEER", "DESK", "DICE", "DIVER", "DOCTOR", "DOMINO", "DOVE", "DRILL", "DROPLET", "DUNGEON", "DUSTPAN"],
  E: ["EAGLE", "EARTH", "EGG", "EGGPLANT", "ELEPHANT", "ELEVATOR", "ELF", "ENGINE", "ENVELOPE", "ERASER", "ESCALATOR", "EYEBALL", "EAR", "EEL", "EASEL", "ECLIPSE", "ELBOW", "EMERALD", "EMU", "ESKIMO", "EXCALIBUR", "EXPLOSION", "EXTINGUISHER"],
  F: ["FAN", "FEATHER", "FENCE", "FIRE", "FIREWORKS", "FISH", "FLAG", "FLAMINGO", "FLASHLIGHT", "FLOWER", "FLUTE", "FLY", "FOOTBALL", "FORK", "FOUNTAIN", "FOX", "FROG", "FRYINGPAN", "FUNGUS", "FURNACE", "FERRISWHEEL", "FINGERPRINT", "FIRETRUCK", "FISHINGROD", "FLAMETHROWER"],
  G: ["GHOST", "GIRAFFE", "GLASSES", "GLOBE", "GLOVE", "GOAT", "GOLF", "GORILLA", "GRAPES", "GRASSHOPPER", "GUITAR", "GUMBALL", "GARAGE", "GARLIC", "GATE", "GAZELLE", "GENIE", "GEYSER", "GIFT", "GINGERBREAD", "GLACIER", "GNOME", "GOLDFISH", "GONDOLA", "GOOSE", "GRAVESTONE", "GRENADE", "GRILL", "GUILLOTINE"],
  H: ["HAMMER", "HAMBURGER", "HAMMOCK", "HAND", "HARP", "HAT", "HEADPHONES", "HEART", "HELICOPTER", "HELMET", "HIPPO", "HIVE", "HOOK", "HORSE", "HORSESHOE", "HOSPITAL", "HOTDOG", "HOURGLASS", "HOUSE", "HYDRANT", "HAMSTER", "HANGER", "HARPOON", "HATCHET", "HAWK", "HEDGEHOG", "HIGHWAY", "HORN", "HOTAIRBALLOON", "HUMMINGBIRD"],
  I: ["ICEBERG", "ICECREAM", "IGLOO", "IGUANA", "INK", "INSECT", "IRON", "ISLAND", "IVY", "ICICLE", "IMP", "INCUBATOR", "INFINITY", "INJECTION", "INSTRUMENT", "INTERSECTION", "INVISIBLEMAN", "IRIS", "IRONMAN"],
  J: ["JACKET", "JAGUAR", "JAIL", "JAR", "JELLYFISH", "JET", "JEWEL", "JIGSAW", "JOKER", "JOYSTICK", "JUG", "JUGGLER", "JUICE", "JUNGLE", "JACKHAMMER", "JACKOLANTERN", "JAVELIN", "JEEP", "JETPACK", "JOUSTING", "JUKEBOX", "JUMPROPE"],
  K: ["KANGAROO", "KAYAK", "KETTLE", "KEY", "KEYBOARD", "KING", "KITE", "KITTEN", "KIWI", "KNIGHT", "KOALA", "KRAKEN", "KARATE", "KATANA", "KENNEL", "KETCHUP", "KEYHOLE", "KILN", "KIMONO", "KINGFISHER", "KITCHEN", "KNEE", "KNIFE", "KNOT"],
  L: ["LADDER", "LADYBUG", "LAMP", "LANTERN", "LAPTOP", "LASER", "LASSO", "LAVA", "LEAF", "LEMON", "LEOPARD", "LETTER", "LIGHTHOUSE", "LIGHTNING", "LION", "LIPS", "LIZARD", "LLAMA", "LOBSTER", "LOCK", "LOLLIPOP", "LUGGAGE", "LUMBERJACK", "LUNGS"],
  M: ["MAGNET", "MAILBOX", "MAMMOTH", "MAP", "MARS", "MASK", "MAZE", "MEDAL", "MEDUSA", "MEGAPHONE", "MERMAID", "METEOR", "MICROPHONE", "MICROSCOPE", "MILK", "MILL", "MIRROR", "MISSILE", "MOLE", "MONKEY", "MONSTER", "MOON", "MOOSE", "MOSQUITO", "MOUNTAIN", "MOUSE", "MOUSTACHE", "MUMMY", "MUSHROOM"],
  N: ["NAIL", "NARWHAL", "NECKLACE", "NEEDLE", "NEST", "NET", "NEWSPAPER", "NINJA", "NOODLES", "NOSE", "NOTEBOOK", "NUCLEAR", "NURSE", "NUTCRACKER", "NACHOS", "NAPKIN", "NAUTILUS", "NEBULA", "NEON", "NEPTUNE", "NIGHTMARE", "NOSTRIL", "NUGGET"],
  O: ["OCTOPUS", "OGRE", "OIL", "OLIVE", "ONION", "ORANGE", "ORBIT", "ORCHID", "ORGAN", "ORIGAMI", "ORION", "ORNAMENT", "OSTRICH", "OTTER", "OVEN", "OWL", "OX", "OYSTER", "OASIS", "OBELISK", "OCARINA", "OCEAN", "OCTAGON", "ODOMETER", "OMELETTE", "OPOSSUM", "ORANGUTAN", "ORCHESTRA", "OUTLET"],
  P: ["PAINTBRUSH", "PALM", "PANDA", "PANCAKE", "PARACHUTE", "PARROT", "PEACOCK", "PEANUT", "PEAR", "PELICAN", "PENCIL", "PENGUIN", "PEPPER", "PERFUME", "PERISCOPE", "PHARAOH", "PHONE", "PIANO", "PICKAXE", "PIE", "PIG", "PIGEON", "PILLOW", "PINEAPPLE", "PIRATE", "PIZZA", "PLANET", "PLATYPUS", "PLUNGER", "POCKET", "POISON", "POLARBEAR", "POPCORN", "PORTAL", "POTATO", "POTION", "PRETZEL", "PRISM", "PUMPKIN", "PYRAMID"],
  Q: ["QUEEN", "QUESTION", "QUICKSAND", "QUILL", "QUILT", "QUIVER", "QUOKKA", "QUAIL", "QUARRY", "QUARTZ", "QUASAR", "QUEUE", "QUICHE", "QUINCE", "QUINTET"],
  R: ["RABBIT", "RACCOON", "RADAR", "RADIO", "RAFT", "RAINBOW", "RAKE", "RAT", "RATTLE", "RAVEN", "RAZOR", "RECORD", "REINDEER", "REMOTE", "RHINO", "RIBBON", "RING", "RIVER", "ROBOT", "ROCKET", "ROLLERCOASTER", "ROOSTER", "ROPE", "ROSE", "ROUTER", "RUBY", "RULER"],
  S: ["SADDLE", "SAFE", "SAILBOAT", "SALAD", "SALAMANDER", "SANDCASTLE", "SANDWICH", "SANTA", "SATELLITE", "SATURN", "SAW", "SCARECROW", "SCARF", "SCHOOLBUS", "SCISSORS", "SCORPION", "SCREWDRIVER", "SEAHORSE", "SEAL", "SEASHELL", "SHARK", "SHEEP", "SHIELD", "SHIP", "SHOE", "SHOVEL", "SHRIMP", "SKATEBOARD", "SKELETON", "SKI", "SKULL", "SKUNK", "SLINGSHOT", "SLOTH", "SNAIL", "SNAKE", "SNOWMAN", "SOCK", "SOFA", "SPACESHIP", "SPADE", "SPAGHETTI", "SPIDER", "SPONGE", "SPOON", "SQUID", "SQUIRREL", "STAIRCASE", "STAR", "STARFISH", "STATUE", "STEAK", "STETHOSCOPE", "STOPWATCH", "STRAWBERRY", "SUBMARINE", "SUN", "SUNFLOWER", "SUNGLASSES", "SURFBOARD", "SWAN", "SWORD", "SYRINGE"],
  T: ["TABLE", "TACO", "TANK", "TAPE", "TARGET", "TEAPOT", "TEDDYBEAR", "TELESCOPE", "TELEVISION", "TENT", "THERMOMETER", "THIEF", "THRONE", "THUMB", "THUNDER", "TIGER", "TOASTER", "TOILET", "TOMATO", "TONGUE", "TOOTH", "TOOTHBRUSH", "TORCH", "TORNADO", "TORTOISE", "TOWER", "TRACTOR", "TRAFFICLIGHT", "TRAIN", "TRAMPOLINE", "TREASURE", "TREE", "TRIANGLE", "TRICERATOPS", "TRIDENT", "TROPHY", "TRUCK", "TRUMPET", "TSUNAMI", "TUBA", "TULIP", "TURKEY", "TURTLE", "TUXEDO", "TYPEWRITER", "TYRANNOSAURUS"],
  U: ["UFO", "UMBRELLA", "UNICORN", "UNIFORM", "UNICYCLE", "URANUS", "URN", "UTENSILS", "URCHIN", "UKULELE", "UNDERWATER", "UPSTAIRS", "UPPERCUT", "USBCABLE"],
  V: ["VACUUM", "VALENTINE", "VAMPIRE", "VAN", "VASE", "VAULT", "VELOCIRAPTOR", "VENUS", "VEST", "VIKING", "VILLAGE", "VINE", "VIOLIN", "VIPER", "VISOR", "VOLCANO", "VOLLEYBALL", "VULTURE"],
  W: ["WAFFLE", "WAGON", "WALL", "WALLET", "WALRUS", "WAND", "WAREHOUSE", "WASHINGMACHINE", "WASP", "WATCH", "WATERFALL", "WATERINGCAN", "WATERMELON", "WAVE", "WEB", "WELL", "WEREWOLF", "WHALE", "WHEEL", "WHEELBARROW", "WHIP", "WHISTLE", "WINDMILL", "WINDOW", "WING", "WITCH", "WIZARD", "WOLF", "WORM", "WRENCH", "WRISTWATCH"],
  X: [
    "XRAY",
    "XYLOPHONE",
    "XBOX",
    "XWING",
    "XMAS",
    "XERUS",
    "XIPHIAS",
    "XENON",
    "XYLEM",
    "XANTHUS",
    "XENOPUS",
    "XEROX",
    "XRAYFISH",
    "XRAYVISION",
    "XMASWREATH",
    "XMASTREE",
    "XENOMORPH",
    "XIPHOSURA"
  ],
  Y: ["YACHT", "YAK", "YARN", "YAWN", "YELLOW", "YETI", "YOGA", "YOGURT", "YOKE", "YOLK", "YOYO", "YURT", "YELLOWSUBMARINE"],
  Z: ["ZEBRA", "ZEPPELIN", "ZERO", "ZIGZAG", "ZIPPER", "ZODIAC", "ZOMBIE", "ZOO", "ZUCCHINI", "ZEUS", "ZIPLINE", "ZITHER"]
};

// Procedural visual compound generator so rare letters (like X, Q, Z) never get stale
const VISUAL_MODIFIERS: Record<string, string[]> = {
  X: ["XRAY", "XENON", "XMAS"],
  Q: ["QUEEN", "QUARTZ", "QUANTUM"],
  Z: ["ZOMBIE", "ZEBRA", "ZIGZAG"],
  Y: ["YELLOW", "YETI", "YACHT"],
  K: ["KING", "KNIGHT", "KARATE"],
};

const VISUAL_SUBJECTS = [
  "CAT", "DOG", "ROBOT", "GHOST", "SHARK", "DRAGON", "ROCKET", "CASTLE", "SKULL", "SWORD", "TREE", "FISH", "CAR", "CROWN"
];

export function isCleanWord(word: string): boolean {
  return /^[A-Z]{3,12}$/.test(word);
}

/**
 * Local AI Word Agent:
 * 1. Scores candidate words to avoid repeating recently played words in the room.
 * 2. Prevents substring leaks against the secret cipher.
 * 3. Synthesizes fresh drawable compound concepts when rare letters (like X) run low.
 */
export function getPromptsForLetter(
  letter: string,
  count: number,
  forbiddenCipher: string = "",
  usedHistory: Set<string> = new Set()
): string[] {
  const upper = letter.toUpperCase();
  const basePool = DRAWABLE_WORDS[upper] || DRAWABLE_WORDS["A"];

  // Filter out words that match or contain the secret cipher
  const safePool = basePool.filter(
    (w) => w !== forbiddenCipher && !forbiddenCipher.includes(w) && !w.includes(forbiddenCipher)
  );

  // Separate fresh words from already-used words in this room
  let freshCandidates = safePool.filter((w) => !usedHistory.has(w));

  // If fresh words are running low (especially on X, Q, Z), generate fresh visual compounds!
  if (freshCandidates.length < count && VISUAL_MODIFIERS[upper]) {
    const generated: string[] = [];
    for (const mod of VISUAL_MODIFIERS[upper]) {
      for (const subj of VISUAL_SUBJECTS) {
        const combo = `${mod}${subj}`;
        if (combo.length <= 12 && !usedHistory.has(combo) && combo !== forbiddenCipher) {
          generated.push(combo);
        }
      }
    }
    freshCandidates = [...freshCandidates, ...generated];
  }

  // Fallback to full safe pool if everything was exhausted
  const selectionPool = freshCandidates.length >= count ? freshCandidates : safePool;

  // Fisher-Yates shuffle
  const shuffled = [...selectionPool];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }

  const chosen = shuffled.slice(0, count);
  chosen.forEach((word) => usedHistory.add(word));
  return chosen;
}

export function getRandomCipherWord(): string {
  const candidates: string[] = [];
  for (const list of Object.values(DRAWABLE_WORDS)) {
    for (const word of list) {
      if (word.length >= 6 && word.length <= 9 && isCleanWord(word)) {
        candidates.push(word);
      }
    }
  }
  return candidates[Math.floor(Math.random() * candidates.length)] || "SATELLITE";
}