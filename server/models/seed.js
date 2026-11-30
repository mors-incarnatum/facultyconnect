// Database access goes through the shared wrapper.
const db = require('./db.js');
const User = require('./UserModel.js');
const Faculty = require('./FacultyModel.js');
const Student = require('./StudentModel.js');
const Appointment = require('./AppointmentModel.js');
const CourseSection = require('./CourseSectionModel.js');
const Schedule = require('./ScheduleModel.js');
const Slot = require('./SlotModel.js');
const format = require('../utils/format.js');

const initialFaculty = require('./initialFaculty.json');
const initialStudents = require('./initialStudents.json');
const initialAppointments = require('./initialAppointments.json');
const initialCourseSections = require('./initialCourseSections.json');
const initialSchedules = require('./initialSchedules.json');
const initialSlots = require('./initialSlots.json');

const weekdays = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

async function collectionHasRecords(model) {
    const records = await db.findMany(model, {}, '_id', { limit: 1, lean: true });
    return records.length > 0;
}

function weekdayOf(isoDate) {
    const parts = isoDate.split('-').map(Number);
    return weekdays[new Date(parts[0], parts[1] - 1, parts[2]).getDay()];
}

function resolveSeedSlotDate(today, slot) {
    const rawOffset = Number(slot.dayOffset);
    const offset = Number.isFinite(rawOffset) ? rawOffset : 0;
    let date = format.addDays(today, offset);

    if (weekdays.indexOf(slot.weekday) === -1) {
        return date;
    }

    const step = offset < 0 ? -1 : 1;
    for (let attempt = 0; attempt < 7; attempt++) {
        if (weekdayOf(date) === slot.weekday) {
            return date;
        }
        date = format.addDays(date, step);
    }

    return date;
}

function requireSeedRecords(records, collectionName) {
    if (!Array.isArray(records) || records.length === 0) {
        throw new Error('Seed data for ' + collectionName + ' must be a non-empty array.');
    }
}

async function seedCollection(model, records, collectionName) {
    if (await collectionHasRecords(model)) {
        console.log('Skipping ' + collectionName + ': collection already contains records.');
        return;
    }

    requireSeedRecords(records, collectionName);
    await db.insertMany(model, records);
    console.log('Seeded ' + records.length + ' records into ' + collectionName + '.');
}

async function seedUsers() {
    if (await collectionHasRecords(User)) {
        console.log('Skipping users: collection already contains records.');
        return;
    }

    requireSeedRecords(initialFaculty, 'faculty');
    requireSeedRecords(initialStudents, 'students');
    await db.insertMany(Faculty, initialFaculty);
    await db.insertMany(Student, initialStudents);
    console.log('Seeded faculty and student records into users.');
}

const seed = {
    seedIfEmpty: async function () {
        await seedUsers();
        await seedCollection(CourseSection, initialCourseSections, 'course sections');
        await seedCollection(Schedule, initialSchedules, 'schedules');
        if (await collectionHasRecords(Slot)) {
            console.log('Skipping slots: collection already contains records.');
        } else {
            requireSeedRecords(initialSlots, 'slots');
            const today = format.toIso(new Date());
            const slots = initialSlots.map(function (slot) {
                const record = Object.assign({}, slot, {
                    date: resolveSeedSlotDate(today, slot)
                });
                delete record.dayOffset;
                delete record.weekday;
                return record;
            });
            await db.insertMany(Slot, slots);
            console.log('Seeded ' + slots.length + ' records into slots.');
        }
        await seedCollection(Appointment, initialAppointments, 'appointments');
    }
};

module.exports = seed;
