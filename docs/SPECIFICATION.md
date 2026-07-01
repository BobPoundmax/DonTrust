# Don Trust — Specification

> **Source of truth.** Before architectural or code changes, read this document. After agreed decisions, update Decisions and Changelog.

---

## Vision

- **Product name:** Don Trust
- **Status:** Demo MVP — TMA + API; real testnet escrow when `MOCK_BLOCKCHAIN=false` (TON + USDT Jetton)
- **Summary:** P2P escrow на TON. **TMA** — оферы, сделки, чат, действия; **archive forum + topics** — shadow для арбитража активных сделок. Ранний чат на стадии offer — TMA-only; archive topic создаётся после **обоих залогов**. AI-арбитры + апелляция. Залог исполнителя N%.

### Problem

Частные сделки между незнакомцами рискованны: заказчик боится платить до выполнения, исполнитель — работать без гарантии оплаты. Классический escrow решает удержание средств, но споры всё равно требуют медленного и дорогого человеческого арбитража.

### Solution

**Don Trust** — доверительный escrow на блокчейне **TON** с поддержкой **TON** и **USDT (Jetton)**. Средства заказчика блокируются в смарт-контракте до подтверждения выполнения или решения спора. Исполнитель при принятии сделки вносит **залог платформе** — процент от суммы сделки.

### Value proposition

- **Защита обеих сторон** — деньги на контракте, не у контрагента
- **Прозрачность** — on-chain статусы и переводы
- **Быстрый спор** — панель из трёх независимых AI-арбитров на разных моделях
- **Человек как последняя инстанция** — апелляция и эскалация к админу из allowlist
- **Устойчивая экономика** — залог исполнителя покрывает AI, инфраструктуру и арбитраж

### Target users

| Роль | Описание | Интерфейс |
|------|----------|-----------|
| **Заказчик** | Создаёт сделку, блокирует escrow, принимает результат или открывает спор | Telegram Mini App |
| **Исполнитель** | Принимает приглашение, вносит залог, выполняет работу, загружает результат | Telegram Mini App |
| **Админ** | Настраивает % залога; решает апелляции и эскалированные споры | Admin UI (allowlist) |

**Рынок:** global.

### Client channel

- **Telegram Mini App** — список открытых сделок, чат, депозит, приёмка, спор, файлы/результат
- UI: **@telegram-apps/telegram-ui** + **кастомная палитра Don Trust**
- **Bot** — push в личку о новых сообщениях; дублирование чата в archive topic
- **Service user (MTProto)** — **не используется**

### Admin channel

- **Отдельный админский интерфейс** (web-приложение или отдельный режим — TBD)
- Доступ **только** пользователям из **allowlist админов**
- Функции MVP:
  - Настройка **% залога исполнителя** (default **1%**; для акций и экономики платформы)
  - Очередь **апелляций** и **эскалированных споров** (AI разошлись или отказали)
  - Просмотр материалов спора, переписки и решений каждого AI-арбитра
  - Принятие финального решения (распределение средств / % возврата) → исполнение on-chain

### Platform fee (залог исполнителя)

При принятии сделки исполнитель блокирует **N% от суммы сделки** (default **1%**, **N настраивается в админке**).

| Сценарий | Escrow заказчика | Залог исполнителя |
|----------|------------------|-------------------|
| Успешная сделка | Переводится исполнителю полностью | **Остаётся платформе** (не возвращается) |
| Спор в пользу заказчика | По решению арбитража | Покрывает оплату услуг за счёт недобросовестного исполнителя |

Залог — это **оплата платформе вперёд**: AI-токены (Gastón, Germán, Clemón), инфраструктура, human arbitration. Платформа получает его **в любом случае** при принятии сделки.

### AI arbiters

Три арбитра на разных LLM-сетях. Единогласное решение (3/3) закрывает сделку автоматически (если нет апелляции):

| Модель | Имя арбитра |
|--------|-------------|
| GPT | Gastón |
| Gemini | Germán |
| Claude | Clemón |

### Deal lifecycle

1. **Заказчик** создаёт **offer** (**дедлайн обязателен**) без блокировки escrow
2. **Offer:** заказчик и приглашённый исполнитель обсуждают условия в **TMA-only chat**; заказчик может изменить сумму/условия или отменить offer
3. **Договорились:** заказчик блокирует **escrow**; исполнитель принимает приглашение и блокирует **залог (N%)**
4. **Оба залога on-chain** → сделка **активна** → archive topic (`createForumTopic`) + дальнейший TMA chat
5. **Активная сделка:** чат в TMA, файлы, результат, приёмка

### Deadline

- **Дедлайн обязателен** при создании сделки (поле в форме)
- AI-модератор напоминает за 1 день до дедлайна, если результат не загружен
- Дедлайн можно **перенести** по договорённости в чате (фиксация ботом → обновление в backend)
- **Grace period:** **7 дней после дедлайна** (default; admin-configurable) — заказчик должен **оплатить (приёмка)** или **открыть спор**
- **v3.1 (ADR-0018):** **нет oracle auto-release** timer-транзакций. После grace без спора исполнитель сам вызывает `ClaimRemaining` on-chain, если заказчик не выставил `RequestRemainder`; заказчик может `RequestRemainder`, чтобы задержать claim до явного решения (оплата/спор)
- Если заказчик **открывает спор** в течение grace period → обычный dispute flow

```mermaid
flowchart TD
    Deadline[DeadlinePassed] --> Grace[GracePeriod]
    Grace --> CustomerAction{CustomerAction?}
    CustomerAction -->|Pay or partial accept| Release[ReleasePerAcceptance]
    CustomerAction -->|Open dispute| Dispute[DisputeFlow]
    CustomerAction -->|RequestRemainder| Blocked[BlocksClaim_untilResolved]
    CustomerAction -->|Silence, no request| Claim[ExecutorClaimsRemaining]
    Release --> Done[DealClosed]
    Dispute --> Done
    Claim --> Done
    Blocked --> CustomerAction
```

### Inviting the executor

Telegram Bot **не может** написать пользователю, который не нажал **Start**. Поэтому два сценария:

| Сценарий | Поведение |
|----------|-----------|
| Исполнитель **уже в системе** (есть в базе, нажал Start) | Заказчик указывает **@username** → приглашение появляется в «Принять сделку» + push от бота |
| Исполнитель **не в системе** | Заказчик указывает @username → создаётся **deeplink**; заказчик шарит ссылку; после Start + входа в TMA сделка видна в «Принять сделку» |

Deeplink привязан к конкретной сделке. Исполнитель может открыть offer и обсудить условия до блокировки escrow заказчиком. Escrow блокируется только после договорённости сторон.

### Payment renegotiation (приёмка)

На этапе **приёмки** заказчик может предложить **сумму ниже** изначальной (договорились в чате, частичное выполнение и т.п.):

