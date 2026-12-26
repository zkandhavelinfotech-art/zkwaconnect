#!/usr/bin/env node
import fs from "node:fs"
import path from "node:path"
import { execSync } from "node:child_process"
import { fileURLToPath } from "node:url"

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const rootDir = path.resolve(__dirname, "..")

// Parse command line arguments
const args = process.argv.slice(2)
let envMode = "live"
let customVersion = ""
for (const arg of args) {
  if (arg.startsWith("--env=")) envMode = arg.split("=")[1].toLowerCase()
  else if (arg.startsWith("--version=")) customVersion = arg.split("=")[1].trim()
  else if (arg === "dev" || arg === "development") envMode = "dev"
  else if (arg === "live" || arg === "prod" || arg === "production") envMode = "live"
}

const isLive = envMode === "live" || envMode === "prod" || envMode === "production"
const releaseDir = path.join(rootDir, "release")
const stagingDir = path.join(releaseDir, `staging-${envMode}`)
const effectiveVersion = customVersion || "v6.0.0"
const zipName = `ZKWAConnect-${effectiveVersion}-DEPLOY-${isLive ? "LIVE" : "DEV"}.zip`
const zipPath = path.join(releaseDir, zipName)

console.log("============================================================")
console.log(`  ZKWAConnect v6 Release Packager — [${isLive ? "LIVE / PRODUCTION" : "DEV / LOCAL"}]`)
console.log("============================================================")

// Ensure release dir exists and clean previous staging
if (!fs.existsSync(releaseDir)) fs.mkdirSync(releaseDir, { recursive: true })
if (fs.existsSync(stagingDir)) fs.rmSync(stagingDir, { recursive: true, force: true })
if (fs.existsSync(zipPath)) fs.rmSync(zipPath, { force: true })
fs.mkdirSync(stagingDir, { recursive: true })

// Step 0: Always compile the cPanel release with the MySQL Prisma client.
const localNextDir = path.join(rootDir, ".next")
const packageDatabaseUrl = "mysql://build:build@127.0.0.1:3306/build"
console.log("⚙️  Building optimized MySQL production bundle before packaging...")
try {
  execSync("node scripts/clean-next-build.mjs", {
    stdio: "inherit", cwd: rootDir,
  })
  execSync("npx prisma generate --schema prisma/schema.mysql.prisma", {
    stdio: "inherit", cwd: rootDir, env: { ...process.env, DATABASE_URL: packageDatabaseUrl },
  })
  execSync("npx next build", {
    stdio: "inherit",
    cwd: rootDir,
    env: { ...process.env, DATABASE_URL: packageDatabaseUrl, PRISMA_BUILD_MOCK: "1", NODE_ENV: "production", NODE_OPTIONS: "--max-old-space-size=4096" },
  })
  execSync("node scripts/verify-next-build.mjs", {
    stdio: "inherit", cwd: rootDir,
    env: { ...process.env, DATABASE_URL: packageDatabaseUrl },
  })
  console.log("✅ MySQL production Next.js build completed!")
} catch (buildErr) {
  console.error("❌ MySQL production build failed:", buildErr?.message || buildErr)
  process.exit(1)
}

// Copy directories
const dirsToCopy = [
  ".airo",
  "app",
  "apps",
  "components",
  "docs",
  "generated",
  "lib",
  "public",
  "prisma",
  "publish-portal",
  "scripts"
]

// Copy files
const filesToCopy = [
  "app.js",
  "server.js",
  "package.json",
  "package-lock.json",
  "prisma.config.ts",
  "tsconfig.json",
  "next.config.ts",
  "middleware.ts",
  "ecosystem.config.js",
  "docker-compose.yml",
  "nginx.conf",
  ".htaccess",
  "zkwa-publish.bat",
  "zkwa-build-zip.bat",
  "README.md"
]

console.log("Copying files to staging directory...")

