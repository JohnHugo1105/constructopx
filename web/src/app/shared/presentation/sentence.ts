/** What a person typed, closed like a sentence: "Written off" gives "Written off.", while "It broke." and "Why?" stay as they are. */
export function asSentence(words: string): string {
  const said = words.trim();
  return said === '' || /[.!?…]$/.test(said) ? said : `${said}.`;
}
