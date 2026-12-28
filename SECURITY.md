# Security Policy

## Supported Versions

Only the latest release (`6.x`) and the current `main` branch receive security fixes.

## Reporting a Vulnerability

Please report security issues privately via [GitHub Security Advisories](https://github.com/massCodeIO/massCode/security/advisories/new). Do not open public issues for unpatched vulnerabilities.

To help us triage quickly, include:

- The exact affected commit or latest release version (verified against `main` or the latest `6.x` release).
- Clear reproduction steps and a minimal working Proof of Concept (PoC).
- Realistic impact within massCode's threat model below.

## Threat Model and Out of Scope

massCode is a local-first Electron desktop application (with an iOS companion app) storing user data in a local Markdown Vault, with optional opt-in local HTTP and MCP APIs.

**In scope:**

- Bypasses of explicit security boundaries (for example, SSRF guards, Electron/IPC isolation, secret redaction).
- XSS or code injection in the renderer triggered by untrusted or external content.
- Unintended leakage of protected secrets into the Vault, HTTP history, logs, or MCP responses.

**Out of scope:**

- Scenarios where an attacker already has local shell access, filesystem access, or control over the user's Vault or application settings.
- Code execution inside HTTP pre-request or post-response scripts that the user explicitly marked as trusted.
- Theoretical or automated/AI-generated reports without a reproducible PoC on the current `main` branch.
- Vulnerabilities already fixed on `main` or affecting unsupported older versions.
- Duplicate reports of an issue already under investigation.

## Triage, Severity, and Credits

- Severity (CVSS) is evaluated against massCode's local-first desktop architecture and opt-in configuration requirements.
- Maintainers decide whether a fix warrants a published GitHub Security Advisory or a CVE.
- Reporter credit is given to the first valid, reproducible report. Duplicate reports are closed as duplicates without credit.
