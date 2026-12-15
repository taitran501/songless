"use client"
import { useEffect, useState } from "react"
import { hasVolatileData } from "@/infrastructure/storage/browser"

export function StorageWarning() {
  const [visible, setVisible] = useState(false)
  useEffect(() => {
    const refresh = () => setVisible(hasVolatileData())
    refresh()
    window.addEventListener("songless-storage-unavailable", refresh)
    return () => window.removeEventListener("songless-storage-unavailable", refresh)
  }, [])
  return visible ? (
    <div role="alert" className="bg-amber-100 p-2 text-center text-sm text-amber-950">
      Browser storage unavailable. You can keep playing, but refreshing may lose progress.
    </div>
  ) : null
}
