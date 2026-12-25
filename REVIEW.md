# Review rules for 楚汉棋社

Read with AGENTS.md. Bugs that got past review are listed one per line in `docs/incidents.md`.

## What failure looks like here

- A rule ruling wrong: 长将/长捉/长杀, repetition, 60-move, no-attackers draw (`lib/xiangqi.ts` `outcome`).
- A friend room losing or doubling a move, a clock that runs while it should stand (before 准备, after the end), a seat taken by the wrong person, a take-back the other side did not agree to.
- A page that goes blank on an old phone browser (Chrome 80 / Safari 13.1 is the floor: `BROWSER_TARGETS`).
- The AI that never starts (`engine-timeout`), on a slow line too, or a search that hangs.
- An account seeing or changing another account's games or 残局 progress, on a shared computer too; a login that can be forced or redirected off-site.
- Anything logged beyond what `public/privacy.html` lists (no IP, no request headers besides the User-Agent in error reports).
- Offline: `/ai/` not loading cross-origin isolated, or an `/api/` answer served from a cache. A player still on the old site on the second load after a deploy, also when the new service worker cannot install (`web/sw.js` opens pages from its saved copy first).

## Always check

- **Old browsers, bundled packages included** (twice so far: the ES2020 build in #62, `WeakRef` from Base UI in #81). A browser API newer than Chrome 80 / Safari 13.1 in our code or in a package needs `web/polyfills.ts`; when a package is added or upgraded, `npm run test:compat` must pass, and a global it newly uses goes into that test's removal list.
- **Normalise first, then check; one cut for every path** (twice in #81: `returnPath` checked before resolving `/.//x`, and 残局 progress cut devices one way when read and another when merged). A value from outside is checked in the form it will be used in; a limit applied on read is applied the same way on merge and write, so a document read back is the one stored.
- **What the account keeps leaves the browser at sign-out** (#81: 残局 progress and 最近对局 both stayed and merged into the next account). A new piece of synced state is sent up before sign-out and cleared after it (`useAccount().signOut`, `forgetEndgameProgress`, `gameArchive().clear()`), also when the session has already ended and the upload is refused.
- **A saved page is judged by one build name everywhere** (twice in the review of the cache-first change: first the stale check compared only hashed file names and missed a text or `_headers` change, then the install still accepted a page by its files). The `chuhan-build` meta that `vite.config.ts` writes, also listed in `BUILD.pages`, decides whether a copy is current, at install and on each load; a new check on a saved page uses `buildOf` in `web/sw.js`.
- **Older tabs read new values.** A new value in a field the room sends (`offer.kind`, `note.key`, `Result.reason`) is shown by a tab still on the old page, sometimes for days (an installed app keeps its page): check what that tab draws for it, and what a page that sends no new field gets by default.
- **A page still waiting never draws a stand-in** (a friend room, the AI's setup and a shared game each showed the page as it looked long ago until their data came). Until it can be drawn as it will stay it is `components/waiting.tsx`, not the table with empty values: a layout only a missing room or an unstarted game reaches is one nobody redesigns. A new way into a table joins the frame-by-frame check in `tests/compat.test.mjs`.
- **The frames between two screens** (three times: the leisure exit backdrop in #103, the black reload on 返回 in #107, the white flash after the result in #109). When one screen closes onto another, the one leaving stays until the one arriving covers the table: step through the frames in between (`Page.startScreencast`), not only the two ends.
- **No `:has()` on the root or `main` with a universal subject** (#109: `:root:has(.result-screen…) main > :not(…)` restyled the whole page for every node inserted anywhere, all game long, about 5 ms a ripple or stamp before any slowdown). Mark the nodes themselves. An animation that starts on ✕ runs on a part that already has its own layer (`isolation: isolate`), or its start lays out the whole sheet.
- **Endless animations stay on the compositor** (twice: the gold light inside the pulsing avatar in #79, the lobby cards' SVG wings, sparks and lamps in #113, each restyling or laying out the page every frame while nothing happens). A loop moves only `transform`/`opacity` of an HTML box with no animated ancestor. Nothing inside an SVG, not even its root `<svg>`, is animated (`stroke-dashoffset`, path transforms, filters). Check an idle screen with `Performance.getMetrics`: `LayoutCount` should stay still over ten seconds.
- **The same board sent again is not a new move** (twice: a polled room cut a capture short on the standard board, and in #128 a friend's chat during a 揭棋 capture brought the old held-up piece back, because the board asked `flown === last` and every room update is a fresh copy). Chat, presence and acknowledgements re-send the whole room. Whether a snapshot brings a new move is `gameStep` in `lib/presentation.ts` (frames from `roomFrame`, `leisureFrame`), asked once by the room update and by each board; a new component that reacts to moves asks it too instead of comparing move counts, versions or objects of its own. State about a move or an animation is keyed by what the board holds (`boardSignature`, `leisureKey`), never by the identity of an object from the room; try the animation with a chat message arriving in the middle.
- Server re-validates every action (`applyAction`), keyed by the cookie's player id, never a body field.
- Every D1 query scoped by `user_id` from the session; parameters bound, never interpolated.
- Merges of synced progress stay commutative, idempotent and within `parseProgress`'s caps, and a cap is one ordinary use cannot reach (#85: every private window that signs in is a new device, so 64 devices a level stopped the pass count in two months).
- AGENTS.md rules: pure `lib/xiangqi.ts`/`game.ts`/`presentation.ts`; no CJK literals outside dictionaries; `zh.ts` wording is the owner's.
- `npx oxlint` stays at 0 errors (it found the `[object Object]` name in #81).

## Skip

- `package-lock.json`, `public/ai/engine/*` (vendored Fairy-Stockfish), `lib/endgames.json`, `public/sounds/`, `public/emotes/`, `dist/`, `work/`.

## Output rules

- Every finding cites file:line and a concrete failure (what the player sees, and the steps).
- At most 3 nits.
- Summary starts with a count; if nothing needs fixing, say so plainly.
- Tag each finding Important / Nit / Pre-existing; mark anything not reproduced "unverified".
