import type { Metadata } from "next"
import { LegalPage, company } from "@/components/LegalPage"

export const metadata: Metadata = {
  title: "Terms of Service · ZKWAConnect (WhatsApp Business API Platform)",
  description: "Official Terms of Service and End-User Agreement for ZKWAConnect by Zkandhavel Infotech Private Limited.",
}

export default function TermsPage() {
  const c = company()
  return (
    <LegalPage
      title="Terms of Service"
      intro={`These Terms of Service ("Terms", "Agreement") constitute a legally binding contract between your business ("Customer", "you", or "your") and ${c.name} ("Company", "we", "us", or "our") governing your access to and use of ${c.product} ("Platform", "Service") at ${c.site} and related application domains.`}
    >
      <h2>1. The Service and Scope</h2>
      <p>
        <strong>{c.product}</strong> provides software tools and middleware integrating with the official <strong>WhatsApp Business Platform (Cloud API)</strong> and Meta family of apps. Features include a multi-agent team inbox, automated broadcast dispatchers, interactive message template builders, chatbot flow automations, contact management, analytics dashboards, and productivity integrations (including Google Workspace and Google Sheets).
      </p>
      <p>
        {c.product} is operated as an independent software provider. WhatsApp and Meta are registered trademarks of Meta Platforms, Inc. Google is a registered trademark of Google LLC.
      </p>

      <h2>2. Eligibility and Account Responsibilities</h2>
      <ul>
        <li>
          <strong>Commercial Capacity:</strong> You must represent a legitimate business entity and possess the legal authority to bind that entity to this Agreement. You must be at least 18 years of age.
        </li>
        <li>
          <strong>Account Security:</strong> You are responsible for safeguarding login credentials, multi-factor authentication (2FA) secrets, and API keys. Any activity initiated under your workspace credentials will be deemed authorized by you.
        </li>
        <li>
          <strong>Accurate Details:</strong> You agree to provide true, current, and complete corporate information, including official business name, GSTIN (where applicable), and verified billing contact information.
        </li>
      </ul>

      <h2>3. Google Sign-In and Third-Party Integrations</h2>
      <p>
        {c.product} offers optional authentication via <strong>Google Sign-In</strong> and productivity workflows connecting Google APIs:
      </p>
      <ul>
        <li>
          When using Google Sign-In or Google APIs, you agree to comply with the{" "}
          <a href="https://developers.google.com/terms" target="_blank" rel="noreferrer">
            Google APIs Terms of Service
          </a>{" "}
          and Google&apos;s Acceptable Use Policies.
        </li>
        <li>
          Our handling of information received through Google APIs complies strictly with the{" "}
          <a href="https://developers.google.com/terms/api-services-user-data-policy" target="_blank" rel="noreferrer">
            Google API Services User Data Policy
          </a>
          , as detailed in our <a href="/privacy">Privacy Policy</a>.
        </li>
        <li>
          You may revoke Google account access at any time via your Google Account Security dashboard or workspace settings.
        </li>
      </ul>

      <h2>4. Compliance with Meta &amp; WhatsApp Business Policies</h2>
      <p>
        As a condition of using WhatsApp Business messaging through {c.product}, you explicitly agree to comply with:
      </p>
      <ul>
        <li>
          The official{" "}
          <a href="https://business.whatsapp.com/policy" target="_blank" rel="noreferrer">
            WhatsApp Business Policy
          </a>{" "}
          and WhatsApp Commerce Policy.
        </li>
        <li>
          <strong>Mandatory Opt-In Consent:</strong> You must obtain active, verifiable opt-in consent from end-users before sending them any proactive template messages.
        </li>
        <li>
          <strong>Immediate Opt-Out Honor:</strong> If an end-user requests to stop receiving messages (e.g., replies &quot;STOP&quot;, &quot;UNSUBSCRIBE&quot;), you must immediately cease marketing communications to that number.
        </li>
        <li>
          <strong>Prohibited Content:</strong> You may not transmit spam, pyramid schemes, counterfeit goods, unlicensed medical supplies, adult media, gambling promotions, or abusive harassment.
        </li>
        <li>
          <strong>Meta Operational Authority:</strong> Meta independently evaluates template submissions, enforces 24-hour customer service windows, assigns phone number quality ratings, and retains sole discretion to throttle or suspend non-compliant phone numbers. We are not liable for Meta-enforced rate limits, suspensions, or pricing changes.
        </li>
      </ul>

      <h2>5. Subscription Plans, Billing &amp; WhatsApp Charges</h2>
      <ul>
        <li>
          <strong>Platform Subscription Fees:</strong> Software access is billed in advance on a recurring monthly or annual basis in Indian Rupees (INR) plus applicable GST.
        </li>
        <li>
          <strong>Meta Conversation Fees:</strong> WhatsApp Cloud API conversation charges (Utility, Authentication, Marketing, and Service conversations) are determined by Meta Platforms. Depending on your configuration, these charges are billed directly by Meta or deducted from your prepaid {c.product} messaging wallet at published rates.
        </li>
        <li>
          <strong>Free Trial:</strong> New workspaces receive a 7-day complimentary evaluation period. Upon trial conclusion, paid messaging features pause until an active plan is selected.
        </li>
        <li>
          <strong>Refunds:</strong> All payments are governed by our official <a href="/refund-policy">Refund &amp; Cancellation Policy</a>.
        </li>
      </ul>

      <h2>6. Intellectual Property &amp; Customer Data</h2>
      <ul>
        <li>
          <strong>Customer Ownership:</strong> You retain all right, title, and interest in your customer contact lists, conversational content, trade secrets, and uploaded media. You grant us a limited, worldwide license solely to host, transmit, and process your data to deliver the Service.
        </li>
        <li>
          <strong>Platform Ownership:</strong> All proprietary software, user interfaces, branding, trademarks, code, algorithms, and documentation comprising {c.product} remain the exclusive property of {c.name}.
        </li>
      </ul>

      <h2>7. Acceptable Use and Restrictions</h2>
      <p>You agree not to:</p>
      <ul>
        <li>Reverse engineer, decompile, disassemble, or derive source code from {c.product}.</li>
        <li>Bypass platform rate limits, security barriers, or tenant isolation controls.</li>
        <li>Use automated scripts or scrapers to harvest data without authorization.</li>
        <li>Use the Service or any connected Google APIs to generate, process, store, or distribute AI-generated Non-Consensual Intimate Imagery (AI NCII), illegal media, harassment, or deceptive spam.</li>
        <li>Resell, sublicense, or rent the platform to third parties without an authorized Partner / Agency Agreement.</li>
      </ul>

      <h2>8. Disclaimer of Warranties</h2>
      <p>
        {c.product} is provided on an &quot;AS IS&quot; and &quot;AS AVAILABLE&quot; basis without warranties of any kind, whether express or implied. While we strive for 99.9% platform availability, we do not guarantee uninterrupted or error-free operation, particularly during upstream outages of Meta Cloud API or internet backbone carriers.
      </p>

      <h2>9. Limitation of Liability</h2>
      <p>
        To the maximum extent permitted by applicable Indian law, in no event shall {c.name}, its directors, employees, or affiliates be liable for indirect, incidental, punitive, or consequential damages (including lost profits, lost revenue, or business interruption). Our total aggregate liability under this Agreement shall not exceed the subscription fees paid by you to us in the three (3) months preceding the event giving rise to liability.
      </p>

      <h2>10. Term, Suspension, and Termination</h2>
      <ul>
        <li>You may terminate your account at any time through the Billing portal or by contacting support.</li>
        <li>We reserve the right to suspend or terminate access immediately if you violate Meta&apos;s WhatsApp Business Policy, fail to remediate non-payment, or present a platform security risk.</li>
        <li>Upon termination, your right to access the Service ends immediately. Data will be retained and deleted in accordance with our <a href="/privacy">Privacy Policy</a>.</li>
      </ul>

      <h2>11. Governing Law and Dispute Resolution</h2>
      <p>
        This Agreement is governed by the laws of India. Any dispute, controversy, or claim arising out of or relating to this contract shall be submitted to the exclusive jurisdiction of the competent courts in {c.jurisdiction}.
      </p>

      <h2>12. Contact Information</h2>
      <p>For questions or notices regarding these Terms, please contact:</p>
      <div style={{ background: "#f8fafc", border: "1px solid #cbd5e1", borderRadius: 8, padding: "14px 18px", marginTop: 10 }}>
        <strong>Legal Department:</strong> {c.name}<br />
        <strong>Application:</strong> {c.product} ({c.site})<br />
        <strong>Address:</strong> {c.address}<br />
        <strong>Email:</strong> <a href={`mailto:${c.email}`}>{c.email}</a> &bull; <a href={`mailto:${c.contactEmail}`}>{c.contactEmail}</a>
      </div>
    </LegalPage>
  )
}
