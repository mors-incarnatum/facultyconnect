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

2. Set `MONGODB_URI` and `MONGODB_DB_NAME` in `server/.env`. Here’s an example for a local replica set named `rs0`.

   ```dotenv
   MONGODB_URI=mongodb://127.0.0.1:27017/?replicaSet=rs0
   MONGODB_DB_NAME=facultyconnect_dev
   ```

   Set `SESSION_SECRET` to keep sessions valid across local server restarts. If you’re starting with an empty database, prepare the [sample accounts](#local-sample-accounts) before continuing.

3. Start the app.

   ```sh
   npm run dev
   ```

   Open [FacultyConnect on port 3000](http://localhost:3000). Vite forwards requests under `/api` to Express on port 5000.

### Serve the built app locally

Build the React app and start Express to serve the frontend and `/api` on port 5000.

```sh
npm run build
npm start
```

Open [FacultyConnect on port 5000](http://localhost:5000).

### Deployment

The project adopted separate frontend and backend components to meet the course’s architecture requirement. The initial Phase 3 setup served both the built React app and `/api` from one Express service on Render. The Phase 3 release published the React frontend to Vercel and kept the Express service on Render.

Vercel builds the app from `client/` and forwards requests under `/api` to Render. The rewrite keeps sign-in and session requests on the app’s origin, so the browser sends the session cookie there. Express handles authentication and stores session data in MongoDB. [Vercel configuration](client/vercel.json)

Render deployed the `Phase-3` branch as a Node.js web service. Express stays running to handle requests and expire pending consultations on schedule. The Render Blueprint builds the app, starts Express with `npm start`, and uses `/api/session` as the health check. Express can also serve the frontend when the client build is present. [Render Blueprint](render.yaml)

The release used a fresh MongoDB database and kept the previous database available for rollback. On first startup, the seed inserted the sample accounts and related records in one transaction so they would commit together. [Startup seeding](server/data/seed.js)

### Local sample accounts

On first startup with an empty database, Express loads the sample records. Save a private JSON file at `server/data/.seed-password-hashes.json` first. It needs one separately salted bcrypt hash at cost 10 for each student and faculty ID. [Sample records](server/data/initialData.json)

<details>
<summary>Generate local sample credentials</summary>

Run `node` from the repository root and enter the following code in the Node.js prompt. It creates the hash file and prints a password for your local sample accounts.

```js
const { writeFileSync } = require('node:fs');
const { randomBytes } = require('node:crypto');
const { hashSync } = require('bcryptjs');
const fixtures = require('./server/data/initialData.json');
const password = randomBytes(18).toString('base64url');
const users = fixtures.initialFaculty.concat(fixtures.initialStudents);
const entries = users.map(({ id }) => [id, hashSync(password, 10)]);
const hashes = Object.fromEntries(entries);
const file = 'server/data/.seed-password-hashes.json';
writeFileSync(file, JSON.stringify(hashes), { flag: 'wx' });
console.log(password);
```

Enter `.exit` to close the prompt. After seeding, sign in with an email from the sample records and the generated password.

</details>

### Available scripts

Run these commands from the repository root.

* `npm run dev` starts Vite on port 3000 and Express on port 5000.
* `npm run dev:test` starts Vite on port 3001 and Express on port 5001. It uses the `facultyconnect_test` database on your configured MongoDB host. Use a disposable local instance or a dedicated test host.
* `npm run lint` runs the code checks.
* `npm run build` runs the checks and builds the app in `client/dist/`.
* `npm start` starts Express and serves the built app if it’s available.

Run an individual workspace command when you only need one part of the app.

* `npm run dev --workspace client` starts Vite.
* `npm run dev --workspace server` starts Express.
* `npm run build:static --workspace client` builds a single HTML file in `client/dist-static/`. Sign-in and booking still need the Express server.
* `npm run preview --workspace client` previews the built frontend.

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
