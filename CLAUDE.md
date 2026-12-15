# CLAUDE.md

Personal portfolio of **Dhairya Khetan**, live at **https://dhairyakhetan.vercel.app**.
Read this before changing anything. It records who the site is for, how every part
is meant to behave, and the decisions behind it — including the ones that look
odd until you know what broke last time.

---

## Who this is about

- **Dhairya Khetan** — Class 11 (PCM) student in India, preparing for **JEE Main &
  Advanced (2028)**. Class 10 boards done in 2026. GitHub: `dhairyakhetan`.
- Codes in his free time, self-taught. **Knows HTML and Python. Learning C++ and
  JavaScript.** Never describe him as "writing" C++/JS — he corrected this once.
- No degree, no job title, no stack of official projects — the site is honest
  about that rather than padding it.
- **Main project: TerraNotes** — the monthly online magazine of Aquaterra, a Kolkata
  NGO with 1,300+ members, run by its Digital Magazine department. He is **tech
  lead** and built the whole site (concept, design system, all code). Edition 01
  launched September 2026: 6 pieces, 18 team profiles. Live at
  `https://terranotes-aq.vercel.app` (no public repo — link the site only, and
  don't list its features on the card). The URL is one constant in `content.ts`.
- **Second featured: Archer MRSI** (solo, 2026, added 14 Nov 2026) — a three.js
  simulation of the Archer 155 mm howitzer firing MRSI, physics built from BAE's
  published figures. Lives on this site at `/archer-mrsi` (copied 2 Dec 2026 from the private repo `archer-mrsi-simulator`; the old `archer-mrsi.vercel.app` is no longer linked); no repo button. The
  card copy and the image's alt text are his, word for word.
- **Third featured: Luna Dine** (website, 2026, added 10 Dec 2026) — the site of a new
  multicuisine restaurant in Salkia, Howrah: home page and the QR menu. Repo
  `dhairyakhetan/lunadine`, live at `https://luna-dine.vercel.app`; the card links the site
  only. Its picture, `public/luna-dine.webp`, is the restaurant's own share image
  (`og-home.jpg`) recomposed square (logo and cuisines on top, the lit arch and moon below)
  from the same brand SVGs, fonts and photo, because the wide original lost either the logo
  or the arch in the card's frame.
- Older repos (secondary, pinned at the top of the full repo list; written out in
  `projects.older`, which is also the fallback list):
  - `shoppy` — storefront for his mother's Tanjore art
  - `omrakhi` — his father's business, Om Rakhi Udyog (WIP), `https://omrakhi.vercel.app`
  - `GOAT-GPT` — AI that answers Messi/Ronaldo questions from their stats
  - `mcu-watchlist` — every Marvel release from Phase 1, release vs chronological order
- Contacts: email `dhairyaplayz97@gmail.com` · GitHub `dhairyakhetan` ·
  LinkedIn `https://www.linkedin.com/in/dhairya-khetan-aa6392364/` ·
  LeetCode `https://leetcode.com/u/anWtedW7Hw/` (a beginner, and fine saying so) ·
  Instagram `dhairyakhetan`.

All of this lives in `src/lib/content.ts`. Components never hardcode personal
content — edit that file. Anything marked `// TODO` there is a known gap.

---

## How to work on this repo

- **Always push to `main`** — every change, as soon as it's tested, without asking
  first. He asked for that from the start and repeated it on 14 Nov 2026; Vercel
  deploys `main` to production. This holds even when a session is set up with its
  own `claude/...` branch: pushing that branch as well is fine, but the work isn't
  done until it's on `main`. Don't open PRs unless asked.
- **Vercel builds `main` only** (`vercel.json` `ignoreCommand`, 15 Dec 2026). The free plan
  runs one build at a time, so a preview of a `claude/...` branch pushed just before `main`
  used to hold production in the queue for a couple of minutes. A push to `main` that only
  touches `cloudflare/`, `CLAUDE.md` or `README.md` is skipped too (it diffs against the last
  deployed commit; if that commit can't be found it builds). Turbopack builds
  (`next build --turbopack`) were tried and rejected: ~5 s faster, but shared JS went from
  103 kB to 178 kB.
- **He checks on the Vercel domain, never localhost.** Test locally yourself before
  pushing (see *Testing*), then say what changed in plain words.
- **Keep the root clean.** He objected loudly to clutter. Root holds only config
  files (`vercel.json` included) plus `cloudflare/`, `public/`, `src/`. Static files go in `public/`. No
  wrangler config, no stray READMEs in subfolders.
- **Keep comments to the ones that explain a non-obvious decision.** No narration.
- Commit messages: imperative subject, a body explaining *why*.
- Stack: Next.js 15 (App Router), React 19, TypeScript, Tailwind v4,
  framer-motion. Deployed on Vercel. Node fetches the repo list server-side.

---

## Site structure

```
src/app/
  globals.css                 design tokens, both themes, all CSS animations
  global-not-found.tsx        the 404 for any URL, in the portfolio's chrome
  sitemap.ts, robots.ts       the six pages, Archer and the three games
  (site)/                     the portfolio — its own root layout
    layout.tsx                metadata, theme-color, pre-paint scripts, <Chrome>
    page.tsx                  "/" → redirect to /home
    [panel]/page.tsx          /home /about /qualification /projects /contact /play
    opengraph-image.tsx       link preview for every portfolio page
  api/repos/route.ts          same-origin JSON for the full repo list
  product-funny/              STRATA fridge concept: strata.html served as-is
src/lib/                      content, featured, repos, tech, og, theme, fonts, metadata,
                              prepaint, sound (Web Audio), ferro (the three.js drop)
src/components/               Chrome, panels/, FerroBlob, Roll, cursor, etc.
src/og-fonts/                 TTFs for the OG images
cloudflare/worker.js          committed copy of the deployed worker (+ tests)
public/                       me.webp, favicons, card images
next.config.ts                experimental.globalNotFound + file tracing for /poker's runtime reads
```

### Routing decisions

- Every panel is a real URL (`/home`, `/about`, …) but it reads as one page. The
  persistent chrome lives in the **root layout of the `(site)` group**, not in
  `[panel]/layout.tsx` — a layout under a dynamic segment remounts whenever the
  param changes, which rebuilt the cursor, dots and palette on every click.
- `[panel]` has `dynamicParams = false`; anything else 404s.
- `/blackjack` is his blackjack game, added 20 Nov 2026 (the earlier JS version,
  home terminal and flappy game were removed on 15 Nov). It began as his
  Python/tkinter program and was **ported to plain JavaScript** the same day
  (the Pyodide version was slow to load and heavy on phones). `src/app/blackjack/`
  is a static HTML shell (like `/product-funny`, outside the portfolio chrome,
  linked from the Play page and in the sitemap since 15 Dec 2026, and in the ⌘K menu as "Play
  blackjack"), and `public/blackjack/` holds the game: `js/` (ES modules),
  `assets/` (his pre-rendered artwork and sounds), `manifest.webmanifest` + icons.
  - **Engine** (`engine.js`, `strategy.js`) is a line-by-line port: a round is a
    generator that yields events and asks. The shoe shuffles with
    `crypto.getRandomValues` (Fisher-Yates, rejection sampling). With no hole
    card (European) a dealer blackjack takes only the original bet. Strategy EVs
    are computed, not tabled. Verified against his Python: all 1,750 chart cells
    across the five presets match exactly, and simulated edges are Classic −0.33%
    (theory ≈ −0.35%), Double Deck −0.46%, Single Deck 6:5 −1.8%, European −0.65%.
    Rerun a Node simulation (play N rounds with `Strategy.bestAction`) after any
    change to either file.
  - **Win rate setting** (Settings → Gameplay: Normal, 60, 80, 90, 100%), added at his
    request. Normal never touches the shoe. Otherwise `luck.js` stacks some rounds
    (the dealer picks his cards from the shoe: a stiff hand that then draws to a
    bust, and player hits that don't bust) at a rate set by the gap between the
    target and the share of rounds won since the setting last changed
    (`store.luck`). Measured over 100k rounds each: 60/80/90% land on the target for
    both a basic-strategy and a random player; 100% is perfect unless the player
    surrenders (counts as a loss). The table shows `WIN RATE n%` and Statistics says
    it, so it is never hidden. `Shoe.draw(inPlay, ctx)` is the only engine hook.
  - **Play online** (menu → "Play online", added 29 Nov 2026): two people, no bots. One
    picks **Dealer**, the other **Player**; each screen is drawn for that role (the dealer's
    felt is rotated 180°, with the player's hole-card view hidden and a HOUSE readout; the
    player sees their own balance and the action buttons). Client: `public/blackjack/js/online.js`
    (`OnlineScene extends TableScene`, geometry via `this.geo`) and `net.js`. Server:
    `cloudflare/blackjack/` (Durable Object `Game`, one per 4-letter code, replays the engine
    from a shoe snapshot; pure logic in `online.js`). **Deploy by hand**: in
    `cloudflare/blackjack/` run `npx wrangler deploy`. `npm run test:blackjack-online` after any
    server edit. Online is always fair: `luck.js` is never applied, and online chips are
    separate from the local balance. Invite link: `/blackjack?table=ABCD`.
  - **Online, upright on a phone** (29 Nov 2026, he asked for a vertical layout): when the
    window is portrait and under 700 px wide, `OnlineScene.fit()` reframes the canvas — a
    scene can return its own `{S, ox, oy}` from `fit()` and `core.js` uses it (the only core
    change; nothing else defines `fit`). The middle of the table is zoomed in (≤700 design
    units across, at least `P_TABLE` tall) between a real-pixel band on top (leave / invite /
    sound, the matchup plates, balance · bet · house) and one below (status, timer, then the
    controls: six chips in a row, HALF/MAX · ALL IN · undo · clear · ×2 · Rebet, a full-width
    PLACE BET; or Hit/Stand/Hint over Double/Split/Surrender; or the dealer's one big
    button). Geometry (`this.geo`, `P_HANDS`) is set in `fit()`; the "turn your phone
    sideways" bar hides via `body.bj-portrait`. Landscape is unchanged. Checked at 390×780
    and 375×667, dealer and player.
  - **Upright phones everywhere** (29 Nov 2026; he asked for portrait on every page). There is no
    "turn your phone" prompt or bar any more (`landscape.js`, `#turn` and `#rotate` are gone; the
    manifest says `"orientation": "any"`). The **menu** has `MenuScene.drawUpright`. The **offline
    table** frames itself like online play (`TableScene.fit`, `U_TOP`/`U_HUD`): a top band with
    menu / statistics / settings / sound and BALANCE · BET, the zoomed middle of the table (the felt
    slides so its painted bet circle sits at `geo.betY`), and a bottom band with the status, the
    chip row, HALF/MAX · ALL IN · undo · clear · ×2 · Rebet and DEAL, or Hit / Stand / Hint over
    Double / Split / Surrender. Those pieces (`px`, `pbtn`, `drawBetPortrait`,
    `drawActionsPortrait`) live in `table.js` and online play reuses them (`actionStatusNow()` is
    the only difference). The walk-in intro is skipped when upright. **Settings and Statistics**
    return `{S: W/cssW}` from `fit()` when upright, so one design unit is one CSS px, and draw a
    stacked layout (tabs across the top; `content()` is shared with landscape). Controls scrolled
    past the panel's edge aren't drawn, so they can't catch taps meant for the tabs. Popups in
    `core.js` never exceed the window and stack their buttons when they don't fit side by side.
    Check at 390×664 and 360×600.
  - **Amounts are typed** (`money.js`, both games; he asked for numbers instead of rows of amount
    buttons). **$10,000,000 is the most of anything** (`MOST` in `money.js`, `MAX_AMOUNT` in
    `engine.js`): typing past it stops there and says "$10,000,000 is the max amount", the largest
    chip is $10M (the rack stays topped by it past that), a single bet can't exceed it, and both
    servers refuse more. Poker draws chips up to $10M too (`DENOMS`). `askMoney(app, {label, value, min, max, extra})` opens a box where the number gets its
    commas as you type (10000000 → 10,000,000), with a log-scale slider underneath up to the max
    ("No limit" is an extra button for the max bet). Used for blackjack's minimum/maximum bet and
    fresh bankroll, online starting chips, and poker's starting cash on Create, the join request,
    Players → cash, and Settings → minimum bet / starting cash. Both servers take typed amounts:
    blackjack `startChips()` ($100–$10M), poker `stakeCfg()` (min bet = 1% of the starting cash)
    and `setCfg({bb, stack})`. Gotcha: the tap that opens the box ends with a click landing on it,
    so the backdrop only closes it when the press also started on the backdrop.
  - **No needless questions**: joining an online blackjack table never asks Dealer or Player (the
    server seats `role: "any"` in the free seat and the toast says which); poker's Practice vs bots
    reuses the last starting cash (`localStorage["poker-stack"]`) instead of asking.
  - **Popups animate** (`core.js`, both games): a popup eases in (fade, slight grow), a closed
    one keeps drawing for ~170 ms as it fades and sinks (`app.leaving`, no clicks), and the
    dimmed backdrop (`app.dim`) eases instead of blinking — so one popup hands over to the next
    without a flash. The DOM text box (`#ask`) pops in the same way. Button shine is clipped to
    the pill (unclipped, its corners stuck out as little "ears"). **Play online asks Create /
    Join first; only a new table asks Dealer / Player**, then its starting chips.
  - **Screens cross-fade** (`core.js setScene`): the old screen is kept as a picture and fades
    (and grows slightly) over the new one for 280 ms, in both games. Settings tabs slide in;
    poker's settings panel grows in and sinks out (`drawPanels` in poker `table.js`, `_ghost` so
    a closing panel takes no taps).
  - **Phones held sideways scale as one piece** (29 Nov 2026; he said "don't just increase the
    size of buttons, the cards and other stuff should match"). `app.touchK` is how much to grow
    touch controls (~2.3 on a phone, where a design unit is ~0.4 CSS px). Settings and Statistics
    grow their text with their controls (rows stack the control under the label when it won't fit
    beside it; both pages scroll with a finger), the menu grows the logo and the cards/chips group
    with its buttons, and the offline **table zooms** (`TableScene.fit`: design y 118–890, so the
    felt picture, cards and chips all grow ~20%) while its bar keeps the laptop's button-to-card
    proportion (`k()` 1.35) and still clears the painted bet circle. The felt has the shoe,
    discard tray and bet circle painted in, so on the table nothing is moved, only zoomed. Online
    landscape is unchanged. Check at 844×390 and 667×375.
  - **Unlimited bet**: max bet can be "No limit" (up to the whole balance, HALF button).
    The chip rack is dynamic (`rackWindow` in `engine.js`): above $100k the $5 and $25 chips
    drop off and $10K / $50K appear on the right, and so on up; big chips are drawn
    procedurally (`drawChip` in `assets.js`).
  - A faded loading overlay must never catch clicks (an invisible "Skip loading?" button once
    swallowed them): `#loading.done` and everything in it take no pointer events.
  - **The "freeze after creating a table" bug (fixed 29 Nov 2026)**: an edit duplicated a block
    of `core.js`, and the later copy held the *old* `_drawModal()`, which assumed a popup was
    open. Closing the last popup (Create → chips → table) made it throw while drawing the
    fading popup, leaving `_ghost` on, so no button ever registered again. Every `App` method
    now exists once (check with `grep -oE "^  [a-zA-Z_]+\(" core.js | sort | uniq -d`), the fade
    resets `_ghost` in a `finally`, and popup/toast drawing can't stop a frame publishing its
    buttons. Test flows with **real clicks/taps** (`page.mouse.click` / `touchscreen.tap` at
    the button's screen position), not by calling `hits[].fn()` — that skipped this bug.
  - **Updates reach phones at once** (`blackjack-sw.js`): the page, `/blackjack/js/` and the
    manifest are network-first (cache only when offline); only artwork and sounds are served
    from the cache. Stale-while-revalidate on the code once kept phones on the frozen build for
    a reload or two. `main.js` reloads once when a newer worker takes over an open page (never
    mid-hand). **Invites** go through `share.js` (both games): the phone's share sheet, else the
    clipboard, else the link in the `#ask` box, selected, to copy by hand.
  - **Drawing** is one `<canvas>` in a 1600×900 design space (`core.js`: letterboxed
    with the felt filling the rest, one transform, so resize/rotate just work).
    Input is immediate-mode: every frame, buttons call `button()`/`app.hit()`, and
    pointer events use the last frame's hit list (touch gets 9 design px of extra
    reach). Tweens are awaitable (`await app.tween(...)`); the "game" clock follows
    the animation-speed setting. Scenes: `menu`, `intro` (walk-in), `table`,
    `stats`, `settings`. The table's HUD is laid out from the visible window
    (`TableScene.hud()`), so phones get ×1.5 buttons and the layout stays centred.
  - **Saves** use `localStorage["bj-save"]` in the same JSON shape as the old Python
    game, so old saves load. Defaults are a **$100,000 start with a $10,000 max bet**; saves still on an old default ($1,000 or $10,000 start, $1,000 max) are moved to it (balances are never touched). The tab
    closing mid-hand finishes it with basic strategy (`emergencyFinish`).
  - **Sound** is Web Audio on his wav files (`sound.js`); the context is created on
    the first gesture.
  - **Loading** (10 Dec 2026, one design on all three games — blackjack, poker, blocks): the
    game's name, a 1 px bar (`transform: scaleX`, never `width`) and a percentage, then the
    overlay fades up and away into the game. No minimum time and no skip button — he wanted
    it clean with no lag. Blackjack opens as soon as the menu's artwork (`essential` in
    `assets.js`) is in, the bar measuring just that share; felts and the walk-in stream in
    behind (scenes draw nothing for an image that hasn't arrived, and Play waits for what it
    needs). Poker waits for its whole, smaller list, since an invite link goes straight to a
    table. The block game has nothing to download, so its overlay fills and fades on the
    first frame.
  - **Top bar** (in `page.html`): `dk_` tile, bordered "back to the site", an
    active-tab chip (`06 Blackjack.js`, the portfolio header's look), a dim second tab
    `07 Poker.js` that switches games (`.swap`; poker's bar has the mirror one, and its lobby a
    "Play blackjack instead" button because poker hides the bar on phones), and working
    sound and fullscreen buttons. He asked for it to be improved twice, so it is
    **never hidden** (only in real fullscreen): on a short landscape screen it
    shrinks to 36 px and drops the labels.
  - **Phone / app**: `manifest.webmanifest` makes it installable (fullscreen,
    landscape); `public/blackjack-sw.js` (scope `/blackjack`) caches the page, code and
    art for repeat visits and offline — bump `CACHE` there if an asset changes
    without its filename changing. Link preview: `src/app/blackjack/og.png/route.tsx`
    using `table.jpg` (retake it if the game's look changes).
  - The menu shows no keyboard-shortcut letters (they still work: P, S, E, Q); the
    table shows key hints under its buttons on devices with a keyboard.
  - Test by driving `/blackjack` with Playwright; `window.BJ` is the app (`BJ.scene`,
    `BJ.store`, `BJ.hits`) and a scripted shoe is `BJ.scene.shoe.stack.push(Card.parse("10S"), ...)`
    (player, dealer up, player, dealer hole, then draws).
- `/poker` is multiplayer Texas Hold'em (added 28 Nov 2026), built the same way as
  blackjack: a static HTML shell (`src/app/poker/`, linked from the Play page, and in ⌘K as
  "Play poker with friends") around `public/poker/`, drawn on one canvas. It
  **imports blackjack's `core.js`, `assets.js` and `sound.js` straight from
  `/blackjack/js/`** (so the card art, chips, sounds, buttons and modals are the same
  files — change them carefully) and has its own `store.js`, `net.js`, `lobby.js`,
  `table.js`. It reads blackjack's saved sound/felt/card-back choices as defaults.
  Felts are `public/poker/img/felt_*.jpg`: blackjack's with the chip tray, shoe, bet
  circle and arcs painted out. Play money only, up to 6 seats, no accounts.
  - **The server is `cloudflare/poker/`** (separate worker `poker`, URL
    `wss://poker.dhairyaplayz97.workers.dev/ws?room=ABCD`, constant in `net.js`).
    One **Durable Object per table code** holds the game and the sockets; the free
    plan allows it because the class is SQLite-backed (`wrangler.toml`,
    `new_sqlite_classes`). It is the only authority: it shuffles
    (`crypto.getRandomValues`), validates every action, and sends each player only
    their own hole cards (`view()` in `engine.js`; the deck never leaves). Clients
    only send `{t:"act", a, amt}` etc.
  - **Deploy by hand** (nothing is deployed by pushing): in `cloudflare/poker/`, run
    `npx wrangler login` then `npx wrangler deploy`. This is the one place a wrangler
    config exists, because Durable Objects can't be declared from the dashboard editor.
    Only `https://dhairyakhetan.vercel.app` and `http://localhost` may open a socket.
  - `engine.js` is plain functions over a JSON table (blinds incl. heads-up, min-raise,
    short all-ins that don't re-open betting, side pots, odd chips, bots).
  - **Bots** (`botDecide`, `equity`, `readOn` in `engine.js`, rewritten 29 Nov 2026 because he
    wanted them to catch bluffs and be much harder). Each decision plays the hand out
    ~260 times (160 preflop) with a fast integer evaluator (`scoreInts`, checked against a
    brute-force one on 30,000 hands in the tests) to get a real chance of winning. Opponents'
    cards in those run-outs are drawn from the hands they'd plausibly play the way they
    have: a raiser is mostly strong, *unless* the table's record on them (`t.stats`: how
    often they bet, fold to bets, and were shown bluffing after a late big bet) says they
    bluff — then their range stays wide and the bot calls them down. Bots value-bet when
    ahead, bluff players who fold too often, semi-bluff draws, and weigh the call against
    pot odds. Measured in `npm run test:poker`: +0.5 big blinds/hand over the old bot, +14
    against a pot-betting maniac; ~0.5 ms a decision. Bots never see anyone's cards. `worker.js`
    is the DO: the alarm drives bot moves, the 30 s turn timer (8 s if the player is
    offline; two missed turns sit them out) and the next deal. It never deals to an
    empty room, and deletes a table 30 min after the last person leaves.
    `npm run test:poker` (evaluator, scripted side pots, and 6,000 bot hands checking
    chips are conserved) — run it after any engine edit.
  - **"+ Bot" on an empty seat puts the bot in that seat** (`{t:"bot", seat}` → `addPlayer`'s
    `p.seat`); "Add a bot" elsewhere takes the next free one.
  - **Bots never play on alone.** A new hand is only dealt while a human is seated,
    connected, not sitting out and has chips (`hasActiveHuman`); otherwise the table
    sits paused (`view.paused`) and the bar says so. A player who leaves mid-hand is
    folded and their seat is free again at once (it used to read "table is full").
  - **Settings panel** (`panel.js`, the ⚙ Settings button; tabs Table / Players /
    Avatar / Display). The Table tab is the owner's page: who started the table (the
    owner, with a crown on their plate) and the rules — blinds, starting chips, turn
    timer, bot speed, bot style, rebuys — which only the owner can change
    (`setCfg` checks every value against `SETTING_CHOICES`; applies next hand). The
    owner can hand the table over, remove players, or close it. Display (felt, card
    back, four-colour deck, sound, volume, animation speed) is per person; the lobby's
    "Playing as …" button opens the same Avatar/Display pages (`ProfileScene`).
  - **Cheats, on the owner's own Settings page** (29 Nov 2026: he first wanted them hidden behind
    five taps on the owner's picture, then asked for them to be "normally visible in table owner's
    settings"). They sit under "CHEATS · ONLY YOU SEE THESE" in Settings → Table for the owner, and
    nowhere for anyone else: `view()` strips `ownerEdge`, `ownerPeek` and `force` from every
    screen but the owner's, and none of them is ever logged.
    - **House edge** (`ownerEdge` 0 / 0.6 / 0.8 / 0.9 / 1, `rigForOwner`): the deck is shuffled
      first so the board is known; if the owner would lose, they swap hole cards with whoever would
      win, on a running tally since it was set. `npm run test:poker` measures 80.0% over 3,000 hands.
    - **See their cards** (`ownerPeek`): the owner's view gets everyone's hole cards as `seat.peek`
      (apart from `seat.cards`), drawn face up and slightly see-through on their screen only.
    - **Win this round / Lose this round** (`setForce`, `applyForce`; `{t:"force", want}`). Works
      before or during a hand: it re-picks the community cards still to come (and, if that isn't
      enough, the face-down cards of bots, which no person sees) so the owner ends best or beaten
      at showdown. People's own cards are never touched mid-hand. The same button again turns it
      off; pressing the other one cancels both, and a cancelled hand's remaining deck is reshuffled
      so it plays out fairly. It lasts one round; if it's too late (the river is out, or the owner
      isn't in the hand) it waits for the next. Folds still decide a hand first. Tested on 1,500
      hands at 2/4/6 players, set before the deal, on the flop and on the turn: every one lands.
  - **Joining asks the owner.** Only whoever creates a table sits straight down. Anyone else
    (by link, code or "Sit here") becomes a request (`t.requests`, `worker.js request()`):
    they see "Asking <owner> to let you in…" with the owner's face, and the owner gets a
    card with their name, face and a **starting cash** stepper (or type any amount), then
    "Let in" / "Not now". A request disappears if its tab closes; with no owner left,
    waiting players are let in. The owner can also **set anyone's cash** from Settings →
    Players (`{t:"chips"}`, `setChips`; someone mid-hand gets it when the hand ends).
  - **Plain words**: nobody understood "50/100", so the UI says **min bet $100** (the big
    blind; the server still stores `sb`), "Starting cash", "Time to decide", "Buy back in",
    and the blind tags read "PAID $10". **How to play** (`rules.js`) — the basics in six
    lines and the ten hands drawn as real cards — is in the lobby, the ⓘ button and a
    Settings tab.
  - **Avatars** (`avatar.js`, picker in `picker.js`): pick a part (Hair, Skin, Eyes…) and
    every option for it is drawn as a little face to tap; big preview, "Surprise me", and
    "Use a face ID". A face is one **ID number**, an index into every
    combination of nine parts (head, skin, hair, hair colour, eyes, mouth, body, shirt,
    background) — 13,271,040 faces, drawn on the canvas, nothing stored as an image.
    The Avatar tab shows "Face #…" and lets you type an ID in (friends can share
    theirs). `LIMITS` there must match `AVATAR_LIMITS` in `engine.js`. **Bots wear the
    robot** (`"bot"`), which no ID can produce and the server refuses from players.
    Older saves holding the `1-3-2-…` string are converted on load.
  - **Phones (landscape, full screen)**: a window under 520 px tall or 720 px wide
    (`isPhone`, `ui.js`) gets its own layout, laid out in real CSS pixels so a 44 px
    button is 44 px (the desktop table is 1600×900 design units and just scales down,
    which made everything tiny). `TableScene.layout()` returns the geometry for both: on
    a phone the seats are drawn through a scale transform (plate ≈150 px wide, text never
    under 11 px), the bottom bar is Fold / Check-Call / Raise at 46 px, and **Raise opens a
    sizing sheet** (presets, −/+, slider, confirm) instead of squeezing a slider into the
    bar. The settings panel, profile page and lobby have phone versions in `compact.js`
    (steppers instead of rows of pills). On touch phones the page header is hidden and
    the canvas has its own leave / fullscreen / sound / settings / invite buttons; the first
    Create/Join tap requests fullscreen where the browser allows it (`app.goFull`, no orientation
    lock); `manifest.webmanifest` makes it installable fullscreen. `core.js` has one addition for this: `app.uiScale` overrides the modal and
    toast size (blackjack never sets it). Test with Playwright `isMobile + hasTouch` at
    844×390, 667×375, 740×360 and 932×430, and check desktop still looks the same.
    **Short windows** (29 Nov 2026, from a friend's screenshot): iPhone Safari held sideways
    can't go fullscreen, and with its address and tab bars showing it leaves the game ~728×262;
    seats, board and cards piled up. `phoneBox()` in `ui.js` lays phones out for a window at
    least 340 px tall and shrinks everything evenly below that (`ui()`, `layout()` and the
    modal scale all use it), and under 380 px your own cards sit beside your plate
    (`me.cx`) instead of rising into the board. Also check 728×262 and 667×250.
  - **Upright phones play upright** (29 Nov 2026; he sent a PokerNow screenshot and asked to
    "turn away from landscape mode" with portrait for every page). There is no "turn your phone"
    screen any more: `landscapeFirst()`, the `#turn` cover and the landscape lock are gone from
    poker, and the manifest says `"orientation": "any"`. On a phone held upright (`isUpright` in
    `ui.js`), `TableScene.layoutUpright()` draws a **tall table** (`drawFeltUpright`: a padded
    rail round a felt in the Display colour): one seat at the top, two down each side, the board
    and pot in the middle, you at the bottom with your cards above your plate, and
    Fold / Call / Raise… at 52 px under your thumb. Rows are stacked top to bottom from the real
    height, and on a short screen everything shrinks together (to 72% at most) instead of
    overlapping. Side seats put their action tag under the outer half of the plate and the bet
    under the inner half; at the end of a hand each seat's tag shows its hand. Raise opens a tall
    sheet (presets, a full-width slider with −/+, then Cancel and the confirm). Upright versions
    also exist for the top bar (`drawTopUpright`), the join-request card, and Settings
    (`compact.js`: Close is an ×, the owner's buttons sit under their name, Players is one row per
    player). The lobby, profile and How to play already had upright layouts. Sideways phones and
    laptops are unchanged. Check at 390×664, 360×600 and 430×860, plus 844×390 and the desktop.
  - **Names are unique per table** (case and spacing ignored; bots' names are taken too).
    Joining, sitting or renaming with a taken name gets `{t:"nametaken"}`; the table scene
    asks for another name and retries, and cancelling leaves the table. The new name is
    only saved on the device once the table has accepted it.
  - Identity is a random token in `localStorage["poker-id"]` (with the name); reloading
    or reconnecting gives the same seat back. The URL `/poker?table=ABCD` is the invite
    link. Test locally: `npx wrangler dev` (port 8787) in `cloudflare/poker/` and open
    `http://localhost:3000/poker` (add `?ws=ws://localhost:PORT` for another port);
    drive two Playwright pages and call `PK.hits.find(h => h.id === "call").fn()`.
    `window.PK` is the app, `PK.scene.s` the latest server state.
  - **Link previews**: `/poker` runs per request (not static) so an invite link
    `/poker?table=MOKA` gets its own title and image — `/poker/invite.png?table=MOKA`, the
    code big beside `table.jpg`. `next.config.ts` traces `page.html`, `table.jpg` and the OG
    fonts into those functions (`outputFileTracingIncludes`). Plain `/poker` keeps
    `og.png`. Table codes skip a blocklist of rude words (`BAD` in `net.js`; "NAZI" came up
    in testing).
- `/archer-mrsi` is his standalone Archer simulator, added 2 Dec 2026 and linked from the featured card. Like
  `/blockgame` it sits outside the portfolio chrome: `src/app/archer-mrsi/page.html` (served by `route.ts`;
  canonical, og:url and og:image point at this domain) plus `public/archer-mrsi/` (`style.css`, `js/`, icons,
  `og.jpg`). It is heavy, so three.js r128 is **self-hosted** (`js/three.min.js`, cached immutable via
  `next.config.ts`, preloaded) instead of cdnjs, and every script is `defer`red. Paths in the page are absolute
  (`/archer-mrsi/...`) because the URL has no trailing slash. To update it, copy the new files over; keep those edits.
- `/blockgame` is a block puzzle (added 2 Dec 2026, from a screenshot he sent): an 8×8 board,
  three pieces to drag on, full rows and columns clear, combos and a best score. One self-contained
  file, `src/app/blockgame/page.html` (served by `route.ts`, outside the portfolio chrome, linked from the Play page;
  ⌘K → "Play blocks"). The menu is just Play / New game / Options / back to the site.
  - **Modes** (Options, he asked for exactly these three): **Normal** deals random sets, steered
    toward ones that can all be placed. **Rigged** plays normally, then from a random set between
    the 5th and 8th (counted from when it was picked) deals only the big awkward pieces, choosing the
    set that fits worst — a greedy bot loses within 1–3 sets of the turn. **Satisfying** deals the
    pieces that finish the most lines, but only a set that *can't strand you*: `cantStrand` tries
    every order and every spot you could put them and checks the rest still fit (falls back to
    smaller pieces, then three singles, which can never strand). **Pieces never change once dealt**
    — he asked for that on 2 Dec 2026; the old version swapped stuck pieces. A random-move player
    went 3,750 moves without getting stuck; a deal takes ~4 ms. Mode changes apply from the next
    set. The table shows the mode under the combo when it isn't Normal.
  - **Pause** (the ‖ button or Escape): Resume, Restart, Options, Quit. Options: mode, music, sounds,
    background (Night/Plum/Forest/Dark) and block colours (Bright/Pastel/Neon/Ocean); **Dark + Neon is
    the default** (his call), also in the CSS tokens, manifest, icons and preview. Grid cells hold
    a colour *number*, so changing the palette recolours a game in progress. Music and sounds are
    synthesised (Web Audio, created on the first tap); music only plays on the game screen.
  - **Laptop and phone**: upright screens stack board over pieces; anything wider than 5:4 puts the
    pieces in a column beside the board (bigger board on laptops). Checked at 1440×900, 1366×768,
    390×664, 844×390 and 360×600. On touch the dragged piece rides above the finger.
  - **Offline**: `public/blockgame-sw.js` (scope `/blockgame`) caches the page and icons,
    network-first, so updates land at once and it still opens with no connection; bump `CACHE` if an
    icon changes. `public/blockgame/` holds the manifest and icons (installable).
  - **Saved on the device** (`localStorage`): `blocks-best`, `blocks-settings` (`v: 2` — older saves
    held the first version's defaults and are ignored) and `blocks-game` (board, pieces, score,
    combo, rigged counters; written after every move, deleted at game over). **Reopening the page
    with a game in progress lands on that board, paused**; leaving the tab or app pauses it too.
    (On 2 Dec he briefly asked for only the best score to be stored, then asked for all three.)
  - **Pieces are picked up by their whole slot** (a third of the tray), not just the drawn blocks, so small ones are easy to grab on a phone (`pointerdown` is on each `.slot`).
  - **iPhone press-and-hold** does nothing on the page: everything is `user-select: none` with no
    touch callout, and `touchstart` is default-prevented except on buttons, links and the options
    card (so taps and its scroll still work); `contextmenu` and `selectstart` are blocked too.
  - **Look** (2 Dec 2026, unslopped; game logic untouched): graphite surfaces with hairline borders, weights 400–500, no text shadows or gradients, an off-white Play button, the site's acid `#c8f55a` as the one accent (selected option, combo, new best), "Best 0" in mono instead of a crown, one ease-out curve with no bounce or hover scale. The blocks keep their bevel and the neon palette.
  - **Motion and themes** (2 Dec 2026): cleared lines ripple out from the blocks just placed (`popCell` delay = distance to the nearest placed cell; `drawBoard` leaves popping cells alone until `clearPops`). The options panel fades and sinks in and out (`#panel` is always rendered, shown by `.on`), and its card animates its height when switching Pause ↔ Options. Selections slide: `.seg` and `.swatches` take `--i` (and `--n`) from `applySettings` and a `::before` thumb/ring follows. Each theme in `THEMES` carries its own accent and surface ramp; swatches show no names (the row title does). Best score uses a lucide-style trophy.
  - Link preview: `src/app/blockgame/og.png/route.tsx`, a board drawn in the game's colours.
  - Test with Playwright: `window.BLOCKS` exposes `grid`, `pieces`, `place(i, [r, c])` and
    `setSetting(key, value)`.
- `/Japan2026` (a trip planner) was taken down on 22 Oct 2026 at his request; it
  now 404s. `public/japan-sw.js` is a kill switch for its old offline worker:
  it deletes the saved copy on devices and unregisters. Delete it after a few
  weeks.
- `/product-funny` is the STRATA drink-fridge concept site (his side project), added
  1 Nov 2026. It's his single self-contained HTML file, served byte-for-byte by a
  static route handler, outside the portfolio's chrome. **Deliberately unlisted**:
  nothing on the portfolio links to it, it's not in the sitemap, and it sends
  `X-Robots-Tag: noindex`. To update it, replace `strata.html` with his new copy.
- The only root layout is in the `(site)` group, so a wrong URL matches no layout
  and Next served its bare white 404. `global-not-found.tsx` (needs `experimental.globalNotFound`) repeats the
  portfolio's `<html>` — fonts, pre-paint scripts, `<Chrome>` — around a 404 panel.
  Chrome shows `404` in the status bar when the path isn't a panel.

---

## Design

An editor, not a brochure. Based on a Claude Design canvas he provided.

- Fonts: **Instrument Serif** (big statements, italic accents) + **Martian Mono**
  (everything else). Font variable classes go on `<html>`, not `<body>` — the
  `--font-mono` token is declared on `:root` and must resolve there (it once
  silently fell back to a system font because of this).
- **Dark is the default.** Warm near-black `#0b0c0a`, one acid accent `#c8f55a`,
  sharp corners everywhere (radius 0). Light theme is the same system on paper
  (`#f3f1e9`, amber accent `#b35900`). Theme lives on `<html data-theme>`, applied
  by a blocking script before paint; toggle in the header or ⌘K. The `theme-color` meta (the phone's browser bar) follows the site's
  theme, not the OS — `src/lib/theme.ts`.
- The palette shortcut reads ⌘K on Apple devices and Ctrl K elsewhere:
  `<ShortcutKey>` renders both and CSS shows one off `<html data-mod>`, set before
  paint.
- Header: `dk_` logo, numbered tabs with a plain name and a faint file tag
  (`01 Home.js`, `02 About.md`, `03 Qualification.json`, `04 Projects/`,
  `05 Contact.sh`, `06 Play/` — `fileTag()` in `Eyebrow.tsx`; at `lg` the tabs pad
  tighter so all six fit beside the theme toggle at 1024px), a rolling IST clock, theme
  toggle. Below `lg` the tabs get their own scrollable row. Each page opens with
  the same `0N / Name.ext` eyebrow.
- Footer looks like an IDE status bar, and **every item in it works** (he called
  out "shell buttons" that did nothing): open to collabs → /contact, ⎇ view source
  → this repo (`SITE_SOURCE`), class 11 · jee prep → /qualification, the page name
  → copies a link to the page, ♪ sound on/off, ⌘K menu, © → /about. Never add an
  inert item there. On phones `menu` is the only way into ⌘K (sound lives there too).
- **Background dots** (`ShaderField`) sit behind every page: square dots that part
  around the pointer and turn accent-coloured. He explicitly wanted the dots kept
  when the design changed. The loop stops once nothing moves — an idle page costs
  zero frames. Off for touch; static under reduced motion.
- Images are greyscale at rest and colour on hover (hover devices only — on phones
  they stay in colour). A featured card's own image (`image` + `imageAlt` set) is
  always in full colour: a mockup with `imageBackground` is shown whole on that
  colour (TerraNotes); a scene fills the frame, cropped around `imagePosition`
  (Archer: `23% 0%` — the howitzer and impact stay in a tall frame, and only the
  bottom is ever cropped, never the top; he asked for that. Its phone frame is
  7:6 so that bottom crop takes empty ground, not the truck). Hover zoom grows
  from the same point.
- **Image loading** (`lib/image.ts`). He reported the photo and both project
  images not showing after clicking into About/Projects. The components used to
  decide an image had failed if it was "complete with no width" on mount — but a
  freshly inserted image can read that way for a moment before its request
  starts (and some browsers report lazy ones like that), so real pictures got
  swapped for initials/title covers. `confirmFailure()` now waits on `decode()`
  before giving up. All three are eager (`fetchPriority` high where above the
  fold), `prefetchImages()` warms them on idle from Chrome, and their frames
  (`.img-frame`) show a soft sheen until the picture paints.

### Sizes and the unslop pass (15 Dec 2026)

He asked for an unslop pass on everything and said some things were too big. What it settled:
every page but Home uses `.page-title` (clamp up to 4rem), running text uses `.body-copy`
(13–14px, 1.75), buttons are 44px (`.btn-sm` 36px), weights stop at 500, three text roles
(`ink`, `ink-soft`, `dim`; `ink-mute` is now an alias, `faint` is for file tags and hints).
One easing curve, `--ease`. No pulsing dots, no coloured hover glow or pointer wash on cards,
no padding animations; hovers move 1–4px at most. The cursor label is lowercase, weight 500.
The status bar's icons are small line SVGs, not ⎇ / ♪ glyphs.

### Motion and feedback

- Entrance animations are **CSS, visible by default**. Never start content at
  `opacity: 0` with JS — that once left pages blank when an animation didn't run.
- Page swaps fade/rise in (`.panel-enter`).
- Objects respond, not just the cursor: buttons and chips rise onto a hard shadow
  and press in; cards lift; arrows nudge. Hover movement only where hover exists
  and reduced motion isn't requested.
- **Cursor**: small 28px ring + dot. Over links the ring widens to 40px with a
  translucent tint; labels (`data-cursor-label`) sit in a tag **beside** the
  pointer — he complained the old 78px disc covered what it pointed at. I-beam on
  text fields. Off on touch and under reduced motion.
- Kinetic name letters react to the pointer (idle-stops); "say hi" is magnetic.
- **Rolling text** (`Roll.tsx`): text that changes rolls each changed character
  up and out while the new one rolls in from below — the clock, the "I build …"
  words, copy-link and sound labels. `<HoverRoll>` flips a
  label over itself on hover (tabs, CTAs). Plain text between rolls.
- **Ferrofluid drop** (`FerroBlob.tsx` + `lib/ferro.ts`, rebuilt in three.js on 10 Dec
  2026) — the home page's right column: a glossy black mesh (welded icosphere,
  `MeshPhysicalMaterial` with clearcoat, lit by `RoomEnvironment`, a thin accent rim
  light) whose spikes rise toward the pointer and sink back when it leaves; click to
  kick it (with a sound). Spikes are a Fibonacci lattice; each vertex is tied to its
  nearest spike once at start, so a frame sets ~160 heights and one multiply per
  vertex. Idle-stops; static under reduced motion; CSS sphere if WebGL is missing.
  **Built once per visit, after the page** (15 Dec 2026; he found switching to Home "hella
  laggy"): `FerroBlob` waits for Home's entrance and an idle moment, then `getDrop()` builds
  the drop in idle-time steps (renderer, lighting, mesh, spike ties in slices,
  `compileAsync`) and keeps it. Its canvas is moved into Home on mount and out on unmount,
  so a return visit rebuilds nothing (blocked time on returning went from ~1.3 s to ~0.1 s
  in tests). It fades in slowly (1.2 s). Don't go back to building it on mount.
  **Cost** (measured 15 Dec 2026): every frame reshapes and re-normals the whole mesh on the
  CPU, so the mesh density is the drop's price. Icosphere detail 64 took ~10 ms a frame on a
  laptop and blocked the page whenever the pointer moved; it is now 40 (30 under 420px wide),
  about 4 ms, which looks the same. Other pages never load three.js. (Home's LCP
  reads ~2.7 s in tests only because the rolling "I build …" word counts as new content.)
- **Removed on 10 Dec 2026, at his request** ("remove the loading page entirely along
  with all of that fluid bs"): the loading dock (the theatrical intro), the particle
  liquid round the main buttons and the liquid page floods. Don't bring them back.
  Page swaps are just `.panel-enter`; entrances are the CSS `rise` (transform and
  opacity only, one ease-out curve).
- **Sound** (`lib/sound.ts`) — every sound is synthesised with Web Audio, no
  files: a click on presses (a short burst of band-passed noise over a low thump, its
  pitch drifting a few percent so repeats don't drone) and a gloop for poking the blob. The AudioContext is only created inside a
  user gesture (otherwise Chrome warns). On by default once allowed; mute is
  remembered (`localStorage.sound`).

---

## One view for everyone (no modes)

Until 15 Nov 2026 the site asked "do you write code?" and showed a developer or a
simple version. **He hated the two modes**; they were merged into one middle
ground that programmers relate to and everyone understands. Don't bring modes,
`<Variant>` or an audience prompt back.

The rule for copy: **plain words carry the meaning, code is flavour.** A page is
"About", with a faint `.md` beside it; form labels say "your name"; buttons say
"send", "see the code". Mono type, file tags, the status bar and lines like
"packing your message ...... done" keep it nerdy without anyone needing to know
what `ls` means.

## Pages

- **Home** — serif name (`Dhairya` / *Khetan.*), "I build …" with the last word
  rolling between `home.typed`, blurb, then a "see projects" button and a
  magnetic "say hi". Right side: the ferrofluid blob, captioned "fig. 01".
- **About** — laid out on 15 Dec 2026 as he asked: the photo on the left (360px at most,
  since `me.webp` is only 577 wide; above the words on a phone), and on the right "A
  student first. A programmer *every other hour.*", a JEE mode / code mode toggle (opens on
  JEE) and its paragraph. The plain fact list runs across the bottom as an "in short" band
  (six across on wide screens, three, then two on a phone). No "favourite project" row —
  removed at his request, 15 Nov 2026.
- **Qualification** — rebuilt 15 Dec 2026 (he called it subpar). A track across the top:
  2026 (Class 10) → now → 2028 (JEE), the filled part placed by today's date in the browser
  (`qualification.track` in `content.ts`; the server draws it empty, so no hydration
  mismatch); each stop opens its entry. Below, master/detail: a compact list (year, title,
  status) beside the open entry (year, title, paragraph, then status and focus rows).
  Arrow-key navigable tabs. On a phone the open entry sits above the list, and tapping a row
  scrolls it back into view under the header.
- Every page has exactly one `<h1>` (its big serif heading) and its own meta
  description (`panels[].description` in `content.ts`). `lib/metadata.ts` builds
  each page's metadata; Home must *omit* `title` to inherit the layout's —
  `title: undefined` left `/home` with no `<title>` at all.
- **Projects** — featured cards, then "show all public repos" (fetched only on
  click), then the open-slot card. One featured project renders as a single card;
  two or more stack on scroll (sticky; covered cards recede). A card taller than
  the room below its sticky slot parks with its bottom edge in view instead
  (`--item-h`, measured in `FeaturedStack`) — otherwise the next card covered its
  visit button before it was ever on screen (Archer is ~710px; 1366×768 laptops).
  Copy measure is 56ch so both cards fit with the stack sliver at 1440×900.
  Currently featured: **TerraNotes**, **Archer MRSI**, then **Luna Dine**.
- **Play** (added 15 Dec 2026, tab `06 Play/`) — "Things to *play.*": blackjack as one wide
  card, poker and blocks side by side under it (he dislikes rows of three). Each whole card
  is a plain `<a>` to the game (they're static pages outside the app, so `next/link` would
  gain nothing). Text and pictures are in `games` in `content.ts`; the pictures in
  `public/play/` are real screenshots (blackjack and poker cropped from their `table.jpg`,
  blocks taken from a game in progress), in full colour. Retake one if its game's look
  changes. Archer stays on Projects.
- **Contact** — "Let's *talk.*", rows that say what each platform is for (**never
  print the handle** — it's his name on all of them). Note text is a size smaller
  than the label. Email row copies on click. The form opens WhatsApp (`wa.me`, new tab, or this tab if a popup blocker stops it) with the message typed, to his number in `contact.whatsapp`. **Never print that number** on the page (he asked, 15 Dec 2026); it's only in the link. It never pretends to send.

### Projects data

- Featured entries are hand-written in `content.ts` (`projects.featured`). A
  featured project may have `repo: null` (no source button; links go to the site)
  and a relative `homepage` (opens in place, not a new tab).
- **Zero network calls on page load.** Everything renders from `content.ts`; only
  `AllRepos` calls `/api/repos`, after a click.
- Repo grid: 4 columns at xl (he hates 3-card layouts), lift + pointer wash +
  sibling dim on hover.
- Tech tags come from `src/lib/tech.ts`: `OVERRIDES` → GitHub topics → `language`
  heuristic. GitHub's `language` is wrong constantly (Astro sites report HTML).
- **No live stats** (stars, commit counts, "last pushed" ages). He called them
  "public humiliation".
- Featured-card arrows: ↗ (the SVG `ArrowUpRight`, never the ↗ character, which
  some browsers draw as an emoji) only for links that leave the site; on-site
  links get →.

---

## The Cloudflare Worker (repo list)

`logger.dhairyaplayz97.workers.dev`, deployed by hand from the Cloudflare
dashboard (KV already bound — no wrangler). `cloudflare/worker.js` is a committed
copy; editing it deploys nothing.

- Only allowed origin: `https://dhairyakhetan.vercel.app`. The site fetches it
  **server-side** (`src/lib/repos.ts`) with that `Origin`, so the worker URL never
  reaches the browser and it works locally too.
- Request path never writes KV (one KV read per request). Upstream GitHub calls are
  conditional (ETag → 304 is free). Updates arrive by HMAC-signed webhook
  (`POST /hooks/github`), with cron + lazy sync as fallback. Rate limit 120/min per
  IP (traffic comes from Vercel's few IPs). `/admin-panel` is plain text.
- No Messi/Ronaldo "trophies" project — stripped on request.
- If unreachable, the list falls back to `projects.older` (his real older repos)
  and says so. Never sample data — it would sit under his name. A degraded
  `/api/repos` is `no-store` so a blip isn't cached for a day.
- `npm run test:worker` — 91 assertions on counted KV/upstream ops. Run after any
  worker edit.

---

## Link previews

`next/og` images built at build time: `(site)/opengraph-image.tsx` (the editor
look; shared by every portfolio page, each keeping its own `og:title`). A page that sets its own `openGraph`
replaces the inherited image, so `[panel]/page.tsx` passes the parent's images
through explicitly. Fonts are TTFs in `src/og-fonts`. `metadataBase` is the production domain.

---

## Testing

There's no test runner in the repo beyond the worker suite. Before pushing:

1. `npx tsc --noEmit` and `npm run build`.
2. `npx next start -p <port>` and drive it with Playwright (install with
   `npm install --no-save playwright`; Chromium is at
   `/opt/pw-browsers/chromium-1194/chrome-linux/chrome` in Claude's sandbox).
   The shaders need WebGL: launch Chromium with
   `--use-angle=swiftshader --enable-unsafe-swiftshader`. That's a software GPU
   and very slow — a screenshot can time out while a shader is animating, so
   move the mouse, wait, then shoot; real GPUs are fine.
3. Check desktop (1440) and phone (390), both themes, reduced motion, that no
   `/api/` request happens on load, and that `documentElement.scrollWidth` on a
   phone is 390 (anything overhanging the viewport makes the page pan sideways).
4. Repo fallback: the worker is sometimes reachable from the sandbox. To force the
   fallback, delete `.next/cache/fetch-cache` and start the server with
   `NODE_OPTIONS=--require <file>` where the file wraps `globalThis.fetch` to
   reject `workers.dev` URLs.

Sandbox gotchas: GitHub OG images, the worker and `*.vercel.app` are unreachable
from Claude's sandbox, so thumbnails fall back to letter tiles and `/api/repos`
returns the fallback list (503) — that's expected. Use a fresh port per server
run, and never `pkill -f "next start"` or loop over `/proc` matching "next start"
(both match and kill the calling shell). Start it as
`node node_modules/next/dist/bin/next start -p <port> & echo $! > pidfile` and kill
that PID.

---

## Still open

- Live URLs for `shoppy` and `mcu-watchlist`.
- School name, board, Class 10 score, JEE target — only if he wants them shown.
- Whether `Wisdom-Woods` stays excluded from the repo list.
