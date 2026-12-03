# Google OAuth setup

The supplied client file is a Google **Web application** client, which is correct for ZKWAConnect. It currently has no registered redirect URIs. Google must be configured before any deployment can sign users in.

## Required Google Cloud Console entries

Open **Google Cloud Console → APIs & Services → Credentials → the supplied OAuth 2.0 Client ID → Authorized redirect URIs**, then add exactly:

- `http://localhost:3005/api/auth/callback/google` for local development
- `https://watsapp.zkwaconnect.in/api/auth/callback/google` for live client-app sign-in

The app deliberately uses the client-app callback for sign-in started from `zkwaconnect.in`; the authenticated session cookie is shared only between approved `*.zkwaconnect.in` production hosts. Do not add `https://localhost:3000/...`: it is neither the configured local port nor a valid production callback.

Also add the live marketing/client origins under **Authorized JavaScript origins** if Google requires them:

- `https://zkwaconnect.in`
- `https://watsapp.zkwaconnect.in`

Set the OAuth consent screen to the appropriate production audience, publish it when ready, and add the privacy-policy and terms URLs. Google may require verification depending on the audience and requested scopes.

## Import credentials without committing them

The client secret must remain outside Git. To configure local development, run:

```powershell
node scripts/import-google-oauth.mjs "C:\path\to\client_secret_….json" dev
```

For a production environment file used only on a secure host:

```powershell
node scripts/import-google-oauth.mjs "C:\path\to\client_secret_….json" production
```

For GoDaddy/cPanel/other managed hosts, set the four values in the host's protected environment-variable facility rather than uploading the JSON client file:

- `GOOGLE_CLIENT_ID`
- `GOOGLE_CLIENT_SECRET`
- `NEXT_PUBLIC_GOOGLE_CLIENT_ID`
- `GOOGLE_OAUTH_REDIRECT_URI=https://watsapp.zkwaconnect.in/api/auth/callback/google`

Restart the Node.js application after changing environment variables. The importer never prints the secret.