- **Только вниз** — увеличить сумму нельзя; для большей суммы → новая сделка
- **Явное предупреждение** исполнителю: «Заказчик изменил изначальную сумму оплаты»
- **Исполнитель согласен** → release на согласованную сумму; остаток escrow возвращается заказчику
- **Исполнитель не согласен** → открывает **спор** со слайдером **1–100%** (какой % оплаты считает справедливым)

Все изменения суммы и согласия **логируются** (audit trail) — доступны AI-арбитрам и админу.

### Dispute flow

**Кто может открыть спор:**

| Инициатор | Триггер | Слайдер |
|-----------|---------|---------|
| **Заказчик** | Отклоняет результат / качество | **0–100%** возврата заказчику |
| **Исполнитель** | Не согласен с пониженной суммой при приёмке | **1–100%** оплаты исполнителю |

Общий процесс:

1. **Спор:** сторона выставляет позицию слайдером (см. таблицу выше)
2. **Материалы:** доказательства, переписка из чата сделки, файлы
3. **AI-арбитраж:** Gastón, Germán, Clemón анализируют материалы
4. **Единогласие (3/3)** → смарт-контракт исполняет решение *(если нет апелляции)*
5. **Апелляция** — доступна **даже после единогласного решения AI** → админ-панель
6. **Разногласие AI или «слишком сложно»** → автоматическая эскалация в админ-панель
7. **Админ** принимает финальное решение → on-chain исполнение

```mermaid
flowchart TD
    subgraph happy [HappyPath]
        Deposit[DepositToEscrow] --> Work[ExecutorDelivers]
        Work --> Confirm[CustomerAcceptance]
        Confirm --> Release[ReleaseToExecutor]
        Release --> PlatformFee[ExecutorDepositToPlatform]
    end

    subgraph dispute [DisputePath]
        Deposit2[DepositToEscrow] --> Work2[ExecutorDelivers]
        Work2 --> OpenDispute[OpenDisputeWithRefundSlider]
        OpenDispute --> Evidence[UploadEvidenceAndChat]
        Evidence --> AI[Gaston_German_Clemon]
        AI --> Unanimous{Unanimous3of3?}
        Unanimous -->|Yes| AutoClose[AutoCloseOnChain]
        Unanimous -->|No or TooComplex| AdminPanel[AdminPanel]
        AutoClose --> Appeal{Appeal?}
        Appeal -->|Yes| AdminPanel
        Appeal -->|No| Done[DealClosed]
        AdminPanel --> FinalDecision[AdminFinalDecision]
        FinalDecision --> Done
    end
```

---

## App navigation

Telegram Mini App — структура экранов от **Dashboard**.

```text
Dashboard
├─ Мои открытые сделки (список активных)
├─ Создать сделку (Заказчик)
│  ├─ Форма offer (сумма, ТЗ, @username, **дедлайн**)
│  ├─ Offer chat / правка условий
│  ├─ Блокировка escrow после договорённости
│  └─ Ожидание исполнителя
├─ Принять сделку (Исполнитель)
│  ├─ Список приглашений
│  ├─ Просмотр ТЗ
│  └─ Блокировка залога (N%)
├─ Активная сделка (после обоих залогов)
│  ├─ **Чат (TMA)**
│  ├─ Файлы
│  ├─ Загрузка результата (Исполнитель)
│  └─ Приёмка (Заказчик)
│     ├─ Полная оплата
│     └─ Снижение суммы (только вниз) → согласие или спор исполнителя
├─ Спор
│  ├─ Загрузка доказательств
│  ├─ Просмотр переписки
│  ├─ Решение AI
│  └─ Апелляция → админ
└─ История сделок
   ├─ Завершённые
   └─ Отменённые
```

### Screen flow

```mermaid
flowchart TD
    Dashboard[Dashboard] --> Create[CreateDeal_Customer]
    Dashboard --> Accept[AcceptDeal_Executor]
    Dashboard --> Active[ActiveDeal]
    Dashboard --> Dispute[Dispute]
    Dashboard --> History[DealHistory]

    Create --> LockCustomer[LockCustomerEscrow]
    LockCustomer --> WaitExecutor[WaitForExecutor]
    WaitExecutor --> Accept

    Accept --> ViewBrief[ViewBrief]
    ViewBrief --> LockExecutor[LockExecutorDeposit]
    LockExecutor --> BothDeposits{BothDepositsOnChain?}
    BothDeposits -->|Yes| CreateTopic[CreateArchiveTopic]
    CreateTopic --> Active

    Active --> Chat[Chat]
    Active --> Files[Files]
    Active --> UploadResult[UploadResult]
    UploadResult --> Acceptance[CustomerAcceptance]
    Acceptance -->|Full payment| Complete[Completed]
    Acceptance -->|Lower amount| Renegotiate[PaymentRenegotiation]
    Renegotiate -->|Executor agrees| PartialPay[ReleasePartialAmount]
    Renegotiate -->|Executor disputes| Dispute
    PartialPay --> Complete
    Acceptance -->|Reject quality| Dispute

    Dispute --> Evidence[UploadEvidence]
    Evidence --> AIDecision[AIDecision]
    AIDecision -->|Unanimous| AutoClose[AutoCloseOrAppeal]
    AIDecision -->|Split or Refuse| AdminQueue[AdminQueue]
    AutoClose --> Appeal[AppealToAdmin]
    Appeal --> AdminQueue
    AdminQueue --> FinalDecision[AdminFinalDecision]

    Complete --> History
    FinalDecision --> History
```

---

## TMA screens

Telegram Mini App (`apps/tma`). UI: `@telegram-apps/telegram-ui` + палитра Don Trust (ADR-0003, ADR-0010).  
Layout: `.app-shell` max 480px; `WalletBar` на денежных потоках; `Section` + `Cell`; `Placeholder` / `Spinner` для empty/loading.

### Архитектура: hub + sub-routes

**Deal hub** (`/deals/:id`) — карточка сделки: summary, timeline, простые one-tap действия (Accept, Cancel).  
**Sub-routes** — фокусные экраны с BackButton: депозит, чат, сдача результата, приёмка, спор.

```mermaid
flowchart TB
    Hub["DealHub /deals/:id"]
    Deposit["Deposit /deals/:id/deposit"]
    Chat["Chat /deals/:id/chat"]
    Deliver["Deliver /deals/:id/deliver"]
    Acceptance["Acceptance /deals/:id/acceptance"]
    Dispute["Dispute /deals/:id/dispute"]

    Hub --> Deposit
    Hub --> Chat
    Hub --> Deliver
    Hub --> Acceptance
    Hub --> Dispute
```

**Deeplink:** `startapp=deal_{id}` → redirect на deal hub.

### Маршруты

