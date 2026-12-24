# PixBoard

A free work-management app like monday.com.

## Layout
- `src/` application code
- `tests/` tests
- `docs/` product and design notes

The platform (web or mobile) is not decided yet. See [BACKLOG.md](BACKLOG.md).

## Releases
1. Set the new version (x.y.z) in `VERSION`.
2. Add a `### x.y.z` section below with what changed.
3. Run `scripts/release-check.sh` and commit.
4. Push to main. GitHub Actions creates the tag and the GitHub release.

## Changelog

### 0.1.0
- Base repository structure, CI and release workflow.
