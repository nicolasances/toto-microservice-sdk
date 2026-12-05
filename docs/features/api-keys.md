# API Keys

API Keys are JWTs issued for a specific purpose, carrying a list of **scopes**. The Toto SDKs (Node and Python) verify them and enforce the scopes declared on each endpoint.

They are the scoped alternative to the unscoped `toto-service` token, which can call every authenticated endpoint of every microservice.

## Token contract

API Keys are issued **outside the SDK** (by toto-ms-auth, see [toto-ms-auth#12](https://github.com/nicolasances/toto-ms-auth/issues/12)). The SDK only verifies and enforces them.

An API Key is an **HS256** JWT signed with the existing shared toto signing key (`config.getSigningKey()` in Node, `config.jwt_key` in Python).

### User key (`keyType: "user"`)
Represents the user who issued it, restricted to the given scopes. `sub` is the user's email.

```json
{
  "authProvider": "toto",
  "type": "apikey",
  "keyType": "user",
  "sub": "<user email>",
  "name": "<key label>",
  "jti": "<unique key id>",
  "scopes": ["expenses:read", "expenses:write"],
  "iat": 1764806400,
  "exp": 1796342400
}
```

### Service key (`keyType: "service"`)
Represents a service account, not bound to any user. `sub` is the service account name.

```json
{
  "authProvider": "toto",
  "type": "apikey",
  "keyType": "service",
  "sub": "<service account name>",
  "issuedBy": "<email of the user who issued the key>",
  "jti": "<unique key id>",
  "scopes": ["expenses:read"],
  "iat": 1764806400,
  "exp": 1796342400
}
```

### Rules
- `authProvider: "toto"` routes verification through the existing toto branch.
- `type: "apikey"` marks the token as an API Key. Tokens without it are treated as before.
- `keyType`, `scopes`, `sub`, `jti` and `exp` are **required**. `keyType` must be `user` or `service`; `scopes` must be a list of strings. Otherwise the key is rejected with **401**.
- `name` and `issuedBy` are informational and not used for authorization.

## Scope semantics

- Scopes are free-form strings chosen by the microservice author. Recommended convention: `<resource>:<action>` (e.g. `expenses:read`).
- A path declares the scopes that open it to API Keys. Matching is **any-of**: the key needs at least one of them.

## Enforcement rules

| Caller | Path declares `scopes` | Path declares no `scopes` |
|---|---|---|
| API Key with a matching scope | allowed | 403 (deny by default) |
| API Key without a matching scope | 403 | 403 |
| Toto user token / Google token / `toto-service` token | unchanged | unchanged |

- Invalid, expired or malformed API Key, or missing required claims: **401**.
- Valid API Key without a matching scope (including paths with no `scopes`): **403** with subcode `insufficient-scope`.
- Scopes apply **only** to API Keys: adding `scopes` to a path only opens it to API Keys, it never restricts other callers.
- `noAuth` paths stay open to everyone.
- The MCP endpoint (Node) declares no scopes, so API Keys get 403 there. Per-tool scopes are out of scope.

## What delegates see (`UserContext`)

| Field (Node / Python) | Description |
|---|---|
| `tokenType` / `token_type` | `"apikey"` for API Keys, unset otherwise |
| `scopes` | scopes held by the key |
| `apiKeyId` / `api_key_id` | the `jti` |
| `apiKeyType` / `api_key_type` | `"user"` or `"service"` |

For API Keys `userId` is `sub`. `email` is `sub` for user keys (so delegates filtering by email keep working) and empty for service keys.

## Usage

### Node
```typescript
apiEndpoints: [
    { method: 'GET', path: '/expenses', delegate: GetExpensesDelegate, options: { scopes: ['expenses:read'] } }
]
```
The `scopes` option is also honoured by `streamGET` and `fileUploadPath`.

### Python
```python
APIEndpoint(method="GET", path="/expenses", delegate=get_expenses, options=PathOptions(scopes=["expenses:read"]))
```

## Known limitation

API Keys are signed with the shared HS256 key that every microservice holds, so any microservice could technically mint a key with arbitrary scopes. Scopes protect against well-behaved callers and leaked or over-privileged credentials, **not** against a compromised microservice. Asymmetric signing is out of scope.

## Out of scope
Issuing keys (no SDK helper), asymmetric signing, per-key revocation (`jti` is required so a denylist can be added later), non-expiring keys, per-tool MCP scopes, and Pub/Sub endpoints.
