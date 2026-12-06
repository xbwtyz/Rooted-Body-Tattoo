# The Calendar Roots — CR-01–CR-10

D-023 explicitly authorized provider-independent scheduling contracts and deterministic tests. Exact baseline e1b9557a6d92b29f5dea5402db5242af66db384a passed run 47612321254, all five jobs, 75/75 Node cases. No UI, real reservations, payment, providers, persistence or production changes.

| Phase | Implementation |
|---|---|
| CR-01 | Reuse canonical UTC instants, half-open epoch intervals and validated civil dates. |
| CR-02 | Artist-local weekly windows; weekday 0 Sunday to 6 Saturday; integer minute-of-day. |
| CR-03 | Date exceptions replace that day's windows; empty list closes the day. Duplicate dates invalid. |
| CR-04 | Personal blocks, external busy, authoritative confirmed occupied ranges and synthetic occupied ranges; cross-artist isolation. |
| CR-05 | Custom duration minimum/maximum/increment, separate start increment; defined durations trusted from future offering adapter. |
| CR-06 | Distinct session and occupied intervals; buffers must fit availability, included in conflicts. |
| CR-07 | Explicit reference time, elapsed-minute notice and horizon, inclusive start limits; query window start inclusive/end exclusive. |
| CR-08 | Merge adjacent availability, reject overlaps with occupied ranges; revalidate candidate revision and actual range. |
| CR-09 | IANA timezone via Intl; enumerate real UTC minutes, detect gaps/repeated wall minutes, no implicit fold selection. |
| CR-10 | 29 deterministic tests planned (104 total), full retained Seed Checks. |

Engineering choices: start grid anchored at local midnight; duration/buffers elapsed minutes; overnight availability represented by adjoining civil-day windows; ambiguous/nonexistent window boundaries exclude affected window; ambiguous candidate starts omitted, nonexistent starts not generated. An elapsed session can cross DST safely as an exact instant interval. No sub-minute historical local offsets scheduled. Runtime tzdata version follows pinned runtime; production zone/version and ambiguous-time UX need later review. Query caps 31 elapsed days and 62 civil-day coverage including padding, explicit error, never silent truncation; these are technical evaluation bounds, not artist business limits. Evaluate in bounded chunks for long horizons. No global cache; minute enumeration prioritizes correctness and is not a performance qualification. Numeric values are supplied by fixtures/caller; no real defaults.

Existing authorization intent extended for schedule editing, active matching artist/account only; same rules for guest/resident. Management cannot override schedules. Future server derives trusted principal/config/occupancy, not client-supplied authority. Confirmed occupancy must include saved buffers; no inference from current settings. Candidate revalidation is advisory and not atomic; concurrent reservation, hold lifecycle, resource capacity, payment events and server/RLS guarantees remain future operations. Public booking and artist prototypes unchanged. Existing confirmed records never mutated.

Qualification targets: 29 new Node cases; 104 total, existing 78 page witnesses. Actual CI pending. No deployment authorized.