| ID | Route | Название | Роль | BackButton | MainButton |
|----|-------|----------|------|------------|------------|
| bootstrap | — | Auth loading | все | — | — |
| dashboard | `/` | Главная | все | скрыт | — |
| create | `/deals/new` | Создать сделку | заказчик | да | Lock escrow |
| invites | `/invites` | Принять сделку | исполнитель | скрыт | — |
| deal | `/deals/:id` | Сделка (hub) | обе | да | по статусу |
| deposit | `/deals/:id/deposit` | Депозит | обе | да | Lock escrow / deposit |
| chat | `/deals/:id/chat` | Чат | обе | да | — |
| deliver | `/deals/:id/deliver` | Сдать результат | исполнитель | да | Submit result |
| acceptance | `/deals/:id/acceptance` | Приёмка | обе | да | Full payment |
| dispute | `/deals/:id/dispute` | Спор | обе | да | post-MVP: Appeal |
| history | `/history` | История | все | скрыт | — |

### Корневые экраны

- **Dashboard** — список открытых сделок (`Cell`: title, amount, counterparty, status).
- **Create deal** — форма (title, brief, amount, currency, deadline, @username); MainButton «Lock escrow».
- **Invites** — список приглашений для исполнителя.
- **History** — завершённые и отменённые сделки (read-only hub).

### Deal hub

**Всегда:** заголовок, `WalletBar`, `DealSummary`, `DealTimeline`, секция Actions (`Cell` → sub-routes).

**Inline на hub (без sub-route):**

| Status | Кто | Действие |
|--------|-----|----------|
| `awaiting_executor` | исполнитель | Accept deal |
| `awaiting_executor` | заказчик | Cancel deal (popup confirm) |
| `grace_period` | заказчик | Banner: 7 дней до auto-release |
| `renegotiation` | исполнитель | Counter-offer banner + Agree / Dispute |
| `renegotiation` | заказчик | Banner: предложение отправлено |

**Progress (trunk + branches, v1 happy path):**

| Тип | Шаги |
|-----|------|
| Trunk (всегда) | Escrow → Executor → Deposits → Work → Result → Review → Paid |
| Branch (условно) | Counter-offer (`renegotiation`), Grace period (`grace_period`) |
| v2 | Dispute / AI / Admin — отдельные шаги |

**Actions → sub-routes по статусу:**

| Status | Cell / route | Кто |
|--------|--------------|-----|
| `draft` | Chat, Deposit, Edit offer, Cancel offer | заказчик / приглашённый исполнитель |
| `awaiting_customer_deposit` | Chat, Deposit | заказчик |
| `awaiting_executor` | Chat | обе |
| `awaiting_executor_deposit` | Chat, Deposit | исполнитель (+ chat обе) |
| `active` … `disputed` | Chat | обе |
| `active`, `grace_period` | Deliver | исполнитель |
| `awaiting_acceptance`, `renegotiation` | Acceptance | заказчик / исполнитель (при `renegotiation` Chat — отдельная секция на hub) |
| `disputed` | Dispute | обе |
| `active` | Open dispute → Dispute | обе |

Terminal statuses (`completed`, `cancelled`) — только summary, без actions.

### Sub-routes

- **Deposit** — сумма, валюта, WalletBar; lock escrow или executor deposit (N%). Режим mock/real — только `MOCK_BLOCKCHAIN` на API; UI без упоминания mock.
- **Chat** — full-height scroll, bubbles, polling; input вне scroll.
- **Deliver** — result note + URL; submit → `awaiting_acceptance`.
- **Acceptance** — full payment, propose lower amount, reject → dispute (customer); agree / dispute slider (executor).
- **Dispute** — slider %, AI arbiters, mock/real resolution.

### Human-readable status labels (UI)

| `DealStatus` | Label |
|--------------|-------|
| `draft` | Offer |
| `awaiting_customer_deposit` | Awaiting escrow |
| `awaiting_executor` | Waiting for executor |
| `awaiting_executor_deposit` | Awaiting deposit |
| `active` | In progress |
| `awaiting_acceptance` | Awaiting acceptance |
| `renegotiation` | Renegotiation |
| `grace_period` | Grace period |
| `disputed` | Disputed |
| `completed` | Completed |
| `cancelled` | Cancelled |

### UX rules

1. **Money CTAs in-app** — deposit, deliver, full payment: primary `<Button>` внутри TMA; **Telegram MainButton скрыт** (не дублировать native bottom chrome).
2. **BackButton** на sub-routes → deal hub; скрыт на корневых экранах.
3. **showPopup** — подтверждение cancel, dispute, release.
4. **WalletBar** обязателен перед lock escrow/deposit.
5. Bot — только «Открыть сделку» / уведомления; **без** дублирующих money-кнопок в DM.
6. Тема: `--tg-theme-*` + brand accents (см. палитру ниже).

### Brand palette (resolved)

| Token | Value | Usage |
|-------|-------|-------|
| `--dontrust-primary` | `#2aabee` | CTAs, own chat bubbles, links |
| `--dontrust-accent` | `#6c5ce7` | Secondary accents |
| Semantic bg/text/hint | `var(--tg-theme-*)` | Host theme; no hardcoded light/dark |

Реализация: `apps/tma/src/index.css`.

### Post-MVP routes

| Route | Назначение |
|-------|------------|
| `/deals/:id/appeal` | Апелляция после AI |
| `/deals/:id/files` | Вложения сделки |
| `/profile` | Кошелёк, support |

---

## Deal chat

Переписка и доказательная база для арбитража. **Чат в TMA**; **shadow** — private **archive forum + topic**. **Deal group не используется.**

### Когда открывается чат

| Этап | Escrow заказчика | Залог исполнителя | Чат / topic |
|------|------------------|-------------------|-------------|
| Создание offer | — | — | ✅ TMA + файлы; topic при первом файле |
| Переговоры / приглашение | — | — | ✅ TMA + файлы |
| Escrow заказчика заблокирован | ✅ locked | — | ✅ TMA + файлы |
| Исполнитель принял, залог pending | ✅ | pending | ✅ TMA + файлы |
| **Оба залога on-chain** | ✅ | ✅ | ✅ TMA + archive mirror |
| **24h без обоих депозитов** | — | — | ❌ cancel + purge chat/files/topic |

**Offer deposit window:** `depositDeadlineAt = createdAt + 24h`. Если статус не `active` к дедлайну — cancel, hard-delete messages, delete archive topic, refund customer escrow if locked.

### TMA chat (живой чат)

- UI чата доступен на **всех не-terminal** статусах до и после `active`
- **Dashboard** показывает **список открытых сделок** пользователя
- Сообщения: текст, ссылки, фото, документы (PDF, ZIP…), Figma как **ссылка** + опционально экспорт PDF/PNG
- **Real-time:** WebSocket или polling
- **Уведомления:** bot DM + deep link в TMA при новом сообщении
- **Edit / delete** в TMA → audit trail в topic (`✏️ EDIT`, `🗑 DELETED` + timestamp)

