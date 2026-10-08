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
| `#/admin/surveys` | **Survey list (hub)**: lifecycle tabs with counts (All · Test · Live · On Hold · Ids Awaited · Ended), filters, Export, Summary / All-fieldwork columns, inline status (confirmed), expandable markets |
| `#/admin/surveys/new` | **Create survey** stepper: ① Project Setup → ② Markets → ③ Review & Create. `?clone=<id>` = Group Clone, `&market=<childId>` = Duplicate one market |
| `#/admin/surveys/:id/overview` | Survey details, markets snapshot (inline status, Configure, Test), **readiness checklist + Go live**, client redirect links, recent activity |
| `…/setup` | Project-level form, inline editing with sticky Save bar |
| `…/markets/:code` | Master-detail market editor: add/remove markets, quota, child name, per-market status, panel settings, URLs / unique-link CSV, pre-screen |
| `…/partners`, `…/partners/new`, `…/partners/:pid` | Partner table (Edit, Links, Export, Delete) + full-page add/edit partner |
| `…/testing` | Per-market Copy Test Link / Run Test, test users |
| `…/fieldwork` | In-Field Stats (date/status filters, Last 24h), partner performance, Export All Users |
| `…/activity` | Full change log with action / market filters |
| `#/admin/schedule-survey` | Redirects to `#/admin/surveys` (legacy links keep working) |

The workspace header (on every survey tab) shows the parent status (cascades to all markets, with
confirmation), Group Clone, Export All Users, and a KPI strip (completes/quota, hits, IR, dropout, LOI,
field window).

**Pop-ups are only used for small actions:** status-change and Go-live confirmation, delete partner,
remove market, discard/reset unsaved changes, and toasts.

**Unsaved changes:**
- Setup and Markets share one draft that saves together.
- Leaving the workspace (or opening another tab) with unsaved edits asks before discarding; so do the partner form and Create pages.
- Closing the browser tab also warns.

## Code map

- `src/App.jsx`: data router (`createHashRouter`), needed for `useBlocker`
- `src/pages/surveys/`: `SurveyListPage`, `SurveyCreatePage`, `workspace/*` (layout + one file per tab)
- `src/components/surveys/`:
  - `MarketsEditor`, `ReadinessChecklist` (`getReadiness()`), `KpiStrip`, `SurveyInfo`, `StatusSelect`
  - `form/`: `ProjectSetupForm`, `MarketSettingsForm`, `PartnerForm`, `formState`, `validation`
- `src/hooks/`: `useSurveyList`, `useSurveyForm` (draft/dirty/validation), `useUnsavedChanges` (route guard)
- `src/components/ui/`: `Tabs`, `Stepper`, `SaveBar`, `Breadcrumb`, `Modal` (confirm only), `Pagination`, `States`

## Data layer

`src/api/surveyApi.js` is a mock REST client backed by `localStorage` (seeded with 34 demo surveys from
`src/api/seed.js`) with simulated latency. To connect a real backend, keep the function signatures and
replace each `request(...)` body with a `fetch` call.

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
