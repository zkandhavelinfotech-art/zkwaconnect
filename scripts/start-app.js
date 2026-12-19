// Set APP_ENV=development locally or APP_ENV=production on the host.
// Production is the safe default for `npm start`.
const { resolveAppProfile } = require("./app-profile")

const profile = resolveAppProfile("production")
process.env.APP_ENV = profile
process.env.NODE_ENV = profile
console.log(`[ZKWAConnect] Starting ${profile} profile.`)

if (profile === "development") require("./start-dev.js")
else require("../server.js")
