function attach(AppointmentSchema) {
    AppointmentSchema.pre('validate', function () {
        if (this.autoDeclined && this.status !== 'declined') {
            this.invalidate('autoDeclined', 'Only declined appointments can be marked autoDeclined.');
        }
    });
}

module.exports = { attach: attach };
