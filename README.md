# EMSBoard

Shift scheduling, crew assignment and live unit status for EMS
agencies. A Node.js + PostgreSQL web app with a desktop page, a
mobile page and a full-screen TV display.

Each install is its own board for one agency. You start with an
empty database and create your own admin account.

## Features

- **Dashboard**: coverage summary, shifts on now and incoming,
  unit status, weather and NWS alerts
- **Dispatch**: per-unit status (Available, Enroute, At Scene,
  Transport, At Facility, Lunch, Out of Service, Off Duty).
  Units whose shift has not started show their start time
- **Shifts and crew**: add and edit shifts with 24-hour time
  wheels, crew pickers sorted A to Z, and overlap warnings
- **Messages**: direct messages between users, with notifications
- **Users and roles**: permission-based access, FTO trainee flag,
  accounts that can be hidden from lists
- **TV mode**: full-screen display with a long-lived TV login,
  auto-refresh, NWS alert bar, safety message bar, unit status
  bar and seasonal holiday themes
- **Mobile page**: lightweight view for phones

## Screenshots

**Dashboard: coverage, shifts on now, weather and road conditions**

![Dashboard: coverage, shifts on now, weather and road conditions](docs/screenshots/dashboard.png)

**Dispatch board with live unit status**

![Dispatch board with live unit status](docs/screenshots/dispatch.png)

**Shifts and crew**

![Shifts and crew](docs/screenshots/shifts.png)

**Edit shift with 24-hour time wheels**

![Edit shift with 24-hour time wheels](docs/screenshots/edit-shift.png)

**TV display**

![TV display](docs/screenshots/tv.png)

**Mobile page**

![Mobile page](docs/screenshots/mobile.png)

**Calendar**

![Calendar](docs/screenshots/calendar.png)

**Fleet**

![Fleet](docs/screenshots/fleet.png)

**Messages**

![Messages](docs/screenshots/messages.png)

**People**

![People](docs/screenshots/people.png)

**Profile**

![Profile](docs/screenshots/profile.png)

**Safety**

![Safety](docs/screenshots/safety.png)

**Training**

![Training](docs/screenshots/training.png)

## Install

Requirements: a current Node.js LTS and PostgreSQL.

1. Create an empty database and a user for it:

        sudo -u postgres psql
        CREATE ROLE emsboard_user LOGIN PASSWORD 'choose-a-password';
        CREATE DATABASE emsboard OWNER emsboard_user;

2. Install dependencies:

        npm install --omit=dev

3. Run the setup wizard:

        node setup.js

   It asks for the database URL, port, agency name, city, state,
   time zone and your admin login. It then creates the tables,
   your agency and admin account, a random JWT secret, and an
   `ecosystem.config.js` file (keep that file private).

4. Start the server:

        pm2 start ecosystem.config.js

   or run `node server.js` with the settings from that file set
   as environment variables. Then open `http://your-server:PORT`
   and log in.

Put a reverse proxy with HTTPS (nginx, Caddy or similar) in front
of it for anything beyond a local network.

## TV display

The TV page (`/tv.html`) is meant for a wall display. Give it its own
login so a real person's account is never left signed in on a TV.

1. Sign in as your admin, open Settings and choose Add User. Create an
   account with username `tv`, role **Viewer** and a strong password.
   Accounts named `tv` are hidden from crew lists and staffing screens.
2. On the TV's browser, open `http://your-server:PORT/tv.html` and sign
   in as `tv`. The page keeps that login for 365 days.
3. The TV login is limited. It can only read the dashboard, agency and
   weather alert data. It cannot change anything.
4. After a year the TV asks for a login again. Sign in again to renew.
   After you update the app, reload the TV page (F5) to load the new code.

For a TV with no keyboard, an admin can create a ready-made link from
any computer. Replace the values in capitals:

    TOKEN=$(curl -s -X POST http://SERVER:PORT/api/login \
      -H 'Content-Type: application/json' \
      -d '{"username":"ADMIN","password":"PASSWORD"}' \
      | python3 -c 'import sys,json;print(json.load(sys.stdin)["token"])')
    curl -s -X POST http://SERVER:PORT/api/tv-token \
      -H "Authorization: Bearer $TOKEN" \
      -H 'Content-Type: application/json' \
      -d '{"username":"tv"}'

The reply includes a `url` such as `/tv.html#token=...`. Open
`http://SERVER:PORT` plus that url on the TV. Treat the link like a
password, because anyone who has it can view the board.

## Optional settings

No API keys go in files or environment variables. Enter them in Settings, where they are saved in the database and never shown back in full:

- Air quality: paste your AirNow key under Settings > Integrations.
- Road conditions: pick your main state under Settings > Road Conditions, then paste each state's API key under Live feeds.

Email notifications stay off until SMTP is configured.

## Project layout

    server.js           API server (Node.js)
    setup.js            first-run setup wizard
    schema.sql          empty database schema
    public/index.html   desktop app
    public/mobile.html  mobile page
    public/tv.html      TV display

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
- TV logins use a separate token. It can only read the
  dashboard, agency and weather alert data.
- After changing `server.js`, restart the process. Pages in
  `public/` only need a browser hard refresh; a TV display needs
  a full page reload.

## License

MIT. See `LICENSE`.

## Upgrading to v2

New installs get everything from `schema.sql`.

If you already run v1, apply the two migrations before starting v2:

    psql -d YOUR_DB -f migrations/010_themes.sql -f migrations/011_tv_displays.sql

v2 adds light/dark themes and a new design. TV screens now use per-display keys
(Settings, TV Displays). The old TV login is gone.
