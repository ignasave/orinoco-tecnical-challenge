# CLAUDE.md

Orinoco Energy Solutions — Generator Quote Triage & Comparison Prototype.
Single TypeScript package: React 19 + Vite + Tailwind + i18next in `src/web`, Fastify 5 in `src/server`, pure rules in `src/domain`, shared Zod contracts in `src/contracts`, Drizzle + SQLite (`@libsql/client`) in `src/db`, optional OpenAI extractor in `src/llm`.

## Commands

- `pnpm verify` — ESLint (`--max-warnings=0`), Prettier check, TypeScript typecheck, Vitest unit tests.
- `pnpm test` — unit and tooling tests.
- `pnpm test:integration` — integration tests against a dedicated SQLite test file.
- `pnpm db:migrate` / `pnpm db:seed` / `pnpm db:reset` — manage local SQLite database (`data/orinoco.db`).
- `pnpm dev` — Fastify API (`:3001`) + Vite UI (`:5173`).

## Architecture rules

- `src/domain` is pure: no React, Fastify, Drizzle, libSQL, OpenAI, or service imports (enforced by ESLint).
- Monetary and FX math uses `bignumber.js` (`src/domain/money.ts`) with canonical decimal strings in DB and API transport—never JS floating point arithmetic.
- Power ratings are never assumed equivalent (`kVA PRP` is never converted to `kW COP`).
- Every extracted field requires a verbatim `sourceQuote` verified in code against the raw document.
- Supplier inquiry drafts are strictly draft-only (`status: 'draft'`); this app never sends emails.
- Code, identifiers, and comments are in English; UI copy is localized via i18n (`es` default, `en` supported).
- Never commit `.env` files, credentials, or real data.
