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

## About The Project

**FacultyConnect** is a CBAPDEV Phase 3 web application for scheduling consultations between students and faculty.

- **Students** manage course enrollment, browse faculty profiles, and see enrolled classes alongside consultation availability in the week and agenda views. They can request course-specific consultations for enrolled sections or general consultations with faculty who opt in. Students can track appointments, edit or remove consultation topics, and cancel eligible appointments.
- **Faculty** manage their teaching load, draft and publish weekly availability, and manage individual consultation slots. They can opt in to general consultations and approve, decline, or complete consultation requests.
- **Accounts** support registration, profile and password changes, and profile photo uploads. Faculty photos are public. A student photo is available to the student and faculty with a linked consultation.

The React client and Express API share booking and scheduling rules. The API validates input, enforces role and record access, and stores bcrypt password hashes and session records in MongoDB. Session cookies are HTTP-only and use `SameSite=Lax` and the `Secure` flag in production. The **About & libraries** page (`/#/about`) lists the project's packages and third-party assets.

### Built With

* [![MongoDB][MongoDB]][MongoDB-url]
* [![Express.js][Express.js]][Express-url]
* [![React][React.js]][React-url]
* [![Node.js][Node.js]][Node-url]
* [![Vite][Vite]][Vite-url]
* [![Mongoose][Mongoose]][Mongoose-url]

## Project Structure

| Path | Contents |
| --- | --- |
| [`client/`](client/) | React 19, React Router, and Vite. Includes the public pages and the student and faculty workspaces. |
| [`server/`](server/) | Express 5 JSON API, Mongoose models, MongoDB-backed sessions, and sample data initialization. |
| [`shared/`](shared/) | Rules for enrollment, scheduling, availability, and appointments used by the client and server. |
| [`scripts/`](scripts/) | Static checks for conditionals and predicates. |

## Getting Started

### Prerequisites

- Node.js 22.12 or newer and npm.
- A transaction-capable MongoDB deployment, such as MongoDB Atlas or a local replica set. Startup seeding and academic profile updates use transactions. [MongoDB transaction requirements](https://www.mongodb.com/docs/manual/core/transactions/)

### Local Development

1. Clone the repository and install both workspaces from the repository root.

   ```sh
   git clone https://github.com/mors-incarnatum/facultyconnect.git
   cd facultyconnect
   npm ci
   ```

2. Create `server/.env` and set `MONGODB_URI` and `MONGODB_DB_NAME` for your development database. For a local replica set named `rs0` on port 27017, use the following settings.

   ```dotenv
   MONGODB_URI=mongodb://127.0.0.1:27017/?replicaSet=rs0
   MONGODB_DB_NAME=facultyconnect_dev
   ```

   Set `SESSION_SECRET` if you want local sessions to survive server restarts. The development server otherwise generates a new secret each time it starts.

3. If your database is empty, prepare the [local sample accounts](#local-sample-accounts) before starting the server.

4. Start both workspaces.

   ```sh
   npm run dev
   ```

   Open [the Vite client](http://localhost:3000). Vite proxies `/api` to Express on port 5000. The [backend console](http://localhost:5000/console) shows service status and local activity.

### Local Sample Accounts

On an empty database, the server inserts the fixtures from [`server/data/initialData.json`](server/data/initialData.json) in one transaction. The fixtures include faculty, students, course sections, schedules, slots, and appointments. The seed skips databases that already contain application data.

The seeder expects a private JSON file keyed by fixture user ID, with one separately salted bcrypt cost-10 hash per student and faculty account. It uses `server/data/.seed-password-hashes.json` by default on a local machine. Set `SEED_PASSWORD_HASH_FILE` to use another file.

To generate sample credentials for an isolated local database, run `node` from the repository root and enter these lines in the Node REPL.

```js
const { writeFileSync } = require('node:fs');
const { randomBytes } = require('node:crypto');
const { hashSync } = require('bcryptjs');
const { initialFaculty, initialStudents } = require('./server/data/initialData.json');
const localPassword = randomBytes(18).toString('base64url');
const users = [...initialFaculty, ...initialStudents];
const hashes = Object.fromEntries(users.map(({ id }) => [id, hashSync(localPassword, 10)]));
writeFileSync('server/data/.seed-password-hashes.json', JSON.stringify(hashes), { flag: 'wx' });
console.log(localPassword);
```

Enter `.exit` to leave the REPL. After seeding, sign in using any fixture email and the generated local password. The hash file is ignored by Git.

### Available Scripts

Run these commands from the repository root.

| Command | Purpose |
| --- | --- |
| `npm run dev` | Start the Vite client on port 3000 and Express on port 5000. |
| `npm run dev:test` | Start the client on port 3001 and Express on port 5001. The server selects `facultyconnect_test` on the configured `MONGODB_URI`. Use a disposable local MongoDB instance or a dedicated test host. |
| `npm run lint` | Check the source for ternary expressions, complex conditionals, and predicate rules. |
| `npm run build` | Run lint and build the standard React bundle into `client/dist/`. |
| `npm start` | Start Express. After a build, serve the React app and `/api` from port 5000 by default. |
| `npm run dev --workspace client` | Start Vite on its own. |
| `npm run dev --workspace server` | Start Express on its own. |
| `npm run build:static --workspace client` | Build a single HTML file in `client/dist-static/`. App features still use the API. |
| `npm run preview --workspace client` | Preview the built client bundle. |

## Deployment

- **Vercel frontend.** [`client/vercel.json`](client/vercel.json) forwards same-origin `/api` requests to Render and sends frontend routes to the React entry point. [FacultyConnect on Vercel](https://facultyconnect-kappa.vercel.app/)
- **Render backend.** [`render.yaml`](render.yaml) defines a Node web service on `Phase-3`. It installs dependencies and runs `npm run build`, starts Express with `npm start`, and uses `/api/session` as its health check. Express can serve the built client from the same origin. [FacultyConnect on Render](https://facultyconnect-ykhj.onrender.com/)
- **Deployment configuration.** Set `MONGODB_URI` for the Render service. The Blueprint sets `MONGODB_DB_NAME` and generates `SESSION_SECRET`. If you set the session secret manually, use a high-entropy value of at least 32 UTF-8 bytes. For an empty Render database, provide the fixture hashes as a private secret file named `seed-password-hashes.json` or point `SEED_PASSWORD_HASH_FILE` at the provisioned file.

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
