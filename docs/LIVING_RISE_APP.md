# Rise on the living duchy in the local app (3 December 2026)

The local app plays the engine's `rise-world-1` game (Fulcrum Engine `docs/engine/RISE_WORLD_API.md`) at
`/living-rise`. The Library's Rise card links to it, and the main app sends a saved living Rise game there when it
is opened from the campaign list or the Saves shelf.

## What the player can do

- Start a game: game name, founder (name, age, woman or man), household and place names, company (alone, with a
  sibling, with family).
- Read what the founder has learned, newest last, grouped by day.
- See the household (members, food, holdings, seed, fields, projects), the people present, the map with roads and
  walking times (walk to any place by road, and home), the carrier's market, and the council of the place where the
  founder is (ask it for help while visiting).
- Wait 1 hour, 6 hours, 1 day, 7 days, or until something happens (at most 30 days); switch the household routine.
- Write free text. The page shows the engine's clarifying question, its warning before a risky act (with "Go ahead"),
  its refusal, or what happened. When the words held nothing the engine plays yet, the page says so.

The page only sends commands and shows the engine's views. It never decides an outcome.

## Host

`WorldWard/living_rise.py` (`LivingRiseService`), wired in `server.py`:

| Route | Does |
| --- | --- |
| `POST /api/living-rise/create` | `rise_world.new_game` with the player's choices; one game per `request_id` |
| `POST /api/living-rise/command` | `rise_world.command` with `id`, `revision`, `request_id`, `verb`, `args` |
| `GET /api/living-rise/game/<id>` | the engine's views (`household`, `people`, `map_view`, `market`, `council`, `what_happened`) with readable amounts |

Only the arguments RISE_WORLD_API.md lists are accepted. A verb the engine adds later (for example buying) passes
through with plain values, and the engine accepts or refuses it. A retried `request_id` returns the same receipt and
changes nothing; a new command from a stale tab is refused. Long waits run outside the shared store lock.

## Saves

Saves go through the existing save store (`WorldWard/saves` by default):

- `<id>.json`: the store record (`id`, `name`, `revision`, `kind: "living-rise"`, the new-game options and the
  engine's command log). It is listed, trashed and restored like any other campaign.
- `living-rise/<id>.json.gz`: the engine's game (`rise_world.save`), about 2.4 MB for a new game.

Both are written after every command. If the game file is missing, or older than the record, the engine rebuilds
the game from its start and the saved log (`rise_world.replay`) and checks every digest.

## Checks

```bash
python3 -B -m unittest WorldWard/tests/test_living_rise.py
node tools/qualify_living_rise.js        # plays 30 days in Chromium; LIVING_RISE_SHOTS=<folder> for screenshots
```