### Archive forum (shadow)

Bot **не создаёт** forum — только **topics** в существующих forum. Forum создаётся **разово вручную** (см. Setup).

**Env:**

```env
ARCHIVE_FORUM_LIST_IDS=-100111,-100222,-100333
```

| Аспект | Решение |
|--------|---------|
| Список forum | `ARCHIVE_FORUM_LIST_IDS` — comma-separated `chat_id`, порядок = приоритет |
| Topic на сdeal | `createForumTopic` при **первом файле** или после обоих депозитов; purge при 24h timeout |
| Mirror | Каждое сообщение TMA → `sendMessage` в topic (`message_thread_id`) |
| AI-суммаризация | **Lazy AI:** раз в час ИЛИ каждые 50 сообщений |
| Спор | Export topic + DB → Gastón / Germán / Clemón |
| Retention | Topic **30 дней** после закрытия → `deleteForumTopic` |
| Ёмкость | ~**1000** active topics / forum (практический лимит) |

### Forum routing (backend)

```text
1. Считать active topics per forum_id (из DB)
2. Порог ~900 topics → forum «почти полон»
3. Выбрать первый forum из ARCHIVE_FORUM_LIST_IDS с free slots
4. createForumTopic на выбранном forum
5. Сохранить deal ↔ (forum_chat_id, thread_id)

Если все forum в списке полны:
  → alert админу
  → разово создать ARCHIVE_FORUM_N в Telegram (Topics on)
  → добавить bot admin (can_manage_topics)
  → append chat_id в ARCHIVE_FORUM_LIST_IDS
```

Bot **не может** создать новый forum programmatically — только human **one-time setup** нового forum в списке.

### One-time forum setup (checklist)

1. Создать **private supergroup** «DonTrust Archive N»
2. **Enable Topics** (forum mode)
3. Добавить **@DonTrust_bot** admin: Post Messages, Manage Topics, Delete Messages
4. Скопировать `chat_id` → append в `ARCHIVE_FORUM_LIST_IDS`
5. Создатель может **выйти** — bot остаётся единственным оператором archive

### AI-модератор (TMA chat)

**Режим 1 — Пассивный (~90%):** lazy summary TMA-переписки в topic (~$0.01/сdeal)

**Режим 2 — Активный (~10%):** триггеры → сообщение в **TMA chat** и/или bot DM:

| Триггер | Действие |
|---------|----------|
| Дедлайн через 1 день, результат не загружен | 🔔 Напоминание исполнителю |
| Договорённость о переносе дедлайна | ✅ Зафиксировано + update deadline в backend |
| Оскорбления | 🛑 Правила + направление в спор через TMA |

```mermaid
flowchart LR
    BothDeposits[BothDepositsConfirmed] --> Topic[CreateForumTopic]
    BothDeposits --> TMAChat[TMAChatOpen]

    TMAChat --> Backend[BackendAPI]
    Backend --> DB[(MessagesDB)]
    Backend --> Mirror[BotMirrorToTopic]
    Mirror --> Topic

    Backend --> LazyAI[LazyAI_Summary]
    LazyAI --> Topic
    LazyAI --> Mod[ActiveModerator]
    Mod --> TMAChat

    Backend --> BotDM[BotDMNotify]

    Dispute[DisputeOpened] --> Export[ExportTopicAndDB]
    Export --> Arbiters[Gaston_German_Clemon]

    Close[DealClosed] --> Retain30[TopicRetention30Days]
    Retain30 --> DeleteTopic[DeleteForumTopic]
```

---

## Scope

### In scope (MVP)

- **Telegram Mini App** с навигацией Dashboard (см. App navigation)
- UI: нативная Telegram UI-библиотека + **кастомная палитра Don Trust**
- **Создать offer:** форма (**обязательный дедлайн**), @username; блокировка escrow после договорённости
- **Offer до escrow:** ранний TMA-only чат, редактирование условий заказчиком, отмена без refund
- **Settlement (ADR-0018):** после grace period исполнитель может **Claim** остаток escrow on-chain, если заказчик не выставил `RequestRemainder`; **без oracle auto-release транзакций**
- **Приглашение:** in-app для известных пользователей; **deeplink** для новых (до Start)
- **Принять сделку:** список приглашений, просмотр ТЗ, блокировка залога исполнителя (N%)
- **Dashboard:** список **открытых сделок**
- **TMA chat** на стадии offer для переговоров; mirror в archive topic только после **обоих залогов** on-chain
- **ARCHIVE_FORUM_LIST_IDS** + backend routing по free topic slots (~1000/forum)
- **Без deal group**, **без service user**
- Archive: mirror, edits, lazy AI summary; 30-day topic retention
- **AI-модератор** в TMA chat (passive / active)
- **Активная сделка:** чат, файлы, результат, приёмка
- **Пересмотр суммы:** только вниз на приёмке; согласие исполнителя или его спор (1–100%)
- **Спор:** доказательства, переписка, решение AI, апелляция
- **История:** завершённые и отменённые сделки
- **Админ-панель:** настройка N% залога; очередь апелляций и эскалаций; финальное решение
- **Allowlist админов**
- Депозиты: escrow заказчика + залог исполнителя; **TON** или **USDT Jetton**
- Отмена до `active`: только заказчик; до escrow — без refund, после escrow — refund заказчику
- AI-арбитраж: Gastón / Germán / Clemón; слайдеры 0–100% (заказчик) / 1–100% (исполнитель)
- TON Connect (кошелёк из Mini App)

### Out of scope (MVP)

- Отдельный публичный web-сайт / standalone mobile app для клиентов
- Фиатные платежи и банковские интеграции
- Другие блокчейны (кроме TON)
- Другие токены (кроме TON и USDT Jetton)
- B2B / корпоративные сценарии
- Многосторонние сделки (>2 участников)
- Self-service регистрация админов
- Возврат залога исполнителю (залог всегда остаётся платформе)
- Telegram deal group на сделку
- MTProto service user pool
- Увеличение суммы сделки после создания (только новая сделка)

---

## Architecture

_High-level components, data flow, technology stack._

| Layer | Choice | Notes |
|-------|--------|-------|
| Client UI | Telegram Mini App | `@telegram-apps/sdk` + `@telegram-apps/telegram-ui` (или экв.) |
| Client theme | Don Trust palette | Кастомные CSS-переменные поверх нативных компонентов |
| Admin UI | `apps/admin` static site | Allowlist-gated; Telegram admin bot Mini App |
| Admin auth | Allowlist | Доступ только пользователям из списка админов |
| Platform | Telegram Bot + Mini App | Bot only; no MTProto service user |
| Deal chat | TMA in-app chat | Ранний TMA-only chat на offer; archive topic после обоих залогов |
| Shadow archive | Forum list + topics | `ARCHIVE_FORUM_LIST_IDS`; ~1000 topics/forum |
| Blockchain | TON | Escrow + platform fee smart contracts |
| Tokens | TON, USDT Jetton | Только эти два |
| Wallet | TON Connect | Из Mini App |
| Backend | Hono + Node.js + Prisma | REST API; mock blockchain MVP (ADR-0009) |
| Database | PostgreSQL | Users, deals, messages, mock tx, disputes |
| AI | GPT, Gemini, Claude | Gastón / Germán / Clemón; lazy summarization TMA chat |
| Hosting | Render | MCP and skills configured (ADR-0001) |
| Repository | GitHub `BobPoundmax/DonTrust` | Private |

