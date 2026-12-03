// Shared appointment policy values and rules used by the Node and React workspaces.
export const PENDING = 'pending';
export const CONFIRMED = 'confirmed';
export const DECLINED = 'declined';
export const COMPLETED = 'completed';
export const CANCELLED = 'cancelled';

export const STATUSES = Object.freeze([
    PENDING,
    CONFIRMED,
    COMPLETED,
    DECLINED,
    CANCELLED
]);

export const ACTIVE = Object.freeze([PENDING, CONFIRMED]);
const PENDING_TARGETS = [CONFIRMED, DECLINED];
const ENDED_TARGETS = [COMPLETED];
const FUTURE_CONFIRMED_TARGETS = [CANCELLED];
export const FACULTY_TRANSITION_TARGETS = Object.freeze([
    ...PENDING_TARGETS, ...ENDED_TARGETS, ...FUTURE_CONFIRMED_TARGETS
]);
export const AUTO_DECLINE_HOURS = 24;

const HOUR_MS = 60 * 60 * 1000;

export function requestDeadline(slotStartMs) {
    return slotStartMs - AUTO_DECLINE_HOURS * HOUR_MS;
}

export function isRequestOpen(slotStartMs, nowMs) {
    const deadline = requestDeadline(slotStartMs);
    if (!Number.isFinite(slotStartMs) || !Number.isFinite(deadline)) {
        return false;
    }
    if (!Number.isFinite(nowMs)) {
        return false;
    }
    return nowMs < deadline;
}

export function shouldAutoDecline(appointment, slotStartMs, nowMs, slotExists) {
    return Boolean(
        appointment
        && appointment.status === PENDING
        && slotExists
        && !isRequestOpen(slotStartMs, nowMs)
    );
}

export function facultyTransitions(status, conditions) {
    if (!conditions) {
        return [];
    }
    if (status === PENDING) {
        if (conditions.requestOpen) {
            return PENDING_TARGETS.slice();
        }
        return [];
    }
    if (status === CONFIRMED) {
        if (conditions.slotEnded) {
            return ENDED_TARGETS.slice();
        }
        if (conditions.slotFuture) {
            return FUTURE_CONFIRMED_TARGETS.slice();
        }
    }
    return [];
}
