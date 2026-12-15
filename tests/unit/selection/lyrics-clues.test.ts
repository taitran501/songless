import assert from "node:assert/strict"
import { describe, it } from "node:test"
import {
  analyzeLyricsSnippetQuality,
  buildLyricsClue,
  readableLyricsClue,
  getEligibleLyricsSnippetIndices,
  maskTitleAndArtistWords,
} from "@/lib/lyrics-clues"
import type { GameTrack } from "@/lib/tracks"

const sampleTrack: GameTrack = {
  source: "youtube",
  uri: "youtube:test",
  videoId: "test",
  name: "Bright City",
  artists: "Night Singer",
  duration_ms: 0,
  albumImage: null,
  preview_url: null,
  lyricsSnippets: [
    "Bright lights guide the Night Singer through the city streets and endless highways",
  ],
}

describe("lyrics clues", () => {
  it("keeps quality-gated snippets for valid tracks", () => {
    const eligibleIndices = getEligibleLyricsSnippetIndices(sampleTrack)
    assert.ok(eligibleIndices.length > 0)
    for (const index of eligibleIndices) {
      const quality = analyzeLyricsSnippetQuality(sampleTrack, sampleTrack.lyricsSnippets![index])
      assert.ok(quality.visibleWordCount >= 5)
    }
  })

  it("masks title and artist words", () => {
    assert.equal(
      maskTitleAndArtistWords("Bright city Night Singer wanders alone", sampleTrack),
      "______ ____ _____ ______ wanders alone"
    )
  })

  it("opens with a continuous phrase and preserves every revealed word across six tries", () => {
    const track = {
      ...sampleTrack,
      lyricsSnippets: ["and the and melody highway midnight over the city"],
    }
    let previous: string[] = []
    for (let stage = 0; stage < 6; stage++) {
      const clue = buildLyricsClue(track, stage).split(" ")
      const visible = (tokens: string[]) => tokens.filter((token) => /\p{L}/u.test(token))
      if (stage <= 3) assert.ok(visible(clue).length > visible(previous).length)
      if (!stage) {
        const phrase = readableLyricsClue(clue.join(" "))
        assert.ok(track.lyricsSnippets[0].includes(phrase))
        assert.ok(phrase.split(" ").length >= 4)
      }
      previous.forEach((word, i) => {
        if (/\p{L}/u.test(word)) assert.equal(clue[i], word)
      })
      assert.ok(!clue.includes("city"))
      previous = clue
    }
  })

  it("conceals accented, hyphenated and apostrophe titles at every stage", () => {
    for (const [name, token] of [
      ["Nang Tho", "Nàng-thơ"],
      ["It's", "It’s"],
      ["I", "I"],
    ]) {
      const track = {
        ...sampleTrack,
        name,
        lyricsSnippets: ["Walking past a quiet little house beneath the silver sky " + token],
      }
      for (let stage = 0; stage < 6; stage++)
        assert.ok(!readableLyricsClue(buildLyricsClue(track, stage)).split(" ").includes(token))
    }
  })

  it("opens a complete line instead of attaching a word from the previous line", () => {
    const track = {
      ...sampleTrack,
      lyricsSnippets: [
        "Many distant memories carry me to a quieter place\nWe walk home along the shore",
      ],
    }
    assert.equal(readableLyricsClue(buildLyricsClue(track, 0)), "We walk home along the shore")
    assert.equal(readableLyricsClue(buildLyricsClue(track, 5)), track.lyricsSnippets[0])
  })

  it("reveals more text as stages advance", () => {
    const clueStage0 = buildLyricsClue(sampleTrack, 0, 0)
    const clueStage5 = buildLyricsClue(sampleTrack, 5, 0)

    // Stage 0 has hidden dashes
    assert.ok(clueStage0.includes("-"), "Stage 0 should contain hidden dashes")
    // Stage 5 has the full unmasked lyrics except title/artist
    assert.ok(clueStage5.includes("streets"), "Final stage should reveal words")
    assert.ok(clueStage5.includes("highways"), "Final stage should reveal words")
  })
})
