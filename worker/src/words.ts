export const WORD_BANK: Record<string, string[]> = {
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
  Z: ["ZEBRA", "ZIPPER", "ZOMBIE", "ZOO", "ZIGZAG", "ZUCCHINI"],
};

// Basic profanity blocklist for the Guesser's custom secret word
const BLOCKED_WORDS = new Set([
  "FUCK", "SHIT", "BITCH", "ASSHOLE", "DICK", "COCK", "PUSSY", "CUNT",
  "NIGGER", "FAGGOT", "SLUT", "WHORE", "RETARD", "PENIS", "VAGINA", "PORN"
]);

export function isCleanWord(word: string): boolean {
  const clean = word.trim().toUpperCase();
  if (!/^[A-Z]{3,12}$/.test(clean)) return false;
  if (BLOCKED_WORDS.has(clean)) return false;
  return true;
}

export function getPromptsForLetter(letter: string, count: number, excludeWord: string): string[] {
  const upper = letter.toUpperCase();
  const pool = (WORD_BANK[upper] || ["APPLE", "STAR", "TREE"]).filter(
    (w) => w !== excludeWord.toUpperCase()
  );
  // Shuffle and pick up to `count` unique prompts
  const shuffled = [...pool].sort(() => Math.random() - 0.5);
  return shuffled.slice(0, count);
}