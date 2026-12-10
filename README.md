# PlayLog

PlayLog is a collection of small games for a break, whose play time is logged and goes to MediaLog
by itself.

## Project goal

A quick game, whenever: Sudoku, a word puzzle, a colour code to crack, a runner, and more to come.
Every game works without a connection, every game can be shared by its code so someone else gets
exactly the same one, and the time played counts with the rest of one's media in MediaLog.

It shares its stack, its design and its base with MediaLog, PlaceLog and MoneyLog: one account for
all of them, its settings, the administration, the translations, the legal pages and the technical
setup. Its colour is a fresh yellow.

## Games

| Game | Id | Levels | What the seed deals |
| ---- | -- | ------ | ------------------- |
| Code Breaker | `codebreaker` | easy: 4 of 6 colours, none twice, 12 tries; medium: repeats, 10 tries; hard: 5 of 8, 10 tries | the code |
| Sudoku | `sudoku` | 40, 32 or 26 clues, always one solution | the puzzle |
| Word Guess | `words` | 7 or 6 tries; hard: what was found must be used again | the word, in the reader's language |
| Runner | `runner` | start speed, speed-up, drones from medium | the course |

Each game lives in `frontend/src/games/<id>/`: its rules in `logic.ts` (plain functions, tested in
`frontend/tests/games`) and a component that takes `seed` and `level` and emits `finished` once
(`games/registry.ts` describes the contract and lists the games). Everything random comes from
`new Random(seed, salt)` (`games/random.ts`), so the same seed and level deal the same game on
every device. **Never change how an existing game deals from a seed** (its salt, its word list's
order, its generator): shared links and the replays in the log would deal another game. A new
dealing gets a new game id or a new level.

A game is opened at `/play/<id>?level=<level>&seed=<code>`; without a seed the page makes one and
puts it in the address, so the address always shares the game. A seed is 4 to 16 letters and digits
without look-alikes (no 0/O, 1/I/L), e.g. `K7F3Q2`. "Share" uses the device's share sheet or copies
the link; a code someone read out can be typed in under "Code".

### Play time

The clock counts only time played: not while the tab is hidden, and not after a minute without a
key or a touch. A game ends won, lost, or done (played for its score, as the runner); one left after
ten seconds or more counts as given up. Each game goes into a queue on the device
(`lib/playQueue.ts`) and from there to `POST /api/games/sessions` as soon as it can; the id is made
on the device, so one sent twice is kept once. Games played while the server cannot be reached are
logged for the account last signed in on that device and sent once it is back; signing out on
purpose ends that. Visitors play too; their time is not logged.

**In MediaLog** the time shows as everyday media of its own, PlayLog: one entry a day whose time is
the day's games and whose note names them, the longest first, e.g. "Sudoku 12 min · Runner 3 min".
Each game kept here for the first time goes to MediaLog through the federation (`PLAY_SESSION`,
LogLib 0.10.0, `games/MediaLogTime.kt`), named in the account's language from the games' texts
(`games.<language>.json`, English where a language has none), on the day it ended in the
account's time zone. Games without time played are left out. Without MediaLog as a member, nothing
is sent.

### Offline

The service worker keeps every file of the build, every game with it, so after one visit the app
opens and plays without a connection; installed as an app it starts offline as well.

## Using PlayLog

The main navigation holds the games and what was played (`/history`: time, games, wins and the best
score per game, and the recent games, each with a link that deals it again), and for the
administrator the administration; the profile and the account settings are in the settings menu,
the administration there too for moderators. On phones the main navigation is a bar at the bottom
of the screen; from tablet width on, the header navigates. Beside the settings menu, the bell holds
one's notifications. The administrator keeps nothing of its own and has no bell. The help page
(`/help`) explains PlayLog in each language that has one, else in English.

The profile holds what one tells about oneself: a birth date, a gender and the country one lives
in, each saved as it changes and seen by one's own account only. The account settings change the
username, the email address and the password, and delete the account.

PlayLog can be installed as an app on phones and computers. On Android, Chrome offers "Install
app" (or "Add to Home screen") in its menu; on iOS and iPadOS, Safari's share menu offers "Add to
Home Screen". The installed app opens without the browser's bars and with the PlayLog icon. Its
service worker (`frontend/src/sw.js`, written into the production build by `vite.config.ts`) keeps
the app's own files, so it opens without a connection too; API answers are never cached.
Installing needs HTTPS (or `localhost`) and the production build.

