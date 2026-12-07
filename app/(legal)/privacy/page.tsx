import type { Metadata } from "next"
import { LegalPage, company } from "@/components/LegalPage"

export const metadata: Metadata = {
  title: "Privacy Policy · ZKWAConnect (WhatsApp Business API Platform)",
  description: "Official Privacy Policy and Google API Services User Data Policy disclosure for ZKWAConnect by Zkandhavel Infotech Private Limited.",
}

export default function PrivacyPage() {
  const c = company()
  return (
    <LegalPage
      title="Privacy Policy"
      intro={`This Privacy Policy describes how ${c.name} ("we", "us", or "our") collects, uses, protects, and discloses personal information when you access or use ${c.product} ("Platform", "Service"), our official WhatsApp Business API management platform, available at ${c.site} and related application domains.`}
    >
      <h2>1. Overview and Entity Identity</h2>
      <p>
        <strong>{c.product}</strong> is an enterprise customer communication platform built on the official <strong>WhatsApp Business Cloud API</strong> (powered by Meta Platforms, Inc.) and enterprise productivity integrations. The platform is owned and operated by:
      </p>
      <div style={{ background: "#ffffff", border: "1px solid #e2e8f0", borderRadius: 8, padding: "12px 16px", marginBottom: 16 }}>
        <strong>Entity:</strong> {c.name}<br />
        <strong>Application Name:</strong> {c.product} (WhatsApp Business API Platform)<br />
        <strong>Official App Domain:</strong> <code>{c.appDomain}</code> ({c.site})<br />
        <strong>Support Email:</strong> <a href={`mailto:${c.email}`}>{c.email}</a>
      </div>

      <h2>2. Roles Under Data Protection Laws</h2>
      <p>Depending on how data is handled, we operate in two distinct capacities:</p>
      <ul>
        <li>
          <strong>Data Controller (Fiduciary):</strong> For your account registration, billing records, identity verification, team management, and administrative sign-in information.
        </li>
        <li>
          <strong>Data Processor:</strong> For your customer contacts, WhatsApp message content, media attachments, template parameters, chatbot conversations, and catalog orders processed on your behalf through {c.product}. You retain full ownership of your customer data and are responsible for obtaining appropriate opt-in consents as required by Meta&apos;s WhatsApp Business Policy.
        </li>
      </ul>

      <h2>3. Information We Collect</h2>
      <ul>
        <li>
          <strong>Account &amp; Workspace Data:</strong> Name, business email, mobile number, company name, GSTIN, billing address, and subscription records.
        </li>
        <li>
          <strong>Meta &amp; WhatsApp Business API Data:</strong> Meta Business Portfolio ID, WhatsApp Business Account (WABA) ID, verified phone number IDs, display names, quality ratings, message templates, webhook delivery receipts, and encrypted access tokens.
        </li>
        <li>
          <strong>Messaging &amp; Communication Data:</strong> Inbound and outbound WhatsApp messages, multimedia attachments (images, audio, PDF documents), interactive button responses, and template variables processed via the Meta Cloud API.
        </li>
        <li>
          <strong>Google Account &amp; OAuth Data:</strong> When you use Google Sign-In or connect optional Google integrations, we receive only the minimum data permitted by your consent:
          <ul>
            <li><strong>Google Sign-In (<code>openid</code>, <code>email</code>, <code>profile</code>):</strong> Your verified email address, display name, and profile picture strictly for authentication and workspace login.</li>
            <li><strong>Google Ads Reporting (<code>https://www.googleapis.com/auth/adwords</code>):</strong> When explicitly authorized by a workspace administrator in Integrations, OAuth tokens and authorized Google Ads customer IDs/campaign metrics solely to display unified ad-to-WhatsApp ROI dashboards inside your workspace.</li>
            <li><strong>Google Sheets Integration:</strong> When explicitly authorized, spreadsheet rows solely to sync opted-in WhatsApp contacts and log campaign delivery statuses.</li>
          </ul>
        </li>
        <li>
          <strong>Technical Telemetry:</strong> IP addresses, browser user-agents, device fingerprints, session timestamps, and audit event logs to safeguard platform integrity.
        </li>
      </ul>

      <h2>4. Google API Services User Data Policy Compliance</h2>
      <p>
        ZKWAConnect complies fully with the <strong>Google API Services User Data Policy</strong>, including the <strong>Limited Use</strong> requirements:
      </p>
      <blockquote>
        <strong>Limited Use Disclosure:</strong> ZKWAConnect&apos;s use and transfer to any other app of information received from Google APIs will adhere to the{" "}
        <a href="https://developers.google.com/terms/api-services-user-data-policy" target="_blank" rel="noreferrer">
          Google API Services User Data Policy
        </a>
        , including the Limited Use requirements.
      </blockquote>

      <h3>4.1 Specific Use of Google User Data</h3>
      <ul>
        <li>
          <strong>Authentication (Google Single Sign-On):</strong> We use your Google email address and public profile name strictly to verify your identity, create your authenticated session, and associate you with your authorized {c.product} workspace.
        </li>
        <li>
          <strong>Google Ads Analytics &amp; Reporting:</strong> If you connect a Google Ads account, we fetch campaign performance metrics solely to display your own advertising reports inside your private {c.product} workspace and partner dashboards.
        </li>
        <li>
          <strong>Productivity Integrations (Google Sheets / Workspace):</strong> If you explicitly authorize our Google Sheets integration, we read or append rows solely to synchronize WhatsApp contacts, trigger approved template dispatches, and log message delivery statuses as instructed by your automation workflows.
        </li>
      </ul>

      <h3>4.2 Strict Protections, Retention &amp; Revocation for Google User Data</h3>
      <ul>
        <li>
          We do <strong>NOT</strong> sell, rent, or transfer Google user data to any third party, data broker, or external advertising network.
        </li>
        <li>
          We do <strong>NOT</strong> use Google user data to serve third-party personalized, targeted, or interest-based advertisements.
        </li>
        <li>
          We do <strong>NOT</strong> use or transfer Google user data to train generalized artificial intelligence (AI) or machine learning (ML) models, nor do we use Google APIs for generating, processing, or distributing AI-generated Non-Consensual Intimate Imagery (AI NCII) or any prohibited media.
        </li>
        <li>
          <strong>Encrypted Storage &amp; Revocation:</strong> Any Google OAuth refresh tokens stored for optional workspace integrations are encrypted at rest with AES-256-GCM. You may disconnect integrations inside Workspace Settings or revoke {c.product}&apos;s access at any time from your{" "}
          <a href="https://myaccount.google.com/permissions" target="_blank" rel="noreferrer">
            Google Account Permissions
          </a>
          {" "}page; stored tokens are purged immediately upon disconnect and all account records are deleted within 30 days of an account deletion request.
        </li>
        <li>
          <strong>Human Access Restrictions:</strong> No humans at {c.name} have access to your raw Google account data unless: (1) you have provided explicit permission for support troubleshooting, (2) it is necessary for security investigations (such as preventing abuse), or (3) required by applicable law.
        </li>
      </ul>

      <h2>5. Meta Platforms &amp; WhatsApp Cloud API Compliance</h2>
      <p>
        Messaging traffic on {c.product} flows directly through Meta&apos;s official WhatsApp Business Cloud API. We adhere to the{" "}
        <a href="https://business.whatsapp.com/policy" target="_blank" rel="noreferrer">
          WhatsApp Business Policy
        </a>{" "}
        and Meta Developer Platform Terms:
      </p>
      <ul>
        <li>
          <strong>Consent &amp; Opt-In:</strong> You must maintain clear records proving that your recipients explicitly consented to receive WhatsApp messages from your business before dispatching templates.
        </li>
        <li>
          <strong>24-Hour Customer Care Window:</strong> Free-form messaging is permitted exclusively within 24 hours of the customer&apos;s last inbound message. Outbound conversations outside this window require approved Meta message templates.
        </li>
        <li>
          <strong>Prohibited Industries:</strong> We strictly prohibit the transmission of content relating to illegal products, adult entertainment, unregulated pharmaceuticals, deceptive financial schemes, or unsolicited bulk spam.
        </li>
      </ul>

      <h2>6. How We Share and Disclose Information</h2>
      <p>We do not sell, rent, or monetize your personal information. We share data only with:</p>
      <ul>
        <li>
          <strong>Meta Platforms, Inc.:</strong> To deliver WhatsApp, Facebook Page, and Instagram messages via official Graph APIs.
        </li>
        <li>
          <strong>Infrastructure Providers:</strong> Encrypted cloud database hosts, serverless compute platforms, and payment gateways (Razorpay, Cashfree) under strict confidentiality agreements.
        </li>
        <li>
          <strong>Third-Party Integrations You Enable:</strong> Webhooks, CRM tools, or spreadsheet destinations explicitly connected by you.
        </li>
        <li>
          <strong>Legal Authorities:</strong> When strictly required by court orders, applicable law, or regulatory mandates in India.
        </li>
      </ul>

      <h2>7. Data Security and Encryption</h2>
      <p>
        We employ industry-leading safeguards to protect your personal and business records:
      </p>
      <ul>
        <li>All web communications use <strong>TLS 1.3 / HTTPS</strong> transport encryption.</li>
        <li>Meta access tokens, webhook signing secrets, and API credentials are stored <strong>encrypted at rest using AES-256-GCM</strong>.</li>
        <li>Passwords are hashed with cryptographic salt (bcrypt/scrypt).</li>
        <li>Role-based access control (RBAC), multi-tenant logical database isolation, session timeout policies, and sign-in rate limiting prevent unauthorized access.</li>
      </ul>

      <h2>8. Data Retention and Deletion</h2>
      <p>
        We retain your account and billing data for as long as your workspace is active, and for statutory retention periods mandated by Indian tax and GST laws (up to 8 years for tax invoices). Customer content and conversation logs are deleted or anonymized within <strong>30 days</strong> of account termination.
      </p>
      <p>
        You can submit a data deletion request at any time by visiting our dedicated{" "}
        <a href="/data-deletion">Data Deletion Instructions Page</a> or emailing{" "}
        <a href={`mailto:${c.email}`}>{c.email}</a>.
      </p>

      <h2>9. Your Rights</h2>
      <p>
        Under India&apos;s <strong>Digital Personal Data Protection Act, 2023 (DPDPA)</strong>, the EU GDPR, and other applicable data privacy laws, you possess the right to:
      </p>
      <ul>
        <li>Access a summary of personal data processed by us.</li>
        <li>Correct, update, or rectify inaccurate or incomplete records.</li>
        <li>Request the erasure of your personal data.</li>
        <li>Withdraw previously granted consent at any time without retroactive penalty.</li>
        <li>Nominate an authorized representative in the event of incapacity.</li>
      </ul>

      <h2>10. Cookies Policy</h2>
      <p>
        {c.product} uses only strictly necessary first-party cookies for authentication state management, CSRF defense, and workspace routing. We do not use third-party tracking, advertising, or cross-site profiling cookies.
      </p>

      <h2>11. Children&apos;s Privacy</h2>
      <p>
        {c.product} is an enterprise B2B SaaS application. It is not intended for use by persons under 18 years of age.
      </p>

      <h2>12. Grievance Officer and Inquiries</h2>
      <p>
        In accordance with the Information Technology Act, 2000 and the Digital Personal Data Protection Act, 2023, the designated Grievance Officer for {c.product} is:
      </p>
      <div style={{ background: "#f8fafc", border: "1px solid #cbd5e1", borderRadius: 8, padding: "14px 18px", marginTop: 10 }}>
        <strong>Grievance Officer:</strong> {c.grievance}<br />
        <strong>Entity:</strong> {c.name}<br />
        <strong>Address:</strong> {c.address}<br />
        <strong>Email:</strong> <a href={`mailto:${c.email}`}>{c.email}</a> &bull; <a href={`mailto:${c.contactEmail}`}>{c.contactEmail}</a><br />
        <strong>Response Timeframe:</strong> Within 30 calendar days.
      </div>
    </LegalPage>
  )
}
