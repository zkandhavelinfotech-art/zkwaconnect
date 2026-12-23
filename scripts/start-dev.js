#!/usr/bin/env node
/**
 * ZKWAConnect — Universal Dev & Production Launcher
 * Handles port binding resilience and GoDaddy/Cloud PaaS fallback.
 * If executed in a cloud hosting environment (where PORT is assigned by host or NODE_ENV=production),
 * it seamlessly hands over to production server.js instead of crashing with EACCES.
 */

const { resolveAppProfile, devEnvFile } = require("./app-profile")
const appProfile = resolveAppProfile("development")
const isProduction = appProfile === "production"

if (isProduction) {
  console.log("==================================================================")
  console.log("🌐 Production / Cloud Hosting environment detected.")
  console.log("➡️  Handing over to standalone production server.js...")
  console.log("==================================================================")
  require("../server.js")
} else {
  // Use one profile for the local process, Next.js and the Admin env editor.
  // Local development must use the selected local env file even when the
  // terminal inherited a stale DATABASE_URL from another project/database.
  // Production startup uses server.js and does not pass through this branch.
  const dotenv = require("dotenv")
  const selectedEnvFile = devEnvFile()
  let selectedEnv = {}
  try { selectedEnv = dotenv.parse(require("node:fs").readFileSync(selectedEnvFile)) } catch {}
  // Remove database overrides inherited from a shell when the chosen local
  // env file intentionally relies on DATABASE_URL instead of split DB_* vars.
  for (const key of ["DB_CLIENT", "DB_HOST", "DB_PORT", "DB_NAME", "DB_USER", "DB_PASSWORD", "DB_SSL"]) {
    if (!(key in selectedEnv)) delete process.env[key]
  }
  dotenv.config({ path: selectedEnvFile, override: true })
  process.env.APP_ENV = "development"
  process.env.NODE_ENV = "development"
  const { spawn, execSync } = require("node:child_process")
  const path = require("node:path")
  const fs = require("node:fs")
  const port = process.env.PORT || 3002

  // Auto-clean stale production and dev chunks to prevent collisions in next dev
  const rootPath = path.resolve(__dirname, "..")
  for (const dirName of [".next", ".next-dev"]) {
    const dir = path.join(rootPath, dirName)
    const buildIdFile = path.join(dir, "BUILD_ID")
    const staleServer = path.join(dir, "server")
    if (fs.existsSync(buildIdFile) || fs.existsSync(staleServer)) {
      try {
        fs.rmSync(staleServer, { recursive: true, force: true })
        fs.rmSync(path.join(dir, "cache"), { recursive: true, force: true })
        fs.rmSync(buildIdFile, { force: true })
      } catch {}
    }
  }

  // Pre-check the local development port to avoid EACCES / EADDRINUSE from abandoned background node processes
  try {
    if (process.platform === "win32") {
      const netstat = execSync(`netstat -ano | findstr :${port}`, { encoding: "utf8", stdio: ["pipe", "pipe", "ignore"] }).trim()
      const lines = netstat.split("\n")
      for (const line of lines) {
        const parts = line.trim().split(/\s+/)
        const pid = parts[parts.length - 1]
        if (pid && Number(pid) > 0 && Number(pid) !== process.pid) {
          try {
            process.kill(Number(pid), "SIGKILL")
            console.log(`🔌 [ZKWAConnect] Freed port ${port} from stale PID ${pid}.`)
          } catch {}
        }
      }
    }
  } catch {}

  console.log(`[ZKWAConnect] Starting local development server on port ${port}...`)
  
  // Cross-platform spawn of Next.js CLI with auto-healing supervisor and extended heap space
  const nextBin = path.join(__dirname, "..", "node_modules", "next", "dist", "bin", "next")
  const memoryFlags = "--max-old-space-size=4096 --max-semi-space-size=128"
  const nodeOptions = process.env.NODE_OPTIONS
    ? `${process.env.NODE_OPTIONS} ${memoryFlags}`
    : memoryFlags

  let currentChild = null
  let isShuttingDown = false
  let crashCount = 0
  let lastLaunchTime = 0

  function cleanStalePids() {
    try {
      if (process.platform === "win32") {
        const netstat = execSync(`netstat -ano | findstr :${port}`, { encoding: "utf8", stdio: ["pipe", "pipe", "ignore"] }).trim()
        const lines = netstat.split("\n")
        for (const line of lines) {
          const parts = line.trim().split(/\s+/)
          const pid = parts[parts.length - 1]
          if (pid && Number(pid) > 0 && Number(pid) !== process.pid && Number(pid) !== (currentChild?.pid || 0)) {
            try {
              process.kill(Number(pid), "SIGKILL")
              console.log(`🔌 [ZKWAConnect] Freed port ${port} from stale PID ${pid}.`)
            } catch {}
          }
        }
      }
    } catch {}
  }

  function launchDevServer() {
    if (isShuttingDown) return
    cleanStalePids()
    console.log(`[ZKWAConnect] Starting local development server on port ${port}...`)
    lastLaunchTime = Date.now()

    const stdinMode = process.stdin.isTTY ? "inherit" : "ignore"
    currentChild = spawn(process.execPath, [nextBin, "dev", "-p", String(port)], {
      stdio: [stdinMode, "inherit", "inherit"],
      cwd: rootPath,
      env: { ...process.env, PORT: String(port), NODE_OPTIONS: nodeOptions },
    })

    currentChild.on("error", err => {
      console.error("[ZKWAConnect] Failed to start next dev:", err)
      if (!isShuttingDown) setTimeout(launchDevServer, 3000)
    })

    currentChild.on("exit", (code, signal) => {
      console.log(`[ZKWAConnect] Next.js process exited (code: ${code}, signal: ${signal}).`)

      // Clean exit (user stopped server or sent kill signal) -> exit supervisor immediately
      if (code === 0 || signal === "SIGINT" || signal === "SIGTERM" || isShuttingDown) {
        process.exit(0)
      }

      // Circuit breaker: detect rapid crash loops (exited in less than 6 seconds)
      const uptime = Date.now() - lastLaunchTime
      if (uptime < 6000) {
        crashCount++
        if (crashCount >= 3) {
          console.error(`\n❌ [ZKWAConnect] Server exited rapidly 3 times in a row.`)
          console.error(`👉 Stopping auto-restart loop to prevent port fighting.`)
          console.error(`👉 Check for other running terminals or port ${port} conflicts with: netstat -ano | findstr :${port}\n`)
          process.exit(1)
        }
      } else {
        crashCount = 0
      }

      if (!isShuttingDown) {
        console.log(`[ZKWAConnect] Self-healing supervisor: Auto-restarting server in 3s (attempt ${crashCount}/3)...`)
        setTimeout(launchDevServer, 3000)
      }
    })
  }

  process.on("SIGINT", () => {
    isShuttingDown = true
    if (currentChild) currentChild.kill("SIGINT")
    setTimeout(() => process.exit(0), 1000)
  })

  process.on("SIGTERM", () => {
    isShuttingDown = true
    if (currentChild) currentChild.kill("SIGTERM")
    setTimeout(() => process.exit(0), 1000)
  })

  launchDevServer()
}

