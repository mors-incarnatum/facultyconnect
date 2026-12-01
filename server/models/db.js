// import module mongoose
const mongoose = require('mongoose');
const crypto = require('node:crypto');

// FacultyConnect MongoDB database connection URL
const url = process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/facultyconnect';

// defines an object which contains necessary database functions
const database = {

    /*
        connects to database
    */
    connect: async function () {
        await mongoose.connect(url, process.env.NODE_ENV === 'test' ? { dbName: 'facultyconnect_test' } : {});
        console.log('Connected to MongoDB database: ' + mongoose.connection.name);
    },

    /*
        closes the active connection when a one-shot database command finishes
    */
    disconnect: async function () {
        await mongoose.disconnect();
    },

    /*
        ensures a model's declared indexes exist before it is used
    */
    ensureIndexes: async function (model) {
        return await model.createIndexes();
    },

    /*
        inserts a single `doc` to the database based on the model `model`
    */
    insertOne: async function (model, doc) {
        return await model.create(doc);
    },

    /*
        inserts multiple `docs` to the database based on the model `model`
    */
    insertMany: async function (model, docs) {
        return await model.insertMany(docs);
    },

    /*
        searches for a single document based on the model `model`
        filtered through the object `query`
        limits the fields returned based on the string `projection`
        passes optional mongoose query options in `options`
    */
    findOne: async function (model, query, projection, options) {
        return await model.findOne(query, projection, options);
    },

    /*
        searches for multiple documents based on the model `model`
        filtered through the object `query`
        limits the fields returned based on the string `projection`
        passes optional mongoose query options in `options`
    */
    findMany: async function (model, query, projection, options) {
        return await model.find(query, projection, options);
    },

    /*
        atomically consumes a shared fixed-window counter without exceeding its limit
    */
    consumeFixedWindow: async function (model, keyHash, windowMs, maxCount, now) {
        const startedAt = now || new Date();
        const cutoff = new Date(startedAt.getTime() - windowMs);
        const expiresAt = new Date(startedAt.getTime() + windowMs * 2);

        for (let attempt = 0; attempt < 3; attempt++) {
            const activeDoc = await model.findOneAndUpdate(
                {
                    keyHash: keyHash,
                    windowStartedAt: { $gt: cutoff },
                    count: { $lt: maxCount }
                },
                { $inc: { count: 1 } },
                { new: true, runValidators: true }
            );
            if (activeDoc) {
                return {
                    count: activeDoc.count,
                    windowStartedAt: activeDoc.windowStartedAt,
                    consumed: true
                };
            }

            const cappedDoc = await model.findOne(
                { keyHash: keyHash, windowStartedAt: { $gt: cutoff } },
                'count windowStartedAt'
            );
            if (cappedDoc) {
                return {
                    count: cappedDoc.count,
                    windowStartedAt: cappedDoc.windowStartedAt,
                    consumed: false
                };
            }

            const resetDoc = await model.findOneAndUpdate(
                { keyHash: keyHash, windowStartedAt: { $lte: cutoff } },
                { $set: { windowStartedAt: startedAt, count: 1, expiresAt: expiresAt } },
                { new: true, runValidators: true }
            );
            if (resetDoc) {
                return {
                    count: resetDoc.count,
                    windowStartedAt: resetDoc.windowStartedAt,
                    consumed: true
                };
            }

            try {
                const insertedDoc = await model.create({
                    keyHash: keyHash,
                    windowStartedAt: startedAt,
                    count: 1,
                    expiresAt: expiresAt
                });
                return {
                    count: insertedDoc.count,
                    windowStartedAt: insertedDoc.windowStartedAt,
                    consumed: true
                };
            } catch (err) {
                if (!err || err.code !== 11000 || attempt === 2) throw err;
                await new Promise(function (resolve) {
                    setTimeout(resolve, 10 * (attempt + 1));
                });
            }
        }

        throw new Error('Unable to consume the shared fixed-window counter.');
    },

    /*
        updates the value defined in the object `update`
        on a single document based on the model `model`
        filtered by the object `filter`
    */
    updateOne: async function (model, filter, update, options) {
        var opts = Object.assign({ runValidators: true }, options);
        return await model.updateOne(filter, update, opts);
    },

    /*
        updates the value defined in the object `update`
        on multiple documents based on the model `model`
        filtered by the object `filter`
    */
    updateMany: async function (model, filter, update, options) {
        var opts = Object.assign({ runValidators: true }, options);
        return await model.updateMany(filter, update, opts);
    },

    /*
        deletes a single document based on the model `model`
        filtered by the object `conditions`
    */
    deleteOne: async function (model, conditions) {
        return await model.deleteOne(conditions);
    },

    /*
        deletes multiple documents based on the model `model`
        filtered by the object `conditions`
    */
    deleteMany: async function (model, conditions) {
        return await model.deleteMany(conditions);
    },

    /*
        derives an application-specific key from the session secret for rate-limit identifiers
    */
    deriveRateLimitKey: function (scope, kind, value) {
        const secret = process.env.SESSION_SECRET;
        if (typeof secret !== 'string' || !secret) {
            throw new Error('Rate-limit key configuration is unavailable.');
        }
        const key = Buffer.from(crypto.hkdfSync(
            'sha256',
            Buffer.from(secret, 'utf8'),
            Buffer.from('facultyconnect-rate-limit-v1', 'utf8'),
            Buffer.from('rate-limit-record-key', 'utf8'),
            32
        ));
        return crypto.createHmac('sha256', key)
            .update(scope + '\0' + kind + '\0' + value, 'utf8')
            .digest('hex');
    }

};

/*
    exports the object `database` (defined above)
    when another script exports from this file
*/
module.exports = database;
