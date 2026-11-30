var validationRules = require('./validationRules.js');

function attach(ScheduleSchema) {
    ScheduleSchema.pre('validate', function () {
        var seenDays = new Set();
        var weekly = Array.isArray(this.weekly) ? this.weekly : [];

        for (var r = 0; r < weekly.length; r++) {
            var row = weekly[r];
            if (!row) {
                continue;
            }

            if (seenDays.has(row.day)) {
                this.invalidate('weekly.' + r + '.day', 'Duplicate weekly row for ' + row.day + '.');
            }
            seenDays.add(row.day);

            var intervals = Array.isArray(row.intervals) ? row.intervals : [];
            for (var i = 0; i < intervals.length; i++) {
                var interval = intervals[i];
                if (interval && interval.start && interval.end &&
                    !validationRules.isValidTimeRange(interval.start, interval.end)) {
                    this.invalidate(
                        'weekly.' + r + '.intervals.' + i + '.end',
                        'Interval end time must be after start time.'
                    );
                }
            }

            if (!row.enabled) {
                continue;
            }

            if (intervals.length === 0) {
                this.invalidate('weekly.' + r + '.intervals', row.day + ' must include at least one interval when enabled.');
                continue;
            }

            var sorted = intervals.slice().sort(function (a, b) {
                return String(a.start || '').localeCompare(String(b.start || ''));
            });
            for (var j = 1; j < sorted.length; j++) {
                if (sorted[j].start < sorted[j - 1].end) {
                    this.invalidate(
                        'weekly.' + r + '.intervals',
                        'Overlapping intervals on ' + row.day + '.'
                    );
                    break;
                }
            }
        }

        var exceptions = Array.isArray(this.exceptions) ? this.exceptions : [];
        for (var e = 0; e < exceptions.length; e++) {
            var range = exceptions[e];
            if (range && range.start && range.end &&
                !validationRules.isValidDateRange(range.start, range.end)) {
                this.invalidate('exceptions.' + e + '.end', 'Exception end date must be on or after start date.');
            }
        }
    });
}

module.exports = { attach: attach };
