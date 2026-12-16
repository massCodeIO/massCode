---
title: Authorization
description: "Configure inherited, Bearer, Basic, API key, OAuth 2.0, and AWS Signature v4 authentication for HTTP requests and collections."
---

# Authorization

Use **Auth** on a request, collection, or nested folder to choose how it authenticates. Put common credentials on the collection and choose **Inherit from parent** in its children to avoid repeating them.

## Choose an auth method

| Method | Fields and outgoing behavior |
| --- | --- |
| **None** | Adds no generated authentication. On a child, this explicitly stops parent auth inheritance. |
| **Inherit from parent** | Uses the effective parent collection/folder auth. The editor identifies the inherited source. With no parent auth, it resolves to None. |
| **Bearer Token** | Enter a token; massCode creates `Authorization: Bearer …`. Enter the token only, without another `Bearer` prefix. |
| **Basic Auth** | Enter username and password; massCode encodes them into the HTTP Basic `Authorization` header. Base64 encoding is not encryption: use HTTPS. |
| **API Key** | Enter the key name, its value, and choose **Header** or **Query** placement. Use the exact name required by the API, such as `X-API-Key`. |
| **OAuth 2.0** | Configure **Client Credentials** or **Authorization Code (PKCE)** on a collection, folder, or request. Obtained tokens stay in the temporary HTTP session and are never written to the vault. |
| **AWS Signature v4** | Enter **Access Key ID**, **Secret Access Key**, **AWS Region**, **Service Name**, and optional **Session Token**. massCode signs outgoing requests with `Authorization`, `X-Amz-Date`, `X-Amz-Content-Sha256`, and optional `X-Amz-Security-Token`. |

A top-level collection has no parent to inherit from. A nested folder or request can inherit, choose its own auth, or select None. Auth is one effective method, not a stack of the collection's and request's methods.

<img class="screenshot" :src="withBase('/http-auth-inheritance.png')" alt="Request Auth tab using Inherit from parent for the Northstar API">

## Reuse a secret token

