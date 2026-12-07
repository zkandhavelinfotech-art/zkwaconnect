import type { Metadata, Viewport } from "next"
import "./globals.css"

export const viewport: Viewport = {
  themeColor:   "#075E54",
  colorScheme:  "light",
  width:        "device-width",
  initialScale: 1,
}

export const metadata: Metadata = {
  title: {
    default:  "ZKWAConnect — WhatsApp Business API Platform",
    template: "%s | ZKWAConnect",
  },
  description:
    "Multi-tenant WhatsApp Business API SaaS. Live inbox, chatbot automation and bulk campaigns. Built for Indian businesses.",
  applicationName: "ZKWAConnect",
  metadataBase: new URL(
    // || not ??: CI passes unset variables as empty strings
    process.env.NEXT_PUBLIC_APP_URL || "https://zkwaconnect.in"
  ),
  icons: {
    icon: [
      { url: "/icons/favicon.ico",             sizes: "any",     type: "image/x-icon" },
      { url: "/icons/zkwaconnect-icon-96.png", sizes: "96x96",   type: "image/png"    },
    ],
    apple: [{ url: "/icons/zkwaconnect-icon-192.png", sizes: "192x192" }],
  },
  manifest: "/icons/manifest.webmanifest",
  robots: { index: true, follow: true },
  verification: process.env.GOOGLE_SITE_VERIFICATION
    ? { google: process.env.GOOGLE_SITE_VERIFICATION }
    : undefined,
}

export default function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <html lang="en">
      <head>
        <meta name="msapplication-TileImage" content="/icons/zkwaconnect-icon-144.png" />
        <meta name="msapplication-TileColor" content="#075E54" />
      </head>
      <body suppressHydrationWarning>{children}</body>
    </html>
  )
}
