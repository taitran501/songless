"use client"

import { useGameController } from "@/features/game/application/use-game-controller"
import { GameBoard } from "@/features/game/components/game-board"

export default function GamePage() {
  const controller = useGameController()
  return <GameBoard {...controller} />
}
