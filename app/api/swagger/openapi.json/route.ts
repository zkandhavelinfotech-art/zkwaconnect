import { NextResponse } from "next/server"

export const dynamic = "force-static"

const apiKeySecurity = [{ apiKey: [] }]

const errorResponse = {
  description: "Request failed",
  content: {
    "application/json": {
      schema: {
        type: "object",
        properties: {
          error: {
            type: "object",
            properties: {
              code: { type: "string" },
              message: { type: "string" },
            },
          },
        },
      },
    },
  },
}

export async function GET(request: Request) {
  const requestUrl = new URL(request.url)
  const origin = requestUrl.origin

  return NextResponse.json({
    openapi: "3.1.0",
    info: {
      title: "ZKWAConnect WhatsApp Business API",
      version: "1.1.0",
      description:
        "Versioned REST API for contacts, WhatsApp messages, approved templates, usage, and HMAC-signed outbound webhooks. Create API keys in the client dashboard under Developers. For every write, send a unique Idempotency-Key; safely retry the exact request for 24 hours.",
      contact: { name: "ZKWAConnect Support", email: "support@zkwaconnect.in" },
    },
    servers: [
      { url: `${origin}/api/v1`, description: "Current server" },
      { url: "https://watsapi.zkwaconnect.in/api/v1", description: "Production API" },
    ],
    tags: [
      { name: "Account" },
      { name: "Contacts" },
      { name: "Messages" },
      { name: "Templates" },
      { name: "Webhooks" },
    ],
    components: {
      securitySchemes: {
        apiKey: {
          type: "apiKey",
          in: "header",
          name: "X-API-Key",
          description: "Workspace API key generated in the ZKWAConnect client dashboard.",
        },
      },
      schemas: {
        ContactInput: {
          type: "object",
          required: ["phone"],
          properties: {
            phone: { type: "string", example: "919876543210" },
            name: { type: "string", example: "Priya" },
            email: { type: "string", format: "email" },
            tags: { type: "array", items: { type: "string" } },
            opted_in: { type: "boolean" },
          },
        },
      },
      parameters: {
        IdempotencyKey: { name: "Idempotency-Key", in: "header", required: false, description: "8–255 character client-generated key. Replaying the identical write returns the original response for 24 hours; reusing it with different input returns 409.", schema: { type: "string", minLength: 8, maxLength: 255 } },
      },
    },
    security: apiKeySecurity,
    paths: {
      "/me": {
        get: {
          tags: ["Account"],
          summary: "Get the API key's workspace and connected numbers",
          responses: { "200": { description: "Workspace details" }, "401": errorResponse },
        },
      },
      "/usage": {
        get: {
          tags: ["Account"],
          summary: "Get message and API usage",
          responses: { "200": { description: "Usage and rate limits" }, "401": errorResponse },
        },
      },
      "/contacts": {
        get: {
          tags: ["Contacts"],
          summary: "List or find contacts",
          parameters: [
            { name: "phone", in: "query", schema: { type: "string" } },
            { name: "tag", in: "query", schema: { type: "string" } },
            { name: "page", in: "query", schema: { type: "integer", minimum: 1, default: 1 } },
          ],
          responses: { "200": { description: "Contact list or contact" }, "401": errorResponse },
        },
        post: {
          tags: ["Contacts"],
          summary: "Create or update a contact",
          parameters: [{ $ref: "#/components/parameters/IdempotencyKey" }],
          requestBody: {
            required: true,
            content: { "application/json": { schema: { $ref: "#/components/schemas/ContactInput" } } },
          },
          responses: { "201": { description: "Contact created" }, "200": { description: "Contact updated" }, "422": errorResponse },
        },
      },
      "/messages/send": {
        post: {
          tags: ["Messages"],
          summary: "Send a message inside the 24-hour customer service window",
          parameters: [{ $ref: "#/components/parameters/IdempotencyKey" }],
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  required: ["to", "text"],
                  properties: {
                    to: { type: "string", example: "919876543210" },
                    text: { type: "string", example: "Hello from ZKWAConnect" },
                    type: { type: "string", enum: ["text", "image", "document"], default: "text" },
                    media_url: { type: "string", format: "uri" },
                    caption: { type: "string" },
                    filename: { type: "string" },
                    phone_number_id: { type: "string" },
                  },
                },
              },
            },
          },
          responses: { "201": { description: "Message accepted" }, "409": errorResponse, "422": errorResponse },
        },
      },
      "/messages/template": {
        post: {
          tags: ["Messages"],
          summary: "Send an approved WhatsApp template",
          parameters: [{ $ref: "#/components/parameters/IdempotencyKey" }],
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  required: ["to", "template_name"],
                  properties: {
                    to: { type: "string", example: "919876543210" },
                    template_name: { type: "string", example: "order_update" },
                    language: { type: "string", default: "en" },
                    variables: { type: "array", items: { type: "string" } },
                    header_media_url: { type: "string", format: "uri" },
                    phone_number_id: { type: "string" },
                  },
                },
              },
            },
          },
          responses: { "201": { description: "Template message accepted" }, "404": errorResponse, "422": errorResponse },
        },
      },
      "/templates": {
        get: {
          tags: ["Templates"],
          summary: "List approved templates",
          responses: { "200": { description: "Approved templates" }, "401": errorResponse },
        },
      },
      "/webhooks": {
        get: {
          tags: ["Webhooks"],
          summary: "List outbound webhook endpoints",
          responses: { "200": { description: "Webhook endpoints" }, "401": errorResponse },
        },
        post: {
          tags: ["Webhooks"],
          summary: "Register an outbound webhook endpoint",
          parameters: [{ $ref: "#/components/parameters/IdempotencyKey" }],
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  required: ["url", "events"],
                  properties: {
                    url: { type: "string", format: "uri", example: "https://example.com/whatsapp-events" },
                    events: { type: "array", items: { type: "string" } },
                    description: { type: "string" },
                  },
                },
              },
            },
          },
          responses: { "201": { description: "Webhook created; response includes its signing secret" }, "422": errorResponse },
        },
      },
    },
  })
}
