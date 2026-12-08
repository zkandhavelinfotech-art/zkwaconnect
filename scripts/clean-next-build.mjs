import fs from "node:fs"
import path from "node:path"

const rootDir = process.cwd()

// Clear stale Next.js output and webpack caches so hosts that keep files across deploys
// (e.g. GoDaddy PaaS with cleanAppDirBeforeExtract: false) always perform a clean build.
for (const staleDir of [".next", path.join("node_modules", ".cache")]) {
  const target = path.join(rootDir, staleDir)
  if (fs.existsSync(target)) {
    fs.rmSync(target, { recursive: true, force: true })
  }
}

// Remove leftover alternate root layout files that could shadow app/layout.tsx.
for (const staleLayout of [
  path.join("app", "layout.js"),
  path.join("app", "layout.jsx"),
  path.join("app", "layout.ts"),
  path.join("src", "app"),
]) {
  const target = path.join(rootDir, staleLayout)
  if (fs.existsSync(target)) {
    fs.rmSync(target, { recursive: true, force: true })
  }
}

const rootLayoutPath = path.join(rootDir, "app", "layout.tsx")
if (!fs.existsSync(rootLayoutPath)) {
  console.error("FATAL: app/layout.tsx is missing.")
  process.exit(1)
}
const stat = fs.lstatSync(rootLayoutPath)
if (stat.isSymbolicLink()) {
  console.error("FATAL: app/layout.tsx must be a regular file, not a symlink.")
  process.exit(1)
}
const rootLayoutSource = fs.readFileSync(rootLayoutPath, "utf8")
if (/^\s*["']use client["']/.test(rootLayoutSource) || !rootLayoutSource.includes("<html") || !rootLayoutSource.includes("globals.css")) {
  console.error("FATAL: app/layout.tsx is not the expected RootLayout Server Component (<html + globals.css).")
  process.exit(1)
}

console.log("Prebuild clean & layout integrity check passed.")
