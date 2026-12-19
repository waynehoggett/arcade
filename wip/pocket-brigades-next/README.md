# Pocket Brigades: next pass (not in the build)

Work in progress kept here so it survives the session. Nothing in this folder is built or shipped.

- `rules.patch`: the next rules pass as a diff against commit 5ebc3b5 (engineers that build and repair; barracks,
  factory and airfield as separate production buildings raised next to an owned building; flak track, gunship and
  fighter; per-class cover, hills, hollows, tall grass and line of fire).
- `pocket-brigades.rules-branch.js`: the whole game file with that patch applied to 5ebc3b5. Its rules sections
  ("RULES DATA", "BATTLE RULES", "THE COMPUTER OPPONENT") are the ones to carry over; its table side is older than
  the published game.
- `table-side-brief.md`: what the table side (models, menus, battle scenes, help) still needs for those rules.
- `rules2.js`, `los.js`: the headless rules harness and targeted rule checks (`SRC=<game file> node rules2.js 300`).

To continue: replace the three rules sections of `src/js/games/pocket-brigades.js` with those from
`pocket-brigades.rules-branch.js`, then do the table-side work in the brief.
