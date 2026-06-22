---
name: telegram-tma-design
description: Designs and implements Telegram Mini App UI that feels native to Telegram. Covers @telegram-apps/telegram-ui, themeParams, MainButton/BackButton, safe areas, TON Connect patterns, and Don Trust brand palette. Use when designing or building TMA screens, components, styling, UX flows, or when the user mentions Telegram Mini App frontend design.
---

# Telegram Mini App — Frontend Design

Design and implement UI for **Don Trust TMA** (`apps/tma`) that feels like part of Telegram, not a generic mobile website.

## Core principle

**App-in-App:** respect Telegram chrome (theme, native buttons, safe areas, haptics). Brand identity lives in accents and layout — not in fighting the host UI.

## Stack (Don Trust)

| Layer | Choice |
|-------|--------|
| UI kit | `@telegram-apps/telegram-ui` — prefer `Cell`, `Section`, `Button`, `Input`, `Placeholder`, `Spinner` |
| SDK | `@telegram-apps/sdk-react` + `window.Telegram.WebApp` |
| Wallet | `@tonconnect/ui-react` via `TonConnectUIProvider` |
| Root | `AppRoot` wraps the app; import `@telegram-apps/telegram-ui/dist/styles.css` |
| Styles | `apps/tma/src/index.css` — CSS variables, layout utilities |

Read `docs/SPECIFICATION.md` (Client channel, ADR-0003) before structural UI changes.

## Theme and colors

1. **Always map Telegram theme first.** Use `var(--tg-theme-*)` as fallbacks in custom tokens:

```css
--dontrust-bg: var(--tg-theme-bg-color, #ffffff);
--dontrust-text: var(--tg-theme-text-color, #1a1a1a);
--dontrust-hint: var(--tg-theme-hint-color, #8e8e93);
--dontrust-secondary-bg: var(--tg-theme-secondary-bg-color, #f2f2f7);
--dontrust-link: var(--tg-theme-link-color, #2aabee);
```

2. **Brand accents** (use sparingly — CTAs, chat bubbles, links):
   - Primary: `#2aabee`
   - Accent: `#6c5ce7`

3. **Never hardcode light/dark palettes.** One semantic token set; Telegram handles theme switching.

4. Re-read `themeParams` on `themeChanged` if using raw WebApp API.

## Layout

- **Mobile-first**, max content width **480px** (`.app-shell`: centered, `12px 16px 24px` padding).
- Use **`viewportStableHeight`** / SDK viewport helpers — avoid raw `100vh` for full-height layouts.
- Respect **`safeAreaInset`** and **`contentSafeAreaInset`** — no content under notch, home indicator, or Telegram header.
- Call **`WebApp.ready()`** on mount; **`expand()`** when full height is needed.
- Target **60fps** animations; reduce motion on low-end Android (check performance class in UA when available).

## Native Telegram affordances

Prefer platform controls over custom duplicates:

| Affordance | When to use |
|------------|-------------|
| **MainButton** | Single primary action per screen: Pay, Submit, Accept deal, Lock escrow |
| **BackButton** | Internal navigation — sync with React Router; hide on root |
| **SettingsButton** | Secondary menu (profile, support) if needed |
| **showPopup / showAlert** | Confirmations for money, disputes, irreversible actions |
| **HapticFeedback** | Success/error on deposit, accept, dispute submit |

Sync MainButton/BackButton state in `useEffect`; remove click handlers on unmount.

**Anti-pattern:** a second full-width sticky button at the bottom when MainButton is available.

## Component patterns

### Lists and navigation
- `Section` + `Cell` for deal lists (see `DashboardPage.tsx`).
- `NavLinks` for top-level nav — keep compact, wrap on small screens.
- `Link` wrapping `Cell` for tappable rows; subtitle = amount + counterparty; description = status.

### Forms
- `form-stack` (column, 12px gap) for create/edit flows.
- `Input` / `Textarea` / `Select` from telegram-ui with `header` labels (accessibility).
- Inline validation + `.error-text` for errors; disable submit while loading.

### Empty and loading states
- `Spinner` for in-flight data.
- `Placeholder` with clear header + description — never a blank screen.

### Status
- `.status-badge` — small caps pill on secondary bg; map deal status to human labels (`statusLabel`).

### Chat (active deal)
- `.chat-box` scroll area; `.chat-msg` bubbles; `.chat-msg.me` uses brand primary.
- Keep chat height bounded; input + send outside scroll region.

### Wallet
- `WalletBar` at top of money flows; require connection before deposit actions.
- Show truncated address in `code`; mirror TON Wallet confirmation patterns for trust.

## TON / escrow UX

- **Show amounts with currency** (`TON` / `USDT`) — never ambiguous numbers.
- **Two-step confirm** for on-chain actions: in-app summary → MainButton → popup if high stakes.
- **Progressive disclosure:** deal detail shows status timeline before action buttons.
- **Trust signals:** on-chain status labels, clear role (customer vs executor), deadline visible.

## Typography and spacing

- System font stack (already in `index.css`) — do not import custom webfonts unless spec changes.
- Page title: 22px/700, 16px bottom margin.
- Body: 14px; meta/hints: 11–13px with `--dontrust-hint`.
- Border radius: **12px** cards/inputs; **999px** badges.
- Spacing scale: 8 / 12 / 16 / 24 px.

## Design workflow

When asked to design or redesign a screen:

1. Identify user role (customer / executor) and deal phase.
2. List primary action → assign to **MainButton**; secondary → inline `Button` or header.
3. Sketch with telegram-ui components first; custom CSS only for brand/chat/wallet.
4. Verify dark theme, narrow width (320px), and safe areas.
5. Check loading, empty, and error states.
6. For money/dispute flows, add confirmation + haptic.

## Checklist before shipping UI

- [ ] Uses telegram-ui components where applicable
- [ ] Theme vars, not hardcoded bg/text colors
- [ ] MainButton/BackButton wired to navigation
- [ ] `ready()` called; safe areas respected
- [ ] Wallet gated before deposits
- [ ] Spinner/Placeholder for async states
- [ ] Accessible labels on inputs
- [ ] Aligns with Don Trust spec scope

## References

- Official: https://core.telegram.org/bots/webapps (Design Guidelines, ThemeParams, BottomButton)
- UI kit: https://github.com/Telegram-Mini-Apps/TelegramUI
- Project: `apps/tma/src/`, `docs/SPECIFICATION.md`
