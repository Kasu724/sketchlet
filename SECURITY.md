# Reporting a security issue

Use [GitHub’s private reporting form](https://github.com/Kasu724/sketchlet/security/advisories/new) if **Report a vulnerability** is available under the repository’s [Security tab](https://github.com/Kasu724/sketchlet/security). If the form is unavailable, open a [public request for a private contact](https://github.com/Kasu724/sketchlet/issues/new?title=Private%20contact%20request&body=Please%20provide%20a%20private%20channel%20for%20a%20sensitive%20report.). Keep that request generic and wait for a maintainer to arrange a private channel.

Keep technical details, proof of concept code, attachments, and personal information out of public issues, pull requests, and CI logs.

## What to include privately

- The affected commit or package version, browser, and operating system.
- What a user or embedding site must do to trigger the issue, and the impact you observed.
- Minimal reproduction steps using a local copy. For brush imports or saved drawings, use synthetic data you have permission to share.
- A suggested fix or workaround, if you have one.

Test with your own files and systems. Avoid uploading sensitive artwork, third-party brush packs, credentials, or unredacted browser traces.

## Scope

Reports about the drawing engine, imports, saved documents, embedding boundary, playground, and release workflows are welcome. Include the version you tested even if it predates the current release candidate. Fixes target the current development branch. The project has no scheduled backports or guaranteed response time.

For ordinary crashes, compatibility issues, and rendering differences without security implications, use the [bug report form](https://github.com/Kasu724/sketchlet/issues/new?template=bug.yml).