function copyDirRecursive(src, dest, excludeNames = ["node_modules", ".git", "cache", "release"]) {
  if (!fs.existsSync(src)) return
  fs.mkdirSync(dest, { recursive: true })
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const srcPath = path.join(src, entry.name)
    const destPath = path.join(dest, entry.name)
    if (entry.isDirectory()) {
      if (!excludeNames.includes(entry.name)) {
        copyDirRecursive(srcPath, destPath, excludeNames)
      }
    } else {
      fs.copyFileSync(srcPath, destPath)
    }
  }
}

for (const dir of dirsToCopy) {
  const src = path.join(rootDir, dir)
  const dest = path.join(stagingDir, dir)
  copyDirRecursive(src, dest)
}

// Copy pre-built production .next bundle (excluding cache) so GoDaddy has BUILD_ID and compiled pages
const stagingNextDir = path.join(stagingDir, ".next")
if (fs.existsSync(path.join(localNextDir, "BUILD_ID"))) {
  console.log("Including compiled .next production build in release package...")
  copyDirRecursive(localNextDir, stagingNextDir, ["cache"])
  try {
    execSync("node scripts/verify-next-build.mjs", {
      stdio: "inherit", cwd: stagingDir,
      env: { ...process.env, DATABASE_URL: packageDatabaseUrl },
    })
  } catch {
    console.error("Release staging is missing required Next.js production manifests.")
    process.exit(1)
  }
} else {
  console.log("Notice: Local .next/BUILD_ID not found. Release bundle will self-build via server.js on startup.")
}

for (const file of filesToCopy) {
  const src = path.join(rootDir, file)
  const dest = path.join(stagingDir, file)
  if (fs.existsSync(src)) {
    fs.copyFileSync(src, dest)
  }
}

// Keep both canonical schemas. prisma.config.ts selects MySQL from DATABASE_URL.
const stagingMysqlSchema = path.join(stagingDir, "prisma", "schema.mysql.prisma")

// Generate the MySQL Prisma client directly inside staging so it's ready out of the box
try {
  console.log("Generating MySQL Prisma client in release bundle...")
  execSync(`npx prisma generate --schema="${stagingMysqlSchema}"`, { stdio: "inherit", env: { ...process.env, DATABASE_URL: packageDatabaseUrl } })
} catch (e) {
  console.warn("Notice: Prisma client generation in staging skipped:", e?.message || e)
}

// Generate tailored .env for staging
const envContent = isLive
  ? `# ZKWAConnect v6 — Live / Production Environment
NODE_ENV="production"
PORT=3002

# MySQL Production Database Connection (GoDaddy / AWS RDS / Live VPS)
DATABASE_URL="mysql://zkwaconnect_user:YourStrongPassword@localhost:3306/zkwaconnect_prod"

# Production Domains
NEXT_PUBLIC_APP_URL="https://watsapp.zkwaconnect.in"
NEXT_PUBLIC_API_URL="https://watsapi.zkwaconnect.in/api/v1"
NEXT_PUBLIC_MARKETING_URL="https://zkwaconnect.in"
APP_URL="https://watsapp.zkwaconnect.in"
META_OAUTH_REDIRECT_URI="https://watsapp.zkwaconnect.in/api/meta/oauth/callback"
GOOGLE_OAUTH_REDIRECT_URI="https://watsapp.zkwaconnect.in/api/auth/callback/google"

# Master Security Secrets
SESSION_SECRET="replace-with-a-unique-random-secret-of-at-least-32-characters"
ENCRYPTION_KEY="replace-with-a-unique-random-key-of-at-least-32-characters"
# Set this in GoDaddy's protected environment before first-run installation.
INITIAL_SETUP_TOKEN=""
# Set a separate random value in GoDaddy; this protects scheduled follow-up reminders.
CRON_SECRET=""
# Private uploads; keep this directory persistent and outside public/.
STORAGE_DIR="./storage"
OWNER_NAME=""
SUPER_ADMIN_EMAIL=""
SUPER_ADMIN_PASSWORD=""
`
  : `# ZKWAConnect v6 — Development / Localhost Environment
NODE_ENV="development"
PORT=3002

# MySQL Localhost Database Connection (XAMPP / Local MySQL)
DATABASE_URL="mysql://root:Admin%40123@localhost:3306/zkwaconnect_dev"

# Development URLs
NEXT_PUBLIC_APP_URL="http://watsapp.zkwaconnect.local:3002"
NEXT_PUBLIC_API_URL="http://watsapi.zkwaconnect.local:3002/api/v1"
NEXT_PUBLIC_MARKETING_URL="http://zkwaconnect.local:3002"
APP_URL="http://watsapp.zkwaconnect.local:3002"
GOOGLE_OAUTH_REDIRECT_URI="http://localhost:3002/api/auth/callback/google"

# Local Secrets
SESSION_SECRET="replace-with-a-local-random-secret-of-at-least-32-characters"
ENCRYPTION_KEY="zkwa_dev_encryption_key_32chars_long!"
INITIAL_SETUP_TOKEN=""
CRON_SECRET=""
STORAGE_DIR="./storage"
OWNER_NAME=""
SUPER_ADMIN_EMAIL=""
SUPER_ADMIN_PASSWORD=""
`

