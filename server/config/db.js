// import module mongoose
const mongoose = require('mongoose');

// FacultyConnect MongoDB database connection URL
const url = process.env.MONGODB_URI;

// defines an object which contains necessary database functions
const database = {

    /*
        connects to database
    */
    connect: async function (options) {
        let dbName = process.env.MONGODB_DB_NAME;
        if (process.env.NODE_ENV === 'test' || !dbName) {
            dbName = 'facultyconnect_test';
        }
        const connectionOptions = Object.assign({}, options, { dbName: dbName });
        await mongoose.connect(url, connectionOptions);
        console.log('Connected to MongoDB database: ' + mongoose.connection.name);
    },

    disconnect: async function () {
        await mongoose.disconnect();
    },

    transaction: async function (work) {
        return await mongoose.connection.transaction(work, {
            readPreference: 'primary',
            readConcern: { level: 'snapshot' },
            writeConcern: { w: 'majority' }
        });
    },

    /*
        inserts a single `doc` to the database based on the model `model`
    */
    insertOne: async function (model, doc, options) {
        if (options) {
            const [created] = await model.create([doc], options);
            return created;
        }
        return await model.create(doc);
    },

    /*
        inserts multiple `docs` to the database based on the model `model`
    */
    insertMany: async function (model, docs, options) {
        return await model.insertMany(docs, options);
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
    deleteOne: async function (model, conditions, options) {
        return await model.deleteOne(conditions, options);
    },

    /*
        deletes multiple documents based on the model `model`
        filtered by the object `conditions`
    */
    deleteMany: async function (model, conditions, options) {
        return await model.deleteMany(conditions, options);
    }

};

/*
    exports the object `database` (defined above)
    when another script exports from this file
*/
module.exports = database;
