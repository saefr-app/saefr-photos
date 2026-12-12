# Security Policy

Saefr Photos stores personal media, so security reports are taken seriously and
handled privately.

## Supported versions

| Version        | Supported |
| -------------- | --------- |
| `v0.1.0-alpha` | Yes       |
| Older builds   | No        |

The project is pre-1.0. Please report issues against the latest `v0.1.0-alpha`
build.

## Reporting a vulnerability

**Do not open a public issue for a security problem.**

Report privately through **GitHub Security Advisories** on the
[saefr-app/saefr-photos](https://github.com/saefr-app/saefr-photos) repository
("Security" tab -> "Report a vulnerability"). This keeps the details private
until a fix is ready.

Please include:

- the affected version or commit,
- a description of the issue and its impact,
- reproduction steps or a proof of concept,
- any suggested fix or mitigation.

Never include real secrets, credentials or personal media in a report. Use
synthetic data.

## Response process

1. We acknowledge the report and confirm the details privately.
2. We reproduce and assess severity, then develop and test a fix.
3. We coordinate disclosure with you and publish an advisory once a fix is
   available.

Please give us reasonable time to respond before any public disclosure.

## Security posture

Saefr Photos is built with defense in depth:

- **Session cookies** are `HttpOnly`, scoped and rotated; login and logout
  manage them explicitly.
- **CSRF and Origin checks** protect state-changing requests.
- **Owner-scoped SQL** ensures one user's assets are never visible to another.
- **`O_NOFOLLOW` storage reads** resist symlink attacks on stored media.
- **Journal-gated permanent deletion** requires a committed deletion journal
  and a verified storage binding before bytes are removed.

Legacy assets with no owner remain quarantined. The API is intended to bind to
localhost unless you deliberately deploy it behind a trusted proxy.
