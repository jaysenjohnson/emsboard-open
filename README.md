# EMSBoard

Shift scheduling, crew assignment and live unit status for EMS
agencies. A Node.js + PostgreSQL server with a React web app that
works on desktop and phones (it can be installed to a phone's home
screen) and a full-screen TV display.

Each install is its own board for one agency, or for a company that
runs several agencies. You start with an empty database and create
your own admin account.

## Features

- **Dashboard**: coverage summary, shifts on now and incoming, unit
  status, weather and NWS alerts, road conditions, crew gaps
- **Dispatch**: per-unit status (Available, Enroute, At Scene,
  Transport, At Facility, Lunch, Out of Service, Off Duty)
- **Live map**: unit locations shared from phones, with agency-level
  location settings
- **Shifts and crew**: shifts with 24-hour times, crew pickers,
  overlap warnings, open shifts, crew minimums per unit type,
  call-outs that reopen a shift, and copy-a-day drafts that stay
  hidden until published
- **Requests**: shift trades, time-off requests and pick-up requests
  with supervisor approval
- **Fleet**: units, road passes, and daily vehicle checks with
  checklists per unit type (import a checklist from Excel, CSV,
  Word, PDF or pasted text)
- **Training**: FTO trainee records and skill ratings, certification
  tracking with expiry dates, training files and links
- **Safety**: a pinned safety message for the whole agency
- **Messages and profiles**: direct messages, notifications, profile
  photos and posts
- **People and roles**: Member, Dispatcher, Supervisor, Agency Admin
  and Site Admin, with member privacy controls
- **Sign-in security**: optional two-step sign-in (authenticator app
  or emailed code, recovery codes, trusted devices) that a Site Admin
  can require, and emailed password-reset codes
- **Companies**: a parent company can own several agencies, with a
  roll-up page, an agency switcher, shared staff and staff transfers
- **TV displays**: per-display keys, auto-refresh, alert and safety
  bars, seasonal holiday themes
- **Light and dark themes**, set per person or per agency

## Install

Requirements: a current Node.js LTS and PostgreSQL.

1. Create an empty database and a user for it:

        sudo -u postgres psql
        CREATE ROLE emsboard_user LOGIN PASSWORD 'choose-a-password';
        CREATE DATABASE emsboard OWNER emsboard_user;

2. Install the server's dependencies:

        npm install --omit=dev

3. Build the web app:

        npm run build

4. Run the setup wizard:

        node setup.js

   It asks for the database URL, port, agency name, city, state,
   time zone and your admin login. It then creates the tables,
   your agency and admin account, a random JWT secret, and an
   `ecosystem.config.js` file (keep that file private).

5. Start the server:

        pm2 start ecosystem.config.js

   or run `node server.js` with the settings from that file set
   as environment variables. Then open `http://your-server:PORT`
   and log in.

Put a reverse proxy with HTTPS (nginx, Caddy or similar) in front
of it for anything beyond a local network.

## TV display

The TV page is `/tv`. Each display has its own key, so a person's
account is never left signed in on a wall screen.

1. Sign in as an admin and open Settings, then System, then TV displays.
2. Add a display and give it a name. Copy the link it shows.
3. Open that link in the TV's browser. It looks like
   `http://your-server:PORT/tv?key=...`. Treat it like a password,
   because anyone who has it can view the board.
4. To stop a display, reset its key or remove it. After you update the
   app, reload the TV page (F5).

A TV key can only read the dashboard, agency and weather data.

## Optional settings

No API keys go in files or environment variables. Enter them in Settings, where they are saved in the database and never shown back in full:

- Air quality: paste your AirNow key under Settings > Integrations.
- Road conditions: pick your main state under Settings > Road Conditions, then paste each state's API key under Live feeds.

Email (password resets, notifications, emailed sign-in codes) stays off until SMTP is configured in Settings.

Two-step sign-in secrets are encrypted in the database with a key
derived from `JWT_SECRET`. To use a separate key, set `MFA_KEY`.

## Project layout

    server.js           API server (Node.js)
    setup.js            first-run setup wizard
    schema.sql          empty database schema
    migrations/         changes for upgrading an existing install
    web/                the React web app (source)
    web/dist/           the built web app, made by npm run build
    public/             logos

## Live road conditions

Settings > Road Conditions: pick your main state (this sets the official-site link). Each state with a supported feed gets its own tab under Live feeds, and you can add more than one, for example WA and ID for an agency whose roads run up to Lookout Pass.

1. Get a free developer key from the state (the card links to the sign-up page).
2. Paste the key, click Save, then Test connection.
3. Tick the roads and passes your crews follow. To shorten a name, type your own in the Show on board as box, then click Save selection & sync.

Selected roads refresh every 10 minutes on the Dashboard, TV display and mobile page. Keys are stored in your database, never in code or environment variables. Roads you add by hand are never touched. If one state's feed is down, its last roads stay on the board and the other states keep updating.

| State | Feed | Status |
|---|---|---|
| WA | WSDOT Traveler Information | Verified against live data |
| ID | Idaho 511 | Verified against live data |
| UT | UDOT Traffic | Unverified against live data |
| WI | Wisconsin 511 | Unverified against live data |
| AK | Alaska 511 | Unverified against live data |
| OR | ODOT TripCheck | Unverified, endpoint may need the Advanced field |

Every other state shows a link to its official road-conditions site. If a state changes its API address, use the Advanced custom endpoint field (put {KEY} where the key goes).

## Weather and air quality

Settings > Integrations > Weather & Air Quality. Weather uses your agency's city by default (Open-Meteo, no key). You can look up and use a different location, choose the air-quality source (Open-Meteo, or AirNow with a free key from docs.airnowapi.org), choose °F/mph or °C/km/h, and switch National Weather Service alerts (US only) on or off. Keys are saved in the database, not in files.

## Notes

- Shift times are 24-hour, for example `18:00 - 06:00`.
- Overnight shifts are supported.
- After changing `server.js`, restart the process. After changing
  anything in `web/`, run `npm run build`, then hard refresh the
  browser. A TV display needs a full page reload.
- To use the app on a phone, open it in the phone's browser and choose
  Add to Home Screen.

## License

MIT. See `LICENSE`.

## Upgrading from v2

v3 replaces the old pages (the classic desktop, mobile and TV pages)
with the new web app. The old `/tv.html` and `/mobile` pages and the
old TV login are gone. TV displays that already use a key keep working
at `/tv?key=...`.

1. Back up your database: `pg_dump YOUR_DB > backup.sql`.
2. Get the new code, then:

        npm install --omit=dev
        npm run build

3. Add the new table and columns:

        psql -d YOUR_DB -f migrations/010_themes.sql -f migrations/013_fto_ratings.sql

4. Restart the server. On first start, accounts with the old Viewer
   role become Members, and accounts with the old FTO role become
   Members with the FTO box ticked. Required tables for the new
   features are created automatically.
5. After a day of normal use, remove what the new version no longer
   uses (back up first):

        psql -d YOUR_DB -f migrations/014_fto_drop_data_column.sql -f migrations/015_drop_employees_fto_supervisor.sql

   Run migration 014 only once you have checked FTO ratings look right.
