const initialData = require('./initialData.json');

// Historical seed snapshots used sample.<name>@dlsu.edu.ph for these stable
// fixture IDs before the current canonical addresses were introduced.
const HISTORICAL_SAMPLE_FIXTURE_IDS = new Set([
    'f1', 'f2', 'f3', 'f4', 'f5', 'f6',
    's1', 's2', 's3', 's4', 's5'
]);

function fixtureIdentityFilters() {
    const groups = [
        { role: 'faculty', records: initialData.initialFaculty || [] },
        { role: 'student', records: initialData.initialStudents || [] }
    ];
    const filters = [];

    groups.forEach(function (group) {
        group.records.forEach(function (record) {
            if (typeof record.id !== 'string' || !record.id
                || typeof record.email !== 'string' || !record.email.trim()) {
                return;
            }

            const currentEmail = record.email.trim().toLowerCase();
            filters.push({ id: record.id, role: group.role, email: currentEmail });

            if (HISTORICAL_SAMPLE_FIXTURE_IDS.has(record.id)) {
                const emailParts = currentEmail.split('@');
                if (emailParts.length === 2) {
                    filters.push({
                        id: record.id,
                        role: group.role,
                        email: 'sample.' + emailParts[0].replace(/_/g, '.') + '@' + emailParts[1]
                    });
                }
            }
        });
    });

    return filters;
}

module.exports = {
    fixtureIdentityFilters: fixtureIdentityFilters
};
