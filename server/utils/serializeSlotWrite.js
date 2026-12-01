// Serializes overlapping slot workflows within this Node.js process. This is
// intentionally process-local; it does not coordinate multiple server workers.
const keyTails = new Map();

module.exports = function serializeSlotWrite(keys, work) {
    if (!Array.isArray(keys) || typeof work !== 'function') {
        throw new TypeError('serializeSlotWrite requires an array of keys and a work function.');
    }

    // De-duplicate and sort keys so every caller reserves overlapping key sets
    // in the same order and unrelated faculties can proceed independently.
    if (keys.some(function (key) { return typeof key !== 'string' || key.length === 0; })) {
        throw new TypeError('serializeSlotWrite keys must be non-empty strings.');
    }
    const orderedKeys = Array.from(new Set(keys)).sort();
    if (orderedKeys.length === 0) {
        throw new TypeError('serializeSlotWrite requires at least one key.');
    }
    const previous = orderedKeys.map(function (key) {
        return keyTails.get(key) || Promise.resolve();
    });

    const operation = Promise.all(previous).then(work);
    const settled = operation.catch(function () {});

    orderedKeys.forEach(function (key) {
        keyTails.set(key, settled);
    });

    // Always release keys after success or failure, and only remove a tail if
    // no later operation has already queued behind this one.
    settled.then(function () {
        orderedKeys.forEach(function (key) {
            if (keyTails.get(key) === settled) keyTails.delete(key);
        });
    });

    return operation;
};
