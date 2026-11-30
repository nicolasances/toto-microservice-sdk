# Building and Publishing the Toto MS package on NPM

Publishing is automated by the GitHub Actions workflow `.github/workflows/publish.yml`.

## Releasing a new version
1. Bump `version` in `node/package.json`.
2. Merge to `main`.

On every push to `main` the workflow reads the version and checks whether `totoms@<version>` already exists on npm. If it does, nothing happens. If it doesn't, the workflow runs `npm ci` and `npm run build`, publishes with `npm publish`, and tags the commit `node-v<version>`.

Authentication uses **npm trusted publishing (OIDC)**: no npm token is stored anywhere.

## One-time setup (package owner)
In the `totoms` package settings on npmjs.com, add a trusted publisher:
- Repository: `nicolasances/toto-microservice-sdk`
- Workflow filename: `publish.yml`
- Environment: leave empty

Trusted publishing needs a recent npm CLI (11.5.1 or later); the workflow upgrades npm before publishing. Check the npm docs on trusted publishing if the requirements change. Once CI works, revoke any old personal publish tokens.

## Building locally
```
npm run build
```

## Manual publishing (fallback only)
Use this only if the workflow is unavailable. Log in interactively with `npm login` (with 2FA enabled) and run:
```
npm publish
```
Do **not** create tokens that bypass 2FA. After a manual publish, tag the commit yourself: `git tag node-v<version> && git push origin node-v<version>`.
