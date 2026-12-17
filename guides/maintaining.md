# Maintaining Sketchlet

[README](../README.md) · [Contributing](../CONTRIBUTING.md) · [Changelog](../CHANGELOG.md)

## Configure the repository

- After the [CI workflow](../.github/workflows/ci.yml) has run once, consider requiring **Quality and package**, **Browser (chromium)**, **Browser (firefox)** and **Browser (webkit)** before merging to `main`. Keep the checks on pull requests from forks read-only.
- Limit creation of `v*` tags to release maintainers. Review workflow changes as carefully as code changes. CI pins third-party actions to commits. Review [Dependabot updates](../.github/dependabot.yml) against the action releases and check that the version comments still match.
- Enable [private vulnerability reporting](https://docs.github.com/en/code-security/security-advisories/working-with-repository-security-advisories/configuring-private-vulnerability-reporting-for-a-repository) and verify the reporting link in [SECURITY.md](../SECURITY.md). Until then, respond to private contact requests by arranging a private channel before discussing details.
- To offer a hosted playground, choose **GitHub Actions** as the Pages source and restrict the `github-pages` environment to the `main` branch. See [GitHub’s Pages workflow guide](https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages).

## Review changes

Run `npm run verify` from a clean install. CI checks pull requests and pushes to `main` using Node.js 24. Its three browser jobs run independently. When a browser test fails, download its Playwright report from the run within seven days. Unzip it and use `npx playwright show-report <report-directory>`. Review traces locally before sharing them.

Check a real pen and touch device when the change depends on hardware. Document the browser, device, behavior observed, and any checks still outstanding. For format changes, try loading a previous drawing, editing it, undoing, and reloading the new snapshot.

## Prepare a release

1. Update the version in `package.json` and `package-lock.json` together. Update the archive filename examples in the README and [integration guide](integration.md). Move the relevant [Unreleased notes](../CHANGELOG.md#unreleased) to a versioned entry.
2. Review the public API, drawing compatibility, and browser checks. Run `npm run verify`, then `npm pack --dry-run`. Check the package list against [the archive test](../scripts/check-package.mjs). A successful push build on `main` also produces an installable `sketchlet-package` artifact for 14 days.
3. Once the change is merged, a release maintainer can push a tag matching the package version exactly, such as `v0.4.0-rc.1`, on the reviewed commit. This triggers [Draft release](../.github/workflows/release.yml). A mismatch fails verification. The workflow runs the same checks and attaches the tested tarball to a **draft** GitHub release. A hyphenated version is flagged as a prerelease.
4. Inspect the notes, tag, and attached archive. Try installing the archive into a clean consumer project. Publish the draft through GitHub only when ready. If a draft already exists for a tag, inspect it before retrying a failed run.

These workflows do not publish to npm. The package identifier is provisional. Before adding registry publishing, confirm ownership, review the packed files, and decide how releases will be authorized.

## Deploy the playground

Open **Actions → Deploy playground → Run workflow**, choose `main`, and start the run. The [manual workflow](../.github/workflows/pages.yml) runs CI first, then deploys only `demo/dist/`. Check both the landing page and `plain.html` at the deployment URL. Ordinary pushes and version tags leave Pages unchanged.
