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
│       ├── utils/            # API client, clock, formatting, and enrollment helpers
│       └── views/            # Public, student, and faculty page views
├── server/                   # Express + Mongoose backend (http://localhost:5000)
│   ├── controllers/          # CommonJS route controllers (GET queries & POST mutations)
│   ├── models/               # Mongoose schemas, db wrapper, seed data, and expiry helper
│   ├── routes/               # Express API route definitions (/api)
│   └── utils/                # Shared formatting, clock, and serialization helpers
└── package.json              # Root npm workspaces configuration
```

<!-- GETTING STARTED -->
## Getting Started

### Prerequisites

* Node.js &amp; npm
* [MongoDB](https://www.mongodb.com/) running locally on `mongodb://127.0.0.1:27017` (or a custom `MONGODB_URI`)

### Installation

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
4. Configure environment variables (optional if using defaults):
   * Copy `server/.env.example` to `server/.env`:
     ```dotenv
     PORT=5000
     API_PREFIX=/api
     CORS_ORIGIN=http://localhost:3000
     MONGODB_URI=mongodb://127.0.0.1:27017/facultyconnect
     ```
   * Copy `client/.env.example` to `client/.env`:
     ```dotenv
     VITE_CLIENT_PORT=3000
     VITE_API_PREFIX=/api
     VITE_API_TARGET=http://localhost:5000
     VITE_API_BASE_URL=/api
     ```
5. Ensure MongoDB is running, then start both the frontend and backend servers
   ```sh
   npm run dev
   ```
   On first startup, the server automatically seeds MongoDB with sample users, faculty profiles, students, consultation slots, appointments, and weekly schedules if the database is empty.
6. Open `http://localhost:3000` in your browser.

### Demo Accounts

* **Student:** `sample.alex.delacruz@dlsu.edu.ph` (any non-empty password)
* **Faculty:** `sample.sofia.santos@dlsu.edu.ph` (any non-empty password)

### Available Scripts

Run these from the repository root:

* `npm run dev` — Start both `client` (`:3000`) and `server` (`:5000`) concurrently
* `npm run build` — Build the production React bundle in `client/dist/`
* `npm run start` — Start the Express backend server (`server/index.js`)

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
