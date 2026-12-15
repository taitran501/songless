import { ThemeToggle } from "@/components/theme-toggle"
import Link from "next/link"
import { published } from "@/features/catalog/published"

const licenseLinks = {
  "CC-BY-3.0": "https://creativecommons.org/licenses/by/3.0/",
  "CC-BY-4.0": "https://creativecommons.org/licenses/by/4.0/",
  "CC0-1.0": "https://creativecommons.org/publicdomain/zero/1.0/",
}

export default function Credits() {
  return (
    <main className="mx-auto max-w-2xl space-y-6 p-8">
      <header className="brandbar">
        <Link href="/" className="simple-link">
          Back to Songless
        </Link>
        <ThemeToggle />
      </header>
      <h1 className="text-3xl font-bold">Audio credits</h1>
      {published.length === 0 && <p>No separately licensed audio clips have been published yet.</p>}
      {published.map((t) => (
        <article key={t.id} id={t.id}>
          <h2>
            <a className="underline" href={t.sourceUrl}>
              {t.title} — {t.artists.join(", ")}
            </a>
          </h2>
          <p>
            {t.attribution} ·{" "}
            <a
              className="underline"
              href={t.license === "direct" ? t.evidence : licenseLinks[t.license]}
            >
              {t.license}
            </a>
          </p>
          <p>Excerpted at {t.audioStartMs / 1000}s and converted to MP3.</p>
        </article>
      ))}
    </main>
  )
}
