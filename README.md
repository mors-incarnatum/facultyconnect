<a id="readme-top"></a>

[![Contributors][contributors-shield]][contributors-url]

<br />
<div align="center">
  <a href="https://github.com/mors-incarnatum/facultyconnect">
    <img src="client/public/favicon.svg" alt="FacultyConnect Logo" width="80" height="80">
  </a>

  <h3 align="center">FacultyConnect</h3>

  <p align="center">
    MERN-stack faculty consultation scheduling and availability management platform
  </p>
</div>

<!-- ABOUT THE PROJECT -->
## About The Project

**FacultyConnect** is a consultation booking and availability management web application for students and faculty. Students can browse faculty profiles, check live consultation slots, submit consultation requests, and manage appointment topics, while faculty members can publish consultation slots, manage weekly recurring schedules, and approve, decline, or complete consultation requests.

* **Live Deployment:** [https://facultyconnect-ykhj.onrender.com](https://facultyconnect-ykhj.onrender.com)
* **Security & Validation:** Passwords are salted and hashed with `bcryptjs` (cost factor `10`), authenticated sessions are persisted in MongoDB via `express-session` + `connect-mongo` (`HttpOnly`, `SameSite=Lax` cookies), and both client forms and Express API endpoints enforce strict input validation.
* **Dependencies & Libraries:** All NPM packages, workspace versions, and external third-party libraries/fonts are listed in-app on the **About & libraries** page (`/#/about`), linked from the landing page footer and workspace sidebar.

### Built With

* [![MongoDB][MongoDB]][MongoDB-url]
* [![Express.js][Express.js]][Express-url]
* [![React][React.js]][React-url]
* [![Node.js][Node.js]][Node-url]
* [![Vite][Vite]][Vite-url]
* [![Mongoose][Mongoose]][Mongoose-url]

<!-- PROJECT STRUCTURE -->
## Project Structure

```text
facultyconnect/
├── client/                   # React 19 + Vite frontend (http://localhost:3000)
│   ├── public/               # Static assets, avatars, and favicon
│   └── src/
│       ├── components/       # Reusable UI, layout, and calendar components
│       ├── hooks/            # Application state and API data hooks
│       ├── styles/           # Modular CSS stylesheets
│       ├── utils/            # API client, clock, formatting, validation, and enrollment helpers
│       └── views/            # Public, student, and faculty page views (including AboutPage)
├── server/                   # Express 5 + Mongoose backend (http://localhost:5000)
│   ├── config/               # MongoDB connection wrapper and Mongo session store setup
│   ├── controllers/          # CommonJS route controllers (GET queries & POST mutations)
│   ├── data/                 # Idempotent startup seeder and initialData.json fixtures
│   ├── middleware/           # Session authentication & role-guard middleware
│   ├── models/               # Mongoose schemas and discriminator models
│   ├── routes/               # Express API route definitions (/api)
│   ├── services/             # Appointment expiry, course-section sync, and schedule publishing
│   └── utils/                # Credential hashing, request validation, formatting, and projections
├── shared/                   # Shared schedule, class-section, and appointment policies
├── render.yaml               # Render Web Service Blueprint
└── package.json              # Root npm workspaces configuration
```

<!-- GETTING STARTED -->
## Getting Started

### Prerequisites

* Node.js &amp; npm
* [MongoDB](https://www.mongodb.com/) running locally on `mongodb://127.0.0.1:27017` or a MongoDB Atlas cluster URI

### Local Development

1. Clone the repo
   ```sh
   git clone https://github.com/mors-incarnatum/facultyconnect.git
   ```
2. Navigate to the repository root
   ```sh
   cd facultyconnect
   ```
3. Install NPM packages for all workspaces (`client` and `server`)
   ```sh
   npm install
   ```
4. Configure environment variables:
   * Copy `server/.env.example` to `server/.env` and set your MongoDB connection string and session secret:
     ```dotenv
     PORT=5000
     NODE_ENV=development
     MONGODB_URI=mongodb://127.0.0.1:27017/facultyconnect
     SESSION_SECRET=facultyconnect-dev-session-secret-change-me
     ```
   * Optionally copy `client/.env.example` to `client/.env` if you need custom Vite dev ports or proxy targets.
5. Ensure MongoDB is running, then start both the frontend and backend servers:
   ```sh
   npm run dev
   ```
   On first startup, the server automatically seeds MongoDB with sample users (with salted `bcryptjs` password hashes), faculty profiles, students, course sections, consultation slots, appointments, and weekly schedules if the database is empty.
6. Open `http://localhost:3000` in your browser.

### Single-Server Production Run (Local)

To build the React client and serve both the UI and `/api` from Express on port `5000`:

```sh
npm run build
npm start
```

Then open `http://localhost:5000`.

### Deployment (Render)

The repository includes a single-service Render Blueprint in `render.yaml` (branch `Phase-3`) that builds the React client and serves both the frontend and `/api` from the same origin:

1. Create a **Web Service** on [Render](https://render.com/) connected to this repository on branch `Phase-3` (or sync `render.yaml`).
2. Configure the service commands and health check:
   * **Build Command:** `npm install --include=dev && npm run build`
   * **Start Command:** `npm start`
   * **Health Check Path:** `/api/session`
3. Set the required environment variables in Render:
   * `NODE_ENV=production`
   * `TRUST_PROXY_HOPS=1`
   * `MONGODB_URI` — your MongoDB Atlas connection string (ensure Render's outbound IPs are allowed in Atlas Network Access)
   * `SESSION_SECRET` — a high-entropy secret string

### Demo Accounts

* **Student:** `alex_delacruz@dlsu.edu.ph` / `alex.delacruz#2026`
* **Faculty:** `sofia.santos@dlsu.edu.ph` / `sofia.santos#2026`

### Available Scripts

Run these from the repository root:

* `npm run dev` — Start both `client` (`:3000`) and `server` (`:5000`) concurrently
* `npm run build` — Build the production React bundle in `client/dist/`
* `npm run start` — Start the Express server (`server/index.js`), serving `/api` and `client/dist/`
* `npm run dev:test` — Start `client` (`:3001`) and `server` (`:5001`) in test mode

Additional workspace scripts:

* `npm run dev --workspace client` — Start only the Vite frontend (`http://localhost:3000`)
* `npm run dev --workspace server` — Start only the Express backend (`http://localhost:5000`)
* `npm run build:static --workspace client` — Build a single-file static bundle in `client/dist-static/index.html`
* `npm run preview --workspace client` — Preview the built client bundle

<!-- TEAM MEMBERS -->
## Team Members

* **Sean Marthy Arambulo** (`sean_arambulo@dlsu.edu.ph`)
* **Zachary Andre Cruz** (`zachary_andre_cruz@dlsu.edu.ph`)

<!-- TOP CONTRIBUTORS -->
## Top Contributors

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
