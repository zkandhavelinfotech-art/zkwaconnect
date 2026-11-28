export const runtime = "nodejs"

export async function GET() {
  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>ZKWAConnect Official WhatsApp Business REST API — Swagger Docs</title>
  <link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/swagger-ui-dist@5.11.0/swagger-ui.css" />
  <link rel="icon" type="image/x-icon" href="/icons/favicon.ico" />
  <style>
    body {
      margin: 0;
      padding: 0;
      background-color: #0b141a;
      color: #f1f5f9;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
    }
    .zk-header {
      background: linear-gradient(135deg, #054640 0%, #075E54 100%);
      border-bottom: 1.5px solid rgba(37, 211, 102, 0.3);
      padding: 16px 28px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      flex-wrap: wrap;
      gap: 16px;
      box-shadow: 0 4px 16px rgba(0, 0, 0, 0.4);
    }
    .zk-brand {
      display: flex;
      align-items: center;
      gap: 14px;
    }
    .zk-logo {
      width: 38px;
      height: 38px;
      background: linear-gradient(145deg, #128C7E, #075E54);
      border: 2px solid rgba(255, 255, 255, 0.25);
      border-radius: 10px;
      display: flex;
      align-items: center;
      justify-content: center;
      font-weight: 900;
      font-size: 20px;
      box-shadow: 0 2px 8px rgba(0, 0, 0, 0.2);
    }
    .zk-title {
      font-size: 19px;
      font-weight: 700;
      color: #ffffff;
      letter-spacing: -0.3px;
    }
    .zk-subtitle {
      font-size: 12px;
      color: #a7f3d0;
      margin-top: 2px;
    }
    .zk-links {
      display: flex;
      gap: 10px;
      align-items: center;
      flex-wrap: wrap;
    }
    .zk-link {
      color: #fff;
      text-decoration: none;
      font-size: 12.5px;
      font-weight: 600;
      padding: 7px 14px;
      border-radius: 8px;
      background: rgba(0, 0, 0, 0.25);
      border: 1px solid rgba(255, 255, 255, 0.15);
      transition: all 0.2s ease;
    }
    .zk-link:hover {
      background: rgba(37, 211, 102, 0.2);
      border-color: #25D366;
      color: #25D366;
    }
    .zk-link-primary {
      background: #25D366;
      border-color: #25D366;
      color: #054640;
      font-weight: 700;
    }
    .zk-link-primary:hover {
      background: #20ba5a;
      border-color: #20ba5a;
      color: #032d28;
    }
    #swagger-ui {
      max-width: 1320px;
      margin: 0 auto;
      padding: 24px 20px 60px;
    }
    /* Elegant Dark-themed Swagger UI */
    .swagger-ui {
      filter: invert(88%) hue-rotate(180deg);
    }
    .swagger-ui .topbar { display: none !important; }
    .swagger-ui .info { margin: 20px 0; }
    .swagger-ui .scheme-container { background: transparent; box-shadow: none; border-bottom: 1px solid #334155; }
    .swagger-ui .btn.authorize {
      background-color: #059669;
      border-color: #059669;
      color: #ffffff;
    }
  </style>
</head>
<body>
  <header class="zk-header">
    <div class="zk-brand">
      <div class="zk-logo">
        <span style="color:#fff">Z</span><span style="color:#25D366">K</span>
      </div>
      <div>
        <div class="zk-title">ZKWAConnect WhatsApp Business REST API</div>
        <div class="zk-subtitle">Official Meta Cloud API Gateway • Interactive OpenAPI 3.0 Documentation</div>
      </div>
    </div>
    <div class="zk-links">
      <a class="zk-link zk-link-primary" href="/app/developers" target="_blank">🔑 Get API Key</a>
      <a class="zk-link" href="/api/v1/openapi.json" target="_blank">📜 OpenAPI JSON</a>
      <a class="zk-link" href="https://zkwaconnect.in" target="_blank">🌐 ZKWAConnect.in</a>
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