## Moderation

Registering needs the terms of service accepted (`/nutzungsbedingungen`); which version, in which
language and when is stored. The German text prevails. The terms name no operator.

**Terms versions.** The terms page of the translations (`terms.md`, edited under Translations in the
administration) is only the draft. Publishing it, after confirming the date and whether it must be
accepted (dated today, it is in force at once and can no longer be withdrawn), freezes the text of
each language that has one of its own, and the English one, as a version in the database
(`terms_versions`, `terms_texts`), named by the date it comes into force: at 00:00 server time on
that day, in the server's zone, which the administration shows with the server's time ticking on.
A version can be published from today on and only after the newest one, and the administrator
chooses whether it must be accepted; whoever publishes a version to accept has accepted it. No text
of a version changes, but a language that came later can be added to it after confirming, and
every version can be read in each of its languages. A language whose terms are still the English
ones, as a new language's are until translated, is neither published nor offered to add. Before it
comes into force a version can always be withdrawn, after confirming: it goes with its
acceptances, and those who accepted it get a notification. The administration lists each version
with its acceptance, languages, how many accepted it and when its email went out.

Only the version in force counts. An account must accept it before going on when that version
must be accepted, or when a version that must be accepted came into force during its membership
after the last version it accepted and it never accepted that one, which covers a forced update
missed while a later, unforced one followed. The administrator is never asked. Until then the
server answers other API calls with 403 and the code `TERMS_NOT_ACCEPTED`; only what the app needs
to start (`/api/hello`), accepting (`/api/terms/**`), reading the notifications, the account's
language and deleting the account stay open, and the app shows a dialog that cannot be dismissed, with the button "Accept".
A version still to come, or one in force that need not be accepted, is only a notice with "Accept
now" and a button to close it. The server names the version the notice is about, the next one
first; closing it covers that version and every earlier one, until a newer one comes. An
acceptance stores the language of the text that was shown, English where the version has none in
the language asked for. A new account accepts the version in force when it registers. The first
version, with the terms PlayLog brings, is published at the first start, and accounts already
there count as having accepted it.

