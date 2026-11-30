// import module mongoose
const mongoose = require('mongoose');
const path = require('path');
const dotenv = require('dotenv');
dotenv.config({ path: path.resolve(__dirname, '../.env') });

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
    }

};

/*
    exports the object `database` (defined above)
    when another script exports from this file
*/
module.exports = database;
