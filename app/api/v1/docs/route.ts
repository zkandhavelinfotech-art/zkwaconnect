export const runtime = "nodejs"

export async function GET() {
  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>ZKWAConnect Official WhatsApp Business REST API — Swagger Docs</title>
  <link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/swagger-ui-dist@5.11.0/swagger-ui.css" />
  <link rel="icon" type="image/png" href="/favicon.ico" />
  <style>
    body {
      margin: 0;
      padding: 0;
      background-color: #0b0f19;
      color: #f1f5f9;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
    }
    .zk-header {
      background: linear-gradient(135deg, #0b132b 0%, #1c2541 100%);
      border-bottom: 1px solid rgba(255, 255, 255, 0.1);
      padding: 16px 24px;
      display: flex;
      align-items: center;
      justify-content: space-between;
    }
    .zk-brand {
      display: flex;
      align-items: center;
      gap: 12px;
    }
    .zk-logo {
      width: 32px;
      height: 32px;
      background: #10b981;
      border-radius: 8px;
      display: flex;
      align-items: center;
      justify-content: center;
      font-weight: bold;
      color: #000;
      font-size: 18px;
    }
    .zk-title {
      font-size: 18px;
      font-weight: 700;
      color: #fff;
      letter-spacing: -0.5px;
    }
    .zk-subtitle {
      font-size: 12px;
      color: #94a3b8;
    }
    .zk-links {
      display: flex;
      gap: 12px;
      align-items: center;
    }
    .zk-link {
      color: #38bdf8;
      text-decoration: none;
      font-size: 13px;
      font-weight: 500;
      padding: 6px 12px;
      border-radius: 6px;
      background: rgba(56, 189, 248, 0.1);
      transition: all 0.2s;
    }
    .zk-link:hover {
      background: rgba(56, 189, 248, 0.2);
    }
    #swagger-ui {
      max-width: 1280px;
      margin: 0 auto;
      padding: 24px 16px;
    }
    /* Harmonize Swagger UI */
    .swagger-ui {
      filter: invert(88%) hue-rotate(180deg);
    }
    .swagger-ui .topbar { display: none !important; }
    .swagger-ui .info { margin: 20px 0; }
    .swagger-ui .scheme-container { background: transparent; box-shadow: none; }
  </style>
</head>
<body>
  <header class="zk-header">
    <div class="zk-brand">
      <div class="zk-logo">ZK</div>
      <div>
        <div class="zk-title">ZKWAConnect Official WhatsApp Business REST API</div>
        <div class="zk-subtitle">Official Interactive Swagger / OpenAPI Specification (v1)</div>
      </div>
    </div>
    <div class="zk-links">
      <a class="zk-link" href="/app/developers" target="_blank">Get API Key</a>
      <a class="zk-link" href="/api/v1/openapi.json" target="_blank">OpenAPI JSON</a>
      <a class="zk-link" href="https://zkwaconnect.in" target="_blank">ZKWAConnect.in</a>
    </div>
  </header>

  <div id="swagger-ui"></div>

  <script src="https://cdn.jsdelivr.net/npm/swagger-ui-dist@5.11.0/swagger-ui-bundle.js"></script>
  <script src="https://cdn.jsdelivr.net/npm/swagger-ui-dist@5.11.0/swagger-ui-standalone-preset.js"></script>
  <script>
    window.onload = function() {
      window.ui = SwaggerUIBundle({
        url: "/api/v1/openapi.json",
        dom_id: '#swagger-ui',
        deepLinking: true,
        presets: [
          SwaggerUIBundle.presets.apis,
          SwaggerUIStandalonePreset
        ],
        plugins: [
          SwaggerUIBundle.plugins.DownloadUrl
        ],
        layout: "BaseLayout",
        defaultModelsExpandDepth: 1,
        defaultModelExpandDepth: 1,
        docExpansion: "list",
        filter: true,
        persistAuthorization: true,
      });
    };
  </script>
</body>
</html>`

  return new Response(html, {
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "public, max-age=3600, s-maxage=3600",
    },
  })
}
