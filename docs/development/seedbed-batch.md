# The Seedbed · The Living Soil · The Green Palette

Scope: approved bounded first implementation, 2026-12-05 Pacific.

Acceptance: exact direct dependencies; committed lockfile and npm ci; strict typecheck, production build, structural and color contrast tests, production HTTP smoke. Preview shows proposed colors and typographic hierarchy with responsive CSS, clear development label and noindex metadata. No final website, portfolio assets, branding approval, auth, booking or external integrations. Browser visual evidence remains pending; HTTP smoke does not prove responsive behavior.

Qualification bootstrap completed: run 47595003573 on 6a46b2cb produced all 44 lockfile chunks and passed install, tests, build, typecheck and HTTP smoke; only the intentional tracked-lock gate failed. Recovered and validated the lockfile; now committed with the bootstrap removed. CI requires tracked package-lock.json before npm ci. New exact-head qualification is pending. No local or browser visual verification claimed.

Engineering decisions: root npm package, one app in apps/web, plain CSS semantic tokens and system fonts (no external font requests), no UI framework, no unnecessary services. Version remains 0.1.0-dev. No merge or deployment.
