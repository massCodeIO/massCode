---
title: Authorization
description: "Configure inherited, Bearer, Basic, API key, and OAuth 2.0 authentication for HTTP requests and collections."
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

massCode supports **Client Credentials** and **Authorization Code with PKCE** at the collection, folder, or request level.

- **Client Credentials**: configure **Access Token URL**, **Client ID**, **Client Secret** (prefer a secret environment variable such as <code v-pre>{{clientSecret}}</code>), and optional **Scope** / **Audience**. Click **Get New Access Token**, or send the request directly—massCode automatically fetches or refreshes the token when missing or expired.
- **Authorization Code (PKCE)**: configure **Authorization URL**, **Access Token URL**, and **Client ID** (plus optional **Client Secret** and **Scope**). Click **Get New Access Token** to open your system browser with an `S256` PKCE challenge. Leave **Redirect URI** empty to listen on a temporary local loopback address (`http://127.0.0.1:<port>/oauth/callback`), or use `masscode://oauth/callback` to return through the registered deep-link scheme.
- **Session storage & masking**: obtained access tokens are stored only in the active HTTP session (`{{oauth2_access_token}}` by default, configurable under **Advanced → Session Variable**), are masked in request previews, history, console logs, and AI traces, and are cleared when switching environments or clearing the session. Refresh tokens and expiration metadata stay in main-process memory only.

## Unsupported auth workflows

The Auth editor has no Digest, NTLM, AWS signing, or client-certificate manager. For custom login endpoints that return a token in JSON or headers, you can also use [response extraction](./tests#pass-a-login-token-to-another-request) to pass values between requests.

::: warning Credentials in saved content
Literal values in request and collection auth, headers, query parameters, or bodies are plain text in the vault. Use secret variables for reusable credentials. The live response, Console, and script logs may show actual data; review them before copying or sharing.
:::

<script setup>
import { withBase } from 'vitepress'
</script>
