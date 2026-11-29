This is a [Next.js](https://nextjs.org/) project bootstrapped with [`create-next-app`](https://github.com/vercel/next.js/tree/canary/packages/create-next-app).

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/basic-features/font-optimization) to automatically optimize and load Inter, a custom Google Font.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js/) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/deployment) for more details.

## Environments

- Profile precedence: `.env.local`, `.env.production`, `.env`.
- `NEXT_PUBLIC_GRAPHQL_ENDPOINT` is required in production; the client fails at build/runtime
  instead of silently falling back to `localhost`.
- `NEXT_PUBLIC_APP_URL` and `BASEPATH` configure the public app URL and Next.js base path.
- Never commit secrets: `NEXT_PUBLIC_*` variables are exposed to the browser.

```bash
npm run env:whoami
npm run env:whoami -- --json
```

## E2E testing

Two independent Playwright modes:

- `npm run e2e:mock` (alias `npm run test:e2e`): MSW/in-memory suite. No backend, database or Redis.
- `npm run e2e:live`: real backend + real views. Requires Docker; it starts the deterministic
  environment from `forge-backend` (`npm run e2e:live`) unless `E2E_GRAPHQL_ENDPOINT` is already set.

Inventory and coverage:

- `npm run e2e:inventory` regenerates `tests/e2e/live/coverage/{views,operations}.manifest.json` from
  `src/app/**/page.tsx` and `src/graphql/*.gql.ts`.
- `npm run e2e:inventory -- --check` fails when the manifests drift from the code.
- `npm run e2e:coverage` compares executed views/operations against the manifests and the justified
  `*.allowlist.json` files, then writes `coverage/report.json`; it fails on uncovered items.

The live suite authenticates with a real `signIn` and persists `storageState`
(`tests/e2e/live/.auth/admin.json`). It uses the deterministic fixtures documented in
`sidecars/forge-backend/.brain/features/TICK-084/contract.md`. Run `e2e:mock` on every change and
`e2e:live` in the dedicated CI job (or locally before QA).

Focused runs (skip the coverage gate with `E2E_SKIP_COVERAGE=1`):

```bash
E2E_SKIP_COVERAGE=1 npx playwright test --config playwright.live.config.ts --grep @view
E2E_SKIP_COVERAGE=1 npx playwright test --config playwright.live.config.ts --grep @op
```

CI: `.github/workflows/e2e-mock.yml` runs the fast suite; `.github/workflows/e2e-live.yml` runs the
live suite in a separate job (requires the `E2E_BACKEND_TOKEN` secret to check out the private
`forge-backend` repo) and uploads the coverage report, traces and backend log.
