# Brief: Pocket Brigades, third pass (table side for engineers, production buildings, aircraft, terrain depth)

Same ground rules as your previous brief (/tmp/claude-0/s/998180320233/scratchpad/BRIEF-brigade2.md): work alone, change
only `src/js/games/pocket-brigades.js` and `src/voice/brigade.json`, do not commit `dist/`, do not push, no outside
services, no brand / existing-game / AI-model names in files, original work only, test for real and report honestly.

## Start
In your worktree run the merge command given in the message that sent you here. After it, the RULES part of the
file (sections "RULES DATA", "BATTLE RULES", "THE COMPUTER OPPONENT") is new and was tuned and tested in a headless
harness; the TABLE part (everything you built last pass) has NOT been adapted to it yet and will be partly broken
(new unit types have no models, new terrain has no art, some function signatures changed). Your job is to bring the
table side up to the rules. Do not change rule numbers, the damage table or the computer's weights; if you find a
real rules bug, fix it and say so.

## What the player asked for (their words)
"I also meant being able to build a factory, barracks and airfield or naval yard. These would need to be separated
and could be placed next to any existing building. But field defenses is also cool. Keep it. Maybe it should be
associated with an engineer type unit though that can repair and build. Also think there needs to be differing
levels of cover on maps to make positioning more important, like raised terrain to increase range and lower areas to
increase defence, as well as forests and grassy areas that maybe block line of sight attack for some units and
offer cover for different units. Of course some units like air or artillery should ignore those line of sight issues."
(The naval yard comes in a later pass with boats and a coastal map: not now.)

## The rules as they now stand (read the code; this is a map of it)
- TERRAIN: new `grass` (tall grass), `hill`, `hollow`, `barracks`, `airfield`. Fields: `cover` (troops on foot) and
  `coverV` (vehicles; aircraft get none) via `coverOf(T, type)`; `high`, `low`, `blocks`, `hide` (see the comment
  above TERRAIN); movement type `air` crosses everything including water; `builds` is now a LIST of unit types that
  building turns out (barracks: rifle, heavy, engineer; factory: scout, tank, gun, flak; airfield: gunship, fighter);
  production buildings pay no income; airfields repair aircraft only (`repairAir`), towns/depots repair ground units.
- UNITS: new `engineer` (`build`, `repair`), `flak`, `gunship` and `fighter` (`mt: 'air'`); heavy, tank, flak and
  tower now have `rmax: 2` direct fire. ARMY[..].units has names for all. `ORDER` lists everything buildable,
  `TYPES` everything. `DMG[a][d] === 0` means a cannot attack d at all. `COUNTERS` / `matchups()` cover all ten.
- Targeting: `canHit(B, u, fx, fy, e)` is the whole rule (range with height via `rmaxAt(B, u, fx, fy)`, hidden
  troops, hollows, line of fire via `lineClear`). `targetsFrom` uses it. `whyNot(B, u, fx, fy, e)` gives the reason a
  unit in reach cannot be hit ('' when it can). `inRange` is only the old plain distance test: stop using it for
  decisions. `canCounter(B, d, a, ax, ay)` gained `B` as first argument. `dmgPct(..., aTile)` and `forecast` include
  the +10% for firing down from high ground.
