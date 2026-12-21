# DataXing Admin — Unified Surveys

React rebuild of the DataXing survey admin with the visual language of `surveys.dataxing.com`
(dark Material sidebar, red title cards, Bootstrap 4 forms/tables, Mulish + Expletus Sans).

**Schedule Survey and Surveys are merged into one Surveys module.** The whole survey lifecycle
(setup, markets, partners, testing, go-live, fieldwork) happens in one place, on full pages
instead of stacked pop-ups. All other sidebar entries are visible placeholders (`href="#"`).

## Run

```bash
npm install
npm run dev        # http://127.0.0.1:5173/#/admin/surveys
npm run build      # production bundle in dist/
```

## Screens and routes

| Route | Screen |
|---|---|
| `#/admin/surveys` | **Survey list (hub)**: lifecycle tabs with counts (All · Test · Live · On Hold · Ids Awaited · Ended), filters, Export, Summary / All-fieldwork columns, inline status (confirmed), expandable markets (each child row opens its child project workspace) |
| `#/admin/surveys/new` | **Create survey** stepper: ① Project Setup → ② Markets → ③ Review & Create. `?clone=<id>` = Group Clone, `&market=<childId>` = Duplicate one market |
| `#/admin/surveys/:id/overview` | Survey details, markets snapshot (inline status, Configure, Test; market names open the child project), client redirect links, **summary cards** (Completes, Quota, Hits, IR %, Dropout %, Median LOI, Field window), recent activity |
| `…/setup` | Project-level form, inline editing with sticky Save bar |
| `…/markets/:code` | Master-detail market editor: add/remove markets, quota, child name, per-market status, URLs / unique-link CSV, pre-screen (external markets). Panel launch settings are on the market's Schedule page |
| `…/partners`, `…/partners/new`, `…/partners/:pid` | Partner table (Edit, Links, Export, Delete) + full-page add/edit partner |
| `…/testing` | Per-market Copy Test Link / Run Test, test users |
| `…/fieldwork` | In-Field Stats (date/status filters, Last 24h), partner performance, Export All Users |
| `…/activity` | Full change log with action / market filters |
| `#/admin/surveys/:id/child/:code/…` | **Child project workspace** (one market): the same tabs scoped to that market — Overview → Setup → Markets → Partners → Testing → Fieldwork → Activity → **Schedule**. Markets shows only this market (add/remove markets from the parent); Setup stays project-level |
| `…/child/:code/schedule` | Child only: panel launch settings (SMS/WhatsApp name, pre-screen, points, DX Quota, Send Survey, disclaimer), email templates and scheduled emails for that market's panelists. Available in the six panel markets (IN, JP, MY, PH, SG, UK); emails need Email turned on under Panel launch › Send Survey |
| `…/schedule/templates/new`, `…/templates/:tid` | Full-page create / edit email template (placeholders, live preview, active flag) |
| `…/schedule/emails/new`, `…/emails/:eid` | Full-page schedule / edit email: template, send date & time, audience (all eligible panelists or an invite limit) |
| `#/admin/schedule-survey` | Redirects to `#/admin/surveys` (legacy links keep working) |

The parent workspace header shows the parent status (cascades to all markets, with confirmation),
Group Clone and Export All Users. A child project header shows the market's own status, Duplicate as
new survey and Export Users for that market. Project metrics live in the Overview summary cards.

**Pop-ups are only used for small actions:** status-change confirmation, delete partner, remove market,
delete template, cancel scheduled email, discard/reset unsaved changes, and toasts.

**Unsaved changes:**
- Setup and Markets share one draft that saves together.
- Leaving the workspace (or opening another tab) with unsaved edits asks before discarding; so do the partner, email template, schedule email and Create pages.
- Closing the browser tab also warns.

## Code map

- `src/App.jsx`: data router (`createHashRouter`), needed for `useBlocker`
- `src/pages/surveys/`: `SurveyListPage`, `SurveyCreatePage`, `workspace/*` (layout + one file per tab; `SurveyWorkspace` serves both the parent and the child project, which gets `child` in the outlet context)
- `src/components/surveys/`:
  - `MarketsEditor` (`lockCode` for a child project), `SummaryCards`, `SurveyInfo`, `StatusSelect`
  - `form/`: `ProjectSetupForm`, `MarketSettingsForm`, `PartnerForm`, `formState`, `validation`
- `src/hooks/`: `useSurveyList`, `useSurveyForm` (draft/dirty/validation), `useUnsavedChanges` (route guard)
- `src/components/ui/`: `Tabs`, `Stepper`, `SaveBar`, `Breadcrumb`, `Modal` (confirm only), `Pagination`, `States`

## Data layer

`src/api/surveyApi.js` is a mock REST client backed by `localStorage` (seeded with 34 demo surveys from
`src/api/seed.js`) with simulated latency. To connect a real backend, keep the function signatures and
replace each `request(...)` body with a `fetch` call.

Email templates and scheduled emails are stored per survey (`emailTemplates`, `emailSchedules`), each
tagged with its market `code`, so the Setup/Markets draft never touches them. A scheduled email shows as
Sent once its send time has passed. Change-log entries about one market carry the same `code`.

Demo helpers (browser console):

```js
localStorage.setItem('dx-fail-rate', '1')   // every request fails -> error states; '0.3' = 30% fail
localStorage.removeItem('dx-fail-rate')
localStorage.removeItem('dx-admin-db')      // reset demo data on next reload
```

## Notes

- The logo is an SVG recreation (`src/components/Logo.jsx`); swap in the official file if preferred.
- Sample client, partner and PM names are fictional placeholders.
- Bootstrap 4.6 is used deliberately to match the reference's component styling.
