// Production server: `npm start` (local, Railway, cPanel, and GoDaddy PaaS / Phusion Passenger hosting)
const fs = require("node:fs")
const path = require("node:path")
const { spawn, execFileSync } = require("node:child_process")
const { createServer } = require("node:http")
const { loadEnvConfig } = require("@next/env")
const dotenv = require("dotenv")

// Always a production server
process.env.APP_ENV = "production"
process.env.NODE_ENV = "production"
// GoDaddy production credentials are maintained in `.env.live`. Node/Next do
// not load that filename by default; hosting-panel variables still take
// precedence because dotenv does not overwrite existing process variables.
dotenv.config({ path: path.join(__dirname, ".env.live"), override: false })
loadEnvConfig(__dirname, false)

const rawPort = process.env.PORT
const port = rawPort ? (isNaN(Number(rawPort)) ? rawPort : Number(rawPort)) : 3000
const host = typeof port === "number" ? (process.env.HOST || "0.0.0.0") : undefined

let appState = "starting" // "starting" | "building" | "ready" | "error"
let buildLogs = []
let errorMessage = ""
let nextHandle = null

function renderStatusHtml(title, desc, isError = false) {
  const safeLogs = buildLogs
    .slice(-15)
    .join("\n")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  ${isError ? "" : '<meta http-equiv="refresh" content="5">'}
  <title>${title}</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; background: #0b141a; color: #e2e8f0; display: flex; align-items: center; justify-content: center; min-height: 100vh; margin: 0; padding: 20px; box-sizing: border-box; }
    .card { background: #111b21; border: 1px solid #222e35; border-radius: 14px; padding: 36px; max-width: 540px; width: 100%; text-align: center; box-shadow: 0 20px 40px rgba(0,0,0,0.5); }
    .spinner { width: 44px; height: 44px; border: 4px solid #222e35; border-top: 4px solid #00a884; border-radius: 50%; animation: spin 1s linear infinite; margin: 0 auto 20px; }
    @keyframes spin { 0% { transform: rotate(0deg); } 100% { transform: rotate(360deg); } }
    h1 { font-size: 21px; margin: 0 0 10px; color: #fff; font-weight: 700; }
    p { font-size: 14px; color: #8696a0; line-height: 1.6; margin: 0 0 20px; }
    .badge { display: inline-flex; align-items: center; gap: 6px; background: #00a8841a; color: #00a884; font-size: 12px; font-weight: 600; padding: 6px 14px; border-radius: 20px; border: 1px solid #00a88433; }
    .logs { margin-top: 20px; text-align: left; background: #060d11; border: 1px solid #222e35; border-radius: 8px; padding: 12px; font-family: monospace; font-size: 11px; color: #94a3b8; max-height: 160px; overflow-y: auto; white-space: pre-wrap; line-height: 1.4; }
    .err-badge { background: #ef444422; color: #ef4444; border-color: #ef444444; }
  </style>
</head>
<body>
  <div class="card">
    ${isError ? '<div style="font-size: 40px; margin-bottom: 16px;">⚠️</div>' : '<div class="spinner"></div>'}
    <h1>${title}</h1>
    <p>${desc}</p>
    <div class="${isError ? "badge err-badge" : "badge"}">${isError ? "Startup Error" : "⚡ Auto-refreshing in 5 seconds..."}</div>
    ${safeLogs ? `<div class="logs">${safeLogs}</div>` : ""}
  </div>
</body>
</html>`
}

// 1. Immediately create HTTP server to bind port and prevent GoDaddy 503 proxy timeouts
const server = createServer((req, res) => {
  if (appState === "ready" && nextHandle) {
    return nextHandle(req, res)
  }

  if (appState === "error") {
    res.writeHead(500, { "Content-Type": "text/html; charset=utf-8" })
    return res.end(renderStatusHtml("ZKWAConnect Startup Error", errorMessage || "An error occurred during build or database initialization.", true))
  }

  // Status 200 during building ensures GoDaddy health check passes and displays friendly loader
  res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" })
  res.end(renderStatusHtml(
    "ZKWAConnect is Initializing",
    "Compiling production bundle and preparing database on hosting server. The app will open automatically in a moment..."
  ))
})

const listenCallback = () => {
  console.log("==================================================================")
  console.log(`🚀 ZKWAConnect v5.2.0 HTTP listener active on: ${typeof port === "number" ? `http://${host}:${port}` : port}`)
  console.log("==================================================================")
  startAppBootstrap()
}

if (typeof port === "number") {
  server.listen(port, host, listenCallback)
} else {
  server.listen(port, listenCallback)
}

server.on("error", error => {
  if (error.code === "EACCES") {
    console.error(`❌ [EACCES] Permission denied binding to ${host}:${port}.`)
  } else if (error.code === "EADDRINUSE") {
    console.error(`❌ [EADDRINUSE] Port ${port} is already in use by another process.`)
  } else {
    console.error("❌ Server error:", error)
  }
  process.exit(1)
})

// 2. Asynchronous Bootstrapper
async function startAppBootstrap() {
  try {
    // Step A: Auto-generate Prisma Client if missing
    const prismaClientPath = path.join(__dirname, "generated", "prisma", "client.ts")
    if (!fs.existsSync(prismaClientPath)) {
      console.log("⚙️  [ZKWAConnect] Generating Prisma Client...")
      buildLogs.push("⚙️ Generating Prisma Client...")
      try {
        execFileSync(process.execPath, [path.join(__dirname, "scripts", "generate-prisma-client.mjs")], { stdio: "inherit", cwd: __dirname, env: process.env })
        buildLogs.push("✅ Prisma Client ready")
      } catch (e) {
        console.warn("Notice: Prisma generate skipped:", e?.message || e)
      }
    }

    // A BUILD_ID alone does not prove the deployed artifact is usable. PaaS
    // preview archives can retain it while omitting manifests read by Next.
    const { inspectNextBuild } = await import("./scripts/verify-next-build.mjs")
    let buildHealth = inspectNextBuild(__dirname)
    if (!buildHealth.ok) {
      appState = "building"
      const problem = `Incomplete Next.js production artifact. Missing: ${buildHealth.missing.join(", ") || "none"}; invalid: ${buildHealth.invalid.join(", ") || "none"}.`
      console.warn(`[ZKWAConnect] ${problem} Rebuilding before serving traffic.`)
      buildLogs.push(`${problem} Rebuilding cleanly...`)
      const cleanScript = path.join(__dirname, "scripts", "clean-next-build.mjs")
      if (fs.existsSync(cleanScript)) {
        execFileSync(process.execPath, [cleanScript], { cwd: __dirname, stdio: "inherit" })
      } else {
        fs.rmSync(path.join(__dirname, ".next"), { recursive: true, force: true })
      }
      console.log("⚠️ [ZKWAConnect] No pre-compiled build found. Running 'next build'...")
      buildLogs.push("⚠️ Compiling production Next.js bundle on server...")

      console.log("[ZKWAConnect] Regenerating Prisma Client for the active database provider before rebuilding.")
      execFileSync(process.execPath, [path.join(__dirname, "scripts", "generate-prisma-client.mjs")], {
        cwd: __dirname,
        stdio: "inherit",
        env: process.env,
      })

      await new Promise((resolve, reject) => {
        const buildProc = spawn("npx", ["next", "build"], {
          cwd: __dirname,
          env: { ...process.env, NODE_ENV: "production", PRISMA_BUILD_MOCK: "1", NODE_OPTIONS: "--max-old-space-size=2048" },
          shell: true,
        })

        buildProc.stdout.on("data", data => {
          const text = data.toString()
          process.stdout.write(text)
          buildLogs.push(text.trim())
          if (buildLogs.length > 50) buildLogs = buildLogs.slice(-50)
        })

        buildProc.stderr.on("data", data => {
          const text = data.toString()
          process.stderr.write(text)
          buildLogs.push(text.trim())
          if (buildLogs.length > 50) buildLogs = buildLogs.slice(-50)
        })

        buildProc.on("close", code => {
          if (code === 0) {
            buildHealth = inspectNextBuild(__dirname)
            if (!buildHealth.ok) {
              reject(new Error(`next build exited successfully but production output is incomplete. Missing: ${buildHealth.missing.join(", ") || "none"}; invalid: ${buildHealth.invalid.join(", ") || "none"}.`))
              return
            }
            console.log("✅ [ZKWAConnect] Production build finished successfully!")
            resolve(true)
          } else {
            reject(new Error(`next build failed with exit code ${code}`))
          }
        })
      })
    }

    // Step C: Initialize Next.js engine
    console.log("⚙️  [ZKWAConnect] Preparing Next.js App Router engine...")
    buildLogs.push("⚙️ Preparing Next.js engine...")
    const next = require("next")
    const app = next({ dev: false, dir: __dirname })
    nextHandle = app.getRequestHandler()
    await app.prepare()

    appState = "ready"
    console.log("==================================================================")
    console.log("🎉 ZKWAConnect is FULLY READY and serving traffic!")
    console.log("==================================================================")
  } catch (err) {
    console.error("❌ Bootstrapping failed:", err)
    appState = "error"
    errorMessage = err.message || "Failed during build or startup."
    buildLogs.push(`❌ Fatal: ${errorMessage}`)
  }
}
