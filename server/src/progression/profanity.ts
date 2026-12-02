/**
 * A small username filter: slurs, profanity, and names that pretend to be staff. Letters are folded
 * first (case, common digit and symbol swaps), so "Sh1t" and "$hit" are caught too. Short roots that
 * appear inside ordinary words ("grape", "Dickens") only match as whole words.
 */
const ANYWHERE = [
  'fuck', 'cunt', 'nigg', 'faggot', 'whore', 'slut', 'bitch', 'shit', 'retard', 'hitler', 'porn', 'pussy', 'wank',
  'motherf', 'kkk',
];
const WHOLE_WORDS = [
  'rape', 'rapist', 'dick', 'cock', 'twat', 'spic', 'kike', 'chink', 'fag', 'nazi', 'cum', 'tits', 'ass', 'sex',
  'admin', 'moderator', 'official',
];

const SWAPS: Record<string, string> = { '0': 'o', '1': 'i', '3': 'e', '4': 'a', '5': 's', '7': 't', '@': 'a', '$': 's', '!': 'i' };

/** Lower case with digit and symbol swaps undone; anything else that is not a letter splits words. */
function fold(name: string) {
  return [...name.toLowerCase()].map((char) => SWAPS[char] ?? char).join('');
}

export function isNameAllowed(name: string) {
  const folded = fold(name);
  const joined = folded.replace(/[^a-z]/g, '');
  if (ANYWHERE.some((root) => joined.includes(root))) return false;
  const words = folded.split(/[^a-z]+/).filter(Boolean);
  return !words.some((word) => WHOLE_WORDS.includes(word));
}
