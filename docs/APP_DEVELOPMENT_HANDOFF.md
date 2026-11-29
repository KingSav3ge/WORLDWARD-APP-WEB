# Active Alpha 4.0 development handoff

Current published edition is **3.4.3 Pre-Alpha**. The functional target is
**4.0.0 Alpha** under [the shared plan](ALPHA_4_0_PLAN.md).
Read [the owner work order](history/COORDINATOR_WORK_ORDER.md) and
[current continuation](history/CHAT_CONTINUATION.md) for the active queue.

The start-context adoption/communication set was already integrated and
qualified for its bounded 3.4.3 scope. The earlier handoff below retains its
original source identities, limits and pending-at-the-time notes; it does not
describe current release blockers. This new assignment is not implementation
or fresh test evidence.

---

# App development handoff — 26 October 2026

## Current delivered scope and next task

Start-context adoption and the communication/source/offer bridge are delivered.
Read [the current continuation](history/CHAT_CONTINUATION.md),
[communication scope](COMMUNICATION_BRIDGE.md) and
[fresh evidence](validation/COMMUNICATION_BRIDGE_VALIDATION.json). Current Engine/Catalog
pins remain cc450a6/e1778e0; edition stays 3.4.2. The next bounded App task is
protected operator/launcher configuration, followed by supported-intent mapping
and non-secret diagnostics. Normal-start communication content selection,
Catalog's adopted-App consumer and coordinator exact-set/joined/package approval
remain separate dependencies. Preserve all six browser suites and prior dated
records. The earlier review and interface assignment below retain their history.

## Current coordinator review — 26 October 2026

The first readiness/context deliveries have been reviewed. Engine API 1 is
published; App and Catalog adoption remain open. The coordinator fixed App
module/test name collisions. Follow [COORDINATOR_WORK_ORDER.md](history/COORDINATOR_WORK_ORDER.md)
and [the current review](history/COORDINATOR_START_REVIEW_2026_10_26.md) before
selecting work. Earlier records below retain their dated scope. Unified
3.4.2 remains published; next joined release is 3.4.3 after qualification.

Current continuation after the 26 October evaluation is
[COORDINATOR_WORK_ORDER.md](history/COORDINATOR_WORK_ORDER.md), supported by
[PLAYABILITY_REVIEW_3_4_2.md](history/PLAYABILITY_REVIEW_3_4_2.md). The port/refinement
is delivered. Prioritize explicit start readiness and the first usable actor
context, then the communication bridge and protected operator configuration.
The dated original interface handoff below remains historical source context.


The user has assigned continued work on the Emergent interface to the existing
App development chat. Continue in `KingSav3ge/IRGS-APP-WEB/main`. The coordinator
will review the next pushed App delivery with the other components. The proposed
App-only unified 3.4.2 publication is deferred; joined IRGS remains 3.4.1.

## Source to continue

| Source | Exact revision |
| --- | --- |
| Implemented App interface | `7a249dd9e8f0170a9419c97286d8d9fc46a6ae2e` |
| Pinned Engine | `aa30bb63a3828cbaeb5ee3d1db57edd388a8dc86` |
| Pinned Catalog | `526404128830a99fe8ea5c2bce43b6ea7d45fe6f` |
| Original design, IRGS/Emergent | `437fa7586385fed14883e3d672ab3e51a9193311` |

The original Emergent branch has separate Git history. Its frontend is a design
reference; continue the implemented port in `IRGS_Web/`. The canonical host,
actor-filtered API and pinned Engine remain authoritative. Keep the original
branch and all adopted catalogue/world references intact.

Read [the port scope](EMERGENT_INTERFACE_PORT.md),
[executed validation](validation/EMERGENT_INTERFACE_VALIDATION.json),
[the development guide](../DEVELOPMENT.md) and
[the work order](history/COORDINATOR_WORK_ORDER.md).

## Delivered interface

