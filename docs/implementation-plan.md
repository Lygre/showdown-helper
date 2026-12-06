# Showdown Helper implementation plan

Build a local macOS Safari Web Extension for standard Scarlet/Violet singles. The approved design uses full details on hover, two labeled defender builds for conventional teams, and format-specific assumptions for Random Battle.

1. Resolve the native tooltip's room and target in a read-only page script. Test both player perspectives, unknown icons, bench and active slots, changing turns, and a pending Tera choice.
2. Calculate defensive matchups and damage locally. Test the approved Dragonite example, immunities, spread assumptions, battle effects, fixed damage, multi-hit attacks, and uncertainty.
3. Attach one accessible section to the native tooltip. Test rerenders, focus, locks, switches, navigation, and reuse of Showdown's shared wrapper.
4. Bundle the pinned calculator, scripts, manifest, and stylesheet into the signed macOS host. Validate the extension resources and their execution in WebKit.
5. Check a live battle where Safari permissions allow it. Record the difference between fixture results and live Safari verification in the handoff.
