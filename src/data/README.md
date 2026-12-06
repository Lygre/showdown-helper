# Random Battle references

The extension bundles the distinct full sets observed in the [pkmn/randbats Gen 9 singles catalog](https://github.com/pkmn/randbats/blob/23e082a371f74a7331e6efac9d6a89cb63f59d1e/data/full/gen9randombattle.json). The upstream catalog is built from generated teams. Its observed sets are reference scenarios, so the extension reports a missing match when a revealed combination is absent.

Each row in `random-sets.json` is one comma-separated set of item, ability, moves, and Tera type. Rows omit occurrence counts and level. The calculator uses the level on the battlefield. It applies the [pinned Showdown generator’s stat adjustments](https://github.com/smogon/pokemon-showdown/blob/7aa073fb2e466ad984fa24619312f87e42543a46/data/random-battles/gen9/teams.ts#L1570-L1623) to compute possible spreads. Set membership supplies no per-opponent item or ability effect.

To refresh, download the full catalog from an immutable upstream commit, then run the following command with its local path. Compare the spread rules to the corresponding Showdown generator and update the revisions in this directory and in `damage-random.js`. Run the damage tests before repackaging.

```sh
node script/import-random-sets.js /path/to/gen9randombattle.json
```

Upstream attribution is included in [randbats-LICENSE.txt](randbats-LICENSE.txt) and [showdown-LICENSE.txt](showdown-LICENSE.txt).
