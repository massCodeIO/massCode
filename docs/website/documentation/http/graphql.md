---
title: GraphQL
description: Send GraphQL queries and mutations with schema introspection, autocomplete, schema browsing, variables, and HTTP workflows.
---

# GraphQL

Open **Body** and choose **GraphQL** as the body type. This sets the HTTP method to **POST**. GraphQL uses the same HTTP client as other requests.

## Send a query or mutation

1. Enter your endpoint URL and configure **Headers** or **Auth** as needed.
2. Enter a GraphQL document in **Query / mutation**.
3. Enter a JSON object in **Variables**. GraphQL variables use `$name` in the document.
4. Select an **Operation** when the document contains multiple named operations. **Automatic** works only for a single operation.
5. Click **Send**. You can send an edited draft before saving it. Click **Save** to retain the document, variables, selected operation and other request settings in your local vault.

```graphql
query User($id: ID!) {
  user(id: $id) { id name }
}
```

```json
{ "id": "1" }
```

The document editor provides syntax highlighting and local syntax validation. Syntax errors, invalid JSON variables, ambiguous operation selection, and unsupported subscriptions prevent network sending. Once you load a schema via introspection, the editor also provides schema-aware autocomplete and non-blocking field/argument checks.

Incomplete variables can be saved and reopened without losing their text. Duplication includes the GraphQL draft.

The query requires a `user(id: ID!)` field. Adjust the fields and arguments to match your API’s schema.

<img class="screenshot" :src="withBase('/http-graphql.png')" alt="GraphQL query, variables, and response in the HTTP editor">

## Schema introspection and browsing

You can fetch a GraphQL schema directly from your API endpoint without writing to request history or changing Session state:

1. Enter the GraphQL endpoint URL and configure any required headers, query parameters, or authentication.
2. Click **Fetch schema** in the **Query / mutation** toolbar (or **Refresh schema** to reload an existing schema).
3. massCode sends a `POST` introspection query using your active environment, secrets, inherited collection settings, cookies, and transport settings—without running scripts, updating Session variables, or creating history entries. If an endpoint rejects newer GraphQL introspection fields, massCode automatically falls back to a legacy-compatible introspection query.
4. Once loaded, the schema is cached in memory for the current app session per active environment, collection folder, and endpoint URL, so sibling requests against the same endpoint reuse it automatically. Use **Clear cached schema** inside the schema panel to drop the cached copy.

After loading a schema:

- **Schema-aware autocomplete:** The query editor suggests fields (including aliases and deprecated markers), arguments, enum values, `Boolean` literals, input object fields, directives (`@`), variable input types, and fragment type conditions (`on`), while suppressing suggestions inside strings and comments.
- **Query validation:** Syntax-valid queries are checked locally against the loaded schema and display non-blocking warnings for unknown fields or invalid arguments. Queries containing <code v-pre>{{variable}}</code> placeholders defer full validation until send time.
- **Schema browser:** Click **Schema** to open the side panel, inspect **Root operations** (`Query`, `Mutation`, `Subscription`), search across type names, descriptions, and fields, drill into referenced types with **Back** navigation, inspect argument defaults and **Deprecated** notes, or click **Copy SDL** to copy the schema definition language to your clipboard.

## Variables, tests and scripts

Use environment and Session references inside the variables JSON, URL, headers or auth fields. For example:

```json
{ "id": "{{userId}}" }
```

The existing priority applies: collection/folder defaults are overridden by the active environment, then Session. Pre-request scripts can update execution variables. Substitution happens before the variables JSON is parsed, so strings must remain valid JSON after substitution. Use GraphQL variables instead of interpolating input directly into the GraphQL document.

Assertions and extraction receive the full response envelope. Use JSON pointers such as `/data/user/id` and `/errors` in [Tests & Variables](./tests). Post-response scripts also receive the full response. Extraction follows the existing HTTP workflow, including partial responses; add appropriate assertions for your API.

[Folder Runner](./runner) includes saved GraphQL requests and uses its isolated variables. A GraphQL error response fails the step even when HTTP status is 200 and there are no failing assertions. Invalid or truncated GraphQL responses also fail the step. The original response is visible when sending the request individually; Runner displays the outcome and test results.

## Read the response

HTTP status and GraphQL outcome are separate. A response can contain both `data` and `errors`, including with HTTP 200. massCode displays the full body and a GraphQL errors indicator; it does not hide partial data or treat HTTP 200 alone as GraphQL success.

The client sends a JSON envelope with `query`, `variables` and an optional `operationName`. Default headers are `Content-Type: application/json` and `Accept: application/graphql-response+json, application/json;q=0.9`; explicit enabled headers take precedence. GraphQL requests default to not following redirects. Enter the intended endpoint explicitly and review any transport override.

Request code previews generate the wire JSON envelope. As with other HTTP requests, previews substitute environment values, but do not execute scripts or resolve Session values. Invalid GraphQL drafts do not produce code previews.

## Current limits

- POST queries and mutations only. No GraphQL subscriptions, including through the separate WebSocket client.
- Schema introspection runs on demand and is cached in memory for the current session; loading a local `.graphql` SDL or introspection JSON file from disk is not supported.
- No multipart uploads, batching, persisted queries or incremental/streaming responses in GraphQL mode.
- Postman GraphQL bodies are imported into the GraphQL editor, including variables and operation name when present. Bruno OpenCollection GraphQL bodies currently import as JSON with a warning; review them before switching to GraphQL mode.

<script setup>
import { withBase } from 'vitepress'
</script>
