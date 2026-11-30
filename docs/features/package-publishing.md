# Package Publishing

## Overview

The SDK is distributed as two independently versioned packages, both named `totoms`:

| SDK | Registry | Version source |
|---|---|---|
| Node | npm | `node/package.json` |
| Python | PyPI | `python/pyproject.toml` (mirrored in `python/setup.py`) |

Publishing is automated by a GitHub Actions workflow. Releasing a new version only requires bumping the version and pushing to `main`.

> Status: intended behaviour. Until the workflow exists, publishing is manual (see `node/docs/buildpublish.md` and `python/docs/buildpublish.md`).

---

## Release flow

1. Bump the version of the package you want to release (`node/package.json`, or `python/pyproject.toml` **and** `python/setup.py`).
2. Commit and push (or merge) to `main`.
3. On every push to `main`, the workflow runs once per package:
   1. Reads the package version from the repo.
   2. Checks whether that version already exists on the registry. If it does, the package is skipped. Pushes without a version bump never publish anything.
   3. Builds and validates the package (see below). Any failure stops publishing for that package.
   4. Publishes to the registry.
   5. Creates and pushes a git tag on the released commit: `node-v<version>` or `python-v<version>`.

The two packages are independent: bumping only the Python version publishes only the Python package.

---

## Build and validation gates

| SDK | Steps |
|---|---|
| Node | `npm ci`, `npm run build` |
| Python | Version in `pyproject.toml` must equal version in `setup.py`; `python -m build`; `twine check dist/*` |

There are no automated tests today. When test suites are added, they must run before publishing.

---

## Authentication: trusted publishing

CI does not store any long-lived registry token. Both registries are configured to trust this repository's publishing workflow via OIDC (trusted publishing). Each run receives a short-lived credential. The workflow needs the `id-token: write` permission (and `contents: write` to push tags).

### One-time setup (manual, by the package owner)

- **PyPI:** in the `totoms` project settings, add a trusted publisher for GitHub repo `nicolasances/toto-microservice-sdk` and the publishing workflow file.
- **npm:** in the `totoms` package settings, add a trusted publisher for the same repo and workflow file.

Refer to each registry's documentation for exact steps and minimum tool versions.

---

## Manual fallback

Manual publishing from a laptop remains possible as a fallback, documented in `node/docs/buildpublish.md` and `python/docs/buildpublish.md`. It should only be used if CI is unavailable, and must not re-publish a version CI already released.
