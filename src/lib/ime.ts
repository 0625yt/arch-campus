/**
 * True while an IME (Korean, Japanese, ...) is composing text, so Enter should only
 * confirm the syllable. Safari fires the confirming Enter with `isComposing === false`
 * but `keyCode === 229`, so checking `isComposing` alone sends half-typed Korean.
 */
export function isImeComposing(event: { isComposing: boolean; keyCode: number }): boolean {
  return event.isComposing || event.keyCode === 229;
}
