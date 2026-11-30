# Building and Publishing the Toto MS package on PyPI

Publishing is automated by the GitHub Actions workflow `.github/workflows/publish.yml`.

## Releasing a new version
1. Bump the version in **both** `python/pyproject.toml` and `python/setup.py` (or use `bump-my-version`, which is configured in `pyproject.toml`).
2. Merge to `main`.

On every push to `main` the workflow reads the version from `pyproject.toml` and checks whether `totoms` at that version exists on PyPI. If it does, nothing happens. If it doesn't, the workflow:
1. fails if the versions in `pyproject.toml` and `setup.py` differ,
2. runs `python -m build` and `twine check dist/*`,
3. publishes with `pypa/gh-action-pypi-publish`,
4. tags the commit `python-v<version>`.

Authentication uses **PyPI trusted publishing (OIDC)**: no token or `~/.pypirc` is needed.

## One-time setup (package owner)
In the `totoms` project settings on pypi.org, add a trusted publisher:
- Owner/repository: `nicolasances/toto-microservice-sdk`
- Workflow filename: `publish.yml`
- Environment: leave empty

Once CI works, revoke any old personal PyPI tokens.

## Building locally
```
pip install build twine
python -m build
twine check dist/*
```

## Manual publishing (fallback only)
Use this only if the workflow is unavailable. Make sure `dist/` only contains the files you want to publish, then run `twine upload dist/*` with a short-lived, project-scoped token. After a manual publish, tag the commit yourself: `git tag python-v<version> && git push origin python-v<version>`.

## Additional information
 * [Notes on starting and configuring a Python Virtual Environment](https://snails-shop-mta.craft.me/fo93w8gh34GEUH)
