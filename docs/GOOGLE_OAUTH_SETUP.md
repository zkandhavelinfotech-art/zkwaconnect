# Google OAuth setup

Use the **Web application** OAuth 2.0 client named `Webclient_ZKMetaADS`. Keep its client secret in the protected environment, never in Git.

## Google Auth Platform branding

In **Google Auth Platform → Branding → App domain**, use these public URLs:

- Application home page: `https://zkwaconnect.in`
- Application privacy policy: `https://zkwaconnect.in/privacy`
- Application terms of service: `https://zkwaconnect.in/terms-of-service`

Add `zkwaconnect.in` under **Authorized domains**.

## Google Cloud Console

In **Google Auth Platform → Clients → Webclient_ZKMetaADS**, register these exact **Authorized redirect URIs**:

- `http://localhost:3005/api/auth/callback/google`
- `http://localhost:3002/api/auth/callback/google` (existing ZKWAConnect local port)
- `https://zkwaconnect.in/api/auth/callback/google`
- `https://zkgrowth360.in/api/auth/callback/google`
- `https://zkmetaads.in/api/auth/callback/google`

Add these **Authorized JavaScript origins**:

- `http://localhost:3005`
- `http://localhost:3002`
- `https://zkwaconnect.in`
- `https://zkgrowth360.in`
- `https://zkmetaads.in`

Google compares redirect URIs exactly, including scheme, host, path, and trailing slash. Keep the callback path exactly `/api/auth/callback/google`.

## Environment configuration

Set `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, and `NEXT_PUBLIC_GOOGLE_CLIENT_ID` from the `web` object in the downloaded client JSON. For one production deployment reachable under all three domains, set:

```env
GOOGLE_OAUTH_REDIRECT_URIS=https://zkwaconnect.in/api/auth/callback/google,https://zkgrowth360.in/api/auth/callback/google,https://zkmetaads.in/api/auth/callback/google
```

The app selects the callback matching the host where sign-in began. Keep `GOOGLE_OAUTH_REDIRECT_URI` as the canonical callback used by a single-domain deployment. For separate deployments, set `APP_URL` and `GOOGLE_OAUTH_REDIRECT_URI` to that deployment's domain. The multi-domain setting is optional for a single-domain installation.

For local development, this ZKWAConnect workspace currently uses port 3002; register both localhost ports if another local app uses 3005. The app selects the callback matching the request's local port. Restart Node.js after changing environment variables.

## Consent screen and credentials

Configure the consent screen audience and app details in Google Auth Platform. Google may require verification before accounts outside the test-user list can sign in.

The client secret must remain outside Git. To import a downloaded credentials file into a protected local environment file:

```powershell
node scripts/import-google-oauth.mjs "C:\path\to\client_secret.json" dev
```

For a production environment file used only on a secure host:

```powershell
node scripts/import-google-oauth.mjs "C:\path\to\client_secret.json" production
```

For GoDaddy/cPanel or other managed hosts, use the host's protected environment-variable settings instead of uploading the JSON file. The importer does not print the secret.
