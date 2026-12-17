// One Cued Speech cue is one syllable. The spelling is chosen so the in-page voice
// says that consonant and vowel. A few spellings keep an extra consonant
// because this voice will not say that vowel on its own.
import type { Cue } from "./cuedSpeech";

const ONSET: Record<string, string> = {
  B: "b",
  CH: "ch",
  D: "d",
  F: "f",
  G: "g",
  HH: "h",
  JH: "j",
  K: "k",
  L: "l",
  M: "m",
  N: "n",
  NG: "ng",
  P: "p",
  R: "r",
  S: "s",
  SH: "sh",
  T: "t",
  TH: "th",
  V: "v",
  W: "w",
  WH: "wh",
  Y: "y",
  Z: "z",
  ZH: "zh",
};

const SUFFIX: Record<string, string> = {
  AA: "ah",
  AE: "aff",
  AH: "uh",
  AO: "aw",
  AW: "out",
  AY: "ie",
  EH: "ed",
  ER: "er",
  EY: "ay",
  IH: "ih",
  IY: "ee",
  OW: "oh",
  OY: "oy",
  UH: "ook",
  UW: "oo",
};

const VOWEL_ONLY: Record<string, string> = {
  AA: "ah",
  AE: "aff",
  AH: "uh",
  AO: "aw",
  AW: "out",
  AY: "eye",
  EH: "ed",
  ER: "er",
  EY: "eigh",
  IH: "it",
  IY: "ee",
  OW: "oh",
  OY: "oy",
  UH: "book",
  UW: "oo",
};

const LONE: Record<string, string> = {
  B: "buh",
  CH: "chuh",
  D: "duh",
  DH: "the",
  F: "fuh",
  G: "guh",
  HH: "huh",
  JH: "juh",
  K: "kuh",
  L: "luh",
  M: "muh",
  N: "nuh",
  NG: "ung",
  P: "puh",
  R: "er",
  S: "suh",
  SH: "shuh",
  T: "tuh",
  TH: "thuh",
  V: "vuh",
  W: "wuh",
  WH: "whuh",
  Y: "yuh",
  Z: "zuh",
  ZH: "zhuh",
};

// Spellings this voice pronounces wrongly if they are built from the tables above.
const OVERRIDE: Record<string, string> = {
  "G|IY": "ghee",
  "G|IH": "ghih",
  "G|EH": "ghed",
  "G|AY": "guy",
  "G|AA": "ghah",
  "G|AW": "ghow",
  "G|ER": "gher",
  "TH|IY": "theeh",
  "TH|ER": "thur",
  "DH|IY": "thee",
  "DH|EY": "they",
  "DH|AW": "thou",
  "DH|OW": "tho",
  "DH|AY": "thy",
  "DH|ER": "ther",
  "DH|AH": "the",
  "DH|IH": "this",
  "DH|EH": "then",
  "DH|AE": "that",
  "R|AY": "rye",
  "Z|AY": "zye",
  "Y|EH": "yedd",
  "Y|UH": "your",
  "R|ER": "er",
  "D|ER": "dirt",
  "NG|AY": "nguy",
  "NG|EH": "nghed",
  "NG|ER": "ngher",
  "NG|IH": "nghih",
  "NG|IY": "nghee",
  "CH|ER": "chur",
  "W|AE": "whaff",
  "P|UH": "put",
  "K|UH": "cook",
  "M|EH": "meh",
  "WH|OW": "woh",
  "CH|AW": "chow",
  "P|AW": "pow",
  "K|AW": "cow",
  "W|AW": "wow",
  "N|AW": "now",
  "HH|AW": "how",
};

const DH_FALLBACK: Record<string, string> = {
  AA: "the ah",
  AO: "the aw",
  UH: "the book",
  UW: "the oo",
  OY: "the oy",
};

function spellCue(consonant: string | null, vowel: string | null): string {
  if (!consonant && !vowel) return "";
  if (consonant === "R" && !vowel) return "er";
  if (!vowel) return LONE[consonant ?? ""] ?? "";
  if (!consonant) return VOWEL_ONLY[vowel] ?? "";
  const special = OVERRIDE[`${consonant}|${vowel}`];
  if (special) return special;
  if (consonant === "DH") return DH_FALLBACK[vowel] ?? `the ${VOWEL_ONLY[vowel] ?? ""}`.trim();
  const onset = ONSET[consonant];
  const suffix = SUFFIX[vowel];
  if (!onset || !suffix) return "";
  return `${onset}${suffix}`;
}

export interface SpokenSyllable {
  /** Spelling for the in-page voice. */
  piper: string;
  /** Same spelling, for a browser voice. */
  plain: string;
}

export function spokenSyllable(cue: Cue): SpokenSyllable {
  const text = spellCue(cue.consonant, cue.vowel);
  return { piper: text, plain: text };
}