### Diagram

```mermaid
flowchart LR
    subgraph clients [ClientChannel]
        Customer[Customer] --> MiniApp[TelegramMiniApp]
        Executor[Executor] --> MiniApp
    end

    subgraph adminChannel [AdminChannel]
        Admin[Admin_Allowlist] --> AdminPanel[AdminPanel]
    end

    MiniApp --> TONConnect[TONConnect]
    TONConnect --> EscrowSC[EscrowSmartContract]
    MiniApp --> Backend[BackendAPI]
    Backend --> TMAChat[TMAChat]
    Backend --> Mirror[BotMirrorToTopic]
    Mirror --> ArchiveTopic[ArchiveForumTopic]
    Backend --> BotDM[BotDMNotify]
    AdminPanel --> Backend
    Backend --> GPT[Gaston_GPT]
    Backend --> Gemini[German_Gemini]
    Backend --> Claude[Clemon_Claude]
    Backend --> EscalationQueue[EscalationQueue]
    EscalationQueue --> AdminPanel
    EscrowSC --> TONNetwork[TONNetwork]
```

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

### ADR-0002 — Product foundation

- **Date:** 2026-06-20
- **Context:** Нужно зафиксировать продуктовое видение перед разработкой.
- **Decision:**
  - P2P escrow на TON (TON + USDT Jetton)
  - Global market
  - AI-арбитраж: GPT/Gastón, Gemini/Germán, Claude/Clemón; единогласие → auto-close
  - Эскалация в админ-панель при разногласии AI или отказе
  - Слайдер частичного возврата 0–100% при споре
- **Alternatives considered:** Фиатный escrow; ручной арбитраж без AI; один AI-арбитр

### ADR-0003 — Client and admin UI channels

- **Date:** 2026-06-20
- **Context:** Нужен канал для пользователей и отдельный интерфейс для эскалированных споров.
- **Decision:**
  - **Клиенты** (заказчик, исполнитель) → **Telegram Mini App**
  - UI на **нативной Telegram UI-библиотеке** с **кастомной цветовой палитрой** Don Trust
  - **Админы** → отдельный **admin UI** с доступом по **allowlist**
  - Админ-панель: очередь споров, где AI не достигли единогласия или ушли в отказ; финальное решение и on-chain исполнение
- **Alternatives considered:** Standalone web/mobile для клиентов; один UI для всех ролей; self-service admin registration

### ADR-0004 — Executor deposit and appeals

- **Date:** 2026-06-20
- **Context:** Платформе нужен устойчивый доход и защита заказчика при недобросовестном исполнителе; пользователям — право оспорить решение AI.
- **Decision:**
  - Исполнитель при принятии сделки блокирует **N% от суммы** (default **1%**)
  - **N настраивается в админке** (акции, экономика)
  - Залог **не возвращается** — всегда остаётся платформе (AI, инфра, human arbitration)
  - При успешной сделке исполнитель получает **полную сумму escrow**; залог — отдельно платформе
  - При споре в пользу заказчика залог покрывает оплату услуг за счёт исполнителя
  - **Апелляция** доступна **после единогласного решения AI** → эскалация к админу
  - Автоэскалация при разногласии AI или отказе («слишком сложно»)
- **Alternatives considered:** Возврат залога при успехе; фиксированная комиссия с заказчика; запрет апелляции после AI

### ADR-0005 — Invitations and payment renegotiation

- **Date:** 2026-06-20
- **Context:** Telegram Bot не может писать пользователям без Start; нужен механизм частичной оплаты при договорённости в чате.
- **Decision:**
  - Приглашение по **@username**; если исполнителя нет в базе → **deeplink** на сделку (шарит заказчик)
  - На **приёмке** заказчик может снизить сумму (**только вниз**); увеличение → новая сделка
  - Исполнитель **соглашается** → partial release; **не соглашается** → спор со слайдером **1–100%** оплаты
  - Заказчик при **отклонении качества** → спор со слайдером **0–100%** возврата
  - Все изменения суммы логируются для арбитража
- **Alternatives considered:** Только заказчик инициирует спор; фиксированная сумма без пересмотра; публичная доска заказов вместо username

### ADR-0006 — Deal chat and archive forum *(superseded by ADR-0008)*

- **Date:** 2026-06-20
- **Status:** Superseded
- **Note:** Первоначально: Telegram deal group + archive topic. Заменено ADR-0008.

### ADR-0008 — TMA chat and archive forum list

- **Date:** 2026-06-20
- **Context:** Deal group упирается в 50 groups/day и ops service user; нужен scale через forum topics без MTProto.
- **Decision:**
  - **Чат** → **TMA in-app**; открывается только после **обоих залогов** on-chain
  - **Dashboard** → список **открытых сделок**
  - **Shadow archive** → forum + **1 topic/deal**; bot mirror сообщений + edits
  - **Forums:** `ARCHIVE_FORUM_LIST_IDS`; backend выбирает forum с free slots (~900/1000 threshold)
  - Все forum full → alert admin → manual create ARCHIVE_FORUM_N → append в list
  - **Bot** создаёт topics; **не** создаёт forum (one-time human setup)
  - **No deal group**, **no service user**; bot DM для уведомлений
  - AI-модератор + lazy summary; topic retention 30 days
- **Alternatives considered:** Deal group; MAIN/BACKUP env; chat до залога исполнителя

### ADR-0009 — MVP mock blockchain + real TON Connect

- **Date:** 2026-06-21
- **Context:** Нужен end-to-end TMA + API до готовности смарт-контрактов.
- **Decision:**
  - **Stack:** TypeScript monorepo — `apps/tma` (Vite React), `apps/api` (Hono + Prisma), `packages/shared`
  - **Hosting:** Render — static site (TMA) + web service (API) + PostgreSQL
  - **`MOCK_BLOCKCHAIN=true`:** депозиты, release, auto-release — state transitions + `mock_transactions`; без on-chain tx
  - **TON Connect:** реальное подключение кошелька (testnet); адрес сохраняется в `users.wallet_address`; UI требует wallet перед mock deposit
  - **Auth:** Telegram `initData` → JWT
  - **Chat:** polling 3s; archive mirror / Bot DM / real AI — вне этой итерации
  - **Dispute:** mock AI (2s delay, unanimous stub)
