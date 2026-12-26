# Online: nicknames, best times, top ghosts, reports

The game can run as a static site. Start the optional service to enable player profiles, leaderboards, shared runs and reports.

## Rules
- The game must work without the server: every call has a short timeout, a failure shows one quiet line, and nothing waits for it.
- We store a nickname, times, ghosts and reports. No email, no real name, no IP address in the database. Limits per visitor use a salted hash that changes daily and stays in memory. For each player we also keep the day on which the key was last used.
- Players can delete themselves in the settings: nickname, times, recorded runs and the reports sent under the nickname. Daily copies keep them up to 7 days longer. Reports without a nickname belong to nobody and cannot be found; reports already fetched stay on our side under a pseudonym.
- A nickname without any result that was not used for 30 days is deleted.
- Everything a player types is untrusted: length and character limits on the server, shown only with `textContent`, never put into HTML, a shell command, SQL text or a prompt for an agent that can change anything.
- Times count only for the same driving: every result carries `rules`, a short name of the physics and limits (for example `real4`). A new driving model starts new lists; old rows stay in the database. Races and drift have rules of their own (`RULESET` and `DRIFT_RULES` in `src/arcade/ghost_pack.js`), so one can start new lists while the other keeps its own. The server takes a result only with the rules that `tracks.json` names for that circuit, else 409 `rules`.

## Service
- The service uses Node.js 24 and its built-in SQLite module. Set `UJ_DB` to a database file outside the public directory and run `node server/server.mjs`. Its parent directory must exist. The service listens on the loopback interface. The default port is 5290.
- The browser requests `./api/` on the same origin. Vite forwards these requests to the local service. Set `UJ_PORT` for both processes if you use a different port. For public hosting, forward the API path to the service and set the real client IP at a trusted proxy.

| Call | Meaning |
|---|---|
| `POST api/player` `{nick}` | creates a player, returns `{id, key}`; 409 when the nickname is taken. `key` stays in the browser |
| `PATCH api/player` `{nick}` | changes the nickname (header `Authorization: Bearer id.key`, as for every call below that writes) |
| `DELETE api/player` | deletes the player with everything above; a second call answers 401 `key`, which means: already gone |
| `POST api/result` `{track, rules, kind, value, splits, ghost, version}` | `kind` is `race` (milliseconds, less is better) or `drift` (points, more is better); returns the place in all three lists |
| `GET api/board?track=&rules=&win=day\|week\|all` | best ten, one row per player: place, nick, value, age, ghost id; plus, for a caller with a row in this list, `me` = the own row and `ahead` = the nearest better player whose recorded run is kept (same shape, or null) |
| `GET api/boards` | first place of every circuit in all three windows, by the rules of today for each circuit, one call for the menu. With `?rules=` as older pages send it: the lists of those rules |
| `GET api/ghost/<id>` | the recorded run, binary, cached for ever |
| `POST api/report` | see below; nickname not needed |
| `POST api/share` `{ghost}` | a link to one own run, by the number of its recording (`ghost` in the answer to a result and in the lists): `{code, replaced}`; the same run always gets the same code. 404 `gone`, 409 `rules`, 507 `full` |
| `GET api/share?c=CODE` | what a link leads to: `{track, rules, kind, value, nick, age, ghost, me}`; 404 `gone` for never there, over or deleted, all the same |
| `GET api/health` | `{ok, version, rules}` |

