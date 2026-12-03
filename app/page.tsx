// The apex domain is the public marketing entry point. Authentication and
// workspace routing happens under /app. Never redirect an apex-domain visitor
// merely because a shared session cookie exists.
export default function RootPage() {
  return (
    <main style={{ margin: 0, padding: 0, background: "#075E54", minHeight: "100vh", width: "100vw", overflow: "hidden" }}>
      <iframe
        src="/marketing/index.html"
        style={{ width: "100vw", height: "100vh", border: "none", display: "block", margin: 0, padding: 0 }}
        title="ZKWAConnect — WhatsApp Business API Platform"
      />
    </main>
  )
}
