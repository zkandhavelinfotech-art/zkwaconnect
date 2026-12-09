import type { ZodError } from "zod"

export const REGISTER_FIELD_LABELS: Record<string, string> = {
  name: "Owner name",
  jobTitle: "Role / designation",
  email: "Work email",
  phone: "Owner phone",
  businessName: "Brand / trading name",
  legalName: "Legal business name",
  businessType: "Business type",
  industry: "Industry",
  businessWebsite: "Business website",
  gstin: "GSTIN / tax ID",
  country: "Country",
  state: "State / region",
  billingAddress: "Registered business address",
  billingCity: "City",
  billingPostalCode: "Postal code",
  wabaIntent: "WABA requirement",
  hasMetaPortfolio: "Meta Business Portfolio",
  currentProvider: "Current WABA provider",
  migrationPhone: "WhatsApp number to migrate",
  existingWabaId: "Existing WABA ID",
  issueType: "Issue type",
  issueDetails: "Describe the issue",
  password: "Password",
  confirmPassword: "Confirm password",
  expectedVolume: "Expected monthly messages",
  message: "Automation goal",
  acceptTerms: "Terms & Privacy Policy",
}

export function formatZodFieldErrors(error: ZodError): {
  fieldErrors: Record<string, string>
  summary: string
} {
  const fieldErrors: Record<string, string> = {}
  for (const issue of error.issues) {
    const key = String(issue.path[0] || "form")
    if (fieldErrors[key]) continue
    const label = REGISTER_FIELD_LABELS[key]
    let message = issue.message
    if (/^String must contain at least|^Too small: expected string/i.test(message) && label) {
      message = `${label} is too short or missing.`
    } else if (/^Invalid url$/i.test(message)) {
      message = "Enter a valid URL starting with https:// or http://."
    } else if (/^Invalid email$/i.test(message)) {
      message = "Enter a valid work email address."
    }
    fieldErrors[key] = message
  }
  const firstEntry = Object.entries(fieldErrors)[0]
  const summary = firstEntry
    ? `${REGISTER_FIELD_LABELS[firstEntry[0]] || firstEntry[0]}: ${firstEntry[1]}`
    : error.issues[0]?.message || "Please check the highlighted fields."
  return { fieldErrors, summary }
}

export type RegisterFormValues = {
  name: string
  jobTitle: string
  email: string
  phone: string
  password: string
  confirmPassword: string
  businessName: string
  legalName: string
  businessType: string
  industry: string
  businessWebsite: string
  country: string
  state: string
  gstin: string
  expectedVolume: string
  message: string
  billingAddress: string
  billingCity: string
  billingPostalCode: string
  wabaIntent: string
  hasMetaPortfolio: string
  currentProvider: string
  migrationPhone: string
  existingWabaId: string
  issueType: string
  issueDetails: string
  acceptTerms: boolean
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

function isValidOptionalUrl(raw: string): boolean {
  const trimmed = raw.trim()
  if (!trimmed) return true
  try {
    const parsed = new URL(trimmed)
    return parsed.protocol === "http:" || parsed.protocol === "https:"
  } catch {
    return false
  }
}

export function validateRegistrationForm(
  form: RegisterFormValues,
  mode: "password" | "google" = "password",
): { errors: Record<string, string>; valid: Record<string, boolean> } {
  const errors: Record<string, string> = {}
  const valid: Record<string, boolean> = {}

  const check = (key: keyof RegisterFormValues, ok: boolean, message: string, optional = false) => {
    const val = form[key]
    const empty = typeof val === "boolean" ? !val : !val.trim()
    if (optional && empty) return
    if (!ok) errors[key] = message
    else valid[key] = true
  }

  if (mode === "password") {
    check("name", form.name.trim().length >= 2 && form.name.trim().length <= 100, "Enter owner name (at least 2 characters).")
    check("email", EMAIL_RE.test(form.email.trim()), "Enter a valid work email address.")
    check("password", form.password.length >= 8, "Password must be at least 8 characters.")
    check(
      "confirmPassword",
      form.confirmPassword.length >= 8 && form.confirmPassword === form.password,
      !form.confirmPassword ? "Confirm your password." : "Passwords do not match.",
    )
  } else {
    // Google signup authenticates owner name & email with Google.
    if (form.name.trim().length >= 2) valid.name = true
    if (EMAIL_RE.test(form.email.trim())) valid.email = true
    if (form.password.length >= 8) valid.password = true
    if (form.confirmPassword.length >= 8 && form.confirmPassword === form.password) valid.confirmPassword = true
  }

  check("jobTitle", form.jobTitle.trim().length <= 100, "Role must be 100 characters or fewer.", true)
  check("phone", form.phone.trim().length >= 8 && form.phone.trim().length <= 24, "Enter owner phone number (8–24 characters).")
  check("businessName", form.businessName.trim().length >= 2 && form.businessName.trim().length <= 120, "Enter brand / trading name (at least 2 characters).")
  check("legalName", form.legalName.trim().length >= 2 && form.legalName.trim().length <= 160, "Enter legal business name (at least 2 characters).")
  check("businessType", form.businessType.trim().length >= 2, "Select a business type.")
  check("industry", form.industry.trim().length >= 2 && form.industry.trim().length <= 100, "Enter your industry (at least 2 characters).")
  check("businessWebsite", isValidOptionalUrl(form.businessWebsite), "Enter a valid website URL (e.g. https://example.com).", true)
  check("gstin", form.gstin.trim().length <= 15, "GSTIN / tax ID must be 15 characters or fewer.", true)
  check("country", form.country.trim().length === 2, "Select a country.")
  check("state", form.state.trim().length >= 2 && form.state.trim().length <= 100, "Enter your state / region (at least 2 characters).")
  check("billingAddress", form.billingAddress.trim().length >= 5 && form.billingAddress.trim().length <= 240, "Enter your registered business address (at least 5 characters).")
  check("billingCity", form.billingCity.trim().length >= 2 && form.billingCity.trim().length <= 100, "Enter your city (at least 2 characters).")
  check("billingPostalCode", form.billingPostalCode.trim().length >= 3 && form.billingPostalCode.trim().length <= 20, "Enter your postal / PIN code (3–20 characters).")
  valid.hasMetaPortfolio = Boolean(form.hasMetaPortfolio)
  valid.expectedVolume = Boolean(form.expectedVolume)

  if (form.wabaIntent === "MIGRATE") {
    check("currentProvider", form.currentProvider.trim().length >= 1, "Select your current WhatsApp provider.")
    check("migrationPhone", form.migrationPhone.trim().length >= 6, "Enter the WhatsApp number you want to migrate.")
    if (form.existingWabaId.trim()) valid.existingWabaId = form.existingWabaId.trim().length <= 30
  }

  if (form.wabaIntent === "ISSUE_HELP") {
    check("issueType", form.issueType.trim().length >= 1, "Select the type of WABA issue.")
    check("issueDetails", form.issueDetails.trim().length >= 10, "Describe the WABA issue in at least 10 characters.")
  }

  if (form.message.trim()) {
    check("message", form.message.trim().length <= 600, "Automation goal must be 600 characters or fewer.", true)
  }

  check("acceptTerms", form.acceptTerms === true, "Accept the Terms and Privacy Policy to continue.")

  return { errors, valid }
}