- `day` is the last 24 hours, `week` the last 7 days, both rolling.
- The server refuses impossible results: unknown circuit, faster than a floor per circuit (from Nevia's time), splits that do not add up, a ghost whose length, start, gates or speeds do not fit the time. It also refuses a run that follows another player's run for more than 95 % of the way, on the same line within 15 cm and at the same pace; it compares with the best 40 of the circuit and the 20 around the value. Nevia's runs are public files, so they are compared too: today's are in `tracks.json`, those of all earlier versions in `nevia_past.json` (`server/make_tracks.mjs` writes both; the service does not start without them). Ghosts are kept only for rows that can still be in a list.

- Refusals are `{ok: false, why}` with fixed words, listed at the top of `src/arcade/online.js`. Ghost format `UJG1` (`src/arcade/ghost_pack.js`), at most 32 kB; only runs without a put back or a penalty are sent.
- **Limit of the checks:** they stop invented numbers and simple copies of a ghost, also with another time, a delay or a steady change of pace. A run is compared with Nevia's of today and of earlier versions, the best 40 and the 20 around its value, and up to 100 of older rules (the best and the ones around its value; there the player's own count too). `node server/tests/copy_time.mjs` shows how long that holds up the service. They do not stop a careful forgery: a copy whose line is shifted by 15 cm, or changed on more than a twentieth of the way, passes. The limit is that high on purpose: good players drive nearly the same line, and an honest best time must never be refused. For a doubtful time there is `admin.mjs drop`. Ghosts hold ten poses a second and no inputs, so the server cannot drive a run again. Drift points are only capped.
- Notes in reports are deleted after 30 days. There is room for 50,000 reports; then the oldest makes way for the newest.
- Limits per address: 150 new nicknames an hour and 400 a day, 500 results and 40 reports in 10 minutes, 1000 calls a minute; so 100 players behind one address (school, event, mobile network) get through. Per player: 40 results and 20 reports in 10 minutes. The address is the one of the visitor, also behind Cloudflare: nginx takes it from `CF-Connecting-IP`, but only on connections from Cloudflare's published ranges. In IPv6 one home (/64) counts as one address, and the /48 around it may store four times as much. Too many calls: 429 `busy`, the game keeps the result and sends it later. A right key is never held up by wrong keys from the same address.
- Of weather, quality and version the server keeps only words the game knows, a place must lie in the city (x and z within 5,000 m, height -50 to 600 m). An unknown word is left out, a wrong place refuses the report.
- Browser storage is shared across an origin. Give the game its own origin when hosting it with online accounts.

## "Beat my time" links
`https://example.org/urban-jungle/#r04-ABCDEFGH`: circuit and a random code (`src/arcade/link.js`). The part after `#` never reaches a server, so the page stays one cached file. A link points to one stored run, not to the best of somebody.

- The run stays as long as its link, also when no list needs it: 90 days, 40 links per player (then the oldest ends), 20,000 altogether. New rules end the links of that kind: the car has changed.
- A run with a link is part of the copy check: the 40 nearest in value, and those by older rules. Otherwise a friend could send the run in as their own.
- 60 codes that lead nowhere in 10 minutes per address, then `busy`. New links: 20 an hour per player, 200 per address.
- The nickname is read when the link is opened, so `admin.mjs rename` changes it in every link. `admin.mjs unlink CODE` ends one. Deleting a player deletes the links and their runs.
- The table `share` has no version number of its own: the service from before the links still starts on this database.

## Playing against a ghost
On the circuit card the player picks the rival: Nevia, own best, or the top ghost of the last 24 hours, the last week, or all time. An empty list says so and offers Nevia. The ghost carries its nickname.

## Reports (key P)
- P opens "Prijavi" / "Report" and holds the game. Photo mode moves to another free key; the controls page and hints follow.
- Sent: position and heading of the car, direction of the camera, the point the car faces (first solid in that direction, at most 80 m), circuit and metres along it if any, time of day, weather, quality, game version, an optional kind (looks wrong, missing, wrong height, collision, driving, other) and an optional note of at most 400 characters. The panel says that the note should hold no personal data.
- The place counts, not the text: the world is split into sections of 50 m. The more different players report a section, the higher its priority. Reports from before the section's last rework count no more.

## Working with reports

Use `node server/reports_export.mjs --after 0` with the database environment configured. Keep the output in a private folder. Import this JSON with `node tools/reports.mjs import <file.json>`. The local tools write reports and review files under `.shots/`. Keep player submissions and backups out of version control.