fs.writeFileSync(path.join(stagingDir, ".env"), envContent, "utf8")
fs.writeFileSync(path.join(stagingDir, ".env.example"), envContent, "utf8")

// Generate DEPLOY-README.md
const deployReadme = `# ZKWAConnect v5.2.0 — Production Deployment Guide (${isLive ? "LIVE / PRODUCTION" : "DEV / LOCAL"})

This package contains the complete production-ready source code, pre-compiled Next.js production build (\`.next\`), MySQL database migration scripts, and server configuration files for GoDaddy PaaS / cPanel / Linux VPS.

---

## 🚀 1. GoDaddy PaaS / cPanel Deployment Steps

### Method A: GoDaddy Airo / PaaS (Upload Archive)
1. In GoDaddy PaaS, upload the generated \`${zipName}\`.
2. GoDaddy automatically detects \`.airo/config.json\` and uses \`node server.js\` as the entry point.
3. The bundle includes the pre-compiled \`.next\` production build. If missing for any reason, \`server.js\` features self-healing and builds it automatically.
4. Set environment variables in GoDaddy PaaS Settings (or edit \`.env\`):
   \`\`\`bash
   NODE_ENV="production"
   PORT=3000
   DATABASE_URL="mysql://your_db_user:your_password@localhost:3306/your_db_name"
   NEXT_PUBLIC_APP_URL="https://yourdomain.com"
   NEXTAUTH_SECRET="your_secure_32_character_secret_key"
   INITIAL_SETUP_TOKEN="set-a-unique-random-48-byte-token-in-GoDaddy-settings"
   CRON_SECRET="set-a-separate-random-48-byte-secret-in-GoDaddy-settings"
   STORAGE_DIR="/home/CPANEL_USER/zkwaconnect-storage"
   \`\`\`
   The local \`.env.production\` file is intentionally excluded from release archives. Copy its \`INITIAL_SETUP_TOKEN\` and \`CRON_SECRET\` into GoDaddy's protected environment settings. Remove the setup token after the owner account is created. Set \`STORAGE_DIR\` to a persistent path outside \`public/\`; replace \`CPANEL_USER\` with the actual hosting account name.

### Method B: cPanel "Setup Node.js App"
1. In cPanel ➔ **Setup Node.js App**:
   - **Node.js version:** Select \`20.x\` or \`22.x\`
   - **Application mode:** \`Production\`
   - **Application root:** \`/home/username/public_html\` or \`/home/username/zkwaconnect\`
   - **Application startup file:** \`app.js\` (or \`server.js\`)
2. **Extract this ZIP** into your application root folder.
3. Click **Run NPM Install** (or in terminal: \`npm install --omit=dev\`).
4. Click **Restart**!

---

## 🐬 2. MySQL Database Migration & Setup

To create or safely synchronize all 50+ tables, foreign keys, and indexes:

### Option 1 (1-Click Command via SSH / Terminal):
\`\`\`bash
npm run db:migrate:mysql
\`\`\`
This command uses \`prisma/schema.mysql.prisma\`, refuses destructive changes, and does not create users or passwords. Run \`npm run db:seed\` separately only for initial platform data after setting \`SEED_ADMIN_EMAIL\` and \`SEED_ADMIN_PASSWORD\`.

### Option 2 (via phpMyAdmin UI):
1. Open **phpMyAdmin** in your hosting control panel.
2. Select your target MySQL database.
3. Click the **Import** tab.
4. Choose the file: \`prisma/schema-mysql.sql\` and click **Import** / **Go**.

---

## 🔑 3. Default Initial Logins
- **SaaS Admin:** use the configured \`SEED_ADMIN_EMAIL\` at \`/admin/login\`.
- **Client Portal:** each customer receives unique credentials created in SaaS Admin > Tenants and signs in at \`/login\`.
- No default or shared customer passwords are included in a release.
`
fs.writeFileSync(path.join(stagingDir, "DEPLOY-README.md"), deployReadme, "utf8")

