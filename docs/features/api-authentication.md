# API Authentication

## Overview

Every API exposed through the Toto Microservice SDK (Node and Python) authenticates incoming requests with a **Bearer JWT** in the `Authorization` header. The SDK decides how to verify the token based on its **auth provider**, and either produces a `UserContext` for the delegate or rejects the request.

This document describes the **intended** behaviour. Where the current implementation deviates, it is called out under [Known gaps](#known-gaps).

---

## Auth providers

The auth provider is derived from the decoded (unverified) token payload:

1. If the payload has an `authProvider` field, that value is used (Toto tokens set `authProvider: "toto"`).
2. Otherwise, if `iss` contains `accounts.google.com`, the provider is `google`.
3. Otherwise, the provider is `custom` (unsupported).

| Provider | Node SDK | Python SDK |
|---|---|---|
| `toto` | Supported | Supported |
| `google` | Supported | **Not supported** (rejected with 401) |
| anything else | Rejected with 401 | Rejected with 401 |

### `toto` tokens

- HS256 JWTs signed with the shared `jwt-signing-key` secret, loaded at startup through the Secrets Manager.
- Verified with the signing key; signature and `exp` are checked.
- Payload: `{ user, authProvider: "toto", exp }`. `user` becomes `userId` / `email` in the `UserContext`.
- Issued by `toto-auth` for end users, and by the SDK itself for service-to-service calls (see below).

### `google` tokens (Node only)

- Google ID tokens, verified with `google-auth-library` (`OAuth2Client.verifyIdToken`) against the expected audience (`getExpectedAudience()`).
- `sub` becomes `userId`, `email` becomes `email`.

---

## Service-to-service authentication

Toto microservices call each other with a Toto token they mint themselves:

- Node: `newTotoServiceToken(config)` in `node/src/auth/TotoToken.ts`. Used by default by `TotoAPI`.
- Python: `new_toto_service_token(config)` in `python/totoms/auth/TotoToken.py`.

The token is valid for 3 hours and carries `user: "toto-service"`, `authProvider: "toto"`. It works because all Toto microservices share the same `jwt-signing-key`. Any holder of the signing key can mint tokens for any identity, so the key must never be shared outside the Toto ecosystem.

---

## Rejection rules

A request on an authenticated path is rejected with **401** when:

- No `Authorization` header is provided (Python currently returns 400).
- The bearer value cannot be decoded as a JWT.
- The auth provider is not supported by the SDK (see table above).
- Token verification fails (invalid signature, expired, wrong audience).

A failed authentication must **never** result in the delegate being executed, and must never surface as a 500.

---

## Skipping authentication

| Mechanism | Node SDK | Python SDK |
|---|---|---|
| Whole API | `APIOptions.noAuth = true` | — |
| Single path | `TotoPathOptions.noAuth = true` | `PathOptions.no_auth = True` |

---

## Known gaps

- **Node accepts unsupported providers** – `Validator.validate()` returns `undefined` instead of rejecting when the provider is neither `toto` nor `google`, so the delegate executes unauthenticated. Malformed tokens and Toto signature failures surface as 500 instead of 401.
- **Python does not verify non-Toto tokens** – `TotoTokenVerifier.verify_token()` treats any non-Toto token as Google and only compares `aud`, without verifying the signature.
- **Python `PathOptions.no_auth` is not enforced** – the option exists but the delegate decorator does not read it; `TotoControllerConfig.is_path_excluded()` only bypasses the correlation-id check.

## Code references

- Node: `node/src/validation/Validator.ts`, `node/src/validation/GoogleAuthCheck.ts`, `node/src/util/TokenUtil.ts`, `node/src/auth/TotoToken.ts`
- Python: `python/totoms/TotoTokenVerifier.py`, `python/totoms/TotoDelegateDecorator.py`, `python/totoms/auth/TotoToken.py`
