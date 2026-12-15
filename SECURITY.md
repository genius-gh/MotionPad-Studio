# Security policy

MotionPad Studio builds and runs game projects on your computer, signs game packages with an author key, and can open a short-lived listener on your local network. What it protects and what it does not is written down in [docs/security.md](docs/security.md); the author key in [docs/keys.md](docs/keys.md).

## Reporting a vulnerability

Please use GitHub's **private vulnerability reporting** on this repository (the **Security** tab, then *Report a vulnerability*). Do not open a public issue for an unfixed vulnerability, and do not put a key, a passphrase or a package that is not yours in a report. There is no bug bounty, and no e-mail address for reports.

If private reporting is not enabled yet, open an issue that says only that you have a security report and nothing else, and a maintainer will answer with a private way to send it.

## What is in scope

- Anything that lets a project, a game package, a review report file or another computer on the network make Studio read or write outside its folders, sign something it did not show, run a command, or reveal the author key or a passphrase.
- The local pages (preview, pairing, phone sensor, dashboard, the page that opens for a person) answering a request they should refuse.
- The package reader accepting a package its rules should reject.

## What is out of scope

- A program that already runs as your user or controls your terminal or browser: it can read what you can read. [docs/security.md](docs/security.md) says so too.
- A project you chose to build: building runs the project's own code, like installing a package.
- Pairing over plain HTTP on a network you do not trust.