- **Alternatives considered:** NestJS; Python FastAPI; fake wallet address input без TON Connect

### ADR-0007 — Mandatory deadline and auto-release *(auto-release superseded by ADR-0018)*

- **Date:** 2026-06-20
- **Context:** Нужен дедлайн для AI-напоминаний; защита исполнителя от «молчащего» заказчика после сдачи работы.
- **Decision:**
  - **Дедлайн обязателен** при создании сделки
  - Перенос дедлайна — по договорённости в чате, фиксация ботом
  - **7 дней после дедлайна** (grace period): заказчик **оплачивает** или **открывает спор**
  - ~~Молчание → auto-release полного escrow исполнителю~~ — **удалено ADR-0018**, заменено на исполнитель-инициированный `ClaimRemaining`
  - **Спор в grace period** → обычный dispute flow, claim недоступен пока открыт спор
- **Alternatives considered:** Бессрочное ожидание приёмки; auto-release сразу в день дедлайна; auto-release без права спора

### ADR-0010 — TMA deal hub + sub-routes

- **Date:** 2026-06-21
- **Context:** Monolith `DealDetailPage` перегружен; нужен аккуратный TMA UX с native BackButton и фокусными money/chat flows.
- **Decision:**
  - **Deal hub** (`/deals/:id`) — summary, timeline, Cell-навигация, простые inline actions
  - **Sub-routes:** `/deposit`, `/chat`, `/deliver`, `/acceptance`, `/dispute`
  - Hub не дублирует формы sub-routes; guards redirect при неверном статусе/роли
  - Brand palette: `#2aabee` primary, `#6c5ce7` accent, semantic `--tg-theme-*`
- **Alternatives considered:** Monolith на одном экране; отдельный route на каждый deal status (wizard)

### ADR-0011 — Admin panel MVP

- **Date:** 2026-06-21
- **Context:** Admin UI was a placeholder; нужны allowlist, настройка % залога и очередь споров с финальным решением.
- **Decision:**
  - **Admin UI:** отдельное static-приложение [`apps/admin`](../apps/admin), деплой `dontrust-admin` на Render
  - **Allowlist:** `ADMIN_TELEGRAM_IDS` — comma-separated numeric Telegram user IDs в env API
  - **Auth:** admin Mini App → `initData` подписан **admin-ботом** (`TELEGRAM_BOT_ADMIN_TOKEN`) → JWT; `/admin/*` проверяет allowlist
  - **Platform config:** таблица `platform_config` (singleton) для `depositPercent`; новые сделки берут значение оттуда
  - **Dispute escalation:** статусы `ai_pending` → `admin_pending` (appeal/escalate) → `resolved` (admin или accept AI)
  - **Admin API:** settings, dispute queue, dispute detail, finalize decision (mock release)
- **Alternatives considered:** Admin routes в TMA; allowlist в DB; username-based allowlist

### ADR-0012 — Client bot webhook, welcome, archive mirror MVP

- **Date:** 2026-06-23
- **Context:** ADR-0009 отложил bot DM, archive mirror и webhook; нужен end-to-end bot onboarding и shadow archive для споров.
- **Decision:**
  - **Webhook** `POST /webhooks/telegram` на API; `setWebhook` + `setChatMenuButton` при старте (если env заданы)
  - **`/start`** → upsert user → приветствие RU + inline **Open Don Trust** (`web_app` → `TELEGRAM_TMA_URL`)
  - **`/start inv_{dealId}`** → то же + кнопка «Открыть сделку» (`startapp=deal_{id}`)
  - **Menu Button** (Wallet pattern) — постоянная кнопка слева от input в чате с ботом
  - **Invite links:** `start=inv_{id}` (bot) + `startapp=deal_{id}` (TMA)
  - **Archive:** после обоих депозитов → `createForumTopic` в forum из `ARCHIVE_FORUM_LIST_IDS`; mirror текстовых сообщений TMA → topic
  - **DM:** новое сообщение в чате сделки, приглашение исполнителю (если уже в базе)
  - **Fail-safe:** без token / forum IDs — API без изменений, warning в лог
  - **Scope iteration 1:** текст only; edit/delete, files, lazy AI, retention cron — позже
- **Alternatives considered:** Long polling only; ReplyKeyboard вместо Menu Button; GrammY/Telegraf

### ADR-0013 — Demo MVP: archive v2, notifications, AI moderator

- **Date:** 2026-06-26
- **Context:** ADR-0012 оставил archive iteration 2, proactive bot notifications, AI moderator и dispute polish на потом; нужен production-like demo без on-chain денег.
- **Decision:**
  - **Archive v2:** edit/delete audit trail в topic; файлы в чате (multipart → Telegram `file_id` через mirror); lazy AI summary (cron: 1h / 50 messages); topic retention 30 days (`ARCHIVE_RETENTION_DAYS`)
  - **Health / setup:** `/health` возвращает `archiveForums[]` с verify через `getChat`; startup log + auto-detect forum при promote (ADR-0012)
  - **Notifications:** deadline −1d (исполнитель); grace −3/−1d (заказчик); auto-release; dispute opened / AI resolved / appeal / admin decision
  - **AI moderator:** keyword + OpenAI Moderation; deadline extension из чата (regex + optional GPT); system messages в TMA + mirror
  - **Dispute:** evidence (file/link); auto-trigger mock AI при open; dispute branch в timeline
  - **Limits:** `MAX_ATTACHMENT_BYTES` default 20 MB (demo; Telegram Bot API до 50 MB)
  - **Forum threshold:** `ARCHIVE_TOPIC_THRESHOLD` default **900** active topics
  - **OpenAI:** optional `OPENAI_API_KEY` — summary + moderation + deadline LLM fallback; stub summary без ключа
- **Alternatives considered:** S3 file storage; WebSocket chat; manual mock AI button only

### ADR-0014 — OpenRouter AI arbiters and admin-configurable prompts

- **Date:** 2026-06-26
- **Context:** Mock AI arbiters and direct OpenAI calls need replacement with tiered real arbitration (Gastón / Germán / Clemón), passive chat monitoring via OpenRouter, and operator-editable models/prompts without redeploy.
- **Decision:**
  - **Provider:** OpenRouter (`OPENROUTER_API_KEY` on API only); chat completions for summary, moderation LLM, deadline detect, and arbitration
  - **Tiers (deal amount, USDT ≈ TON 1:1):** Compact ($1–100), Standard ($100–10K), Premium ($10K+); default models per tier in `ai_platform_config`
  - **Arbitration:** 3 parallel arbiters; unanimous within `unanimousTolerancePercent` (default 5) → result stored; else `admin_pending`; any `tooComplex` → `admin_pending`
  - **Provider failure:** `ai_pending` + `aiProviderErrorAt`; neutral user message (`aiReviewDelayed`); admin stuck queue + retry; cron auto-retry when healthy
  - **Config:** `ai_platform_config` singleton seeded on startup; Admin Settings UI for models (curated dropdown) and prompts
  - **Chat monitoring defaults:** `openai/gpt-5.4-nano` for summary, moderation, deadline
