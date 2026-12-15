import type { Metadata } from "next"
import { Outfit, Inter } from "next/font/google"
import "./globals.css"
import "./music.css"
import { ThemeProvider } from "@/components/theme-provider"
import { StorageWarning } from "@/features/session/storage-warning"
import { Toaster } from "@/components/ui/toaster"

const outfit = Outfit({
  variable: "--font-outfit",
  subsets: ["latin"],
  weight: ["400", "600", "700", "800"],
})

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
  weight: ["400", "500", "600"],
})

export const metadata: Metadata = {
  title: "SonglessUnlimited - Đoán tên bài hát",
  description: "Guess the song from short audio clips",
  icons: {
    icon: "data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'><text y='.9em' font-size='90'>🎵</text></svg>",
  },
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className="dark" suppressHydrationWarning>
      <body className={`${outfit.variable} ${inter.variable} font-sans antialiased music-app`}>
        <ThemeProvider
          attribute="class"
          defaultTheme="dark"
          storageKey="songless-theme"
          enableSystem={false}
          disableTransitionOnChange
        >
          <StorageWarning />
          {children}
          <Toaster />
        </ThemeProvider>
      </body>
    </html>
  )
}
