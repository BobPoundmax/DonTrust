# Don Trust — Specification

> **Source of truth.** Before architectural or code changes, read this document. After agreed decisions, update Decisions and Changelog.

---

## Vision

_What is Don Trust? Goals, audience, value proposition._

- **Product name:** Don Trust
- **Status:** Planning
- **Summary:** _(to be defined)_

---

## Scope

### In scope

- _(to be defined)_

### Out of scope

- _(to be defined)_

---

## Architecture

_High-level components, data flow, technology stack._

| Layer | Choice | Notes |
|-------|--------|-------|
| Frontend | _TBD_ | |
| Backend | _TBD_ | |
| Database | _TBD_ | |
| Hosting | Render | MCP and skills configured |
| Repository | GitHub `BobPoundmax/DonTrust` | Private |

### Diagram

_(Add architecture diagram when components are decided.)_

---

## Decisions

_Architecture Decision Records (ADR). Format: date, context, decision, alternatives._

### ADR-0001 — Infrastructure baseline

- **Date:** 2026-06-20
- **Context:** New project needs documentation, Cursor integration, and Git hosting before application code.
- **Decision:**
  - Living spec in `docs/SPECIFICATION.md`
  - Cursor rule enforces spec review before changes
  - Render MCP via hosted `https://mcp.render.com/mcp` with `RENDER_API_KEY` env var
  - Render skills installed globally in `~/.cursor/skills/`
  - Private GitHub repo `BobPoundmax/DonTrust`
- **Alternatives considered:** Public repo; project-local skills; local render-mcp-server binary

---

## Open questions

_Unresolved items for future sessions._

1. What is the core product functionality of Don Trust?
2. Target users and primary use cases?
3. Preferred tech stack (languages, frameworks)?
4. MVP scope and timeline?

---

## Changelog

| Date | Change |
|------|--------|
| 2026-06-20 | Initial specification template and infrastructure scaffolding |
