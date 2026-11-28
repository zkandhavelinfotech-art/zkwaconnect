import { redirect } from "next/navigation"

export default function ClientAppIndexPage() {
  redirect("/app/dashboard")
}
