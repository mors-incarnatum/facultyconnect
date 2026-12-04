<a id="readme-top"></a>

[![Contributors][contributors-shield]][contributors-url]

<br />
<div align="center">
  <a href="https://github.com/mors-incarnatum/facultyconnect">
    <img src="client/public/favicon.svg" alt="FacultyConnect Logo" width="80" height="80">
  </a>

  <h1 align="center">FacultyConnect</h1>

  <p align="center">
    Book consultations and publish faculty availability
  </p>
</div>

<!-- ABOUT THE PROJECT -->
## About the project

FacultyConnect is a CBAPDEV Phase 3 project for booking consultations between students and faculty. Students can manage enrollment and use their class calendar to find time for consultations. Faculty can manage teaching loads, publish weekly availability, and approve, decline, or complete requests. Both roles can edit their profiles and upload photos.

[Open FacultyConnect on Vercel](https://facultyconnect-kappa.vercel.app/) or [open it on Render](https://facultyconnect-ykhj.onrender.com/). See the [About & libraries page](https://facultyconnect-kappa.vercel.app/#/about) for packages and third-party assets.

Express stores sessions in MongoDB and uses bcrypt to hash passwords. Session cookies use `HttpOnly` and `SameSite=Lax`.

### Built with

* [![MongoDB][MongoDB]][MongoDB-url]
* [![Express.js][Express.js]][Express-url]
* [![React][React.js]][React-url]
* [![Node.js][Node.js]][Node-url]
* [![Vite][Vite]][Vite-url]
* [![Mongoose][Mongoose]][Mongoose-url]
* [![React DOM][React-DOM]][React-DOM-url]
* [![React Router][React-Router]][React-Router-url]
* [![Express Session][Express-Session]][Express-Session-url]
* [![Connect Mongo][Connect-Mongo]][Connect-Mongo-url]
* [![bcryptjs][bcryptjs]][bcryptjs-url]
* [![Sharp][Sharp]][Sharp-url]
* [![dotenv][dotenv]][dotenv-url]
* [![Vite React Plugin][Vite-React]][Vite-React-url]
* [![Vite SingleFile Plugin][Vite-SingleFile]][Vite-SingleFile-url]
* [![Concurrently][Concurrently]][Concurrently-url]

The version ranges below come from the workspace manifests; the lockfile records resolved package versions.

| Technology or package | Version | Purpose |
| --- | --- | --- |
| MongoDB | Not specified | Stores application data and sessions. |
| Node.js | Not specified | Runs the server and development tools. |
| `react` | `^19.3.1` | Builds the user interface. |
| `react-dom` | `^19.3.1` | Renders React components in the browser. |
| `react-router-dom` | `^7.1.1` | Handles client-side navigation. |
| `express` | `^5.3.0` | Serves the API and application. |
| `express-session` | `^1.18.2` | Manages authenticated sessions. |
| `connect-mongo` | `^5.1.0` | Stores sessions in MongoDB. |
| `bcryptjs` | `^3.0.2` | Hashes and verifies passwords. |
| `mongoose` | `^7.3.4` | Defines models and accesses MongoDB. |
| `sharp` | `^0.35.6` | Processes profile photos. |
| `dotenv` | `^18.0.10` | Loads local configuration from environment files. |
| `vite` | `^8.3.5` | Runs the client development server and builds the client. |
| `@vitejs/plugin-react` | `^6.1.2` | Adds React support to Vite. |
| `vite-plugin-singlefile` | `^2.3.4` | Produces a single-file client build. |
| `concurrently` | `^10.0.6` | Runs client and server development commands together. |
| Google Fonts: Inter | Weights 400, 500, 600 | Provides interface typography. |
| Google Fonts: Lora | Weights 400, 500 | Provides display typography. |

<!-- PROJECT STRUCTURE -->
## Project structure

The `client` and `server` npm workspaces use the same booking and scheduling rules in `shared/`.

```text
facultyconnect/
├── client/             # React and Vite
│   ├── public/         # Static assets and default avatars
│   └── src/
│       ├── components/ # Shared layouts, forms, and calendars
│       ├── hooks/      # Session and workspace state
│       ├── styles/     # Stylesheets
│       ├── utils/      # API requests and validation
│       └── views/      # Public, student, and faculty pages
├── scripts/            # Code quality checks
├── server/             # Express and Mongoose
│   ├── config/         # MongoDB connection and session store
│   ├── controllers/    # Request handlers
│   ├── data/           # Sample records and startup seeding
│   ├── middleware/     # Session and role checks
│   ├── models/         # Database schemas
│   ├── routes/         # Endpoints under /api
│   ├── services/       # Booking, enrollment, and schedule updates
│   └── utils/          # Password hashing and validation
├── shared/             # Booking, class, and availability rules
└── render.yaml         # Render Blueprint
```

<!-- GETTING STARTED -->
## Getting started

You’ll need Node.js 22.12 or later, npm, and a MongoDB deployment that supports transactions. Use a local replica set or a dedicated MongoDB Atlas cluster. [MongoDB transaction requirements](https://www.mongodb.com/docs/manual/core/transactions/)

### Local development

1. Clone the repository and install the dependencies.

   ```sh
   git clone https://github.com/mors-incarnatum/facultyconnect.git
   cd facultyconnect
   npm ci
   ```

2. Copy `server/.env.example` to `server/.env` and set `MONGODB_URI` (local replica set or MongoDB Atlas URI) and optionally `MONGODB_DB_NAME`.

   ```dotenv
   MONGODB_URI=mongodb://127.0.0.1:27017/?replicaSet=rs0
   MONGODB_DB_NAME=facultyconnect_dev
   SESSION_SECRET=facultyconnect-dev-session-secret-change-me
   PORT=5000
   NODE_ENV=development
   ```

   Do not commit `server/.env`. If you’re starting with an empty database, prepare the [sample accounts](#local-sample-accounts) before continuing.

3. Start the app.

   ```sh
   npm run dev
   ```

   Open [FacultyConnect on port 3000](http://localhost:3000). Vite forwards requests under `/api` to Express on port 5000.

#### Environment variables

| Variable | Purpose and default |
| --- | --- |
| `MONGODB_URI` | Required. MongoDB connection URI for a transaction-capable replica set or Atlas cluster. |
| `MONGODB_DB_NAME` | Optional. Database name; defaults to `facultyconnect_test` (always used by `npm run dev:test`). |
| `SESSION_SECRET` | Optional in development. Signs `fc.sid` cookies and invalidates old sessions on password change. Loaded from `server/.env` (or the shell) locally; if omitted or blank, a random secret is generated on each startup. Production requires at least 32 UTF-8 bytes (auto-generated on Render via `render.yaml`). |
| `PORT` | Optional. Express server port; defaults to `5000` (`5001` in `npm run dev:test`). |
| `NODE_ENV` | Optional. `npm run dev` sets `development` and `npm run dev:test` sets `test`. Keep `development` or unset for local `npm start`. |
| `SEED_PASSWORD_HASH_FILE` | Optional. Custom path to the sample-account hash file; omit to use `server/data/.seed-password-hashes.json` (do not leave blank). |

Client overrides (`client/.env.example`) are optional—Vite defaults to port `3000` and proxies `/api` to `http://localhost:5000` (ports `3001` and `5001` in test mode). Never put secrets in `VITE_` variables.

### Serve the built app locally

Build the React app and start Express to serve the frontend and `/api` on port 5000.

```sh
npm run build
npm start
```

Keep `NODE_ENV=development` or unset in `server/.env` when testing over local HTTP. Open [FacultyConnect on port 5000](http://localhost:5000).

### Deployment

- **Render.** The initial Phase 3 deployment ran the React build and Express API on one Render web service. Render deployed the `Phase-3` branch, built the app, started Express with `npm start`, and checked health at `/api/session`. [Render Blueprint](render.yaml)
- **Vercel.** The Phase 3 release moved the React frontend to Vercel and kept Express on Render. Vercel built from `client/` and forwarded `/api` requests to Render through a rewrite, keeping session requests on the frontend origin. [Vercel configuration](client/vercel.json)
- **MongoDB.** The release pointed Render at a fresh database and kept the previous database available for rollback. On first startup, Express seeded the sample accounts and related records in one transaction. [Startup seeding](server/data/seed.js)

### Local sample accounts

Express checks the configured MongoDB database at startup. If it finds any users, course sections, slots, appointments, or schedules, it skips seeding and leaves those records intact. Otherwise it loads the sample records in one transaction, which requires a MongoDB replica set or another transaction-capable deployment. [Sample records](server/data/initialData.json)

Before starting the server against a fresh local database, generate the private hash file below. It must contain exactly one separately salted bcrypt cost-10 hash for each sample faculty and student ID. A missing or invalid file stops startup when seeding is required.

<details>
<summary>Generate local sample credentials</summary>

After running `npm ci`, run `node` from the repository root and paste the code below. It creates `server/data/.seed-password-hashes.json` and prints the shared password for the local sample accounts. If the file already exists, the command leaves it in place. Use the password that was generated for that file.

```js
const { writeFileSync } = require('node:fs');
const { randomBytes } = require('node:crypto');
const { createRequire } = require('node:module');
const { resolve } = require('node:path');
const requireFromServer = createRequire(resolve('server/package.json'));
const { hashSync } = requireFromServer('bcryptjs');
const fixtures = require('./server/data/initialData.json');
const password = randomBytes(18).toString('base64url');
const users = fixtures.initialFaculty.concat(fixtures.initialStudents);
const entries = users.map(({ id }) => [id, hashSync(password, 10)]);
const hashes = Object.fromEntries(entries);
const file = 'server/data/.seed-password-hashes.json';
writeFileSync(file, JSON.stringify(hashes), { flag: 'wx' });
console.log(password);
```

Enter `.exit` to close the prompt, then run `npm run dev`. After seeding, sign in with a sample email from `server/data/initialData.json` and the generated password.

</details>

### Available scripts

Run these commands from the repository root.

* `npm run dev` starts Vite on port 3000 and Express on port 5000.
* `npm run dev:test` starts Vite on port 3001 and Express on port 5001 using `facultyconnect_test`.
* `npm run lint` runs the code checks.
* `npm run build` runs `npm run lint` and builds the client in `client/dist/`.
* `npm start` starts Express and serves `client/dist/` if present.

<!-- TEAM MEMBERS -->
## Team members

* **Sean Marthy Arambulo** (`sean_arambulo@dlsu.edu.ph`)
* **Zachary Andre Cruz** (`zachary_andre_cruz@dlsu.edu.ph`)

<!-- TOP CONTRIBUTORS -->
## Top contributors

<a href="https://github.com/mors-incarnatum/facultyconnect/graphs/contributors">
  <img src="https://contrib.rocks/image?repo=mors-incarnatum/facultyconnect" />
</a>

<p align="right">(<a href="#readme-top">back to top</a>)</p>

<!-- MARKDOWN LINKS & IMAGES -->
[contributors-shield]: https://img.shields.io/github/contributors/mors-incarnatum/facultyconnect.svg?style=for-the-badge
[contributors-url]: https://github.com/mors-incarnatum/facultyconnect/graphs/contributors
[MongoDB]: https://img.shields.io/badge/MongoDB-47A248?style=for-the-badge&logo=mongodb&logoColor=white
[MongoDB-url]: https://www.mongodb.com/
[Express.js]: https://img.shields.io/badge/Express.js-000000?style=for-the-badge&logo=express&logoColor=white
[Express-url]: https://expressjs.com/
[React.js]: https://img.shields.io/badge/React-20232A?style=for-the-badge&logo=react&logoColor=61DAFB
[React-url]: https://reactjs.org/
[Node.js]: https://img.shields.io/badge/Node.js-339933?style=for-the-badge&logo=nodedotjs&logoColor=white
[Node-url]: https://nodejs.org/
[Vite]: https://img.shields.io/badge/Vite-646CFF?style=for-the-badge&logo=vite&logoColor=white
[Vite-url]: https://vite.dev/
[Mongoose]: https://img.shields.io/badge/Mongoose-880000?style=for-the-badge&logo=mongoose&logoColor=white
[Mongoose-url]: https://mongoosejs.com/
[React-DOM]: https://img.shields.io/badge/React%20DOM-20232A?style=for-the-badge&logo=react&logoColor=61DAFB
[React-DOM-url]: https://react.dev/reference/react-dom
[React-Router]: https://img.shields.io/badge/React%20Router-CA4245?style=for-the-badge&logo=reactrouter&logoColor=white
[React-Router-url]: https://reactrouter.com/
[Express-Session]: https://img.shields.io/badge/Express%20Session-000000?style=for-the-badge
[Express-Session-url]: https://github.com/expressjs/session
[Connect-Mongo]: https://img.shields.io/badge/Connect%20Mongo-47A248?style=for-the-badge
[Connect-Mongo-url]: https://github.com/jdesboeufs/connect-mongo
[bcryptjs]: https://img.shields.io/badge/bcryptjs-338833?style=for-the-badge
[bcryptjs-url]: https://github.com/dcodeIO/bcrypt.js
[Sharp]: https://img.shields.io/badge/Sharp-99CC00?style=for-the-badge&logo=sharp&logoColor=white
[Sharp-url]: https://sharp.pixelplumbing.com/
[dotenv]: https://img.shields.io/badge/dotenv-ECD53F?style=for-the-badge&logo=dotenv&logoColor=black
[dotenv-url]: https://github.com/motdotla/dotenv
[Vite-React]: https://img.shields.io/badge/Vite%20React%20Plugin-646CFF?style=for-the-badge&logo=vite&logoColor=white
[Vite-React-url]: https://github.com/vitejs/vite-plugin-react
[Vite-SingleFile]: https://img.shields.io/badge/Vite%20SingleFile%20Plugin-646CFF?style=for-the-badge&logo=vite&logoColor=white
[Vite-SingleFile-url]: https://github.com/richardtallent/vite-plugin-singlefile
[Concurrently]: https://img.shields.io/badge/Concurrently-4B32C3?style=for-the-badge
[Concurrently-url]: https://github.com/open-cli-tools/concurrently