- **Alternatives considered:** Per-provider API keys; env-only prompts; majority 2/3 voting; mock fallback in production

### ADR-0015 — TON escrow smart contracts (Tact)

- **Date:** 2026-06-27
- **Context:** Mock blockchain MVP needs real on-chain escrow; env vars for platform wallet and factory address are in place.
- **Decision:**
  - **Language:** Tact + Blueprint in `packages/contracts`
  - **Pattern:** `EscrowFactory` (singleton, `ESCROW_FACTORY_ADDRESS`) deploys `DealEscrow` per deal
  - **Tokens:** TON + USDT Jetton (testnet master in env / TMA config); USDT amounts use **6** decimals on-chain, TON **9**
  - **USDT flow:** TMA sends jetton transfer to escrow; contract stores jetton wallet on first notification; release/dispute/auto-release/cancel send jetton outbound via treasury/executor/customer wallet addresses
  - **Redeploy:** after contract code changes run `npm run contracts:deploy:testnet` and update `ESCROW_FACTORY_ADDRESS`
  - **Platform wallets (MVP testnet):** one operator wallet — deploy, treasury (N% fee), oracle signing
  - **Auto-release:** oracle calls `triggerAutoRelease`; contract enforces `resultDelivered`, `!disputed`, `now >= deadline + gracePeriod`
  - **Grace period:** admin-configurable (`platform_config.gracePeriodDays`), default **7**, snapshot on deal at creation, max **30**
  - **Cancel:** customer only before both deposits (not Active) → escrow refund
  - **Partial release:** oracle only, minimum **1%** to executor
  - **Deadline update:** oracle `updateDeadline` after chat agreement
- **Alternatives considered:** FunC; single contract for all deals; permissionless auto-release; 0% partial release

### ADR-0016 — Pre-deposit offer negotiation

- **Date:** 2026-06-28
- **Context:** Заказчик и исполнитель могут не договориться по цене/условиям; блокировать escrow до переговоров создаёт лишний refund flow и мешает гибкой договорённости.
- **Decision:**
  - Создание сделки стартует как **offer** (`draft`) без блокировки escrow
  - На offer доступен ранний **TMA-only chat**; archive topic не создаётся до обоих депозитов
  - Заказчик может редактировать сумму/условия offer до блокировки escrow
  - Заказчик может отменить deal до `active`; до escrow это простой cancel, после customer escrow — refund заказчику
  - Archive topic создаётся только после обоих депозитов; отменённые offer не занимают Telegram topics
- **Alternatives considered:** Блокировать escrow до переговоров; создавать archive topic сразу на offer и удалять при cancel; отдельная сущность Offer вместо `draft`

### ADR-0017 — Chat throughout deal + offer deposit window

- **Date:** 2026-06-30
- **Context:** Чат закрывался между escrow заказчика и залогом исполнителя; исполнитель не мог оплатить 1% при mismatch кошелька в контракте; дублирование native MainButton.
- **Decision:**
  - **Chat + files** доступны с `draft` через все pre-active и post-active статусы (`CHAT_STATUSES` в `packages/shared`)
  - **Archive topic** создаётся при первом file upload (`ensureArchiveTopic`); удаляется при 24h offer timeout
  - **`depositDeadlineAt`** = `createdAt + 24h`; cron отменяет offer без `active`, purge messages, delete topic, refund escrow
  - **Executor wallet:** customer escrow только если executor имеет wallet в DB; `acceptDeal` и executor deposit проверяют совпадение с on-chain executor
  - **UX:** money CTAs in-app only; `useHideTelegramMainButton` глобально; bot без deposit-кнопок
- **On-chain vs off-chain:** deadline/grace/amounts/addresses — on-chain (ADR-0015); offer 24h window и chat — off-chain
- **Alternatives considered:** MainButton для deposit; chat only after both deposits (ADR-0008)

### ADR-0018 — EscrowVault v3.1 settlement model

- **Date:** 2026-07-01
- **Context:** Per-deal `DealEscrow` (ADR-0015) needs an oracle-signed cron transaction (`TriggerAutoRelease`) to close a deal when the customer goes silent after grace period — extra gas, extra trust in the oracle key, and no story for partial settlement without a full dispute. Test deals accumulated on testnet against the old contract have no realistic migration path.
- **Decision:**
  - Replace the per-deal `EscrowFactory` + `DealEscrow` pattern with a single **`EscrowVault`** contract holding a `dealId → Deal` dict; supports **TON and USDT Jetton** in the same vault
  - Settlement messages: `CancelOpenDeal` (customer or oracle timeout path, refunds funded OPEN deal before executor fee), `PayPartial` (customer, repeatable, capped by balance), `Release` (customer, full balance, **allowed even if disputed** — peaceful close), `RequestRemainder` (customer, only after deliver/`resultNote`, blocks `ClaimRemaining`), `CancelRemainderRequest` (customer, reverses the request), `ClaimRemaining` (executor, only after `deadline + grace`, `!remainderRequested`, and `!disputed`), `DeclineRemaining` (executor, refunds remaining balance to customer), `Resolve` (oracle, dispute only)
  - **No oracle auto-release/auto-refund cron transactions** — `TriggerAutoRelease` (ADR-0007, ADR-0015) is removed; after grace period, settlement is a direct on-chain action by customer (`Release`/`RequestRemainder`) or executor (`ClaimRemaining`/`DeclineRemaining`); backend only sends push reminders
  - `PayPartial` minimum chunk: `max(1% of amount, 0.01 TON dust)`; balance reaching 0 auto-closes the deal on-chain
  - Settlement deadline = `max(backendDeadline, onChainDeadline) + grace`; API re-reads on-chain deadline after `ExtendDeadline`
  - Release confirmed on-chain while `disputed` → backend closes the dispute off-chain
  - **No migration** for existing per-deal `DealEscrow` deals — all test deals purged from DB/chat/archive without on-chain fund recovery; old per-deal contracts are abandoned on testnet
  - **Implementation (Этап 1):** `EscrowVault` Tact contract (`packages/contracts/contracts/escrow_vault.tact`) — dict `dealId → Deal`, on-chain messages `OpenDeal`, `PayFee` (executor N% → treasury), `CancelOpenDeal`, `PayPartial`, `Release`, `ExtendDeadline`, `RequestRemainder`, `CancelRemainderRequest`, `ClaimRemaining`, `DeclineRemaining`, `Resolve` (oracle); TON via direct message, USDT Jetton via TEP-74 transfer + forward payload (`OpenDeal`/`PayFee`). Deliver stays off-chain: since there is no executor `DeliverResult` tx, two **oracle-only, fund-neutral** state-sync messages mirror off-chain state so on-chain guards stay consistent — `MarkDelivered` (gates `RequestRemainder`) and `SetDisputed` (gates `Resolve` and blocks `ClaimRemaining`; `Release` remains allowed for peaceful close). Env `ESCROW_VAULT_ADDRESS`; message reference in `packages/contracts/vault-messages.md`.
