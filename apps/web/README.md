# Rooted Body web application

Single Next.js App Router application. Run commands at the repository root. `npm ci`, `npm run dev`, `npm run build`, `npm start`. Includes public-facing preview route shells and shared navigation, with the original static internal design preview at /design-preview. No artist records, login, functional booking or provider clients.

`src/app` owns routing and layouts; `src/components/ui` owns reusable presentational primitives; `src/styles` holds semantic design tokens and base styling. Future domain modules will be created when approved, not prefilled with fake implementations. Artist and admin features remain separate route groups within the one app. No production deployment authorized.

Internal synthetic prototypes at `/preview/artist` and `/preview/management`; client-only state resets on reload. No real auth or records; do not use the demo principals as security credentials. See docs/development/twin-canopies.md.
