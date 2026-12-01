# Match Report Tab — Editorial Summary, Awards & Turning Points

Adds a dedicated **Report** tab inside the Scorecard modal that compiles a broadcast-grade editorial match summary after a match finishes, highlighting the winning narrative, Player of the Match award, top batting and bowling performers, and key turning points across both innings.

---

## User Review & Critical Decisions

> [!IMPORTANT]
> All core scope and presentation choices were confirmed during clarification. Review the summary below before approving implementation.

- **Confirmed Decision 1 — Post-Match Activation Only**: The **Report** tab compiles and displays the full editorial report only after the match concludes (`gameover` state). While a match is still live or at the innings break, opening the **Report** tab presents a concise pending state explaining that the final report unlocks upon the final ball.
- **Confirmed Decision 2 — Editorial Narrative + Stat Callout Cards**: The layout pairs readable sports-journalism paragraphs (opening verdict, first-innings setup, second-innings chase/defense arc) with structured stat callout cards using tabular numerals for scannability.
- **Confirmed Decision 3 — Player of the Match & Turning Points Scope**: Includes a deterministic **Player of the Match** award callout, **momentum swings & run-rate shifts** (big overs, powerplay/death surges, collapse clusters, highest partnerships), and **DRS reversals & rain delay impacts** tracked across both innings.
- **Recommended Enhancement — Direct Access on Match Completion**: Alongside the **Report** tab in the Scorecard modal navigation bar, the end-of-match summary dialog will provide a direct action to open the Scorecard straight to the **Report** tab.

---

## 1. Overview & Core Concept

- **What It Does**: Synthesizes real telemetry from both innings—scores, phase splits, over-by-over scoring bursts, fall-of-wickets clusters, individual batting/bowling/fielding records, DRS review outcomes, and weather/rain interruptions—into a coherent post-match editorial report.
- **Target Audience / Persona**: Players reviewing how a Quick Match or Tournament fixture was won or lost immediately after the final ball, as well as anyone browsing the Scorecard analytics tabs.
- **Key Value**: Bridges raw statistical tables (`Batting & Bowling`, `Player Database`, `Match Charts`) and ball-by-ball clips (`Highlights`) with an immediate, human-readable story explaining *why* the match turned and *who* decided it.

---

## 2. User Experience & Visual Design

- **Key User Flows**:
  1. **During a Live Match (Pending State)**: User opens Scorecard and selects the **Report** tab -> sees a clean, single-elevation empty-state panel displaying current match status (innings and overs completed) and noting that the full editorial report publishes once the match concludes.
  2. **Post-Match Discovery**: When the match ends, the Match Complete modal offers a direct **Match Report** trigger alongside **Full Scorecard**; clicking it opens the Scorecard modal directly on the **Report** tab.
  3. **Reading the Full Report**:
     - **Editorial Header & Verdict Lead**: Displays the venue, weather summary, final result headline, and a balanced 2–3 paragraph match narrative covering the 1st-innings foundation, chase pressure or bowling defense, and closing moments.
     - **Player of the Match Callout**: Highlights the standout performer with team affiliation, role contribution, exact batting/bowling/fielding figures, and a one-sentence award citation.
     - **Top Performers Stat Strip**: Side-by-side stat callout cards for Top Batter (runs, balls, strike rate, 4s/6s) and Best Bowler (wickets, runs conceded, overs, economy) across the match.
     - **Key Turning Points Timeline**: Chronological list of the match's decisive moments—momentum swings (biggest scoring overs, run-rate spikes, multi-wicket breakthroughs), overturned or upheld DRS decisions, and rain delays or pitch transitions—with unboxed metadata labels (`Inn · Over · Team Score`).

- **Visual Identity & Theme**:
  - *Aesthetic Direction*: Broadcast cricket editorial desk integrated seamlessly into the existing deep-forest glass analytics modal (`#081710` canvas, `#0b1f16` header/callout surfaces, crisp hairline `1px` borders).
  - *Color Palette & Mood*: Neutral dark forest-slate surfaces (90%) with disciplined gold/amber accents (`amber-400`/`amber-500`) reserved for the active **Report** tab, Player of the Match award title, and primary match result highlights; semantic emerald/sky/rose text indicators paired with explicit text labels for positive surges, weather delays, and wickets.
  - *Typography & Hierarchy*: Uses the existing display headline typeface (`text-balance`, controlled measure `max-w-prose`) for the match headline, comfortable `14px–15px` body prose (`leading-relaxed`) for editorial paragraphs, unboxed dot-separated metadata (`Venue · Weather · Pitch`), and `tabular-nums` monospace alignment for every run rate, strike rate, economy, and score figure.
  - *Component Restraint*: Single-level surface depth without nested bordered card stacks, zero static pill capsules, zero thick left accent stripes (`border-l-4`), and zero decorative pulsing dots.

---

## 3. Key Product Decisions & Trade-Offs

