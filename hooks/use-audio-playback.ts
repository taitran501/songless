"use client"

import {
  useLegacyPlayback,
  type UseAudioPlaybackOptions,
} from "@/features/audio/use-legacy-playback"
import { useClipPlayback } from "@/features/audio/use-clip-playback"
export * from "@/features/audio/audio-resolver"

export function useAudioPlayback(options: UseAudioPlaybackOptions) {
  const { currentTrack, nextTrack, currentStage, stageDurations } = options
  const isClip = currentTrack?.source === "clip"
  const clips = useClipPlayback(
    isClip ? currentTrack.preview_url : null,
    nextTrack?.source === "clip" ? nextTrack.preview_url : null,
    stageDurations[currentStage]
  )
  const legacy = useLegacyPlayback({ ...options, currentTrack: isClip ? undefined : currentTrack })
  return isClip ? clips : legacy
}
