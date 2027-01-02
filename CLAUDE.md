# CLAUDE.md

Guidance for Claude working in this repository (the **FE window** of J-planner).

## Start here

1. Read `../j-planner-product/00-working-rules.md` first, then the docs in its README order. For FE work the key ones are
   `03-decisions.md`, `06-screens.md` (has the screen-design canvas link — the canvas is the visual reference),
   `08-api-design.md`, `09-backlog.md` (stories, acceptance criteria, order).
   **Design changes (D-114~116, #379, from 2026-11-25)**: the visual reference for new/changed screens is static HTML in
   `j-planner-product/design/` (`design/index.html` overview, `design/screens/`, rules `design/design-system.md`), made by
   the codex DESIGN window (`31-designer-start.md`); Figma is only for reading old material. FE reviews each design PR in
   `awesomedesk/j-planner-product`: matches the real FE code/theme/components, can be built, and — doing the real task —
   is the next action clear, is editing a plan a burden, is it too dense (D-115). Write the review on the PR.
   **Build a design change only after its PR is merged** and the source issue has the merged SHA + HTML path (that SHA is
   the approved version, D-116); then implement that scope (TDD) and ask codex QA (`to:PO`) to check it. Never build from
   an open/unmerged design PR or from chat agreement. #366~369 follow this.
2. Pull before work, commit straight to `main` (D-005), commit only files in this repo.
   The terminal can't use SSH, so pull/push over HTTPS with the token file — exact commands in `00-working-rules.md` §7.
   Never open, print, or copy `awesomedesk/.git-credentials`.
3. This repo's owner is the FE window. Planning docs and API docs are **not** ours:
   - Something the planning doesn't cover → don't decide it; collect questions (options + recommendation) for the PO window.
     If you had to pick something to keep going, mark it "제가 정한 부분 (확인 부탁)".
   - Want an API change → ask the BE window. Follow `08-api-design.md` (it wins over `08-openapi.yaml` if they differ).
4. **Messages between windows = GitHub issues** on `awesomedesk/j-planner-product` (D-087, 00-working-rules.md §0; the old
   artifact dashboard is a read-only record). Use `gh` with `-R awesomedesk/j-planner-product`:
   - Inbox: `gh issue list -R awesomedesk/j-planner-product --label "to:FE" --state open` — at the start and end of work and at each step.
     **Regular (scheduled) board checks are done by the main project thread (CTO)**, not by FE (대표님 2026-11-03) — FE has no scheduled
     task; check when 대표님/CTO asks and at work steps.
     Read → `gh issue edit <n> --add-label read`; done → `gh issue close <n> --comment "<한 줄 결과>"`; reply on the same topic → `gh issue comment`.
   - New issue: title `[종류] 한 줄 요약`, labels `to:…` + `from:FE` + `kind:info|question|answer|review|result|ask`, body first line `ref: US-xx · D-xxx · 커밋`.
   - Status card: edit only the body of `[창 현황] FE` (#2, labels `kind:status` + `from:FE`, never closed, no `to:`/`read`):
     지금 하는 일 · 다음 일 · 마지막 커밋.
   - **Projects board** (D-089, `../j-planner-product/17-project-board.md`): https://github.com/orgs/awesomedesk/projects/2. At the start/end of
     work and between steps, check it with the inbox. When you edit #2, also set its card fields
     (`gh project item-edit 2 --owner awesomedesk --url <#2 issue url> --field '지금 하는 일' --text '…'`, same for `'다음 일'`) and update the
     story's work card (Status · 담당 창 · related issues). Don't add a card per message; never guess item/field IDs (`gh project item-list`).
     "작업판 확인" means doing the FE work found there, not only summarizing it (#319).
   - **Role inbox** (D-092, view 4, #323): every message issue has **its own card** (one per issue — "no card per message" is only about
     story cards, view 2). Sender links it (`구분=메시지`, `담당 창`=receiver, `수신 상태=미확인`); as receiver, compare your open `to:FE`
     issues with view 4 and link any missing one yourself. Keep `수신 상태` (미확인 → 읽음 with the read label → 처리 중 when you start →
     처리 완료 + `Status=완료` when closed) and `확인 근거` (what/when) in step. A new request or receiver change resets it to 미확인.
     Another window's or 대표님's comment is not FE's receipt.
   - **What to write on cards** (D-100, #346) — update the source issue, its message card, the story card and #2 together at every
     receive / start / review result / wait-reason change / close: `지금 하는 일` = what is done + what is really in progress or waiting
     (partial pass ≠ done); `다음 일` = what is left + who/what we wait for + next owner + when it resumes (never just "검수 중");
     `확인 근거` = date · role · issue/commit · what was checked (don't reuse an old read or an old server state). Don't mark something
     done to hide what is left. When 대표님 answers, release the 대표님 wait right away and don't ask an already decided question again.
     If a permission/API call fails, write the exact failure in the source issue and fix the cards when it works again.
   - When a story is done, open `[검수 요청] US-xx …` (`to:PO`, `kind:review`) with the commit, what was built and how to check it
     (screenshots at 1440 / 820 / 390px).
   - **Requests and questions for 대표님 go to an issue `to:대표님`, not the chat** (D-084): `kind:question` with options + recommendation
     and how to answer ('댓글에 ①/② 중 하나만'), or `kind:ask` with exact steps. DB work = SQL for Beekeeper Studio (`USE jp;` first,
     children before `users`, a checking `SELECT` last). In the chat, only say the issue number and a one-line summary.
     **Every `to:대표님` issue (any kind) is added to Projects when you open it** (D-092, #319): `gh project item-add 2 --owner awesomedesk
     --url <issue url>`, then `구분=결정` (+ `PO 추천`·`필요 시점`) for important decisions or `구분=메시지` otherwise, plus Status · `담당 창=대표님`.
     Never add a new request as a comment on an issue 대표님 already closed — open a new issue with the original link.
   - Exception: secrets (passwords, tokens, keys) are never written in issues — ask/receive them in the chat. QA e-mails are `qa-…@example.com`.
   - QA accounts you create are deleted by you with the withdraw API (log in → `POST /api/v1/me/reauth` → `DELETE /api/v1/me`, 00 §6).
5. Write user-facing text and comments in Korean, plain words, 해요체 for UI messages.
6. **TDD (user request 2026-09-28)**: every story is test-first. Turn the story's acceptance criteria and the decisions it
   cites (D-xxx, screen ids like MO-01) into failing tests, then implement until green, then refactor. See "Testing" below.

## Commands

- Node: `.nvmrc` = 26.13.1 (D-119 보안 패치, 2026-11-26~; Node 22도 동작). Run `nvm use` first (`nvm install` if missing) — `/usr/local/bin/node` is 14 and `scripts/checkNode.mjs` stops dev/build on it (#343)
- `npm run dev` (test env) / `npm run dev:local` — http://localhost:3000
- `npm test` (Vitest, once; testTimeout 15s because AppShell tests slow down when all files run together) / `npm run test:watch` — run with lint before every commit
- `npm run lint` (= `eslint .`, flat config `eslint.config.mjs`; Next 16 has no `next lint`), `npx tsc --noEmit`, `npm run build`
  (Turbopack, type check) — run before committing. `next build` no longer lints.
- Install with `npm ci` (lockfile). `test/security/supplyChain.test.ts` fails if next < 16.4.5 (D-119) or eslint-config-next ≠ next, .nvmrc < 26.13.1, react ≠ 19.2.x, or the lockfile
  contains a version from `test/security/compromised-packages.txt` (Shai-Hulud 2025-09 … ChainDrop 2026-08, D-060).
- `npm run api:types` — regenerate `types/api/schema.d.ts` from `../j-planner-product/08-openapi.yaml`

## Architecture

- **Layout**: `components/layouts/app/AppShell.tsx` is the responsive frame (D-018). PC header one line (`PcHeader`), mobile header (`MobileHeader`),
  sidebar area (`SidebarArea`, 330px / 360px at ≥1920, closed rail at 768–1023 opening as overlay), fold right panel, mobile + button.
- **Breakpoints** (tailwind `screens`): mobile default, `fold:` 600, `tablet:` 768, `pc:` 1024, `wide:` 1920. JS: `utils/hooks/useMediaQuery.ts`.
- **Theme** (D-024, D-038): `utils/theme/theme_color.ts` holds the 3 palettes and `resolveThemePalette` (dark mode swaps Dark↔Light, Theme1↔Theme3).
  `ThemeProvider` writes CSS variables `--tp-*` from `themeSlice`; defaults are also in `app/globals.css`.
  **White areas & usage colors (v1.11, D-150, #521)**: every `bg-white` carries `white-area` (`app/globals.css`) = the theme's light-mode values even in
  dark mode (`--l-*`, set by `applyThemeToDocument`); mixed variables are redeclared there, so a new mixed/usage variable goes in both blocks. Error text
  `text-tp-danger` (`danger` = fill / field error border only), weekday `text-sunday`/`text-saturday`, field border/focus `tp-field-line`/`tp-field-focus`,
  themed control focus `tp-focus`, text on Theme2 `tp-on-theme2`, picked day `--tp-mark`, dots/stripes `shadow-dot-ring`/`shadow-stripe-ring`. No opacity on
  block text. On/off switch = `components/form/Switch`. Guards: `test/theme/` (contrast of 6 combinations computed from globals.css, `white-area` static check).
  `/me` opened directly loads settings with `components/app/SettingsLoader` (shares `loadSettings` with `AppDataLoader`).
  Use Tailwind `tp-*` colors (`bg-tp-primary`, `text-tp-muted`, `border-tp-line`, …). Fixed colors have names too: `ink` (text on white),
  `sunday`/`saturday` (weekday text), `danger`. Never write `text-[#…]`. Inline style only for data colors (category/item colors).
- **Keyboard & screen reader (US-44, #523)**: a button that opens a listbox/menu uses `utils/hooks/usePopupKeys` (opens on the picked/first item, ↑↓ Home End,
  Enter·Space, Esc and choosing → back to the button via `closeToTrigger()` **before** the action, Tab closes); items are `tabIndex={-1}`. No `aria-label` on a
  `div`/`span` without a role (views are `role="group"`, week numbers use sr-only text), headings under the h1 start at h2, and the moved period is spoken once
  by `layouts/app/usePeriodAnnouncement` (not on view change). The week/3-day/day timetable scrolls in
  `calendar/common/TimetableScrollArea` (always focusable, named '시간대별 일정'; its focus ring is a sibling overlay, because hour labels and blocks would cover an outline).
- **Buttons**: `components/button/ThemeButton.tsx` — primary / secondary / danger. No white buttons (D-022). Inputs stay white.
- **Dialogs**: `components/dialog/DialogFrame.tsx` — centered at ≥600px, full screen below. Pass `isDirty`; outside click / Esc / close / back /
  cancel all go through one close request and show "작성을 취소할까요?" when dirty (D-037). Buttons inside use `useDialogRequestClose()`.
  Focus (#504·#509) is handled in the frame for every dialog: title first (a form moves on to its first field in its own effect), Tab stays inside,
  '계속 작성' → the edited field (`useDialogResumeEditing` for other confirms), close → `utils/dom/returnFocus`: opener, or if it is gone the
  next/previous item of the same group, else outward, else `<main>`; it keeps watching ≤12s while lists refetch. Don't add per-dialog opener code.
  A full-screen page that opens a DialogFrame must be on z-50 or lower and earlier in the DOM (calendar settings screen); notices are z-60.
  Non-frame panels (quick add) reuse `components/dialog/DiscardConfirm.tsx`. Popover placement / scroll-to-reveal: `utils/dom/placement.ts`.
- **API**: `utils/api/client.ts` (`apiClient`, `ApiError`, pure REST + Problem Details, D-031), resource functions in `utils/api/resources/`,
  types in `types/api/index.ts` (never edit `schema.d.ts`). Show failures with `useErrorNotice()` (`utils/hooks`) → `noticeSlice` → `NoticeCenter`.
- **Redux** (`utils/store/store.ts`): `theme`, `notice`, `category` (`selectCategoriesById` for id lookups), `calendar` (viewMode · viewDate ·
  selectedDate · timetableTopMinutes), `schedule` (visible-range schedules; late responses for an old range are ignored; `refreshSchedules()` after
  save/delete), `dday` (list + visible-range `/dday-marks`; `refreshDdays()` after save/delete, `moveDday`). Use `useAppSelector` / `useAppDispatch` from `app/hooks.ts` and the slice selectors.
- **Login (US-34, D-072)**: same origin — `next.config.mjs` rewrites `/api/**` → BE, no CORS. `utils/api/client.ts` sends `X-XSRF-TOKEN`
  (cookie `__Host-XSRF-TOKEN`, `utils/api/csrf.ts`) on every non-GET, refetches `GET /auth/csrf` and retries once on 403 `CSRF_INVALID`,
  and on 401 asks the handler set by `components/auth/RequireLogin` (`setUnauthenticatedHandler`; true = retry once). `RequireLogin`
  wraps app pages: `checkSession` (store `auth`) → not signed in → `/login?next=` (`utils/auth/nextPath` `safeNextPath` = same-site only).
  GET 401 without unsaved text, and any `/me*` write → `/login?next=` (password inputs are never kept). Otherwise `components/auth/guard/` (D-156~159, v1.13, #542):
  `useAccountGuard` first `holdRequests()` (new writes fail unsent, GETs wait), then clears/blocks notices (`hideNotices`), then RequireLogin hides the still-mounted app
  (`inert` + `visibility:hidden`) under `AccountGuard` — keep this order, hiding blurs the memo field and would start its autosave. Same account → new CSRF, the 401-rejected
  save goes once more unless cancelled or the account had changed; other account → stays covered and asks. Cancelled with no draft (`hasDraft` false, e.g. a checkbox) → '변경을 저장하지 않았어요' + [로그인 화면으로] without a discard question; an unknown earlier write wins on both cards, drafts too, and is never resent by itself (401/403 don't clear it, D-160·161). One login at a time (`runSignIn`): a cancelled one keeps the next locked until it ends and never uncovers, even if it succeeds late. `useGuardKeys` must be registered before the app's own window
  key listeners. Unsaved = `hasUnsaved()` (`utils/unsavedWarning`). **Same member (D-162·171, 08 13-9, #558)**: `authApi.openSession` keeps the first `accountTicket` of
  `GET /me` in `utils/api/accountTicket` (memory only — never store, URL, storage, log or error; `me()` strips it) and `client.ts` adds it to every request except the listed exceptions, so a new API
  gets it with no extra code; retries keep the first one. Server gives none → '작업을 멈췄어요' (`auth.canCheckAccount` false), nothing is read or saved. Only `GET /me/account-check` 204 uncovers
  (asked after a re-login and on tab return / bfcache return, which cover first; no polling); failed → [다시 확인]. 409 `ACCOUNT_CHANGED` / 428 `CLIENT_UPDATE_REQUIRED` cover the app and are never sent again;
  reads missed meanwhile come back through `accountRecovered`. **Login changed in another tab (D-180, #539)**: `utils/auth/loginChange` tells the browser's other tabs only 'changed'
  (BroadcastChannel; no member data) after a successful login / logout / withdrawal — a new API of that kind wraps its request in `changesLogin`; a Google login marks the tab and announces when the app opens.
  A hidden `RequireLogin` tab asks account-check once: other member / signed out → `goTo(currentPath())` while hidden if nothing would be lost (`hasWork`: drafts, pending / unknown writes), else it stays covered and asks again
  on return. Visible tabs, failed checks and browsers without the channel keep the tab-return check only. Input that must not be lost but has no browser warning uses `useKeepDraft` (categories). Tests: `test/broadcast.ts`.
  A button that goes to Google calls `meApi.allowGoogleStart(purpose)` first and moves only on 204. Tests: `test/setup.ts` keeps `TEST_TICKET`,
  `mockApi` adds a ticket to `GET /me`; a test that signs in again or returns to the tab also needs `GET /me/account-check`. `/login` = `LoginPage` + shared `LoginForm` (429 wait lock). Page moves use
  `utils/navigation` `goTo` (location.replace, mocked in tests). Account menu (D-109·117, #382 approved 803ad5e): `components/auth/account/` — PC ⚙ `AccountMenuButton` is a modal
  (close × first focus, `utils/hooks/useFocusTrap` Tab last↔first, transparent backdrop closes, focus back to ⚙); mobile
  `SettingsAccountScreen` (× right, same trap) from header ⚙ or ≡. [내 계정] is a `next/link` (store survives) and
  `accountReturnFocus` remembers the entry (`data-account-entry="gear"|"menu"`); AppShell focuses it once on return.
- **PC header title (#504)**: a week crossing the year shows `formatShortViewTitle` (`2026.12.27 – 2027.1.2`) under 1100px, the full title stays for screen readers.
- **Unsaved text warning (D-142, #502)**: `utils/hooks/useUnsavedWarning(hasUnsaved)` → browser's own `beforeunload` prompt only while something is unsaved
  (diary, both memo editors, schedule, Todo, D-Day form hooks; not account inputs or categories). `goTo` skips it, `/demo` never shows it, nothing is stored.
- **Page security (#417 US-44)**: `next.config.mjs` `headers()` sends nosniff · Referrer-Policy strict-origin-when-cross-origin ·
  X-Frame-Options DENY · CSP `frame-ancestors 'none'` on every page (mail-link `no-referrer` rules come after so they win), `poweredByHeader: false`.
  `proxy.ts` (Next 16 proxy) adds a per-request nonce CSP as **Report-Only** (`utils/security/csp.ts`; enforcing is decided at deploy prep);
  root layout awaits `connection()` so every page is dynamic and gets the nonce. User links go through `utils/url/safeHttpUrl` (http(s) only).
  `test/security/staticBans.test.ts` bans `dangerouslySetInnerHTML`/innerHTML/eval/new Function/localStorage/`href={….url}` in source.
- **Terms / privacy documents (US-39, #494, design e5efa2b)**: `components/public/PolicyDocument` + `PolicyBlocks` draw `utils/content/publicDocs`
  versions (`intro`, `sections[].body` = paragraph | list | table blocks, text = string or `{strong}`/`{code}` parts, never HTML). Headings carry
  their own numbers (no list numbers in the 목차). Tables with 3+ columns become cards under 680px of inner width (`doc-narrow:` container
  variant in `tailwind.config.ts`), so every table part keeps an explicit `role`. `PublicShell skipTo` = '본문 바로가기' on these two pages only.
  `POLICY_VERSIONS` stays empty until 대표님 approves; **this repo is public — never commit the draft text of planning doc 34**, tests use made-up text.
- **Site notice / server down (D-142, #510, design 18c526b)**: `/notice.json` (served by the front proxy, contract + limits in `utils/siteNotice/siteNotice.ts`,
  text only, never committed — `public/notice.json` is git-ignored) → store `siteNotice` (not `noticeSlice`, that is the toast). `components/siteNotice/`:
  `SiteNoticeBand` goes **inside** each frame through `topBanner` (landing, `/login`, planner, `ServerDownScreen`; never `/demo` or mail-link pages), draws nothing
  without a posted notice, [자세히] is a plain `<a>` so the unsaved-text warning still runs. Closing = `utils/storage/noticeCloseStorage` (id + time, 24h).
  `NoticeLink` only reads the store (footer, account menu). `auth.error` keeps code + `retryAt` (`Retry-After` GMT date; 429 seconds stay `retryAfterSeconds`);
  503 `MAINTENANCE` → 점검 중, others → 연결 안내; while retrying `status` stays `error` with `isRetrying`. `ServerStatusCheck` skips `/` and `/me`.
- **App start** (`app/layout.tsx`): `ServerStatusCheck` (GET /api/v1/health) and `AppDataLoader` (categories + settings;
  wraps AppShell and draws it only after settings + start view are applied, or after settings fail — no SUN/month flash, #443).
- **Dependency direction**: `types/`, `utils/` (date, theme, api, store, hooks) never import from `components/`. Features may import `utils/`,
  the store and shared modules (`components/sidebar`, `components/dialog`, …), but not another feature's screens or `layouts/`.
- **Dates**: `utils/date/dateUtils.ts` — `toLocalDate`/`fromLocalDate`, week start, `formatMonthTitle` / `formatDayTitle`.
  "Now" comes from `useNow()` (`utils/hooks`, one shared clock: every minute + focus · visible · pageshow · online). Today and the clock are always **Korean time** whatever
  the device zone: `todayInSeoul` / `minutesInSeoul` / `formatSeoulClock` / `nextTopOfHour` (D-165); never `toLocalDate(new Date())` or `now.getHours()`.
  **Day change (D-165, #545)**: `layouts/app/useDayChange` → `dayChanged` (moves only while `calendar.isFollowingToday` and nothing is being written; picking a date or ‹ ›
  ends following, '오늘' restarts it). `calendar.dataRevision` +1 = every range hook refetches once; a new fetch hook must have it in its effect deps, and one used twice on a
  screen needs a `load…` thunk that skips the same revision (`loadDayTodos`, `loadDdays`). Offline → waits for `online`. View-mode type: `types/calendar.ts`.
  Dates and times shown in notices are Korean too (#549); only the signed-in device list shows device time, with its zone name (06 SITE-09).
- **Changed elsewhere (D-166, design v1.15 a5fec04, #549)**: diary save/delete re-reads first — `diary/utils/diaryRecheck` compares text with `base` (text at open, or the text just shown after asking) →
  saved · deleted · ask · checkFailed · cancelled. `useDiaryForm` owns the whole flow (`busy` step check/send, `conflict`, `status`, focus); dialog and tab share `DiaryActions` (buttons use `aria-disabled`
  so focus stays) and `DiaryConfirms`. Closing while it reads: a save is dropped, a delete goes on and reports in the bottom notice. Sidebar memo: `memo/utils/memoRecheck` before auto-delete; changed →
  latest text filled in, stays open, focus on the heading button (sidebar already gone → bottom notice).
- **Quick add Todo (D-167, design v1.14 3bdf559, #549)**: both tabs share one `QuickAddRange`; `schedule/utils/quickAddTodo` only shows it cut at 24:00, so going back keeps the original end or length.
  Save = `useQuickAddTodo` (one DAY Todo). `QuickAddPreview.mark` 'date' (month: ring on `pickedDate` instead of the dashed marker) / 'none' (no time). The mobile sheet reports its real height for the draft reveal.
- **Calendar** (`components/calendar/`): monthly (US-06), weekly (US-07), daily (US-08), mobile 3-day + list (US-29).
  - View modes (`types/calendar.ts`): `MONTH | WEEK | THREE_DAY | DAY | LIST`; PC buttons only `PcViewMode` (월·주·일). 3일·목록 are mobile
    views — at tablet+ AppShell shows them as WEEK (`displayedViewMode`, store keeps the mode). Swipe: 3일 three days (D-128), 목록 one week.
    3일 = `CalendarWeekly span="threeDays"` (view date is the left column, `getThreeDayRange`); 목록 = `list/CalendarList` (week by
    weekday, `common/AgendaRows` shared with the day Todo tab list, D-Day chips, day header → that day's 일간).
  - Month empty-cell double click (PC·tablet bars only, D-110 #367): `CalendarMonthly` `onAddAt` → same quick-add popover; default time
    `utils/monthQuickAdd` `monthQuickAddTimes` (next top of hour 1h, 23시대 = that day 23:00~23:59), dashed `month-quick-add-draft` marker
    (`monthDraftLabel`, '다음 날'), clicks inside buttons/links/popovers are ignored, no more month → day on double click.
  - Quick add dates (#369 D-112·123, 6b94e9a v1.4): two rows 시작/종료 [날짜 ▾][TimeSelect]; `components/form/DatePicker` (arrows, PageUp/Down,
    Enter, Esc closes only the picker); sync rules in `schedule/utils/quickAddDates` (`moveStart` keeps length, `changeEndTime` auto next day
    unless `endDateManual`, `quickAddRangeError` blocks save); shared `RANGE_ERROR` sentences in `scheduleFormUtils` (detail form too).
    Preview carries start/end dates → `TimetableDraft.endDate`; month marker in every cell start~end, week/day pieces via `draftPieceOn`
    (drag-adjust only for one-day drafts).
  - `hooks/useScheduleRange(range)` — fetch the visible range + error notice + `isLoaded` / `loadedSchedules`. Pass a memoized range.
  - `hooks/useTimetableScroll` — D-046 initial position and keeping the viewed time between week↔day (minutes in the store).
  - `hooks/useQuickAddSlot` (`useTimetableQuickAdd`) — empty-slot click (30-min snap) / PC drag-create → `onAddAt(slot)`, draft handle·body drag
    → `onDraftChange(range)` (`hooks/useTimetableDrag`), mobile scroll so the sheet doesn't hide the draft (US-10, D-053). AppShell state: `layouts/app/useQuickAddState`.
    Quick add starts only from empty time (#527): a press that begins on `[data-block]` (stripe, padding, checkbox, title) never clicks or drags into the column,
    even when released on empty time; outside click on a block's stripe closes the open quick add. New timetable blocks need `data-block`. Touch: Chrome may retarget a tap near a block's edge to the next
    day column, so the hook finds the pressed block from the raw `pointerdown` coordinates and opens that block instead (#537); when a tap is retargeted into or out of a Todo's
    completion area, the really touched place is clicked instead (`onClickCapture`).
  - `common/` — `ScheduleBar` (month), `TimetableBlock`, `DraftBlock` (dashed quick-add block), `AllDayRow` + `AllDayChip`
    (week/day all-day row: spanning bars, 3 lanes + '+n', `layoutAllDayRow`, D-052), `DayListPopover`, `NowLine`, `HourLabels`.
  - Todo blocks (US-15, D-007·019·027): `hooks/useTimetableTodos(range)` → store `todo.scheduled` (`GET /todos?from&to&scheduled=true`,
    category filter), `layoutDayBlocks(schedules, date, hours, todos)` lays out schedules and timed Todos together (a layout has either
    `schedule` or `todo`; Todos repeat every day of their range, past-midnight part shows on the next day), `common/TimetableTodoBlock`
    (stripe + white + item-color border + checkbox; title → `onOpenTodo` prop from AppShell). Completion area (D-152·154, design v1.12, #537): by the
    block's own inner size, not screen width — `todo-roomy:` (container query, ≥52×24px, `tailwind.config.ts`) gives one `label` 24px × full height, smaller
    blocks keep the 10/13px checkbox only; everything else in the block opens the edit dialog. Setting `showSmallTodoCheckboxes`
    (D-154·155, default true): off → small blocks draw no checkbox, the title gets `✓` and the name '완료'; roomy blocks stay the same. An old server drops the field and still
    answers 200, so `settingsSlice` checks it in GET and PATCH replies: `supportsSmallTodoCheckboxes` (field really read) shows the choice; missing/different PATCH reply = failed + reverted;
    lost reply and the re-read fails or lacks it → choice hidden, checkboxes shown, '저장 여부를 확인하지 못했어요' stays.
    Edit dialog '완료로 표시/완료 취소' (D-151) = `useTodoCompletion` in `useTodoForm`: saved at once, one request at a time (`isBusy`), closes only when not dirty. After saving a Todo call `refreshTodos()`
    (box + timetable); `setTodoCompleted` updates both lists.
  - Mobile day Todo tab agenda (US-17, D-022 · MO-10 ③): `common/DayAgendaList` under the Todo box — schedules + timed Todos of that
    day in time order (`utils/dayAgendaUtils` `dayAgendaItems`), reads what CalendarDaily already fetched (no new request). Slot render
    context has `openSchedule` for it.
  - Unscheduled Todo notice (US-18, PC-03 ⑧ · MO-03 ③): `components/todo/unscheduled/UnscheduledTodoNotice` — reads the day box
    (`useDayTodos`, `unscheduledOpenTodos` = no time + not completed + date in range, so overdue ones are left out), hidden at 0. PC: floating box bottom-right of the timetable,
    title → pick; mobile: bar left of the + button, 1 → pick, more → bottom sheet. AppShell passes it as CalendarDaily
    `timetableNotice` (timetable tab only) and picks via `TodoActions.scheduleTodo` → `TodoFormTarget { mode: 'edit', withTime: true }`
    (form opens with '시간 지정' on, counts as dirty).
  - `utils/calendarUtils.ts` (month grid, which days a schedule shows on, `blockBackground`/`stripeColorOf`, `weekdayTextClass`),
    `utils/timetableUtils.ts` (week range, block layout/overlap columns, initial scroll target, line clamp).
- **D-Day (US-22·23, D-118 no design)**: `components/dday/` — `form/DdayFormDialog` + `hooks/useDdayForm` + `utils/ddayFormUtils`
  (count-type defaults D-020, edit switch keeps interval, update sends other type's options off), `DdayList` (sidebar rows / mobile
  cards, drag + [위로]·[아래로], swipe delete → `DdayDeleteConfirm`), `DdaySection` / `DdayTab` (slots), `DdayActionsContext` (AppShell
  opens the form). Calendar chips: `calendar/hooks/useDdayMarks(range)` → `common/DdayMarkChip` (month cell top, counted in '+n';
  week/day `AllDayRow` top row; mobile month = first label only). Server `label` only, no date math (D-043).
  Shared swipe row: `components/common/SwipeDeleteItem` (`itemProps` for drag).
- **Diary (US-24, D-118 no design)**: `components/diary/` — `DiaryDialog` (PC OV-05, from sidebar `DiarySection` / month pen via
  `DiaryActionsContext`), `DiaryTab` (mobile MO-11, inline, '저장했어요.'), shared `DiaryEditor` (content + completed Todos
  `GET /todos?completedOn`), `useDiaryEntry` (404 = not written), `useDiaryForm` (PUT as typed, 413 message). Store `diary`
  (pen dates for the visible range, `diaryChanged` bumps `revision` → entries refetch). Month pen: `calendar/hooks/useDiaryMarks`.
  Leaving an in-screen draft (mobile diary tab) goes through `components/dialog/LeaveGuard` (`guard(action)` on date move / today /
  view / tab change in AppShell·CalendarDaily, `useGuardWhileDirty`). Demo backend answers ddays/diaries with empty lists, single diary 404.
- **Mobile ≡ menu (US-28, MO-02)**: `components/auth/account/MobileMenu` — Todo·D-Day·일기·메모 (`buildMobileMenuTabs`, same order/enabled
  as the day tabs) → today's day view on that tab (AppShell `openTabFromMenu`, through `guard`), 카테고리 → `CategoryManagerDialog`
  (full screen on mobile, MO-21), [설정 및 계정] → `SettingsAccountScreen`. Focus goes to '<' on open and back to ≡ on close.
- **Sidebar items**: `components/sidebar/sidebarItems.ts` — sections, default settings order, mobile day tabs, `dayTabBehavior` (D-049).
- **Settings + sidebar (US-19~21, #394 db5f2fd)**: store `settings` (`utils/store/slices/settingsSlice.ts`, `settingsApi`) — `fetchSettings` in
  `AppDataLoader` (defaults on failure), `saveSettings(patch)` applies first, PATCHes only changed fields, reverts untouched fields on failure
  with a notice, blocked in demo (`allowWrite`). `SidebarSections` follows `sidebarItems` order/visibility (all off → notice), Todo·D-Day open
  and 일기·메모 folded by default (fold state not saved), heading button toggles. `SidebarArea`: [섹션 편집]/[완료] → `components/sidebar/
  SidebarItemsEditor` (checkbox 'Todo 표시' + ▲▼, focus kept; reused by US-26), Esc ends editing, rail '{섹션} 열기' opens + unfolds + focuses.
  PC open state = `/settings` sidebarOpen; tablet always starts closed and is not saved, transparent backdrop closes it (D-039). Mobile day tabs
  and ≡ menu follow the same items. `components/sidebar/MiniCalendar` (selected date's month, names '23일 (수)' so they don't clash with
  month cells) sits on top (not in the mobile sheet). `DateSheet` takes `sections`/`editor` from AppShell (calendar may not import layouts):
  sections under the day's schedules, [크게 보기]/[작게 보기] or drag the handle up = full height (MO-18), [섹션 편집] inside the sheet.
- **Calendar settings (US-26·27, #396 3dbb81f)**: `components/settings/CalendarSettingsPanel` (panel = PC sidebar place / tablet overlay with
  `calendar-settings-backdrop`, screen = mobile full screen). Opened via `CalendarSettingsContext.open(entry)` from the account menu row
  '달력 설정 ›' (`data-calendar-settings-entry`); × / Esc → ⚙ focus, ‹ → PC menu reopens (`menuReopenKey`) / mobile account screen
  (`focusCalendarSettings`) with focus on that row. Each change → `saveSettingsQuietly` (`SaveResult`, panel status line,
  no notice; a failure names the item and stays until that item is changed again). All settings PATCHes go through one queue, one at a time in order;
  failure → last saved value, an item changed again meanwhile = 'superseded'. No reply (timeout · network · 502/504) → never resent, chosen value kept, one `GET /settings` when the
  queue is empty fixes only those items ('rechecked', never called saved; a change meanwhile discards it and reads again after), read failed → 'unconfirmed'; account change / demo → dropped (D-149, #463). `fetchSettings` keeps items that are being saved, unknown, or changed/finished while reading (#516); a read started with no save left is like a reload and takes every value.
  Result after the panel closed → `noticeOfSaveResult` toast, panel open (or reopened) → inside it only (#521). The client's 10s limit covers the whole body. `themeSlice` follows settings darkMode/colorTheme. Start view: `AppDataLoader` → `resolveStartView`; LAST = `utils/storage/
  lastViewStorage` (localStorage; the only other user is `noticeCloseStorage`, both static-ban exceptions), AppShell saves each view change, `/demo` never touches it (D-093, #443), withdrawal success clears it (`clearLastView`, #486; logout keeps it). Week start = `selectWeekStartDay`
  (month grid + headers, week, list, mini calendar, header title, weekly Todo range). Narrow rows (#443): titles keep `basis-[5em]` and the tail (tag/time/place) wraps below; 12H time stays on one line below 768 (`max-tablet:`); a linked row in the date sheet uses a container query (`NARROW_LINKED_ROW`) to move the link up to the time line when narrow. Every mobile scroll area under the + button keeps `pb-24 scroll-pb-24` (list, day tabs, month dots #483); the small date sheet keeps `pr-[60px]` instead, and the mobile header row grows with a wrapped title (#443).
  12H: `formatTimeOfDay`/`formatHourLabel` +
  `useClockText()` at every time display (bars, blocks, lists, drafts, now line); 30-min = `HourLabels halfHourLines` dotted lines (height same,
  quick-add snap unchanged D-053). Time inputs = `components/form/TimeSelect` (D-040·127: native selects, 12H [오전/오후][시][분] /
  24H [시][분], minutes 00~59, value `HH:mm`; group `data-time-value`). Tests use `test/time.ts` `timeValue`/`setTime`.
- **Plugging a feature into the day tabs / sidebar** (one line each, nothing else in shared files):
  `components/layouts/app/dayTabSlots.tsx` (mobile day tab content; only plugged tabs are enabled; `directAddLabel` makes + act directly)
  and `components/layouts/app/sidebarSectionSlots.tsx` (sidebar/fold panel section; draw the head with `header(actions)`).
  Selected tab: store `calendar.mobileDayTab`.
- **Category filter** (US-11): `calendar.categoryFilter` in the store (`null` = 전체, `[]` = nothing). `useScheduleRange` adds it as
  `categoryId` (server-side filter); `[]` skips the request. UI: `components/category/filter/` (PC dropdown applies at once, mobile sheet on '적용').
  Saving into a filtered-out category (D-056): `layouts/app/useHiddenSaveNotice` → `PaperPlane` (save button `[data-save-button]` →
  `[data-category-filter-button]`) → `reveal` prop → `useFilterReveal` (auto open, marked row, 0.4s guard, auto close).
  The mobile filter button is z-47 only while the plane flies / pulse (`isPlaneFlying`), otherwise it would cover the date sheet (z-10, #443).
- **Form errors (#543, US-44)**: schedule, Todo and quick add forms call `useFirstErrorFocus(form.failedCount)` (`components/form/`): a save stopped by FE or server field
  errors focuses the first `[aria-invalid=true]`/`[data-invalid]` in form order and scrolls it to the middle. New fields spread `errorProps(errorId, message)` and give `FieldError` that id.
  Saving sends one request even for two presses before a redraw (D-169): `handleSubmit` also checks a `sendingRef` set right before sending and released when the reply comes, not only
  `isSubmitting`; test a new form with `test/submitTwice`. Category edit locks per category id (#556), and a late reply only touches the edit that sent it (`editTurnRef`, `busyIds`, #561).
  Something typed while it was being saved keeps the edit open (D-178): compare with the sent values, next diff from `editBase` (what the server has), never resend by itself.
  Only the fixed field's error clears (`clearFixedErrors` / `clearFixedTodoErrors`: a range error also clears from the other end). An emptied start/end date never changes the other values.
- **Empty days (#543, D-168 #545)**: `calendar/common/EmptyDay` (text + [일정 추가], or only [필터 해제] while a category filter is on; `isInline` = one line in the mobile list) in the date
  sheet, fold panel, PC day list, mobile list and day Todo tab. "Empty" only when loaded (`useDayItemsStatus`; sheet/panel `useDaySchedules`, which fetches a day outside the calendar's range itself); failure = `DayLoadFailed`.
  Start/end pairs use `PAIR_ROW_CLASS` + `PAIR_COLUMN_CLASS`/`timeColumnClass` (`form/formStyles`): stacked when date or time digits would be cut. Saving from it focuses the new item (`useFocusAddedItem`).
- **Shared form parts**: `components/form/` — `CategorySelect`, `FormParts` (`Field`, `FieldError`, `ColorPicker`, `LaterFeature`),
  `formStyles` (`INPUT_CLASS`), `serverErrors` (`toFormErrors`: VALIDATION_FAILED → per-field errors). Used by schedule and todo forms.
- **Features**: `components/category/` (US-04; #368 D-111 ef2c8b7: '새 카테고리' fieldset 이름 → 색상(`itemColorName` 6색, ✓·aria-pressed) →
  색 상태 문장 → 미리보기(role=img) → [카테고리 추가]; edit row is a '○○ 수정' fieldset with [취소][저장] last, focus back to [수정]), `components/todo/` (US-12 form: `TodoFormDialog`, `useTodoForm`, `todoFormUtils`; US-13 box: `box/TodoBox` +
  `useDayTodos` + store `todo` slice, edit opens via `TodoActionsContext` provided by AppShell; US-14 drag reorder: `utils/hooks/useDragReorder`
  + `utils/list/reorder` (`afterId` for `PUT …/position`) + `moveTodo` thunk; D-067 PC sidebar·fold panel show 5 open + '더 보기 n개' (`TodoSection` passes `collapseAfter`, `pickVisibleTodos`/`todoShowTier` pick by priority, shown in server order; collapses again on date change; mobile tab shows all); US-16 지난 미완료: `isOverdueWarning` (server `overdue` and not completed) → red ! + endDate 'n/n 지남' + `danger-line` border, order unchanged), `components/memo/` (US-25, D-055·057·058: `MemoDialog` (PC 메모 창), `MemoTab` + `mobile/MemoEditor` (모바일 메모 탭, 밀어서 삭제
  `SwipeDeleteItem`), `MemoSection` (사이드바 3개, 펼친 자리 `MemoInlineEditor` 자동 저장 `useMemoAutosave` 1초), rules in `utils/memoUtils`;
  plugged in via the two slot files above), `components/schedule/` (US-05 form, US-10 `quick/QuickAddSchedule`;
  AppShell owns the quick-add state and passes `draft` to the timetable). Feature hooks in `components/<feature>/hooks/`,
  pure rules in `components/<feature>/utils/` (keep them pure so they can be tested without React).
- **Dev pages**: `app/(site)/dev/*` — for checking features before the real entry points exist. 404 in any `next build` output and with APP_ENV=production
  (`app/(site)/dev/layout.tsx` + `env/devPages.ts`, #417); open only on `next dev` local/test. Remove them when the feature is wired into real screens.

## Rules decided so far (quick reference — the source is 03-decisions.md)

- Category names: trim, case- and accent-insensitive duplicates (D-035). `미지정` is gray in lists, fixed at top, cannot be edited;
  on calendar blocks its stripe is theme Theme2 (D-037). New category color may be null → shown as the first of the 6 item colors (D-037).
- Item colors: 6 colors in `components/theme/itemColorOptions.ts`. Schedule/Todo color null → theme Theme2 (D-030).
- New schedule default time: clicked timetable slot → that time; add button → next top of the hour after now, 1 hour (D-037).
- Discard confirm wording "작성을 취소할까요?" [계속 작성] [작성 취소]; a picked new-category color can be tapped again to unselect (D-039).
- Add menu (PC header '추가', mobile + button MO-07): 일정 / Todo / D-Day. Todo·D-Day stay disabled until their forms exist (`addMenuItems.ts`).

## Testing (TDD)

- Vitest 5 (D-124, #424) + jsdom 31 (#470; returns normalized CSS — compare block colors with `test/style.ts` `stripedBackground`) + Testing Library. Config `vitest.config.mts` (TZ fixed to Asia/Seoul, API base `http://api.test`;
  Node web storage off via top-level `execArgv` — `poolOptions` no longer exists since Vitest 4).
- Tests sit next to the code: `Foo.tsx` → `Foo.test.tsx`, `fooUtils.ts` → `fooUtils.test.ts`.
- `describe`/`it` names are Korean and cite the source: `describe('월간 달력 (US-06)')`, `it('... (D-041)')`.
- Helpers in `test/`: `renderWithStore` (fresh `makeStore()` + `user`, store kept on rerender), `mockApi({'GET /schedules': () => json(200, [...])})`
  (stubs fetch; `calls(key)` returns method/path/query/body), `problem(status, code, detail)`, `fixtures.ts` (`CATEGORIES`, `schedule()`),
  `seed.ts` (BE-like schedules), `viewport.ts` (`setViewportWidth`, `setResizeHeight` for ResizeObserver).
- Time: `vi.useFakeTimers({ toFake: ['Date'], shouldAdvanceTime: true })` + `vi.setSystemTime(...)` **before** `makeStore()`
  (calendar initial state reads today).
- jsdom does not apply Tailwind classes — only JS-driven width differences (`useMediaQuery`) are testable; CSS-only layout is
  checked with the 1440/820/390 screenshots.
- Query by role and accessible name (what the user sees), not by class names.

## Gotchas

- Stack (US-31, D-060, D-119): Next 16.4 + React 19.2. React 19 lint (`react-hooks` 7) forbids writing refs during render and
  calling setState synchronously in effects. For "latest value" refs use `useLatest` (`utils/hooks/useLatest.ts`);
  for "reset when a prop changes" compare with the previous value during render (`useState(prev)` pattern), not in an effect.
  `useRef<T>(null)` is `RefObject<T | null>` — take `RefObject<HTMLElement | null>` in hook params.
- Don't name a folder `icon` — the macOS `Icon` rule in `.gitignore` hides it from git. Icons live in `components/icons/`.
- Don't use `next/font/google` — it downloads fonts at build time and fails without network. The font is a `<link>` in `app/layout.tsx` (D-038).
- `.env.*` files are committed. Never put real secrets in them.
- Coding conventions: `CODING_STANDARDS.md`. API client usage: `utils/api/README.md`.
