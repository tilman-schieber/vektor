# VEKTOR

A vertical-scrolling shooter in the style of the early nineties arcade, built in TypeScript with no runtime dependencies. Runs entirely in the browser. A sibling of [Snackman](https://github.com/tilman-schieber/snackman) and [Scales](https://github.com/tilman-schieber/scales): same font, same high score tables, but with real sprite art, drawn with [PixelLab](https://pixellab.ai).

**Play:** https://gh.tschieber.de/vektor/

Fly north. Stage 1 crosses the open sea, the beach, a jungle river and an enemy base, where a flying fortress waits. Stage 2 crosses the desert: dunes, the canyons of the mesas and a refinery, guarded by a crawler on tracks. Stage 3 goes north: the polar sea, the pack ice, a snowfield and a naval base, out to the anchorage where a battleship lies. Stage 4 is a ruined city at night: the outskirts, downtown, a river, a power plant and the boulevard, where a walking mech comes stomping. Stage 5 is the volcano: basalt fields round a lava lake, lava rivers, the ash plains and a fortress in the crater. Stage 6 climbs into orbit: open space and nebulae, a field of drifting asteroids, the defence ring with its laser fences, and a station built into an asteroid, where the mothership waits. Beat all six and the ending rolls; then it all starts again, much harder (see [The hard loop](#the-hard-loop)). You have 3 ships, and one more at 200000 and at 500000 points. After a game over you can start again at any stage you have reached so far (the browser remembers), with the score at 0 and about the weapons you would have by then.

Two can play at once (PLAYERS on the title screen): red and blue fly together and share the score, each with their own ships, weapons, missiles and bombs, and it is over when both are out. Player 1 flies with W A S D, fires with Space, bombs with the left Shift and switches weapon with E, or picks one with 1, 2 and 3; player 2 uses the arrows, `.` to fire, the key right of it (`-` on a German keyboard, `/` on a US one) or the right Shift to bomb, and `,` to switch, or 8, 9 and 0 to pick. With one gamepad, the gamepad is player 2 and the whole keyboard player 1's (W A S D or the arrows); with two, one each. Start on any gamepad pauses. The title screen shows who flies with what (browsers only report a gamepad once a button on it has been pressed). Enemies go for whichever ship is nearer, and an item goes to whoever catches it. To keep it a fight, enemies and bosses take half as much again to shoot down, and every stage has one more carrier, as two ships share the orbs. 2-player games have their own high score tables.

Easy mode (MODE on the title screen) gives the ship a shield that takes the first hit and comes back 20 seconds later; every new ship starts with it up. Easy has its own high score tables (Left/Right on the score screen switches modes).

## Weapons and items

Carriers drop items when shot down, each a little weapon of its own. There are three main weapons and one power level, up to 5, for whichever you fly. You start with the vulcan; a weapon pickup puts that weapon in your hands (adding it to your arsenal if it's new), and every two raise the level, from level 3 on every three. The boxes over the panel, and over the ship when you catch one, show how many it takes and how many you have. At level 5 the plasma's lightning reaches about half way up the screen. Pick one of those you have with 1, 2 and 3, or step through them with C (a shoulder button on a gamepad, SWAP on a phone).

| Item | What it does |
| --- | --- |
| Gatling (red) | Vulcan: a spread that widens with every level |
| Emitter (blue) | Laser: a narrow beam that bends after the ship and goes through what it hits. Boss armour takes some of its edge off |
| Tesla coil (violet) | Plasma: lightning that finds the nearest enemy by itself and jumps on to the next, one more each level. Made for swarms and for flying without aiming, but it only reaches so far (two fifths of the screen at level 1, half at level 5: a dotted arc shows how far, and brackets mark what it would strike; bosses and mid-bosses draw it from further) and fades with every jump |
| Missile pod (green) | Homing missiles, on top of any weapon, up to 5; a full rack of five reloads faster |
| Bomb (yellow) | One more bomb, up to 7 |
| Medal | Hidden in bunkers. Each is worth 500 more than the last, up to 10000; miss one and it is back to 500 |

A bomb clears every bullet on screen, hurts everything in sight and keeps you safe while it burns. Losing a ship costs one weapon level and one missile (you keep your weapons), and you start the next ship with at least 3 bombs. Part of the lost level drifts out of the wreck as weapon pickups, one or two at random (always one below level 4): catch them with the next ship. The rest has to be earned again.

## Shields and tricks

Every boss and mid-boss but the last is weak to one weapon, which does half as much again to it while the others do a fifth less. The warning card names it, and so does the letter beside its health bar.

A coloured shield lets one weapon through: red the vulcan, blue the laser, violet the plasma. Everything else bounces off, except a bomb, which breaks any shield. Most bosses raise one when their core opens, or in their rage; the mothership has all three, one inside the other. The icebreaker, the attack helicopter and some gunships from stage 3 on have them too. If nobody has the weapon a boss calls for, a carrier brings it.

| Trick | What to do |
| --- | --- |
| Blue torpedo | Homes in for a long time. Only the laser burns through its hull; or outrun it |
| Red darts | A fan that curves in on you. Only the vulcan shoots them down |
| Violet lightning | Zigzags after you and bursts if left alone. Only the plasma puts it out |
| Iron ball | Vulcan rounds push it back. Back at the boss it takes a tenth of its core or half its shield, and breaks the mothership's charge |
| Relays | The walker's core is shut while one stands, and each comes back after three seconds. Get all three down together and the walker reels. Plasma jumps between them |
| Ice wall | The battleship's, right across the screen: shoot a hole and slip through |
| Cracks | The crater fortress splits the ground toward you: get off the marks before they burst |

## The stages

Fighters dive, sweep and swoop in formation, led by a red one: shoot it down first and the rest scatter without firing. Gunships hover and fire spreads, and their two guns can be shot off one by one; tanks roll along the ground with turrets that follow you; bunkers sit in the jungle and the base. Speedboats tack down the water dropping mines, harmless if shot in time, and rocket trucks stop to call salvos down on markers round your ship. In the desert, interceptors come up from behind you, turn and leave needles in the air: brass darts that hang for a moment, point at you, and then streak off where you were; bombers lumber down the screen firing rings; artillery guns on the mesas swing round slowly and lob heavy shells, and tanks follow the canyon floor. Shield tanks hide behind a plate that they turn toward you, but slowly: draw them to one side, slip across and hit the flank. Sand skimmers race along the edge of the screen just ahead of you and fire in from the side. In the arctic, destroyers sail the open water with two guns each, and drones fly in as a ring, circle, then break off one by one and dart at you. Cold guns aim a beam that does no harm but slows your ship down, and repair drones mend whatever is most battered, so shoot them first. In the city, helicopters drop in and strafe, jinking aside if you sit under them for long, armoured trains with gun cars run down the railway, and turrets hide in hatches on the rooftops: they can only be hurt while open. Snipers in rooftop nests follow you with a thin red line; when it stops and burns brighter, get out of it, because the shot comes fast. Transport helicopters hover and set down three tanks, unless you down them first. On the volcano, armoured boats sail the lava rivers, magma turrets rise out of the lava to fire and sink back out of reach, and missile silos open up to launch slow homing rockets, which you can shoot down. Lava hoppers leap from one patch of lava to the next, dripping fire, and flame tanks throw a wide but short jet that turns slowly. In orbit, asteroids split in two when shot, down to small ones; satellites in pairs turn slowly with a laser fence burning between them until one is down; mines creep after you and burst into a ring; stealth fighters come in cloaked and out of reach and only show themselves to fire; gravity drones drag your ship toward them; and hangars in the station hull open to launch raiders, which is when they can be hurt. Shield drones cover everything inside their ring, so shoot the drone first, and mirror probes turn slowly and throw your shots back while they face you: wait for the back, or use missiles or plasma.

Halfway through every stage a mid-boss comes in with a caution card and a health bar, and gets away if it isn't shot down in time: a submarine that surfaces, fires and dives to come up somewhere else; a sandworm that fires nothing: its mound creeps after you before it bursts out and arcs over, its armoured body shielding the head; an icebreaker that throws frost off its bow and lobs ice bombs; an attack helicopter that sweeps its minigun across the screen in bursts and fires rocket salvos; a lava serpent whose segments you shoot away one by one before the head can be hurt; and a frigate behind a turning shield, which you can only shoot through its gap, the way it fires back, unless a bomb knocks the shield out for three seconds.

Bosses play their special attacks in an order that changes every time, never the same one twice running if there is another to choose, and a glow in the attack's colour gathers where it will come from. The last gun left standing has an attack of its own. The fortress at the end of stage 1 also climbs out of sight and dives down a lane marked in red, and comes back with its engines overheated; the crawler of stage 2 backs up, rams down such a lane and gets stuck: while they blink, every hit counts double. The battleship of stage 3 sends out a shock wave that nothing survives except behind one of the ice floes that come up first; the walker of stage 4 throws wrecked cars that can be shot in the air; round the crater fortress of stage 5 lava wells up along both edges of the screen; and the mothership of stage 6 ends the fight with the weapon of whichever battery you shot away last.

The fortress at the end of stage 1 has two cannon pods and launches escort fighters off its rear deck; once open it drops rows of bombs that burst into crosses; the crawler at the end of stage 2 has four turrets and throws needles: curtains of them that all turn on you at once, rings that hang round its hull and burst outward, and once enraged a spiral that freezes in place before it flies, while it turns on its tracks to follow you; the battleship at the end of stage 3 has four gun turrets and fires frost shards that snake from side to side: a bow gun sends them after you in a slithering line, its beams fire them in broadsides, and once open it steams toward you behind a swaying curtain of them, then a turning snowflake; the walker at the end of stage 4 has two shoulder cannons, legs that send out a ring of shells every time a foot comes down, and a searchlight on its head: stay out of the light, or the cannons open up. Shoot its legs away and it sinks to its knees. Once open, its core aims a beam at you and fires it, swinging slowly after you, and in a rage it calls down mortars on markers around you; the crater fortress at the end of stage 5 sprays flame from its flanks, launches rockets from its racks, and once its dome splits open lobs lava bombs that burst into rings; the mothership at the end of stage 6 has four batteries, each with its own weapon, and launches raiders, then cuts with twin beams that close like scissors, and at the last charges an all-out beam: hurt its core enough while it charges to break it, or have a bomb ready. When the guns are gone the core opens, and when the core is half gone it starts to spin.

Stage clear pays a no-miss bonus and 3000 for every bomb you didn't use.

## The hard loop

After the ending you fly on with everything you have, but from the second loop on the game hits back:

- **Tougher.** Enemies and bosses take twice as much as on the first loop, on the third three times as much, and bullets are a fifth faster with every loop. Supply carriers and the bosses' tricks (torpedoes, ice walls, relays and so on) stay as they were.
- **Revenge shots.** Whatever you shoot down fires green shots back at you, one from a small enemy, a fan from a big one. Nothing fires back from close up.
- **Guests.** Enemies of the later stages turn up from stage 1 on, in an order that changes every time.
- **Furious bosses.** They are in a rage from the start: their guns already mix in the attacks of their rage, and when the guns are gone they skip straight to the last phase, with all their shields. Each also has an attack it never shows on the first loop: the fortress carpets the ground with shells but for one gap, the crawler sends rows of needles across from both edges, the battleship closes a cage of ice needles round you with one way out, the walker stamps out walls of shells with a wandering gap, the crater fortress erupts and drops rocks wherever you are, and the mothership drags you toward it.

The code is in `src/hard.ts`, and the bosses' part in `src/boss.ts` (`fury` and `wrath`).

## Controls

| Key | Action |
| --- | --- |
| Arrows / W A S D | Fly |
| Space / Z / J | Fire (hold) |
| X / Shift / K | Bomb |
| 1 / 2 / 3 | Vulcan / laser / plasma |
| C | Next weapon |
| Enter / Esc | Start / pause |
| Backspace | Quit to menu (while paused) |
| M | Music on/off |
| H | High scores (title screen) |

A gamepad works too: stick or d-pad to fly, A (or X) to fire, B (or Y) to bomb, LB or RB to switch weapon, Start to pause and Select to quit from the pause screen. On the title screen Y shows the high scores; when typing a name, Up/Down pick a letter, A enters it and B rubs one out.

**D-pad not working on a Mac?** Cheap SNES-style USB pads (DragonRise, `0079:0011`, sold as "USB Gamepad") describe their d-pad in a way Chrome on macOS can't read: it sees the buttons but not the d-pad. Open the game with `?webhid` (https://gh.tschieber.de/vektor/?webhid) and click CONNECT GAMEPAD at the top right to read the d-pad over WebHID instead, then press one of the pad's buttons so the browser reports the pad. Chrome remembers the pad after that. Chrome and Edge only, as other browsers have no WebHID. The code is in [arcade-kit](https://github.com/tilman-schieber/arcade-kit)'s `hidpad` module.

On phones, drag anywhere on the screen to fly: the ship moves with your finger and fires while it is down. SWAP and BOMB are below the screen.

## Art

Every sprite, the terrain tilesets and the logo were generated with PixelLab; [tools/ASSETS.md](tools/ASSETS.md) lists the tool, prompt and seed of each, so any of them can be made again. The ground is a grid of terrain levels at tile corners (sea, sand, jungle, concrete), drawn with Wang tiles that pick their picture from their four corners. Shadows, explosions' debris, bullets, lasers and the HUD are drawn in code. Music and sound are a small Web Audio synth; every stage has a tune of its own, written out note by note, that builds up as the stage goes on.

High scores: the top 10, both worldwide and in your own browser (Up/Down switches between them on the score screen). World scores live in a small [Val Town](https://www.val.town/x/tilmanschieber/vektor-scores) val with a SQLite table; your own scores and settings stay in the browser's local storage, so they still work offline. Games finished while the server can't be reached wait in local storage and are sent the next time the score screen opens.

## Development

```sh
npm install
npm run dev
npm run build
```

Add `?debug` to the URL (https://gh.tschieber.de/vektor/?debug) for debug mode, which works in the live build too. In play, 1-6 jump to a stage (instead of picking a weapon), N to the next one, B calls the boss, U gives full power (all three weapons at level 5, five missiles, seven bombs) and I toggles invincibility. Games in debug mode don't go into the high scores.

In a dev build the console has helpers: `skipTo(distance)`, `boss()`, `god()`, `power(level, 'vulcan' | 'laser', missiles)`, and `sim(frames, actions)` to step the game by hand.

For balance testing, `npm run playtest` has a bot play the game: it starts Vite, opens the dev build in headless Chromium (`puppeteer-core`; set `CHROMIUM` if the browser isn't `/usr/bin/chromium`) and steps the game from inside the page, a full campaign in a second or two. The bot dodges what it can see coming, goes for orbs and medals, sits under its targets and bombs when cornered; `--skill` (0..1, default 0.7) slows its reactions, narrows its attention and adds misjudgements and lapses. It prints per-stage tables (mean (min-max) over runs): deaths, what caused them (bullet kind and who fired it) and where (stage distance or boss phase), bombs, orbs and medals caught out of those dropped, weapon level and missiles at the start, at the boss and at the end, boss fight and phase times, bullet density and score; every run goes in full to `tools/playtest/out/`. Runs are reproducible by seed; `npm run playtest -- --help` lists the options.

```sh
npm run playtest -- --runs 20                                     # 20 campaigns from stage 1, seeds 1-20
npm run playtest -- --stages 4 --start-power 3,2 --runs 10        # stage 4 alone, starting at level 3 with 2 missiles
npm run playtest -- --god --start-power 3,2 --boss-only --runs 5  # boss fights at level 3 with 2 missiles; hits counted, not taken
npm run playtest -- --stages 2 --skill 0.4 --shots shots          # a weaker player, with a screenshot at every death
npm run playtest -- --loop 2 --runs 20                            # the second loop, from stage 1 with full power
npm run playtest -- --players 2 --runs 20                         # a 2-player game, two bots flying one ship each
```
