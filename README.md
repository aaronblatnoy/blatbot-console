# blatbot-console

The page for [Blatbot's](https://github.com/aaronblatnoy/blatbot) console: plain HTML, CSS and JavaScript, no build step, no framework. It renders what a bot's console API returns and posts what the person did. Every rule about what something means (which scopes are read, write or send, what counts as a failure, how a goal is measured) lives in the backend, in `inkbox_claude/console/` and the gate modules it reads, not in this code. This repo is the frontend only.

The page is private. It is served on the tailnet and talks to a console API that answers only tailnet peers.

## What it shows

Two shells. The page opens on the chat shell: a dark sidebar topped by the bot switcher (the chosen bot's own picture and name; with more than one bot a chevron opens a menu of every bot from `/instances`, each row its own picture and name, the current one checked, an offline mark on a bot whose console does not answer, and + at its foot to add a bot at `/console/bots/new`; with one bot no chevron and no menu), Everything, Approvals and Goals, a Workstreams list (each line of work, such as a product, a firm, a class or a club, most recently active first, each with a state mark: amber waiting on the owner, blue running, a hollow ring quiet; from `GET /console/api/workstreams`), a Sessions list (the open sessions first, + starts a new one, Show all lists every session in place and becomes Show fewer) and the owner at the foot with the live dot and a Settings gear. Its main pane is a thread: messages in are right-hand bubbles, the bot's messages are rounded cards in Inter, code in fences is a code block with expand and copy, and a composer sits at the bottom with dictation and send. The composer really sends (below). The sidebar hides from its own button and, on a phone, pushes the page over. Its top, Everything / Approvals / Goals and the foot stay put; only the middle scrolls, each section heading sticks to the top while its list is in view and the Sessions heading waits at the bottom until it is reached, so a long list never hides a heading. **Sidebar sections.** The switcher, Everything / Approvals / Goals and the foot stay fixed; Workstreams and Sessions share the middle. Workstreams (most recently active first, from the API's `last_at`) shows only as many rows as leave Sessions three visible rows, with its own Show all, and each heading stays reachable (sticky) while the middle scrolls. The bot menu opens in the flow and pushes the rows below it down (it never covers them), closes on Escape and on a click away, and a bot with no picture shows a dashed neutral ring, plainly a placeholder. The sidebar is drawn from a per-bot cache (`localStorage`) at once and the header name from the address. **Speed (2026-12-11).** The gateway answers one console request at a time, so the order asked is the order answered: a workstream or session deep link asks for its own thread first, then the sidebar's two small lists (`/workstreams`, `/tasks`), and never the inbox and outbox lists, which only Everything draws; Everything asks those for 400 rows (not 1000) and the whole text of only the newest messages; the waiting count and the bot list are asked once the first view has its content (or after 1.5 s); an event reloads only what the current view draws. A thread draws its newest 60 messages and older ones join when it is scrolled back to the top, the reading position held. xterm.js (about 290 KB) is fetched the first time a terminal opens, not on page load. `serve.py` lets the browser keep a versioned asset (`?v=`, `Cache-Control: immutable`), revalidates everything else with an ETag (a 304 when unchanged) and gzips text. Measured in headless WebKit at 1400x900 against live data, first content (sidebar rows and the thread's first messages): before about 2.9 s (`/console/`), 3.4 s (`/console/w/Migreat`) and 3.0 s (a session), cold and warm alike. Title, thread, session chips and composer share one 760px column. A session with no name is shown from its first message (whole words), a typed secret in any title is masked on this side whatever the API sends, a run's status is a mark and one plain sentence, a run's receipt and tool names never show in a card, and consecutive status lines of the bot's own (a limit, a failure to finish) stand as one. A card's expand sits at its top-right corner (hover or focus; always on touch). The new session view raises its composer to the middle and offers the last repositories as choices.

There is no Channels list: work is sorted by what it is, not by the chat it came through (Aaron, 2026-12-10: "should be moreso workstreams").

| View | Address | What it shows | What it changes |
|---|---|---|---|
| Everything | `/console/` | Every message in and out across all chats, newest at the bottom, each run of messages marked with the chat's name (a mark, not a link) | the composer: a message goes to the chosen bot as Aaron's own (`POST /owner/message`), as from Everything |
| Workstream | `/console/w/<name>` | One line of work's thread from `GET /console/api/workstreams/thread?name=`: its sessions as a row of chips (six, the rest behind a control), then every message in and out, ask and answer of those sessions in time order, each marked with the chat it came through | the name renames in place (click it, Enter saves, Escape cancels; `POST /workstreams/rename`); the header's menu archives it (`/workstreams/archive`); a session chip's move control, and the same control in a session's header, moves that session to another workstream (`/workstreams/move`); the composer sends the message with the workstream named, so the new work is created in it |
| Channel | `/console/c/<name>` | Kept so old links open; nothing in the shell links here. One chat's thread, from `/inbox` lanes and `/outbox` rows with that name; a group chat's options (its reply mode, the Group chats control) open from the header | reply mode; the composer as above |
| Session | `/console/s/<task>`, `/console/s/new` | A session's ledger (`/tasks/<id>`) as a thread, its state and tmux session | the composer sends the message with the session named, so it continues that session's task; new: starts a code change (`POST /code/change`), whose merge comes back as an ask |

**The composer sends (2026-12-11).** What is typed is delivered to the chosen bot as a message from Aaron, the owner, by `POST /console/api/owner/message` (`{text, client_id, workstream?, task?}`), which hands it to the gateway's own inbox (`gate/consolechat.py`): the same intake, owner session, router, run, role checks and approval holds as his Telegram messages, so typing here has no more power than Telegram. It is recorded as an inbound from Aaron with surface Console. Where it was typed is its context: from a workstream's view the new work is created in that workstream, from a session's view it continues that session's task, from Everything it is routed as a normal new message. The reply is what the bot would have sent him, written to the outbox with surface Console and read back into the thread; it is not mirrored to Telegram, while an ask for his yes still goes to his asks channel and shows in Approvals too. The thread shows the typed message at once with a turning mark, then a check once the server has it, a typing mark where the reply will be while the bot works, and a failed mark with a retry control if the message could not be taken or its turn failed. A message sent twice with the same `client_id` is run once. There is no + (it granted capabilities for a dry run and nothing else) and no Dry run stamp; dictation uses the browser's own speech recognition and fills the box.

**Finish.** Aaron, 2026-12-10: "make it feel more premium", and "blobs of text as a general rule should never be occurring in me facing outputs and in the ui". The sidebar is the deeper indigo layer with a hairline against the page; the header is a translucent bar with a hairline; bot messages are raised cards (a hairline and a soft indigo shadow) at a 68ch measure, Inter 15/1.62; titles and the bot's name are Space Grotesk; numbers are tabular. The composer is the one raised slab with the only glow: a violet ring on focus, and the send button glows only once there is text. State marks: amber with a warm halo for waiting on the owner, blue that breathes for running, a hollow ring for quiet. **Compact view (2026-12-11).** Aaron: "also, add an option to make switch between compact view and this view." One density icon in every thread's header (no caption; it is a toggle with an accessible name) switches all thread views between the comfortable cards and a compact view: a tighter rhythm, a smaller type step, and each message as one line (who, time, first line) that opens on a click and folds again. The choice is kept per browser (`localStorage` `console.density`, read in a try/catch, so it works without storage). The fold is a grid row going from 1fr to 0fr with opacity, so nothing re-wraps while it moves; under reduced motion it just switches.

Views fade in, new messages rise in, reordered workstream rows slide to their place, the bot menu pops; opacity and transform only, so nothing re-wraps mid-animation, and none of it runs under reduced motion. No paragraph shows at rest: a message past about four lines or 280 characters shows its lead and its structure (bullets as bullets, card lines as lines), ending on a whole line or sentence, with an expand mark for the rest; a run-on sentence listing many things is drawn as a lead and a list (`foldLead`, `splitRunOn` in `static/clean.js`). Session names drop bot mentions and quoted reply headers. A reply shows its own words with a one-line quote of the message it answers; a photo is a mark, never its file path or automatic description; a group message's routing header and the reply policy meant for the run never show. In Approvals inside the shell the ask's own wording opens from its mark.

Messages are shown whole: the lists carry a 240 character preview, so the thread asks `GET /console/api/messages/text?in=<ids>&out=<ids>` for the text of the longer ones (owner only like every console read; patient-data text comes back `[withheld]`, credentials masked, and a withheld message stays on its preview cut back to its last sentence). A single line break in a message is a line break on screen, a blank line starts a paragraph (a card reads as its header, body and reply line); a card whose breaks were lost upstream is split again on its private-use markers and its leading reply symbol. Text past about four lines or 280 characters folds at a line or sentence end behind an expand control, never mid-sentence. No message, channel name or session title shows an id (32-hex, UUID, long numeric, "chat id ...", "conversation_id ..."), and a run a button started shows as a short name such as "Reply to <name>", never the instruction handed to it; all of that is decided in `static/clean.js`.

In the chat shell only the Settings gear opens the console as it was; nothing else in the shell leaves it. Approvals and Goals open inside the shell (the same sections and controls, with the chat sidebar kept and the item marked current), and `/console/approvals` and `/console/goals` opened directly show them there; reached from the console's own sidebar they stay in the console, and their address then ends in `?mode=console`, so reload, Back and a copied link stay there too. Adding a connection and editing group chats live in the console, reached through the gear. The console's sidebar opens with a back arrow beside Blatbot's picture, which returns to the chat view last on (or `/console/` after a direct load); browser Back works too. Everything below is the console as it was, unchanged, with its own sidebar.

One sidebar, three groups, opening with the way back to the chat and the chosen bot's picture and name as a plain header. A bot is chosen only in the chat shell's switcher (Aaron, 2026-12-10: "it should be like a dropdown at the very top switching between the bots, and then everything that follows is unique to that bot specifically", "bot selection should probably only be on main screen"). The choice points every view, both shells, the composer, the tab title and icon at that bot's own console API (its `api_base`); it is in the address as `?bot=<slug>` (absent for the server's own bot, so old links still open it), every navigation keeps it, and the browser remembers the last one. Switching turns the lists to skeleton marks at once and loads the page again for the new bot, so nothing of the bot before stays on screen.

| View | Address | What it shows | What it changes |
|---|---|---|---|
| Overview | `/console/overview` | The loop drawn with live counts: timers, external events (how many of all the watched sources are live, with one icon per kind of source), event inbox, memory, runs, permissions, outbox, goals, people. A failure chip shows only for something that failed in the last 24 hours, and card borders are neutral | nothing; each node opens its view |
| Approvals | `/console/approvals` | Everything waiting on a yes: deferred tool calls, access asks, schedules | approve, decline, edit |
| Runs | `/console/runs` | Every task and run and how it ended, filtered by waiting, running, done, failed; a run whose coding agent is in a tmux session shows the session name with a terminal mark (hover gives the attach command); a task opens its ledger in a side sheet (`/console/runs/<id>`) | nothing |
| Proactive | `/console/proactive` | What the bot does on its own from the feeds it watches (see below) | feeds on and off, the prepare settings, learned notes |
| Goals | `/console/goals` | Outcomes the bot keeps working toward (see below) | status, target, due date, cadence, the goal settings, a new goal |
| Inbox | `/console/inbox` | The lanes of the event inbox, per person or group | nothing |
| Timers | `/console/timers` | Schedules with their last run and history, follow-ups, suggestions | pause, resume, edit, cancel |
| Memory | `/console/memory` | What is kept: instructions, notes, past messages, task progress, who can read it; the long-term memory graph and Dreams (below) | undo or apply a dream's change, start a dream, dry run |
| Permissions | `/console/permissions`, `/console/permissions/all` | Roles and grants, the steps always allowed (from a card's Always button; each removable), and every permission as a tree | role scopes, members, send and memory access, `/console/api/always-rules` |
| Outbox | `/console/outbox` | What was sent, queued, held or failed | nothing |
| People | `/console/people` | Persons, their contacts and roles | create, rename, roles, move or remove a contact, merge |
| Connections | `/console/connections` | The selected bot's connections, from its registry, with a catalog to add from | add, test, set a key, remove |
| Bot | `/console/bots` | The chosen bot only, as an open card: machine, agent, model, memory, owner, contact lines, keys and connections; the rail item carries its picture (Aaron: "'bots' at the bottom of settings should be exclusive to the bot we're working on") | remove, and change a value by clicking it; a new bot is made from the switcher's + (`/console/bots/new`, in the chat shell), is chosen at once and opens here |
| Group chats | `/console/groups` | Group chats and their reply mode | reply mode |
| Pages | `/console/pages` | The formatted pages the bot has sent, each drawn as a live preview in a sandboxed frame | nothing |
| Settings | `/console/settings` | System status and every setting with its range, the rarely used ones under Advanced | one value at a time |

**What shows at rest.** Headers, names, values and marks only. Explanations sit behind a click on the thing they explain: a setting's help opens from its name, a role says what it can do once opened, the Notes and memory rules and the parts of Memory open from their titles, standing instructions open from their count, and Every permission starts with each system folded. Rows show whole sentences up to about two lines with the rest behind an in-place More; no heading, panel head or menu item carries a count (menu items show a dot), no row shows an id, people and groups are a neutral mark, and channel marks are generic glyphs without service logos.

Older addresses (`/console/requests`, `/tasks`, `/roles`, `/schedules`, `/health`, `/scopes`, and the same names as `#hash` links) redirect to their current view. A view that fails on a dropped connection retries by itself, then quietly, and clears its error when it loads.

**Proactive.** Each prepared action is a row with its source mark, the sender, what the held write is, and an outcome stamp; a click opens a side panel with the exact draft or call, the run's tools, and a link to Runs. Above them, every watched source sits in its group (mail, calendar, chats, work, school, code and so on) with its generic icon, a state stamp (live, off, failing, not set up), its switch, last poll, last new item, items seen, how many it prepared and its last error; a source whose connection this bot does not have shows Connect instead. A collapsed Not watched group lists the connections that are not sources, each with its reason once opened. Each set-up source has a Dry run button that runs the real triage and drafting against a throwaway store and shows what would be asked; nothing is sent. The prepare settings (on or off, per hour, expiry, draft time) change in place by clicking the value. Updates (where what the bot sends on its own arrives: Telegram or iMessage) and Asks (Same, which follows Updates, or Telegram or iMessage) flip on a click of their value, next to each other. A Learned card lists the notes the owner's corrections taught, each changed or removed by clicking, and a Downgraded card lists the source and kind pairs that have been demoted from acting to telling. It reads `GET /console/api/prepared` and `GET /console/api/learned`. The code is `static/prepared.js` and `static/prepared.css`.

**Goals.** Rows share columns with their heading: the goal, a meter against its target, its status, the next step, when it was last checked and when it is due. A click opens a side panel that pushes the page over, with the outcome, the metric's history, the checklist, the log and the linked asks and runs. A Heartbeat card shows when the goals were last looked at. It reads `GET /console/api/goals`. The code is `static/goals.js` and `static/goals.css`.

**Memory graph.** Inside Memory, the bot's long-term memory is drawn as entities (sized by how many facts they hold, coloured by kind) and the dated facts between them. Search jumps to an entity, a click opens its facts and where each was learned in a side panel, a double click brings in its neighbours, and the canvas zooms and pans. The force layout is written in the file, so nothing is loaded from outside. It reads `/console/api/memory/graph`, `/graph/search` and `/graph/facts`. The code is `static/memgraph.js` and `static/memgraph.css`.

**Dreams.** Under the graph, one row per night the bot reviewed its own traces and tidied its memory: the night, how many requests and facts it read, and its changes as chips by kind (retired facts, corrected facts, lessons, goal checklists, proposed merges; a dashed chip waits for a click). A row opens a side panel that pushes the card over, with each change's before and after, its evidence (request and message ids) and Undo, or Apply for a proposal. Dream now starts one; Dry run shows what one would do and changes nothing. It reads `/console/api/dreams` and `/dreams/changes` and posts to `/dreams/undo`, `/apply`, `/dismiss`, `/start` and `/dry`. The code is `static/dreams.js` and `static/dreams.css`.

**Bot cards.** Click the machine, agent, model, memory or owner of a card to change it; the bot restarts a few seconds later and the card follows. A built-in bot's machine is shown but not moved. A missing contact line or key opens where it is entered, and the connection rows come from that bot's own `/connections` API.

**Runner terminal.** The Agent tile on a bot card opens a terminal window inside the card: a live shell on that bot's machine as that bot, where `claude` is the same Claude Code its runs use (sign in, `/model`, `claude mcp add`). Code: `static/terminal.js` and `static/terminal.css`, with xterm.js 5.5.0 vendored in `static/vendor/xterm-5.5.0/` (no CDN). It asks the bot's `POST /console/api/terminal/ticket` for a one-time ticket and opens `/console/api/terminal/ws`; what changed is read back into the card when the agent exits or the terminal closes.

## Layout

```
index.html               the single page shell; console.js decides what to render
static/
  console.js             the client: fetch, render, post; the router, the Overview, most views
  duet.js, .css          the chat shell: its sidebar (Workstreams, Sessions), Everything, a workstream, a session, an old channel address, the composer
  clean.js               what is fit to show: strips ids, turns a button's internal instruction into a short name, folds long text at a sentence end (tests/clean.test.mjs, `node --test tests/`)
  prepared.js, .css      the Proactive view, its Learned card, and the Overview's External events node
  goals.js, .css         the Goals view and the Overview's Goals node
  memgraph.js, .css      the memory graph inside Memory
  terminal.js, .css      the runner terminal on a bot card; vendor/xterm-5.5.0/ is its terminal library, served from here and fetched when a terminal first opens
  console.css, theme.css all styling: one dark surface, one button system, status colour only for status
  config.js              where the API is (generated or copied; not tracked)
  config.example.js      a local-development default
  brand.svg              the bot's mark; the tab icon and sidebar picture are loaded from /console/api/avatar
  fonts/                 Inter, Space Grotesk and IBM Plex Sans, self-hosted (Source Serif 4 is kept but unused), SIL Open Font License
serve.py                 stdlib static server: /static/* from disk, everything else is index.html,
                         so a reload on /console/goals works like a click did; versioned assets are kept
                         by the browser, the rest revalidated by ETag, text gzipped
stub/server.py           a stdlib fake API with made-up data, for local work with no live system
e2e/                     headless Playwright checks against real backend routes with made-up data
systemd/                 the user unit that runs serve.py
Dockerfile, entrypoint.sh  an image that writes config.js from two variables and runs serve.py
tools/                   screenshot and audit helpers
```

Each stylesheet and script link in `index.html` carries a version query (`?v=...`). Change it with the files it names so a browser fetches the new ones.

## Run it locally

```
python3 stub/server.py 8792     # fake API and event stream on :8792
python3 serve.py 8793           # the page on :8793
```

Copy `static/config.example.js` to `static/config.js`, then open `http://127.0.0.1:8793/console/`. The example points at `http://127.0.0.1:8792/console/api`, which is cross-origin from the page on purpose: it uses the same CORS path a real deployment does. The stub serves the original pages' endpoints (home, people, roles, scopes, requests, tasks, schedules, health, settings); the Overview diagram's newer nodes, Proactive, Goals, Bots, Connections, Pages and the memory graph need a real backend.

## Configure

`static/config.js` holds only where the API is:

```js
window.CONSOLE_CONFIG = {
  apiBase: "http://<tailnet-host>:<gateway-port>/console/api",
  eventsUrl: "http://<tailnet-host>:<gateway-port>/console/events",
};
```

Every request the page makes, including the live event stream, goes through these two values until a bot other than the default is chosen; then that bot's own `api_base` and `events_url` are used.

On the backend, `CONSOLE_ALLOWED_ORIGINS` (an environment variable on each bot's gateway) must list the origin the page is opened from, or its CORS layer refuses it. This matters for every bot: the default bot may be reached through a proxy on the page's own address, but another bot is called straight from the browser, so each address the page is opened from (an IP, a host name) must be listed on every bot. A bot answers `/console/api/*` only to tailnet peers, and returns 404 to anything else, including the public tunnel.

## Deploy

The page is static files, so a deploy is a `git pull`. It runs as a systemd user unit on the server, from a checkout of this repo:

1. Clone this repo on the server (for example `~/blatbot-console`).
2. Create `static/config.js` as above. Either point it at the gateway's tailnet address, or, if a reverse proxy serves the page and proxies `/console/api/*` and `/console/events` to the gateway on one address, use relative paths (`apiBase: '/console/api'`, `eventsUrl: '/console/events'`) and have the proxy present the page's origin to the gateway.
3. Install the unit:
   ```
   cp systemd/blatbot-console-frontend.service ~/.config/systemd/user/
   systemctl --user daemon-reload
   systemctl --user enable --now blatbot-console-frontend
   ```
   The unit runs `serve.py` on port 8793 and binds it to the server's Tailscale address through `BIND_HOST` (edit the placeholder `100.x.y.z` in the unit first), never `0.0.0.0`. Confirm 8793 is free before enabling.
4. Add the page's origin to `CONSOLE_ALLOWED_ORIGINS` on each bot's gateway and restart it.

To update: `cd` to the checkout and `git pull --ff-only`. `serve.py` reads each file on every request and sends `Cache-Control: no-store`, so no restart is needed.

The `Dockerfile` builds a container image with only the Python standard library: `entrypoint.sh` writes `static/config.js` inside the container from `CONSOLE_API_BASE` and `CONSOLE_EVENTS_URL`, then runs `serve.py` on `PORT` (8793 by default) bound to `0.0.0.0` in the container, so the host's published port decides who can reach it. It is an alternative to the unit; the running deployment uses the unit.

## End-to-end checks

`bash e2e/run.sh` starts the real backend routes against a throwaway SQLite store seeded with made-up people and a fake directory client, serves this checkout, and runs headless Playwright checks. It never sends a message. The Python defaults to `~/scratch/pw-venv/bin/python` (`E2E_PYTHON` overrides it) and needs `playwright`, `aiohttp`, `pyyaml` and `python-dotenv`. `E2E_BACKEND_REPO` names the backend working copy (default `~/blatbot/app`); `E2E_BACKEND_PORT` and `E2E_FRONTEND_PORT` (18794 and 18795) set the ports, and the machine needs a Tailscale address. The checks drive the People page (list, editor, contacts, unassigned, merge, roles as chips, 400 px), the Permissions page (role member counts, rename, delete), the old Roles and Scopes addresses redirecting, a console-error sweep over nine pages, and the chat shell: only the gear leaves it, the console's back control, Approvals and Goals keeping their mode, the Workstreams list and its state marks, no Channels section and no link to a channel, a workstream's thread with its sessions and chat marks, renaming a workstream in place, moving a session from its chip and from its own header, the composer really sending from Everything, a workstream and a session (the made-up backend runs the gateway's real inbox and owner session with a made-up router and executor, delivers nothing on a real channel, and the checks read back the recorded inbound, its workstream or task, and the reply) and a failed send with its retry, the density switch (both densities, remembered across a reload, a line opening on a click, at 1400 and 390), the sidebar with a long list at 1400 and 390 (only the middle scrolls, both headings stay in reach), and the bot switcher: a second backend with its own made-up store starts beside the first, and switching to it changes the workstreams, sessions, composer target, tab title and the Bot page, with nothing of the first bot left, and back again. The backend seeds two made-up workstreams when the backend working copy has them; its made-up people hold roles only, as the gateway requires since its #257.

## Rules this frontend follows

- No data in the frontend. People, roles, scopes, counts, statuses, bot values and every list come from the API at render time. What lives here is layout, wording, icons and fonts.
- No build step and no dependency outside the Python standard library. Nothing is requested from any outside host: fonts, icons, the memory graph's layout and the brand mark are all in this repo, and `config.js` points only at the console's own API.
- Generic line icons only, drawn in the console's colours on its dark surface: no brand logos and no light tiles. Person photos and the bot's picture are the only images.
- Colour is for status. Amber is for what waits on the owner, blue for running, green for done, and red only for something failing now. A count of old failures is a neutral chip.
- No emojis in the code, markup or comments.
- Side panels slide in beside the page and push it over; they never float above it.