- **Decision 1 — Deterministic Rules-Based Report Generator vs. External LLM Call**
  - *Chosen Approach*: Build a pure TypeScript report synthesis engine in the game domain layer that computes Player of the Match, ranks turning points, and composes natural editorial prose directly from match physics, innings summaries, DRS logs, and weather telemetry.
  - *Why*: Instantaneous zero-latency rendering offline and in tests, 100% factual alignment with actual match numbers and overturned DRS verdicts, and zero API key or network failure risk.
  - *Alternatives Considered*: Calling an external LLM text-generation endpoint would add latency, require API credentials, and risk hallucinated scores or player names.

- **Decision 2 — Match-Wide Turning Event Log vs. Post-Hoc Guessing**
  - *Chosen Approach*: Record structured turning events (each completed DRS review with original/final verdict and over/ball, plus rain delays and significant weather shifts) on the match controller as they happen and expose them in the HUD snapshot.
  - *Why*: Post-hoc inference from final innings totals alone cannot recover overturned DRS appeals or rain interruptions that occurred in the 1st innings; explicit logging makes turning-point reporting exact.
  - *Alternatives Considered*: Reading only `weather.rainDelaysCount` and final `drs` counters, which lose per-event over/player context after the 2nd innings resets DRS reviews.

- **Decision 3 — Winning-Bias Weighted Impact Score for Player of the Match**
  - *Chosen Approach*: Score each active player using runs scored, strike-rate bonus above par, boundary count, wickets taken, economy discipline, and fielding dismissals (catches/run-outs/stumpings), with a decisive winner-team tie-breaker/weighting when a match is not tied.
  - *Why*: Mirrors real limited-overs cricket award conventions so losing-side cameos don't eclipse a winning match-winner while still rewarding exceptional all-round heroics.
  - *Alternatives Considered*: Picking strictly the highest run-scorer, which ignores match-winning 3-for spells or all-round performances.

---

## 4. Technical Architecture & Data Strategy *(Technical Reference)*

```
┌─────────────────────────────────────────────────────────────────────────┐
│                         Match Controller State                          │
│  firstInnings · innings · playerDatabase · drsLog · weatherLog · result │
└───────────────────────────────────┬─────────────────────────────────────┘
                                    │ Snapshot Emission
                                    ▼
┌─────────────────────────────────────────────────────────────────────────┐
│                       Match Report Synthesis Engine                     │
│  1. Gate check (completed match vs pending state)                       │
│  2. Player of the Match scorer (batting + bowling + fielding + result)  │
│  3. Turning points extractor (RR swings, collapses, DRS, rain delays)   │
│  4. Editorial narrative composer (headline + 3 prose paragraphs)        │
└───────────────────────────────────┬─────────────────────────────────────┘
                                    │ Structured Report ViewModel
                                    ▼
┌──────────────────────┐    ┌─────────────────────────────────────────────┐
│  Match Complete      │    │            Scorecard Modal                  │
│  Overlay             │───▶│  Tabs: Overview | ... | Highlights | Report │
│  ("Match Report"     │    │  ┌───────────────────────────────────────┐  │
│   quick-open action) │    │  │ Pending Panel (if live)               │  │
└──────────────────────┘    │  │   OR                                  │  │
                            │  │ Editorial Prose + POTM + Performer    │  │
                            │  │ Callout Cards + Turning Points Feed   │  │
                            │  └───────────────────────────────────────┘  │
                            └─────────────────────────────────────────────┘
```

- **Data Model & State**:
  - Extend the match snapshot with a lightweight chronological log of match-level turning events (`MatchTurningEvent`: DRS review results specifying `inningsNumber`, `overBallText`, `appealReason`, `originalDecision`, `finalDecision`, `overturned`, `batterName`, `bowlerName`; and rain delay / weather impact events specifying `inningsNumber`, `overBallText`, `durationSec`, `conditionLabel`).
  - Reset this event log cleanly whenever a new match starts, preserving 1st-innings events across the 2nd-innings transition.
  - Define a pure `MatchReportData` structure containing `isMatchComplete`, `headline`, `subheadline`, `narrativeParagraphs`, `playerOfTheMatch`, `topBatters`, `topBowlers`, and `turningPoints`.

- **Interactive Component & State Mapping**:
  - Add `'report'` (`Report`) to the Scorecard modal's tab union and tab navigation array, hiding the 1st/2nd innings toggle when `'report'` is active (mirroring `'highlights'` and `'players'`) since the Report synthesizes the entire match.
  - In the **Pending State**, render an informative placeholder noting the current live match progress (`inningsNumber`, team score, overs) and letting the user switch back to **Overview** or **Batting & Bowling** with one click.
  - In the **Completed Match State**, compute `MatchReportData` via memoized synthesis from the current `MatchHudSnapshot` (handling Quick Matches, Tournaments, tied matches, 10-wicket chases, and edge cases like rain delays or zero-wicket matches cleanly).
  - Add a **Match Report** button on the post-match summary overlay that opens the Scorecard modal directly to `defaultTab = 'report'`, ensuring seamless end-of-match navigation alongside normal in-modal tab switching.

- **Verification Strategy**:
  - Unit tests covering Player of the Match selection, momentum/run-rate swing detection, DRS overturn & rain delay turning points, tied match narratives, and incomplete-match pending gating.
  - Full TypeScript compilation, lint verification, and live headless browser checks across both live-match pending state and post-match completed **Report** views on desktop and mobile viewports.
