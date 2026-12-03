import { redirect } from "next/navigation"

// Preserve old bookmarks without exposing a customer-specific control panel.
export default function RetiredRtaConnectPage() {
  redirect("/app/meta-account")
}
