# CODE REALM V2 — Game Design & Implementation Contract

## Product direction
CODE REALM is a small, replayable top-down action-adventure RPG in which Python knowledge is a tool for interacting with the world. It must feel like a game first and a worksheet second.

## Non-negotiable quality bar
- No generic dashboard as the primary experience. The world/map is the home screen.
- No repeated "walk to a glowing dot" missions as the main loop.
- No stat inflation as the only progression.
- Every mission has a distinct mechanic, readable objective, and a meaningful completion moment.
- Controls and combat feedback must be responsive and consistent on keyboard, mouse, and touch.
- Visual hierarchy, typography, spacing, contrast, and responsive layouts must be reviewed at desktop and mobile sizes.
- Save data must be versioned and migrated safely; existing v1 data must not be overwritten silently.

## Core loop
1. Explore a connected region and discover a point of interest.
2. Read a short in-world clue or inspect an object.
3. Solve a world interaction through movement, combat, a puzzle, or a Python mechanic.
4. Earn a choice-based reward that changes a build or unlocks a route.
5. Return to the world with a visible new capability or access.

## World structure
- One hub: Wayfarer Camp.
- First explorable region: Verdant Ruins.
- Distinct sub-areas: overgrown courtyard, broken aqueduct, sealed archive, guardian chamber.
- Each sub-area has landmarks, obstacles, and a reason to visit; no random filler corridors.
- Map markers distinguish discovered, available, locked, and completed content.

## Gameplay systems
### Movement
- Eight-direction movement with acceleration/deceleration and collision.
- Dash has a visible cooldown and clear invulnerability window.
- Interaction uses a facing cone/range and a visible prompt.
- Camera follows player and respects world bounds.

### Combat
- Enemies telegraph attacks before executing them.
- Player can move, dodge, and use a chosen ability; attacks have readable range and cooldown.
- Enemy types have distinct patterns and counters.
- Bosses use staged patterns with clear tells, not just larger health bars.
- Combat is optional where a puzzle or stealth route is offered.

### Python integration
- Python challenges are diegetic world interactions: repair a relay, decode a gate, redirect a water channel, or automate a mechanism.
- Challenge prompts state the goal and constraints. The editor runs only in a controlled/sandboxed execution environment already supported by the site; never evaluate arbitrary Python on the client as if it were a secure sandbox.
- A successful solution changes the world state and opens a route, activates a device, or grants a specific ability.
- Avoid inserting unrelated quiz popups after every enemy.

### Progression
- Gear changes a meaningful mechanic (range, dash charge, ability behavior, utility), not only +numbers.
- Rewards are a small set of deliberate choices with clear trade-offs.
- Unlocks open routes and interactions; completion history is visible in the world map.
- XP and currency are supporting systems, not the main reason to play.

## V2 architecture
- `index.html`: world-first shell and accessible UI.
- `game.js`: state machine, input, camera, collision, world interactions, combat loop.
- `world.js`: authored map, collision layers, object and encounter definitions.
- `render.js`: tile/sprite rendering, effects, HUD.
- `content.js`: quest, enemy, puzzle, item and dialogue data.
- `save.js`: versioned persistence and v1 migration.
- `python-bridge.js`: challenge interface and validation bridge to the existing approved Python execution path.
- Keep v2 isolated until it passes QA; do not replace the live v1 entry point during development.

## QA acceptance checklist
- [ ] No uncaught errors on load, navigation, mission start/end, or save migration.
- [ ] All controls work; keyup always clears movement (including focus loss and pointer cancel).
- [ ] Collision prevents walking through walls and props.
- [ ] Player, enemies, projectiles, and interactables render in correct depth order.
- [ ] Every enemy telegraph is visible and has a fair response window.
- [ ] Every mission has a distinct mechanic and a clear fail/retry path.
- [ ] Python tasks validate expected behavior, not one exact string unless explicitly required.
- [ ] Existing user progress is preserved; migration is tested on copied sample saves.
- [ ] Desktop, tablet, and mobile layouts are checked.
- [ ] Keyboard-only and touch interaction are both usable.
- [ ] Performance remains stable with a full encounter.
- [ ] Live deployment is not declared complete until tested in a real browser.
