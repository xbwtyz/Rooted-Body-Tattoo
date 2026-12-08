# The Second Bloom — Wayfinding Vines and Gallery Bloom

D-019 bounded audit. Baseline fffca855b6d20a903f47dee5fa4f4721f08d8d5f passed run 47605168279 (71 tests; 78 route witnesses; five jobs). Protected staging dpl_263q6T42EeoHw497WjVg1E4pqoFg READY for that SHA.

Verified source findings and corrections:
- Repeated homepage logo was announced twice; decorative hero art now empty alt/hidden from accessibility tree, header retains accessible home link.
- Browser witness previously permitted fallback and zero logo matches; require actual original images, successful decode, dimensions and alt attributes. Original asset hashes retained.
- Multiple routes shared generic metadata; distinct titles/descriptions, retain preview noindex. Design preview's nested footer changed to paragraph.
- Keyboard skip link positioned fixed for scrolled view; footer targets 44px high, improved focus outlines. 404 adds information path. Browser back/forward and nested information flow witnessed.
- Previously no per-route payload measurements. HTTP smoke records decoded HTML bytes and verifies both served originals exactly by length/type; provisional 160000-byte per-page ceiling and 450000-byte combined original image budget. Lazy portrait loading, asynchronous decoding; original artwork unchanged. These are initial engineering budgets, not measured speed improvements or field Core Web Vitals. No Lighthouse or screen reader certification.
- Legacy routes inventoried with blocked destinations; smoke verifies they remain 404 in staging, no active redirects.
- Manual QA and next cultivation roadmap documented.

Four new Node tests (75 planned), 13 routes × 3 viewports × 2 browser engines (78 witnesses), 40 required screenshots. Exact-head results and payload measurements pending. No dependencies, new live booking features, production changes, merge, database provisioning or real client data. Existing content approvals remain pending. No claim of launch readiness.