The landing page, 44-concept catalogue, saved-story shelf, reviewed character
wizard and three-column Play layout are implemented. Mobile character/tools
drawers, local reading preferences, offline fonts/artwork, received Chronicle
records and saved-story navigation protection are included. Existing reviewed
actions, editable drafts, typed processes, retry/recovery and actor filtering
remain in use. Kira is still a world guide; a concept preview grants no launch.

Primary implementation: `IRGS_Web/static/preview.js`, `preview.css`, `app.js`,
`catalogue.js` and `index.html`. The host adds exact static asset names only.
Asset attribution and font licenses are recorded under `IRGS_Web/`.

The port's recorded results are 229 Web tests (222 passed, seven Windows-only
skips), 121 interface checks, 13 formatter checks, one tooling check and three
Chromium suites. Browser coverage includes four non-Rise/five Rise actions,
five observation/six work phases, explicit historical character creation,
lost replies, reload, mobile layout and zero provider calls. These are the
port commit's results, not new execution by this documentation handoff.

## First continuation delivery

The bounded reading/navigation refinement is implemented in the current App
source. See [its scope](INTERFACE_REFINEMENT.md) and
[fresh executed evidence](validation/INTERFACE_REFINEMENT_VALIDATION.json). It covers the
reproduced settings/toolbar mismatch, keyboard focus, stacked drawers and Story
label contrast across the three supported contexts. The original assignment
below is retained as scope history; the next independent task is the protected
operator/launcher configuration already specified here. Further interface work
remains iterative and should be based on reproduced issues.

## First continuation increment — original assignment

Finish and refine the interface across IRGS, using the user's Emergent reference
and the actual host contracts. Review desktop and 390px layouts, then choose a
bounded set of reproduced issues to fix. Include the authored non-Rise opening,
a historical character start and Rise as separate supported contexts.

Check navigation among Library, Saves, Play, World, Chronicle, Trash and Creator;
character setup/cancel/review; empty and unavailable states; and pending-request
recovery. Check keyboard focus, drawers, small screens and all reading surfaces.
One useful probe is whether changes in the full Reading settings dialog keep the
Play toolbar's size/surface indicators synchronized. This is a continuation
check to perform, not a newly qualified defect claim.

Wire interface controls to existing capabilities and expose actual availability.
Keep optional assistance truthful when no service is configured. Character
creation must retain reviewed selection, declared-background status and explicit
confirmation. Interface styling supplies no health values, possessions, skills,
calendar facts, action durations or new simulation rules.

After the interface increment, resume protected operator/launcher configuration
for the existing optional Solo service. Keep credentials and detailed accounting
server-side and ordinary supported play available without a provider.
Communication/source controls still require Engine's actor-safe participant
and received-source contract. Full freeform/combat resolution remains open.

## Verify and return

Preserve local work before pulling; initialize the pinned submodules. Use the
commands in [the port guide](EMERGENT_INTERFACE_PORT.md). Retain
`tools/qualify_interface_port.js` and both existing gameplay browser suites.
Test actual changed behavior with temporary synthetic saves. Keep old evidence
attributed to its original source; record fresh checks and Windows skips after
implementation. Refresh only the App release manifest after product source edits.

Push only this component repository. Return the full commit, changed behavior,
exact Engine/Catalog pins, executed checks, remaining gaps and any dependency
request. Keep the component edition at 3.4.1 and previous release at 3.3.3 until
the coordinator selects a new coordinated edition. Unified publication requires
coordinator review and a version increase; this handoff authorizes no exception.

## Message for the existing App development chat

> Pull IRGS-APP-WEB/main, preserving local work, and read
> APP_DEVELOPMENT_HANDOFF.md and CHAT_CONTINUATION.md. Continue the Emergent
> interface from 7a249dd, refine it across IRGS using the canonical host and
> pinned Engine/Catalog, fix reproduced issues, and retain the gameplay/recovery
> checks. Push only the App repository and report the exact commit, tests and
> remaining work to the coordinator. Unified publication is deferred.

Repository publication provides the handoff. It does not establish that the
other chat has received the message or started work.
