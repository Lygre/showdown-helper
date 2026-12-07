# Showdown Helper

Showdown Helper adds defensive type matchups and damage estimates to the existing Pokémon Showdown battle tooltips in Safari on Mac. It runs locally on `play.pokemonshowdown.com`.

## Use it in Safari

1. Open **Showdown Helper.app**. For a local build, use `./script/build_and_run.sh` or open **Showdown Helper.xcodeproj** in Xcode and run the **Showdown Helper** scheme.
2. Choose **Open Safari Extension Settings…**, enable **Showdown Helper**, and allow website access for **play.pokemonshowdown.com**. Reload any battle tabs that were open during installation.
3. In the default Showdown client, join a supported Gen 9 Scarlet/Violet singles battle as a player. Hover either active sprite, a known team icon, or your switch button for defensive matchups. Hover a damaging move for its range against the active opponent. Keyboard focus opens the same tooltip. Showdown's native hold-to-lock interaction also works.

The host requires macOS 13 or later and the extension requires Safari 18 or later. The Xcode project includes its web resources. Building it locally requires Xcode and a signing identity for the selected development team. On another Mac, select your own team for both targets.

## Read the estimates

- **Uninvested** assumes 31 IVs, no HP or defensive EVs, and a neutral nature. **Physically defensive** or **Specially defensive** assumes 252 HP EVs and 252 EVs with a boosting nature in the defense tested by the move. Both use the opponent's displayed level.
- **Random Battle spread** uses the format's stat rules and compatible bundled reference sets. Set-dependent adjustments can widen the range. The result describes modeled sets.
- Percentages use the maximum HP of the corresponding build. A value above 100% is possible. The tooltip identifies fixed damage, multi-hit totals, forced critical hits, and cases where a reliable range depends on unavailable information.
- A checked **Terastallize** box previews your choice on the move tooltip. The sprite changes its defensive matchups once Tera occurs. An opponent's unrevealed item, ability, or future move is never supplied as a known combat fact.

Supported rooms include Gen 9 Random Battle (standard, unrated, and Blitz), OU, Ubers, UU, RU, NU, PU, ZU, LC, Monotype, and Anything Goes. The adapter recognizes the default live client and excludes custom rule variants, other generations, doubles, spectators, replays, and Hardcore Mode.

## Develop and verify

Use Node 22.13 or later and pnpm 11. The checked-in bundles allow Xcode to build offline. After changing JavaScript, rebuild them before running the host.

```sh
pnpm install --frozen-lockfile
pnpm run build
pnpm test
./script/build_and_run.sh --verify
```

The page-world adapter reads the room that owns Showdown's native tooltip. A synchronous JSON exchange sends the snapshot to a separate content script, where the calculator and UI run. Only the open tooltip is refreshed. No account credentials, battle uploads, or remote calculator service are required.

The packaging test rebuilds both entry points in memory and compares the output to the shipped scripts. For a Safari smoke test, hover a sprite, a switch option, a damaging move, and a status move. Then lock a tooltip, change rooms, and repeat with keyboard focus. In a live Random Battle, look for the format-specific spread label. With VoiceOver running, check that the focused control announces its own description and loses that association on dismissal.

The calculation engine is the MIT-licensed [Smogon Damage Calculator](https://github.com/smogon/damage-calc). The UI adapter follows the [Showdown client](https://github.com/smogon/pokemon-showdown-client). Bundled third-party notices are in [WebExtension/Notices](WebExtension/Notices).
