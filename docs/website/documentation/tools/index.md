---
title: Overview
description: "Use built-in developer tools in massCode for JSON diffing, text conversion, hashing, HMAC generation, URL parsing, and other quick tasks."
---

# Tools overview

Tools is for the small developer tasks that should take seconds, not a trip to a random website. Use it when you need to compare JSON, convert, encode, hash, or generate something quickly without leaving massCode.

The available tools are grouped by category:

## Compare

### [JSON Diff](/documentation/tools/json-diff)

Compare two JSON documents side by side with validation, filters, and a tree diff for nested changes.

### Text Diff

Compare two plain text blocks side by side or inline with optional whitespace and case ignoring, collapsed unchanged sections, and line-ending change detection.

## Text tools

### Case Converter

Convert text between common casing formats such as camelCase, snake_case, kebab-case, and uppercase.

### Slug Generator

Turn free-form text into a URL-friendly slug.

### URL Parser

Split a URL into its protocol, host, path, query, and hash parts.

### RegEx Tester

Test regular expressions with live match highlighting, flags (`g`, `i`, `m`, `s`, `u`), positional and named capture groups, and built-in presets.

### Cron Expression Parser

Explain 5-field cron expressions and macros (`@daily`, `@hourly`, `@weekly`, and more) in plain English and preview upcoming runs in local time or UTC.

### Timestamp Converter

Convert Unix timestamps (seconds or milliseconds) and ISO/date strings across Local, UTC, ISO 8601, and relative time.

### Line Break Normalizer

Remove hard wraps from copied terminal output while preserving Markdown lists, tables, quotes, commands, and code blocks. The same normalization is available from the **Editor** menu in Code and Notes.

## Cryptography & Security

### Hash Generators

Generate one-way hashes from text input.

### HMAC Generators

Build keyed message authentication hashes from a secret and a message.

### Password Generators

Generate random passwords with configurable character sets.

### UUID Generators

Create unique identifiers for fixtures, payloads, and test data.

### JWT Decoder

Decode JWT headers, payloads, signatures, and timestamp claims (`iat`, `exp`, `nbf`) locally with expiration status indicators.

## Encoders & Decoders

### URL

Encode or decode URL strings safely.

### HTML Entities

Encode or decode HTML character entities, with optional escaping for non-ASCII characters.

### Base64

Convert plain text to and from Base64.

### JSON Formatter

Format, minify, sort keys recursively, escape, or unescape JSON strings.

### JSON ⇄ TOML/XML/YAML

Transform JSON between common structured data formats.

### Text ⇄ ASCII/Binary/Unicode

Convert text into different low-level or escaped representations and back.

### Color Converter

Translate color values between supported formats.

## Generators

### JSON Generator

Build mock JSON payloads with typed fields for testing and demos.

### Lorem Ipsum Generator

Generate placeholder words, sentences, or paragraphs.
