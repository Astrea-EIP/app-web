# app-web

`app-web` is the Angular web frontend for Astrea-EIP.
It implements browser-facing user journeys, frontend integration with backend services, and web-specific build and test workflows.

## What belongs here

This repository owns:

- Angular pages, layouts, and components
- frontend state and browser-side integration
- web-specific tests and CI configuration
- local technical documentation for the web application

This repository does not own:

- backend business logic
- deployment environment state
- engine computation logic that belongs in `core-moteur`
- organization-wide engineering standards maintained in `docs`

## Local development

Use `pnpm` for local work.

```bash
pnpm install
pnpm start
```

Run quality checks locally:

```bash
pnpm lint
pnpm type-check
pnpm test --watch=false
pnpm build
pnpm a11y
```

`pnpm lint` checks formatting (Prettier) and the accessibility rules of the
Angular templates (ESLint). `pnpm a11y` opens every page in a real browser and
checks it against WCAG 2.2 AA with axe: contrast, target size, labels, etc. It
needs a browser, to install once:

```bash
pnpm exec playwright install chromium
```

Automated checks only find part of the accessibility problems: a keyboard and
screen reader pass is still needed. A new page must be added to
`e2e/a11y.spec.ts`.

### API environments

The Angular build uses `src/environments/environment.ts` for local development
and replaces it with the pre-production or production variant when using the
corresponding build configuration:

```bash
pnpm exec ng build --configuration preprod
pnpm exec ng build --configuration production
```

Local development targets `http://localhost:5217`. Pre-production and
production use the same-origin API (`/v0/*`), which must be routed to
`api-back` by the environment reverse proxy.

## Documentation

Repository-specific documentation lives under `docs/`.
Cross-repository engineering rules live in the central handbook repository: `Astrea-EIP/docs`.
