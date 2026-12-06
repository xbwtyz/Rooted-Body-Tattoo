# The Seedbed · The Living Soil · The Green Palette

Scope: approved bounded first implementation, 2026-12-05 Pacific.

Acceptance: exact direct dependencies; committed lockfile and npm ci; strict typecheck, production build, structural and color contrast tests, production HTTP smoke. Preview shows proposed colors and typographic hierarchy with responsive CSS, clear development label and noindex metadata. No final website, portfolio assets, branding approval, auth, booking or external integrations. Browser visual evidence remains pending; HTTP smoke does not prove responsive behavior.

Qualification bootstrap: authoring environment cannot contact npm registry. First CI run generates a candidate lock and logs only public package metadata chunks, installs from it, runs the checks, then intentionally fails the committed-lock gate if missing. Retrieve and validate candidate from exact run, commit lock, remove bootstrap step and requalify. No auto-commit or credentials. A failed bootstrap cannot be called green.

Engineering decisions: root npm package, one app in apps/web, plain CSS semantic tokens and system fonts (no external font requests), no UI framework, no unnecessary services. Version remains 0.1.0-dev. No merge or deployment.