console.log("Compressing package into ZIP with Linux/POSIX forward-slash paths...")
try {
  const normStaging = stagingDir.replace(/\\/g, "/")
  const normZip = zipPath.replace(/\\/g, "/")

  // PowerShell script that creates ZIP with POSIX forward slashes for Linux/GoDaddy compatibility
  const psScript = `
    Add-Type -AssemblyName System.IO.Compression
    Add-Type -AssemblyName System.IO.Compression.FileSystem

    $source = "${normStaging}"
    $destination = "${normZip}"
    if (Test-Path $destination) { Remove-Item $destination -Force }

    $archive = [System.IO.Compression.ZipFile]::Open($destination, [System.IO.Compression.ZipArchiveMode]::Create)
    Get-ChildItem -Path $source -Recurse | Where-Object { -not $_.PSIsContainer } | ForEach-Object {
        $relPath = $_.FullName.Substring((Get-Item $source).FullName.Length + 1).Replace('\\', '/')
        [System.IO.Compression.ZipFileExtensions]::CreateEntryFromFile($archive, $_.FullName, $relPath, [System.IO.Compression.CompressionLevel]::Optimal)
    }
    $archive.Dispose()
  `

  const tempPsFile = path.join(releaseDir, `zip_builder_${envMode}.ps1`)
  fs.writeFileSync(tempPsFile, psScript, "utf8")
  execSync(`powershell -NoProfile -ExecutionPolicy Bypass -File "${tempPsFile}"`, { stdio: "inherit" })
  fs.rmSync(tempPsFile, { force: true })

  // Clean staging directory
  fs.rmSync(stagingDir, { recursive: true, force: true })

  const stats = fs.statSync(zipPath)
  const sizeMB = (stats.size / (1024 * 1024)).toFixed(2)

  // Also copy to public/release and keep standard latest/v6 aliases
  const publicReleaseDir = path.join(rootDir, "public", "release")
  if (!fs.existsSync(publicReleaseDir)) fs.mkdirSync(publicReleaseDir, { recursive: true })
  
  const standardAliasName = `ZKWAConnect-v6.0.0-DEPLOY-${isLive ? "LIVE" : "DEV"}.zip`
  const latestAliasName = `ZKWAConnect-latest-DEPLOY-${isLive ? "LIVE" : "DEV"}.zip`

  fs.copyFileSync(zipPath, path.join(publicReleaseDir, zipName))
  fs.copyFileSync(zipPath, path.join(releaseDir, standardAliasName))
  fs.copyFileSync(zipPath, path.join(releaseDir, latestAliasName))
  fs.copyFileSync(zipPath, path.join(publicReleaseDir, standardAliasName))
  fs.copyFileSync(zipPath, path.join(publicReleaseDir, latestAliasName))

  console.log("============================================================")
  console.log(`✅ Deployment ZIP Successfully Created! (POSIX-compliant)`)
  console.log(`📁 File: ${zipPath}`)
  console.log(`📦 Size: ${sizeMB} MB`)
  console.log("============================================================")
} catch (err) {
  console.error("Compression failed:", err)
  process.exit(1)
}