- **Alternatives considered:** Keep oracle auto-release with a manual admin override; migrate old `DealEscrow` deals into the new vault; keep per-deal factory but drop only the oracle timer call; executor-signed on-chain deliver (rejected — wallet-mismatch/gas friction, ADR-0017)

---

## Open questions

_Unresolved items for future sessions._

1. ~~Язык смарт-контрактов: FunC vs Tact vs другой~~ — **Tact** (ADR-0015)
2. Telegram Bot: push о статусах спора — **реализовано** (dispute opened, AI resolved, appeal, admin decision; ADR-0013)
3. Критерии «слишком сложное дело» для AI — **частично:** arbiter JSON `tooComplex` + spread > tolerance (ADR-0014)
4. MVP timeline и первый тип сделки (услуга vs товар)
5. Юридическая модель (disclaimer, jurisdiction)
6. ~~On-chain логика partial release, auto-release и распределения залога~~ — **ADR-0015**, oracle auto-release убран **ADR-0018**
7. Срок апелляции после решения AI (лимит по времени?)
8. ~~Отмена сделки: кто и на каком этапе может отменить~~ — customer до Active; до escrow без refund, после escrow refund заказчику (ADR-0015, ADR-0016)
9. Срок жизни invite/deeplink ссылок (формат зафиксирован: `startapp=deal_{id}`, `start=inv_{dealId}`)
10. ~~Минимальный % при partial pay~~ — **min 1%** executor (ADR-0015), **max(1%, 0.01 TON dust)** в EscrowVault (ADR-0018)

---

## Changelog

| Date | Change |
|------|--------|
| 2026-06-20 | Initial specification template and infrastructure scaffolding |
| 2026-06-20 | Vision, MVP scope, architecture, ADR-0002 (product), ADR-0003 (Telegram Mini App + admin allowlist) |
| 2026-06-20 | App navigation, executor deposit (ADR-0004), appeals, chat/files, updated dispute flow |
| 2026-06-20 | Invitations + deeplink (ADR-0005), payment renegotiation, dual dispute sliders |
| 2026-06-20 | Deal chat, archive forum+topics, AI moderator (ADR-0006), Telegram group limits |
| 2026-06-20 | Mandatory deadline + 7-day auto-release (ADR-0007) |
| 2026-06-20 | TMA chat, ARCHIVE_FORUM_LIST_IDS, chat after both deposits (ADR-0008); no deal group / service user |
| 2026-06-21 | TMA + Hono API MVP with mock blockchain and real TON Connect (ADR-0009); monorepo scaffold |
| 2026-06-21 | TMA screen catalog and sub-route architecture (ADR-0010); brand palette resolved |
| 2026-06-21 | Admin panel MVP: allowlist, platform config, dispute queue (ADR-0011) |
| 2026-06-22 | Invite deeplink UI on deal hub when executor has not started the bot (ADR-0005) |
| 2026-06-23 | WalletBar: TON and USDT balances via TonAPI (testnet), refresh on connect and manual button |
| 2026-06-23 | TMA Progress: trunk timeline + counter-offer/grace branches; renegotiation hub panel with payment warnings; invite copy without popup |
| 2026-06-23 | Client bot webhook, welcome + Menu Button, archive topic mirror, chat/invite DM (ADR-0012) |
| 2026-06-23 | Single customer invite link (bot start=inv_{id}); bot routes to Invites; copy-on-click UI |
| 2026-06-24 | Invite links: auto-resolve bot username via getMe when env missing; health inviteLinksEnabled |
| 2026-06-24 | Production deploy verification: health deploy flags, archive forum auto-detect on bot promote, RENDER_SERVICES checklist |
| 2026-06-26 | Demo MVP: archive v2 (files, edit/delete, lazy summary, retention), bot notifications, AI moderator, dispute evidence + auto mock AI (ADR-0013) |
| 2026-06-26 | OpenRouter AI arbiters (tiered Compact/Standard/Premium), ai_platform_config, admin AI settings (ADR-0014) |
| 2026-06-27 | TON escrow contracts: Tact Factory+DealEscrow, auto-release oracle guards, admin grace period, cancel/partial rules (ADR-0015) |
| 2026-06-27 | Real testnet TON + USDT: currency-aware chain units (shared), jetton release in DealEscrow, TMA jetton deposits via TonConnect, API on-chain confirm for USDT; redeploy factory required after contract update |
| 2026-06-27 | Grace period end-to-end (API cron fixes, TMA accept/dispute in grace, dynamic countdown); API↔TON bridge scaffold (escrow deploy, oracle auto-release/resolve) |
| 2026-06-27 | TMA UI: убраны mock-кнопки и лейблы; единые CTA (Create deal, Lock escrow, Full payment); депозиты через confirm endpoint; escrow retry + wallet-connect redeploy; silent mock fallback удалён |
| 2026-06-27 | Fix per-deal escrow deploy on Render: contracts:build in API CI, copy EscrowFactory.compiled.json to dist/assets; explicit deploy errors; W5-derived oracle/treasury for address compute |
| 2026-06-28 | Pre-deposit offer negotiation: early TMA-only chat, editable offer terms, customer cancel/refund before active (ADR-0016) |
| 2026-06-30 | Chat throughout deal + files from offer, 24h deposit window with purge, executor wallet validation, in-app-only deposit CTAs (ADR-0017) |
| 2026-07-01 | EscrowVault v3.1: single vault contract, PayPartial/RequestRemainder/Claim/Decline settlement, no oracle auto-release/refund tx, no migration from old DealEscrow (ADR-0018); test deals purged from DB/chat/archive; oracle auto-release call removed from API grace-period cron |
| 2026-07-01 | EscrowVault contract implemented (Этап 1): `escrow_vault.tact` (dict dealId→Deal, TON + USDT Jetton), oracle state-sync `MarkDelivered`/`SetDisputed`, 17 sandbox tests (flows A/B/C, Release-while-disputed, cancel request, jetton), deploy scripts + `ESCROW_VAULT_ADDRESS`, `vault-messages.md` interlayer reference (ADR-0018) |
| 2026-07-01 | EscrowVault v3.1 finalization hardening: `CancelOpenDeal` refunds funded OPEN deals before `PayFee`; `ClaimRemaining` is blocked while disputed; Jetton PayFee forwards exact fee and refunds overpay; sandbox coverage expanded to 29 Vault tests plus legacy compatibility tests |