The administrator sends the email about a version after confirming, and only while sending emails
is on: each account with a confirmed address gets it in its own language, with a link to that
version of the terms; if it went out already, the time it was sent is shown and confirmed again.
The users administration shows beside each name an icon for the account's terms (a check mark
when the terms in force are accepted, a grey one when they are not and need not be, a red cross
when the account must accept a version), with the last sign-in in a column of its own and the last
version accepted in the icon's tooltip. The endpoints are `GET /public/terms` (the versions), `GET
/public/terms/{version}/{language}`, `GET /api/terms/status`, `POST /api/terms/{version}/accept`
(with `language`) and `POST /api/terms/{version}/dismiss`; for the administrator `GET|POST
/api/admin/terms`, `GET /api/admin/terms/{version}/{language}`, `DELETE
/api/admin/terms/{version}`, `POST /api/admin/terms/{version}/languages/{language}` and `POST
/api/admin/terms/{version}/announce`.

The administrator and the moderators work in further tabs of the administration:

- **Log.** What happened to the accounts, filterable: new and deleted accounts, roles and blocked
  addresses. Entries are written in the transaction of what they record, deleted after 180 days,
  and lose their name when the account is deleted.
- **Blocked emails.** Patterns with `*` and `?`, ignoring case, ending in a concrete domain ending,
  optionally with an expiry date. A fitting address can neither register nor be changed to; accounts
  that already have one stay as they are.

Deleting an account can email its owner, with an optional reason, and block its address with a
pattern prefilled from it. Emails go to confirmed addresses only, in the language last chosen by
their owner, after the transaction: a mail server that is down undoes nothing, and the answer says
how many could not be sent.

## API

### Account

- `POST /auth/register` (with an optional birth date, and `acceptedTerms`, without which there is
  no account) creates an account that waits for its email address; `POST /auth/verify-email` confirms it with the code and signs it in;
- `POST /auth/login` (username or email), `/auth/refresh`, `/auth/logout`; `GET /auth/csrf`;
- `POST /auth/password-reset` (username or email) sends a code for a forgotten password, answering
  alike whether the account exists; `POST /auth/password-reset/confirm` sets the new password with
  it, ends every other session and signs in;
- `GET|PUT /api/profile` reads or changes birth date, gender and country;
- `POST /api/password`, `PUT /api/account/username` and `DELETE /api/account` check the current
  password; a new password ends every other session, deleting removes the account permanently;
- `PUT /api/account/email` (with the current password) starts changing the email address: the old
  one stays until the code sent to the new one is confirmed, in the settings by `POST /api/account/email/confirmation` or by the email's link through
  `POST /auth/confirm-email`, which signs nobody in; `GET /api/account/email` shows both addresses,
  `DELETE /api/account/email/pending` gives the change up;
- `PUT /api/account/language` stores the language chosen, which emails from the team arrive in;
- `GET /api/notifications` lists the account's notifications, newest first, `POST
  /api/notifications/read` marks them read and `DELETE /api/notifications` throws them away.

### Games

- `POST /api/games/sessions` keeps up to 100 games a device played (`id`, `game`, `level`, `seed`,
  `startedAt`, `endedAt`, `seconds`, `outcome` WON, LOST, DONE or ABANDONED, optional `score`);
  one whose id is known already is left as it is, and `accepted` counts the new ones. A batch with
  one game that is none (an unknown level, a seed that is none, more than a day, an end in the
  future) is refused whole;
- `GET /api/games/sessions?limit=50` lists the account's games, the latest first;
- `GET /api/games/stats` gives per game the games played and won, the seconds and the best score
  of those played for a score.

### Federation

With the other Log apps of the same operator joined (see [Federation](#federation-1)):

- `GET /public/peer` says whether there is a federation, names its members (`members`: name,
  address, terms and privacy policy) and whether all have the same terms in force (`sharedTerms`);
  `peerName`, `termsUrl` and `privacyUrl` are those of the first member;
- `GET /api/peer` lists the apps the account is kept in and how far it has come in each
  (`PENDING`, `ACTIVE`, `EMAIL_TAKEN`, `USERNAME_TAKEN`, `FAILED`; `null` until its address is
  confirmed).

Between the backends, on the internal port only, each request naming its sender
(`X-Peer-Sender`) and signed for its receiver: `GET /peer/ping`, `POST /peer/events`,
`GET /peer/usernames`, `POST /peer/usernames/claim` and `GET /peer/terms`.


### Translations

For the administrator (see Translations under Languages): `GET /api/admin/translations` lists the
folder, the languages and the files, `POST /api/admin/translations/reload` reads the folder anew and lets everyone choose the languages added since;
`GET|PUT|DELETE /api/admin/translations/file?path=…` downloads, replaces (multipart `file`) or
deletes a file, a bundled one going back to PlayLog's own; `POST /api/admin/translations/languages`
(`code`) adds a language, which `GET /public/translations` leaves out until then, and `DELETE /api/admin/translations/languages/{code}` takes one out;
`GET|PUT /api/admin/translations/languages/{code}/{ui|texts|errors}` reads and saves its texts,
`GET /api/admin/translations/export?language=…` gives a ZIP of a language's files, or of all;
`POST /api/admin/translations/import` (multipart `file`, a ZIP like the export) writes all its files
at once, or none if one is faulty, and answers the paths written with the overview.

### Moderation

- `GET /api/admin/activity` reads the log, filtered by `action`, `target`, `actor`, `q`, `from` and
  `to`;
- `GET|POST /api/admin/email-blocks`, `PUT|DELETE /api/admin/email-blocks/{id}` manage blocked
  addresses;
- `DELETE /api/admin/users/{id}` takes `sendEmail`, `reason` and `blockPattern` and answers how many
  emails could not be sent (`mailsFailed`).

## Technical

PlayLog consists of a Kotlin/Spring backend, a Vue frontend and PostgreSQL. The frontend uses Vite,
Tailwind CSS and source-owned shadcn-vue components built on accessible Reka UI primitives.

Frontend styling follows a simple division of responsibilities:

- Tailwind handles layout, spacing, responsive behavior, typography and custom presentation;
- components under `frontend/src/components/ui` provide reusable interactive controls;
- shared CSS design tokens in `frontend/src/style.css` define the PlayLog colors and themes;
- scoped CSS is reserved for presentation that is clearer in CSS, such as branded backgrounds.

The shadcn-vue configuration is stored in `frontend/components.json`. Add future components through
shadcn-vue so their structure, aliases and theme conventions remain consistent.

### Frontend layout

`frontend/src` holds only the application:

- `pages/` – one component per route, chosen in `App.vue`;
- `components/` – building blocks by area: `layout` (header, menus, footer), `admin`, `settings`,
  `account`, `common` and the shadcn-vue `ui` controls;
- `composables/` – shared state and server access (`useAuth`, `useTerms`, …);
- `lib/` – plain TypeScript without Vue components, such as date formatting and response handling;
- `i18n/` – the vue-i18n setup and one folder per language (see Languages below).

The tests live apart in `frontend/tests`, mirroring the layout of `src`, and import the code under
test through the `@/` alias. `tests/setup.ts` runs before each test file; shared test helpers are in
`tests/support`. Run them with `npm test`.

### Languages

The languages PlayLog brings are the folders in `frontend/src/i18n/`; English is the one every
text has and the one shown where a language lacks one. A language PlayLog brings has:

- `frontend/src/i18n/<code>/messages.json` with all texts of `en/messages.json`, and `flag.svg` for
  the language menu, which names the language as it calls itself. The backend brings them as well,
  as `i18n/ui.<code>.json`, `i18n/translationAdmin.<code>.json` (the translation administration's
  texts), `i18n/termsAcceptance.<code>.json` (the texts of accepting the terms in the app) and
  `i18n/flag.<code>.svg` (its build copies them);
- optionally `help.md`, `legal.md` and `terms.md` there (Markdown, see `PageText.vue`), each in English
  until translated; the help keeps the English section anchors. They are edited in the
  administration under Translations (Help, Legal notice, Terms), with the English text beside the
  language's, buttons for the marks, links, logos and values, and a list of the sections and values
  the page needs; a language's text is saved as `i18n/<page>.<code>.md` in the translations folder.
  The markup:

  | Write | Result |
  | --- | --- |
  | `## Title {#anchor}` (`#` to `###`) | section heading that links can go to |
  | `**bold**`, `*italic*`, `- item` | emphasis, list |
  | `[text](/help#anchor)` | link to this site, an anchor, https or mail |
  | `{operatorName}`, `{if address}...{end}` | a value the installation fills in, or text shown only if it is given |
  | `[toc]`, `[↑]`, `![name] text` | table of contents, link to the top, logo line (`LOGOS` in `pageMarkdown.ts`, none yet) |

