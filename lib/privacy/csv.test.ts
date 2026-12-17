import test from "node:test"
import assert from "node:assert/strict"
import { csvCell } from "./csv"

test("CSV cells quote and escape embedded quotes", () => {
  assert.equal(csvCell('Sam "Sales"'), '"Sam ""Sales"""')
})

test("CSV cells neutralize spreadsheet formulas", () => {
  for (const value of ["=1+1", "+cmd", "-1+2", "@SUM(A1:A2)", "\tformula"]) assert.equal(csvCell(value).startsWith("\"'"), true)
})
