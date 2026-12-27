/**
 * Korean particle that fits the word before it: 회의 + 을/를 → "를", 시험 + 을/를 → "을".
 * Words that do not end in Hangul (English, digits, brackets) take the vowel form.
 */
export function particle(word: string, afterConsonant: string, afterVowel: string): string {
  const last = word.trimEnd();
  const code = last.charCodeAt(last.length - 1) - 0xac00;
  return code >= 0 && code <= 11171 && code % 28 > 0 ? afterConsonant : afterVowel;
}
