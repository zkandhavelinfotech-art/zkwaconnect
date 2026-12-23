#!/usr/bin/env node
import fs from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")

function canonical(file) {
  return fs.readFileSync(path.join(rootDir, file), "utf8")
    .replace(/provider\s*=\s*"(?:postgresql|mysql)"/, 'provider = "database"')
    .replace(/\/\/.*$/gm, "")
    // Prisma's default String maps to TEXT on PostgreSQL and VARCHAR(191) on MySQL.
    // Normalize that provider default only; explicit native lengths remain parity-checked.
    .replace(/@db\.VarChar\(191\)/g, "")
    .replace(/\s+/g, " ")
    .trim()
}

const postgres = canonical("prisma/schema.prisma")
const mysql = canonical("prisma/schema.mysql.prisma")

if (postgres !== mysql) {
  console.error("PostgreSQL and MySQL Prisma schemas are not structurally identical.")
  console.error("Update both schema files in the same change.")
  process.exit(1)
}

console.log("Schema parity OK: PostgreSQL and MySQL models, fields, relations, indexes and native lengths match.")
