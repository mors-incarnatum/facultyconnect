// import module `database` from `../models/db.js`
const db = require('../models/db.js');

// import User Mongoose model and shared projections from `../models/`
const User = require('../models/UserModel.js');
const constants = require('../models/constants.js');

// exclude password, Mongoose version key, and profile-only prose from session lookups
const USER_PROJECTION = constants.USER_SUMMARY_PROJECTION;

/*
    defines an object which contains functions executed as callback
    of each route for general application session lookup and login
*/
const controller = {

    /*
        executed when client requests `/favicon.ico`
        returns HTTP 204 No Content
    */
    getFavicon: function (req, res) {
        res.status(204).end();
    },

    /*
        executed when client requests `GET /api/users/:id`
        retrieves a single user document from MongoDB for live session restoration
    */
    getUserById: async function (req, res) {
        try {
            var id = typeof req.params.id === 'string' ? req.params.id.trim() : '';
            if (!id) {
                return res.status(400).send({
                    ok: false,
                    error: 'User ID is required.'
                });
            }

            var result = await db.findOne(User, { id: id }, USER_PROJECTION);
            if (result != null) {
                return res.send({
                    ok: true,
                    user: result
                });
            }

            return res.status(404).send({
                ok: false,
                error: 'Account not found.'
            });
        } catch (err) {
            console.error('Error loading user account:', err);
            return res.status(500).send({
                ok: false,
                error: 'Unable to load account details from the database.'
            });
        }
    },

    /*
        executed when client submits `POST /api/login`
        queries the `users` collection by email, verifies the password, and returns the matched persona
    */
    postLogin: async function (req, res) {
        try {
            // normalize email and password from req.body
            var body = req.body || {};
            var email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
            var password = typeof body.password === 'string' ? body.password : '';
            if (!email || !password) {
                return res.send({
                    ok: false,
                    error: 'Enter your email address and password.'
                });
            }

            // find a single user matching the email address, including `pw` for verification
            var result = await db.findOne(User, { email: email }, '+pw -__v -bio -education -consultationStyle');

            if (result != null && result.pw === password) {
                var userObj = typeof result.toObject === 'function' ? result.toObject() : Object.assign({}, result);
                delete userObj.pw;
                return res.send({
                    ok: true,
                    role: userObj.role,
                    user: userObj
                });
            }

            return res.send({
                ok: false,
                error: 'Invalid email address or password.'
            });
        } catch (err) {
            console.error('Error during login:', err);
            return res.status(500).send({
                ok: false,
                error: 'Unable to sign in right now.'
            });
        }
    }

};

/*
    exports the object `controller` (defined above)
    when another script exports from this file
*/
module.exports = controller;
