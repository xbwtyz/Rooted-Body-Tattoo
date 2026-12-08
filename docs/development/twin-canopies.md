# The Twin Canopies — Artist Sanctuary and Studio Heart

D-014 approved bounded prototype work.

Artist preview: synthetic profile edits, public projection and pricing visibility, sample artwork publication toggle (no uploads), sample availability block, booking mode and artist-level deposit preference (fixed amount or percentage). One sample request is read-only; no real booking review/confirmation. Guest artists share capabilities. All edits use pure demo model functions with existing authorization-intent contracts and value validation.

Management preview: sample active/resident and guest accounts; local sample invitation, confirmation before deactivation, status filter, read-only aggregate appointment and financial examples, settings placeholder. Deactivation changes only a synthetic account status; no inferred treatment of existing appointments, no artist schedule editing, no refund/waiver/payout controls. No confidential financial terms. No email sent.

Both routes are intentionally publicly reachable synthetic previews, not protected portals; no live identities, role switch, tokens, database, persistent storage, uploads, API mutations, third-party requests or real data. All changes reset on reload and via reset button. Input length limits are prototype UI constraints, not business policy. Dollar/percentage examples are fictional. Do not adapt client-side demo principal or decisions into trusted authorization. Future server authentication, field-level permissions, RLS, transition, and payment witnesses are required.

Qualification: retain all prior checks; add seven Node tests and extend HTTP smoke to eight routes. Chromium/Firefox each exercise eight routes at three viewport sizes, artist editing and invalid deposit rejection, reset/reload, management invitation, cancellation/confirmation of sample deactivation, filtering, reset, absence of financial/scheduling actions, no external requests and existing navigation checks. Capture desktop/mobile preview screenshots. Browser tests are planned until exact-head run passes. No dependencies changed.