- Engineers: `constructOptions(B, u)` -> `[{ kind, cost, ok, why }]` for all of `STRUCT_ORDER` (redoubt, tower, depot,
  barracks, factory, airfield; `[]` when the unit cannot build on its tile at all; production buildings need an owned
  building on an adjacent tile; tiles allowed: open ground or tall grass). `canConstruct` = the ok kinds.
  `doConstruct(B, u, kind)`. `raise(B, t)` now returns `{ t, kind, unit, moved }` where for a tower `moved` is
  `{ u, from, to }` (the engineers step out onto a free neighbouring tile; if there is none the tower waits a turn
  and `raise` returns null, which `startTurn` skips). Rifle squads and heavy teams no longer build.
  `repairTargets(B, u, fx, fy)` -> damaged friendly units on tiles next to (fx, fy); `doRepair(B, u, d)` ->
  `{ u, d, healed }` (+3 strength, uses the engineers' action).
- Computer: `aiNext` can return `{ act: 'repair', e }` and `{ act: 'construct', kind }`, and `{ build: { fac, type } }`
  several times a turn (once per free production building; `state.tried`). `applyPlain` handles all of them.
- Map "Millrace Crossing" has new rows (hills by the bridges, hollows, tall grass, a barracks per side, two neutral
  airfields), an engineer in each starting army, and a new attract (`demo`) set-up with flak, engineers and gunships.

## What the table side needs
1. Models at the current pixel density, both armies, same craft level as the rest: engineers (a small crew with
   tools, a cable drum or toolbox: clearly not riflemen), flak track (twin or quad barrels pointing up on a turning
   mount), gunship (rotor craft: draw it hovering well above its tile with its shadow on the ground, rotor
   animated, gentle bob), fighter (fast fixed-wing, banking as it turns). Buildings recoloured by owner like towns:
   barracks (low bunkhouse, flagpole, sandbags) and airfield (runway strip, hangar, windsock or beacon). Keep each
   army's design language.
2. Terrain art: hill (a raised grassy mound with a clear lit edge; units stand higher: `lift`), hollow (a sunken
   bowl painted darker with a rim shadow; units stand lower), tall grass (stacked tufts a unit stands IN, taller than
   infantry ankles, shorter than woods). They must be readable at a glance and distinct from woods and ridges.
3. Aircraft on the table: drawn above everything on and around their tile, shadows on the ground, move paths that
   cross water and ridges, slice explosion when shot down (wreck falls). They never show terrain cover.
4. Every place that decides or shows what can be attacked must use `canHit` / `targetsFrom` / `rmaxAt`: the range
   overlay while moving (show what could really be hit from the chosen tile), target cycling, the computer's attack
   in `aiAct`, tower targeting, the forecast. When the cursor is on an enemy that is within reach but cannot be hit,
   say why with `whyNot` (for example "No clear line of fire", "Hidden in tall grass").
5. Tile info panel: cover for troops and for vehicles (two pip rows), and plain-language tags from the terrain's
   flags: "High ground: +1 range, fires over woods and buildings", "Hollow: safe from distant direct fire",
   "Hides troops on foot", "Blocks line of fire". Unit panel: show real range from where it stands.
6. Production menus: opening a barracks / factory / airfield lists only `t.T.builds`, titled by the building.
7. Engineers: the Build action uses `constructOptions` (all six listed; greyed with `why` when not ok). Add a
   Repair action when `repairTargets` is not empty: pick the friendly unit (cursor cycles like targeting), short
   mend animation (sparks, a rising "+3"), sound and rumble. Raising: handle `moved` (the engineers hop off as the
   tower drops into place) and production buildings appearing (prop + ground repaint, owner colours, capturable).
   The computer's repair and construct decisions need the same visuals.
8. Battle scenes: dioramas for hill, hollow, tall grass, barracks, airfield; aircraft fight in a sky panel (clouds,
   no ground cover) with ground units firing up at them and they diving or strafing down; flak tracers; engineers'
   charges against towers.
9. How to play: it now needs pages (LB/RB or left/right to turn pages): basics; units and counters (a table
   generated from `COUNTERS` so it can never be wrong); terrain (cover by class, height, hollows, hiding, line of
   fire, who ignores it); engineers and structures; production buildings and income. Keep each page short.
10. Update `controls`, `tips`, the game's tagline if needed, and the attract mode (the new demo set-up).

## Tests
Everything in your previous brief's minimum list, plus: a scripted turn that uses an engineer to raise each of the six
structures (including a production building beside an owned building, and the "must stand next to one of your
buildings" refusal), builds a unit from each of the three production buildings, repairs a unit, shows a blocked
shot with its reason, a shot from a hill at range 3, a hidden squad, a gunship attack and a flak track shooting a
gunship down, each with and without battle scenes; full animated computer battles to the result screen; attract.
Headless rules harness: `/tmp/claude-0/s/998180320233/scratchpad/shots/brigade/long/rules2.js` (set `SRC` to your
worktree's file: `SRC=... node rules2.js 300`, `V="both(150)" ...`, `V="census(150)" ...`) and
`los.js` beside it (targeted rule checks; must still print "all rules checks passed").
Leave in `/tmp/claude-0/s/998180320233/scratchpad/shots/brigade3/`: `models.png`, `map.png`, `terrain.png` (close-up
of hill, hollow, tall grass, woods, ridge side by side with units on them), `air.png`, `engineer-menu.png`,
`production-menus.png`, `blocked-shot.png`, `battle-air.png`, `help-1.png`.. one per help page.

## Report back
As before: what changed, each test with its result, draw-cost numbers, anything unfinished or untested, branch and
commit id.