1. Open the environment manager and create a [secret variable](./environments#secret-variables) named `apiToken`.
2. Select that environment.
3. On the collection's **Auth** tab, select Bearer Token and enter <code v-pre>{{apiToken}}</code>.
4. Save the collection. On each child request, choose **Inherit from parent** and save it.
5. Send one request and inspect the response. Use the Variables inspector to check which scope supplies `apiToken` if authorization fails.

The same variable syntax works in Basic credentials and API key fields. Request previews mask secrets and Session values. Sending uses real values.

## Explicit headers and query parameters

Avoid configuring the same credential in both Auth and a manually entered `Authorization` header. Conflicting values can produce unexpected authentication; inspect the outgoing header in [Console](./debugging#console). **None** does not delete headers you entered manually or cookies from the cookie jar.

For API keys, the generated entry replaces existing entries with the same name in the chosen location (case-insensitive for headers, exact name for query parameters). Check the selected placement before sending. The API's documentation determines whether it expects a header, a query parameter, a token prefix, or a completely different mechanism.

## OAuth 2.0

massCode supports **Client Credentials** and **Authorization Code (PKCE)** at the collection, folder, or request level. Set up OAuth 2.0 on a collection or folder and choose **Inherit from parent** in child requests to share one configuration and token session.

<img class="screenshot" :src="withBase('/http-oauth2.png')" alt="OAuth 2.0 Client Credentials configuration with an active session token and masked request preview">

### Client Credentials

Use **Client Credentials** for service-to-service APIs that issue tokens directly from a client ID and secret:

1. On the **Auth** tab, select **OAuth 2.0** and set **Grant Type** to **Client Credentials**.
2. Enter **Access Token URL** and **Client ID**.
3. Enter **Client Secret** (prefer a secret environment variable such as <code v-pre>{{CLIENT_SECRET}}</code>) and optional **Scope**.
4. Click **Get New Access Token**, or send directly—massCode automatically fetches or refreshes the token when it is missing or expired across HTTP **Send**, GraphQL schema introspection, and WebSocket **Connect**.

### Authorization Code (PKCE)

Use **Authorization Code (PKCE)** for interactive sign-in flows in your browser:

1. Select **OAuth 2.0** and set **Grant Type** to **Authorization Code (PKCE)**.
2. Enter **Authorization URL**, **Access Token URL**, and **Client ID** (plus optional **Client Secret (optional)** and **Scope**).
3. Configure **Redirect URI**:
   - Leave it empty to start a temporary local loopback listener (`http://127.0.0.1:<port>/oauth/callback`).
   - Enter an explicit `http://127.0.0.1` or `http://localhost` callback URL if your provider requires a fixed port and path.
   - Click **Use `masscode://oauth/callback`** to return through massCode's registered deep-link scheme.
4. Click **Get New Access Token** to open your system browser with an `S256` PKCE challenge. Click **Cancel** in the status bar to abort while waiting.

If you send a request configured for PKCE without an active token, massCode asks you to click **Get New Access Token** first. When the provider returns a refresh token, expired tokens refresh automatically before sending.

### Token status and Advanced options

The status card below the form shows whether a token is active (`No active token in session`, `Access token active (expires in …)`, or `Access token expired`), names the target session variable, and lets you trigger **Get New Access Token**, **Refresh Token** (when a refresh token is held in memory), **Clear Token**, or **Cancel**.

Expand **Advanced** to customize how credentials and tokens are sent:

- **Client Authentication**: `Send in request body` (default) or `Send as Basic Auth header`.
- **Audience**: optional API `audience` parameter sent with token requests.
- **Header Prefix**: authorization header scheme prefix (default `Bearer`).
- **Session Variable**: session variable name that stores the obtained access token (default `oauth2_access_token`; also accepts <code v-pre>{{variable}}</code> templates).

### Session storage & masking

OAuth 2.0 settings (including client IDs and URLs) are saved in the vault, so use secret variables for credentials such as client secrets. Obtained access tokens live only in the temporary HTTP Session (<code v-pre>{{oauth2_access_token}}</code> by default), are masked in request previews, history, Console, and AI traces, and are cleared when switching environments, switching vaults, or clearing Session. Refresh tokens and expiration metadata stay in app memory only.

## AWS Signature v4

Use **AWS Signature v4** to sign requests for Amazon S3, API Gateway (`execute-api`), STS, or compatible S3/IAM services at the collection, folder, or request level:

<img class="screenshot" :src="withBase('/http-aws-sigv4.png')" alt="AWS Signature v4 configuration with signed request response in massCode">

1. On the **Auth** tab, select **AWS Signature v4**.
2. Enter **Access Key ID**, **Secret Access Key**, **AWS Region** (for example `us-east-1`), and **Service Name** (for example `s3`, `execute-api`, or `sts`).
3. Optionally enter **Session Token (optional)** when authenticating with temporary STS credentials.
4. Prefer secret environment variables such as <code v-pre>{{AWS_ACCESS_KEY_ID}}</code>, <code v-pre>{{AWS_SECRET_ACCESS_KEY}}</code>, and <code v-pre>{{AWS_SESSION_TOKEN}}</code> instead of literal credentials in the vault.

When sending, massCode computes the canonical request and HMAC-SHA256 signature after variable interpolation and body serialization, adding `Authorization`, `X-Amz-Date`, `X-Amz-Content-Sha256`, and `X-Amz-Security-Token` (when **Session Token** is set). If you add an explicit `X-Amz-Content-Sha256` header (such as `UNSIGNED-PAYLOAD`), massCode preserves and signs with your value instead of hashing the payload. Request previews display placeholder markers for computed values and never expose **Secret Access Key**.

## Unsupported auth workflows

The Auth editor does not support OAuth 2.0 Password (ROPC) or Implicit grants, Digest, NTLM, or client-certificate management. For custom login endpoints that return a token in JSON or headers, you can also use [response extraction](./tests#pass-a-login-token-to-another-request) to pass values between requests.

::: warning Credentials in saved content
Literal values in request and collection auth, headers, query parameters, or bodies are plain text in the vault. Use secret variables for reusable credentials. The live response, Console, and script logs may show actual data; review them before copying or sharing.
:::

<script setup>
import { withBase } from 'vitepress'
</script>
