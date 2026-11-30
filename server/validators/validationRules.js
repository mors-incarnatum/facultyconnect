// Validation patterns for ISO dates (YYYY-MM-DD) and 24-hour times (HH:MM).
var DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;
var TIME_REGEX = /^(?:[01]\d|2[0-3]):[0-5]\d$/;

// Zero-padded time and date strings compare accurately lexicographically.
function isValidTimeRange(start, end) {
    return Boolean(start && end && start < end);
}

function isValidDateRange(start, end) {
    return Boolean(start && end && start <= end);
}

module.exports = {
    DATE_REGEX: DATE_REGEX,
    TIME_REGEX: TIME_REGEX,
    isValidTimeRange: isValidTimeRange,
    isValidDateRange: isValidDateRange
};
