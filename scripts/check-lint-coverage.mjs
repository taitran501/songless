import { ESLint } from "eslint"
import { execFileSync } from "node:child_process"

const eslint = new ESLint()
const files = execFileSync(
  "git",
  ["ls-files", "--cached", "--others", "--exclude-standard", "-z"],
  { encoding: "utf8" }
)
  .split("\0")
  .filter((name) => /\.tsx?$/.test(name))
const ignored = []
for (const file of files) {
  if (await eslint.isPathIgnored(file)) ignored.push(file)
}
if (!files.length || ignored.length)
  throw new Error("Missing TypeScript lint coverage " + ignored.join(", "))
console.log("ESLint includes " + files.length + " TypeScript files")
