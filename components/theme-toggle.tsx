"use client"

import { Moon, Sun } from "lucide-react"
import { useTheme } from "next-themes"
import { useEffect, useState } from "react"

export function ThemeToggle() {
  const { resolvedTheme, setTheme } = useTheme()
  const [mounted, setMounted] = useState(false)
  useEffect(() => setMounted(true), [])
  const dark = !mounted || resolvedTheme === "dark"
  const label = dark ? "Switch to light mode" : "Switch to dark mode"
  return (
    <button
      type="button"
      className="simple-link theme-toggle"
      title={label}
      aria-label={label}
      onClick={() => setTheme(dark ? "light" : "dark")}
    >
      <Sun size={19} className="hidden dark:block" />
      <Moon size={19} className="dark:hidden" />
    </button>
  )
}
