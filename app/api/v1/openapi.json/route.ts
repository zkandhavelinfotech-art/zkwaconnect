import { NextResponse } from "next/server"

export const runtime = "nodejs"

const openApiSpec = {
  openapi: "3.0.3",
  info: {
    title: "ZKWAConnect Official WhatsApp Business REST API",
    version: "5.2.0",
    description: `Official REST API for **ZKWAConnect WhatsApp Business Platform** powered by Meta WhatsApp Cloud API.
    
All endpoints require an API Key supplied via HTTP Header:
\`\`\`http
Authorization: Bearer <api_key>
\`\`\`
or
\`\`\`http
X-API-Key: <api_key>
\`\`\`

Generate and manage API keys under **App Workspace → Settings → Developer & API Keys** (https://zkwaconnect.in/app/developers).`,
    contact: {
      name: "ZKWAConnect Support",
      url: "https://zkwaconnect.in",
      email: "support@zkwaconnect.in",
    },
  },
  servers: [
    {
      url: "https://watsapi.zkwaconnect.in",
      description: "Official WhatsApp REST API Gateway (Production)",
    },
    {
      url: "https://zkwaconnect.in",
      description: "ZKWAConnect Unified Gateway",
    },
    {
      url: "http://localhost:3000",
      description: "Local Development Gateway",
    },
  ],
  security: [
    {
      ApiKeyAuth: [],
    },
  ],
  components: {
    securitySchemes: {
      ApiKeyAuth: {
        type: "apiKey",
        in: "header",
        name: "Authorization",
        description: "Supply your API key with 'Bearer <key>' or directly as 'X-API-Key'.",
      },
    },
    schemas: {
      ErrorResponse: {
        type: "object",
        properties: {
          error: {
            type: "object",
            properties: {
              code: { type: "string", example: "invalid_phone" },
              message: { type: "string", example: "Provide 'phone' with country code, e.g. 919876543210." },
            },
          },
        },
      },
      Contact: {
        type: "object",
        properties: {
          id: { type: "string" },
          phone: { type: "string", example: "919876543210" },
          name: { type: "string", nullable: true, example: "John Doe" },
          email: { type: "string", nullable: true, example: "john@example.com" },
          tags: { type: "array", items: { type: "string" }, example: ["lead", "meta_ads", "high_intent"] },
          attributes: { type: "object", example: { city: "Bengaluru", campaign: "diwali_sale" } },
          createdAt: { type: "string", format: "date-time" },
          updatedAt: { type: "string", format: "date-time" },
        },
      },
      SendMessageRequest: {
        type: "object",
        required: ["phone"],
        properties: {
          phone: { type: "string", example: "919876543210", description: "Recipient phone number with country code without '+', e.g. 919876543210" },
          to: { type: "string", example: "919876543210", description: "Alternative alias for phone" },
          message: { type: "string", example: "Hello! Thank you for your interest in Smeram Naturals." },
          text: {
            oneOf: [
              { type: "string", example: "Hello! Your order has been placed." },
              {
                type: "object",
                properties: {
                  body: { type: "string", example: "Check our store: https://smeramnaturals.com" },
                  preview_url: { type: "boolean", default: true },
                },
              },
            ],
          },
          type: { type: "string", enum: ["text", "image", "document"], default: "text" },
          media_url: { type: "string", format: "uri", example: "https://example.com/brochure.pdf" },
          filename: { type: "string", example: "brochure.pdf" },
          caption: { type: "string", example: "Natural Herbal Skincare Catalog" },
          phone_number_id: { type: "string", example: "106240309139059" },
        },
      },
      SendTemplateRequest: {
        type: "object",
        required: ["phone", "template_name"],
        properties: {
          phone: { type: "string", example: "919876543210" },
          to: { type: "string", example: "919876543210" },
          template_name: { type: "string", example: "welcome_offer_v1" },
          template: {
            oneOf: [
              { type: "string", example: "welcome_offer_v1" },
              {
                type: "object",
                properties: {
                  name: { type: "string", example: "welcome_offer_v1" },
                  language: { type: "string", default: "en" },
                  variables: { type: "array", items: { type: "string" }, example: ["John", "20% OFF"] },
                },
              },
            ],
          },
          language: { type: "string", default: "en", example: "en" },
          variables: { type: "array", items: { type: "string" }, example: ["John", "SMERAM20"] },
          header_media_url: { type: "string", format: "uri", example: "https://example.com/banner.jpg" },
          phone_number_id: { type: "string", example: "106240309139059" },
        },
      },
    },
  },
  paths: {
    "/api/v1/me": {
      get: {
        summary: "Get Current API Key & Organization Info",
        tags: ["Authentication & Profile"],
        responses: {
          200: {
            description: "Authorized organization profile and key permissions",
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  properties: {
                    organization: {
                      type: "object",
                      properties: {
                        id: { type: "string" },
                        name: { type: "string", example: "Smeram Naturals" },
                        slug: { type: "string" },
                      },
                    },
                    key: {
                      type: "object",
                      properties: {
                        id: { type: "string" },
                        name: { type: "string", example: "Production Backend" },
                        permissions: { type: "array", items: { type: "string" }, example: ["*"] },
                      },
                    },
                  },
                },
              },
            },
          },
          401: { description: "Invalid or missing API key" },
        },
      },
    },
    "/api/v1/account": {
      get: {
        summary: "Get WhatsApp Account & Quality Rating",
        tags: ["WhatsApp Business"],
        responses: {
          200: {
            description: "WABA configuration status, phone number ID, and quality tier",
          },
        },
      },
    },
    "/api/v1/contacts": {
      get: {
        summary: "List or Look Up Contacts",
        tags: ["Contacts & Audiences"],
        parameters: [
          { name: "phone", in: "query", schema: { type: "string" }, description: "Specific phone number to fetch" },
          { name: "tag", in: "query", schema: { type: "string" }, description: "Filter by tag (e.g. meta_ads)" },
          { name: "page", in: "query", schema: { type: "integer", default: 1 }, description: "Pagination page" },
        ],
        responses: {
          200: {
            description: "List of contacts",
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  properties: {
                    data: { type: "array", items: { $ref: "#/components/schemas/Contact" } },
                    page: { type: "integer" },
                    page_size: { type: "integer" },
                    total: { type: "integer" },
                  },
                },
              },
            },
          },
        },
      },
      POST: {
        summary: "Create or Update Contact",
        tags: ["Contacts & Audiences"],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["phone"],
                properties: {
                  phone: { type: "string", example: "919876543210" },
                  name: { type: "string", example: "Priya Sharma" },
                  email: { type: "string", example: "priya@example.com" },
                  tags: { type: "array", items: { type: "string" }, example: ["meta_ads_lead", "skincare"] },
                  attributes: { type: "object", example: { preferred_product: "kumkumadi_oil" } },
                },
              },
            },
          },
        },
        responses: {
          200: { description: "Contact updated" },
          201: { description: "Contact created" },
        },
      },
    },
    "/api/v1/messages/send": {
      post: {
        summary: "Send WhatsApp Direct Message (Text/Media)",
        description: "Sends a direct text or media message within active 24-hour service conversation window.",
        tags: ["Messages"],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: { $ref: "#/components/schemas/SendMessageRequest" },
            },
          },
        },
        responses: {
          200: { description: "Message queued or sent successfully" },
          422: { description: "Validation error (invalid phone or missing parameters)" },
        },
      },
    },
    "/api/v1/messages/template": {
      post: {
        summary: "Send Approved WhatsApp Template Message",
        description: "Sends an approved Meta template message. Bypasses the 24-hour customer service window.",
        tags: ["Messages"],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: { $ref: "#/components/schemas/SendTemplateRequest" },
            },
          },
        },
        responses: {
          200: { description: "Template message delivered" },
          422: { description: "Validation or template variable mismatch" },
        },
      },
    },
    "/api/v1/templates": {
      get: {
        summary: "List Approved WhatsApp Templates",
        tags: ["Templates"],
        responses: {
          200: {
            description: "List of approved templates and expected variable slots",
          },
        },
      },
    },
    "/api/v1/webhooks": {
      get: {
        summary: "List Registered Outbound Webhook Endpoints",
        tags: ["Webhooks"],
        responses: { 200: { description: "List of active webhooks" } },
      },
      post: {
        summary: "Register New Webhook Endpoint",
        tags: ["Webhooks"],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["url", "events"],
                properties: {
                  url: { type: "string", format: "uri", example: "https://your-crm.com/api/zkwa-hook" },
                  events: {
                    type: "array",
                    items: { type: "string" },
                    example: ["message.received", "message.delivered", "message.read", "contact.created"],
                  },
                },
              },
            },
          },
        },
        responses: { 201: { description: "Webhook registered" } },
      },
    },
    "/api/v1/usage": {
      get: {
        summary: "Get API Usage & Monthly Quota Statistics",
        tags: ["Usage & Analytics"],
        responses: { 200: { description: "Usage report" } },
      },
    },
  },
}

export async function GET() {
  return NextResponse.json(openApiSpec, {
    headers: {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET, OPTIONS",
      "Cache-Control": "public, max-age=3600, s-maxage=3600",
    },
  })
}
