// Keep a tab-local overlay only for writes that failed (private browsing or full quota).
const overlay = new Map<string, string | null>()
let warned = false
function warn() {
  if (warned) return
  warned = true
  window.dispatchEvent(new Event("songless-storage-unavailable"))
}

export const browserStorage = {
  getItem(key: string) {
    if (overlay.has(key)) return overlay.get(key) ?? null
    try {
      return window.localStorage.getItem(key)
    } catch {
      warn()
      return null
    }
  },
  setItem(key: string, value: string) {
    try {
      window.localStorage.setItem(key, value)
      overlay.delete(key)
    } catch {
      overlay.set(key, value)
      warn()
    }
  },
  removeItem(key: string) {
    try {
      window.localStorage.removeItem(key)
      overlay.delete(key)
    } catch {
      overlay.set(key, null)
      warn()
    }
  },
}
export function hasVolatileData() {
  return warned
}
