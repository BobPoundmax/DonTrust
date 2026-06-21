# Don Trust — Documentation

## Primary document

**[`SPECIFICATION.md`](SPECIFICATION.md)** is the single source of truth for product vision, scope, architecture, decisions, and open questions.

## Workflow

1. **Before changes** — Read `SPECIFICATION.md` (Cursor rule enforces this for the agent).
2. **During discussion** — Capture decisions in the **Decisions** section (ADR format).
3. **After agreement** — Update **Changelog** with date and summary.
4. **Unresolved items** — Add to **Open questions**; remove when resolved.

## Sections

| Section | Purpose |
|---------|---------|
| Vision | Product goals and audience |
| Scope | In scope / out of scope |
| Architecture | Components and stack |
| Decisions | ADRs with context and alternatives |
| Open questions | Pending decisions |
| Changelog | History of spec and project changes |

## Adding a decision (ADR template)

```markdown
### ADR-XXXX — Title

- **Date:** YYYY-MM-DD
- **Context:** Why this decision was needed
- **Decision:** What we chose
- **Alternatives considered:** What we rejected and why
```
