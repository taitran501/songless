// Keep punctuation and word boundaries. Reveal a longer prefix with each attempt
// while always leaving at least one letter or number to guess.
export function maskTitle(title: string, stage: number, stages: number) {
  const text = title.normalize("NFC")
  const letters = /[\p{L}\p{N}]/gu
  const length = text.match(letters)?.length ?? 0
  let remaining = Math.min(length - 1, Math.floor((length * stage) / stages))
  return text.replace(letters, (letter) => (remaining-- > 0 ? letter : "•"))
}