- `backend/src/main/resources/i18n/texts.<code>.json` (emails) and `errors.<code>.json` (error
  messages, keyed by their English text).

Nothing else lists the languages: the backend finds the `ui` and `texts` files, and the pages ask it
which there are. Dates are typed in the order `Intl` gives the language; `dateFormat` names that
order to the reader. The tests check that every language PlayLog brings has every text.

#### Translations

The backend keeps its languages' files in the translations folder, `playlog.translations.path`
(`./data/translations`, in Docker `/app/data/translations` in the backend's data volume), laid out as
above under `i18n/…`. At every start PlayLog lays its own files there. One nobody changed follows
PlayLog's own with a new version; one that was changed stays, and a JSON file counts key by key
over PlayLog's own, so keys a new version adds are there too. Any file there of a language
PlayLog lacks, `i18n/ui.<code>.json` or `i18n/texts.<code>.json`, is a language of its own, to be
chosen at once; whatever it does not translate is English. `i18n/flag.<code>.svg` gives it a flag.

Values the administrators keep in the database get their names in a language from a file as well,
`i18n/database.<code>.json`: one laid in the folder is taken into the database once it changed, and
reading it makes it from the database (`TranslationDatabase`). PlayLog keeps no such values yet, so
the file is an empty object. So a whole language is added by laying its files into the folder.

Files laid there by hand count once PlayLog starts or the administrator reads the folder anew;
until then PlayLog keeps what it read in memory. The administration's page on the translations
shows a language's texts beside those of another one chosen to compare with, English where that one
has none, to change them (pages, emails and server texts, messages, and the help, legal notice and
terms, whose editor marks only the sections and values the English page has and the text still
lacks). It adds a language in a dialog and takes out one that was added (its files and the
accounts' choice of it, which falls back to English). A language added there is for the
administrator alone at first, to translate it; everyone can choose it once the folder is read anew
or PlayLog starts again. A tab of its own exports a language's files, or all, as a ZIP, uploads
files, reads the folder anew and lists the folder's files to download, replace or reset to
PlayLog's own. Such a ZIP, e.g. the export of `de` with its files renamed to `.fr.` and translated,
is uploaded whole to add or change a language at once, for everyone at once.

### Database access

All database access goes through [jOOQ](https://www.jooq.org/), written in Kotlin rather than as
SQL strings; the only SQL is in the Flyway migrations that define the schema. The build
generates table and column classes (`it.pieper.playlog.jooq`) from the Flyway migrations with
jOOQ's own DDL parser, so no database is needed for it, and a schema change that breaks a query
breaks the build. Columns holding enum names are mapped to the Kotlin enums (`build.gradle.kts`,
`forcedTypes`).

### Authentication

Authentication uses short-lived access tokens held only in browser memory and a rotating, HttpOnly
refresh-token cookie. Every request checks that the token's account still exists and that its
session version is current, so deleting an account or changing its password, which ends every
other session, takes effect immediately rather than when the access token expires. A refresh token
is exchanged once; one that comes back later was copied, and ends the session it belongs to for
everyone holding a token of it, while the account's sessions on other devices go on.

Login, registration, the confirmation codes, password resets and token refresh are rate-limited
per client address, as is reading the public pages as a whole (600 requests in five minutes;
`AuthRateLimitFilter`). Per account, whatever the address: after 20 wrong passwords within 15
minutes signing in to that name is refused for the rest of them, and at most five emails an hour go
to an address nobody signed in for (`AccountThrottle`). Both are counted in the backend's memory,
so per instance. A new password has at least eight characters and is neither one of the commonly
used ones (`common-passwords.txt`) nor the account's name or address.

Whether an email address has an account is not told to anyone who is not signed in to it:
registering with a taken address and changing one's address to a taken one answer as they do for a
free one, and send no email anywhere. Usernames are public, so a taken name is said.

A new installation has one account from the start: the administrator `admin`, without a password
and without an email address. Until it has a password, the API answers nothing but `GET
/public/setup` and `POST /auth/setup`, and the frontend shows only a page to choose that password
and the administrator's email address. An installation that cannot send emails yet takes the
address as confirmed and signs the administrator in, who then sets up sending them; otherwise the
address is confirmed like a new account's, with a code sent by email or its link, which signs the
administrator in. Later it is changed in the settings like anyone's. The first visitor therefore
owns the installation, so set it up before exposing it publicly, or set
`playlog.setup.admin-password` and `playlog.setup.admin-email` to have the backend set both on
startup, the address taken as confirmed (the tests do). The administrator account can be neither
deleted nor renamed.

Who runs the installation is entered by the administrator in the settings, not in the code: the
operator's name, postal address and contact email, the hosting provider and, while emails are sent,
the email service provider (`GET|PUT /api/admin/legal-notice`). The legal notice and the privacy
policy show them (`GET /public/legal-notice`); that answer gives the contact address in two parts,
before and after the @, which only the browser puts together, so harvesters miss it. Until they
are saved in the settings, `playlog.legal-notice` in `config/playlog.yml` counts. Until they are
complete, and while sending emails is switched off, the start page says so to the administrator and
the moderators, with no way to close it (`GET /api/admin/installation`); only the administrator can
fix it.

The administrator only manages the installation and keeps nothing of its own, not even a profile.
Anything it recorded would stay under `admin` for good, since the name never changes and the
account is never deleted; everyday use belongs in an ordinary account. `AdministratorKeepsNothing`
answers 403 to these endpoints for it. In the frontend its main navigation holds the start page and
the Administration, and its settings the email address, the password and the installation;
moderators reach the Administration through the settings menu.

Accounts have a role (`users.role`): `USER`, `MODERATOR` or `ADMIN`. The administrator and the
moderators see every account on the Administration page (`GET /api/admin/users`); they delete
ordinary accounts (`DELETE /api/admin/users/{id}`). Only the administrator names moderators (`PUT
/api/admin/users/{id}/role`) and deletes them; nobody deletes the administrator, and one's own
account is deleted in the settings.

Every page links to the legal notice and privacy policy (`/impressum`, `/datenschutz` opens its
second part; `LegalPage.vue`). They come in German and in an English translation, from each
language's `legal.md`. The production setup keeps them true: nginx keeps no access log, and
container logs are capped (`docker-compose.prod.yml`).

A new account signs in only after its owner confirmed the email address. Registration sends an
email with a link and an eight-character code (`ABCD-EFGH`) that is valid for a day and allows five
mistyped attempts; only its hash is stored. Signing in to an unconfirmed account with the right
password sends a new code only once the last one is good for no more than ten minutes or was
mistyped too often: until then its email is probably on its way or among the spam, and a new code
would make the one in it worthless. The same holds for asking again for a change of address or a
new password. The confirmation dialog offers “Send a new email” once a minute has passed since the
last one (`POST /auth/verify-email/resend`); its code replaces the earlier one, and the answer does
not tell whether an account waits. A forgotten password is reset the same way
(“Forgot your password?” on the sign-in form): a code goes to the account's address, valid for an
hour, and also counts as confirming that address. While sending emails is switched off (the
default), nobody can register, change their address or reset a password, and the start page says so
to the administrator and the moderators. Only under the `dev` profile (and in the tests) does the
page show the code instead of an email being sent; there anyone can confirm any address and reset
any password, so that profile never runs in production. The administrator sets up the mail server, the sender address and its name (“PlayLog noreply” unless changed; empty for the address alone), the
frontend's address for the links and switching it on in the settings (`GET|PUT
/api/admin/settings/mail`), and can send a test email to itself with the values as entered (`POST
/api/admin/settings/mail/test`). Until they are saved there, `playlog.mail` and `spring.mail` in
`config/playlog.yml` count.

The backend persists its JWT signing key under `data/`; the Docker setup keeps that directory in the
`playlog-backend-data` volume, in a file only its owner can read. Back up that volume and do not
expose its contents.

### Configuration

Settings and secrets are kept out of the images and the Compose files, in the Git-ignored `config/`
folder. Create the two files from their templates before the first start:

- `config/playlog.yml` (from `config/playlog.example.yml`) configures the backend: the database
  connection (`spring.datasource`), the key for the settings' secrets (`playlog.secrets.key`),
  the administrator for an automated setup (`playlog.setup`, read only until PlayLog is set up),
  and any other Spring property. Sending emails (`playlog.mail`, `spring.mail`) and the legal
  notice (`playlog.legal-notice`) may be given here too, but they are set up in PlayLog's
  settings: this file counts for each only until it is saved there. Both Compose files mount
  `./config` read-only to `/app/config`; the backend imports `playlog.yml` on startup, so restart
  it after changes. Outside Docker, point `PLAYLOG_CONFIG_DIR` at the folder.
- `config/postgres.env` (from `config/postgres.example.env`) sets `POSTGRES_DB`, `POSTGRES_USER` and
  `POSTGRES_PASSWORD` for the PostgreSQL container. It only applies when the database volume is
  first created; user and password must match `spring.datasource` in `playlog.yml`.

### Run with Docker

From the repository root, start the complete application:

```sh
docker compose up --build -d
```

The Vue app is available at `http://localhost:5176`, the backend at `http://localhost:8083` and
PostgreSQL at `localhost:5435`: away from the usual ports, so PlayLog runs beside other apps on the
same machine. Inside their containers the backend and PostgreSQL keep their usual ports.

### Local development

The backend needs JDK 25; set `JAVA_HOME` to it if it is not the default. Start only PostgreSQL in
Docker:

```powershell
docker compose up -d postgres
```

Start the backend in a second terminal:

```powershell
cd backend
$env:SPRING_PROFILES_ACTIVE='dev'
$env:PLAYLOG_CONFIG_DIR='..\config'
# The config file names the Docker host "postgres"; outside Docker the database is on localhost.
$env:SPRING_DATASOURCE_URL='jdbc:postgresql://localhost:5435/playlog'
.\gradlew.bat bootRun
```

Start the frontend in a third terminal:

```powershell
cd frontend
corepack enable
pnpm run dev
```

Without `config/playlog.yml`, the backend falls back to `jdbc:postgresql://localhost:5435/playlog`
with user and password `playlog`. It listens on port 8083, and the frontend on 5176.

### Tests

The backend tests run against PostgreSQL 17, the image of the Compose files, which Testcontainers
starts once per run; they need a Docker daemon that the JVM can reach.
On Windows when Docker is available only in WSL, run the following from the PlayLog checkout root
in WSL. The temporary Java 25 container shares the Docker socket and host network so Testcontainers
can start PostgreSQL and reach its published port; mounting the Docker socket grants control of that
daemon, so use this only for trusted test code.

```sh
docker run --rm --network host \
  -v /var/run/docker.sock:/var/run/docker.sock \
  -v playlog-gradle-cache:/root/.gradle \
  -v "$PWD:/workspace" \
  -w /workspace/backend \
  eclipse-temurin:25-jdk ./gradlew test --no-daemon
```

```powershell
cd backend
.\gradlew.bat test

cd ..\frontend
corepack pnpm exec vitest run
```

GitHub Actions (`.github/workflows/ci.yml`) runs the type check, the frontend tests, the build with its
bundle limit and the backend tests on every push to `main` and on every pull request.

### Database migrations

During the first development phase, create a new versioned Flyway migration for every schema or
data change, and do not rewrite migrations already applied to a development database. At the end of
the phase, consolidate all changes into one `V1__setup_database.sql` creation script containing the
complete schema and initial data. This one-time consolidation changes Flyway history and checksums:
use fresh development databases afterwards, or plan a separate transition for databases with prior
migration history. After consolidation, keep V1 immutable and use additive migrations for later
changes.

### Production deployment

The production Compose stack exposes only the unprivileged nginx frontend; PostgreSQL and the
Spring backend remain on the internal Compose network. All settings live in `config/` (see
[Configuration](#configuration)): set a strong database password in both `config/postgres.env` and
`config/playlog.yml`, then start the stack with:

```sh
docker compose -f docker-compose.prod.yml up -d --build
```

Set `PLAYLOG_HTTP_PORT` to change the host port (default `8080`). Both application containers run
without root privileges.

The backend reports itself healthy once it answers requests; the frontend starts only then, so a new
version does not meet visitors with errors while the backend is still starting. `docker compose -f
docker-compose.prod.yml ps` shows the state.

The frontend serves its files compressed, keeps the hashed files under `/assets/` in the browser for
a year, and a file of an older version that is gone answers `404` rather than the start page. Each
page of the app is a file of its own, loaded when it is first shown; `pnpm run check:bundle` in
`frontend/` (after `vite build`) fails when what a first visit loads grows past its limit.

#### Backups

The `backup` service saves the database (`pg_dump`, custom format) into the `playlog-backups`
volume every 24 hours, the first one a minute after the start, and deletes backups older than 14
days. Set `BACKUP_INTERVAL_HOURS` and `BACKUP_KEEP_DAYS` (environment of the Compose call, or an
`.env` file next to `docker-compose.prod.yml`) to change that. The keys of the installation in the
backend's data volume are not part of the backups. The privacy policy (`legal.md`) names 14 days as
the time deleted data can remain in backups; change it there too when you change
`BACKUP_KEEP_DAYS`.

The backups contain everyone's data, so they are as protected as the database itself. Copy them off
the machine, so that a failed disk does not take them along, and encrypt what leaves the server. List and
copy them out:

```sh
docker compose -f docker-compose.prod.yml run --rm --no-deps --entrypoint ls backup -l /backups
docker compose -f docker-compose.prod.yml cp backup:/backups/playlog-db-20260101-030000.dump .
```

(`cp` needs the `backup` service to run; start it with `up -d backup`.)

To restore, stop the application, load the dump into an empty database and start it again. This
replaces the current data:

```sh
docker compose -f docker-compose.prod.yml stop frontend backend
docker compose -f docker-compose.prod.yml exec -T postgres sh -c 'dropdb -U "$POSTGRES_USER" --force "$POSTGRES_DB" && createdb -U "$POSTGRES_USER" "$POSTGRES_DB"'
docker compose -f docker-compose.prod.yml exec -T backup sh -c 'pg_restore --no-owner --dbname "postgresql://$POSTGRES_USER:$POSTGRES_PASSWORD@postgres/$POSTGRES_DB" /backups/playlog-db-20260101-030000.dump'
docker compose -f docker-compose.prod.yml up -d
```

Try a restore once on a copy before you need it.

Put a TLS-terminating reverse proxy in front of the stack for public deployments; production
authentication and CSRF cookies are marked secure and therefore require HTTPS in browsers. The
reverse proxy must forward the client address in `X-Forwarded-For` (nginx:
`proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;`) and say how the browser came, in
`X-Forwarded-Proto` (`proxy_set_header X-Forwarded-Proto $scheme;`). Name the proxy in
`PLAYLOG_TRUSTED_PROXIES`, by address or network, several separated by commas (e.g.
`PLAYLOG_TRUSTED_PROXIES=172.18.0.0/16`): the frontend's nginx believes both headers from these
alone, since anyone else could make them up to get past the limits per client address. Without the
setting, each client is the address that connected, which behind an unnamed proxy is the proxy for
everyone, so all its visitors share one limit. For HTTPS the frontend's nginx answers with
`Strict-Transport-Security`, so browsers keep to HTTPS.

#### Federation

The Log apps of the same operator (MediaLog, PlaceLog, MoneyLog, PlayLog) share their accounts: **every
account exists in every app**, with the same id, name, address, password, language and profile.
Registering in any app makes the account in the others once its address is confirmed; a change in
one goes to the others; deleting an account, by its owner or a moderator, deletes it everywhere.
Usernames are one namespace: a name is claimed at every member before it is given out. The terms of
service are kept alike (published, withdrawn, languages, acceptances); while all have the same
version in force, one tick at registration agrees to it for every app. A member that joins later,
or was reset, gets every confirmed account within minutes (the backfill); a deleted account is
remembered (`deleted_accounts`) so no member brings it back.

Each backend lists the others as **members** under `playlog.federation` in `config/playlog.yml`, with
one **key** for all of them, and listens for them on its own internal port (`9083`) in the
Docker network both stacks join; the frontends never pass that port on. Every request names its
sender and is signed for its receiver (HMAC-SHA256 over sender and receiver, method, path with
query, time and body), so it cannot be replayed at another member. Events go through an outbox per
member: one member being down only delays its own. The databases stay apart.

**Signing in once:** where the apps run under one domain, e.g. `playlog.example.com` and
`placelog.example.com`, a sign-in in one counts in all, and signing out in one signs out of all.
The sign-in sets the cookie `LOG_SESSION` for that domain; an app without a session of its own asks
the app that issued it, over the internal port, whether it still holds. The domain is the one the
public addresses share (PlayLog's own is `playlog.mail.link-base-url`); on one host, as on
`localhost`, the cookie is that host's. `playlog.federation.cookie-domain` names another,
`single-sign-on: false` switches it off. Every subdomain of that domain receives the cookie: under a
domain shared with services of others, name a narrower one or switch it off.

The federation itself is LogLib's (`it.pieper.loglib.federation`, from 0.4.0): PlayLog brings its configuration and Spring wiring (`peer/Federation.kt`), the adapters to its accounts, terms and activity log (`peer/FederationAdapters.kt`), the guard of its internal port (`peer/PeerServer.kt`) and its controllers.

```sh
docker network create logapps            # once
openssl rand -base64 32                  # the key, the same in every app
```

In `config/playlog.yml`:

```yaml
playlog.federation:
  key: "<the key>"
  members:
    - name: MediaLog
      url: http://medialog-backend:9080
      public-url: https://medialog.example.com
    - name: PlaceLog
      url: http://placelog-backend:9081
      public-url: https://placelog.example.com
    - name: MoneyLog
      url: http://moneylog-backend:9082
      public-url: https://moneylog.example.com
```

Then start each stack with the extra file:

```sh
docker compose -f docker-compose.prod.yml -f docker-compose.peer.yml up -d --build
```

Without a key or members there is no federation and the app stands alone. A clash the apps could not
settle while one was away (a name given out in two, an address another account holds) appears in
the activity log as "Clash with the sister app", and on the account settings page of its owner. A
backup restored in one app leaves the accounts of the others as they are; the usernames are compared
again on start and once a day, and accounts missing in a member are sent again.

