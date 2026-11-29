import { useCallback, useMemo } from 'react';
import { useParams } from 'react-router-dom';
import { useApp } from './useApp.js';

function slotSortKey(record) {
    if (!record || !record.slot) {
        return '';
    }
    return `${record.slot.date || ''}${record.slot.start || ''}`;
}

export function useDetailed() {
    const { getSlot, getFaculty, getStudent } = useApp();
    return useCallback(function (appointment) {
        if (!appointment) {
            return null;
        }
        const slot = getSlot(appointment.slotId) || null;
        return Object.assign({}, appointment, {
            slot: slot,
            faculty: getFaculty(slot ? slot.facultyId : undefined),
            student: getStudent(appointment.studentId),
        });
    }, [getSlot, getFaculty, getStudent]);
}

export function useFacultyRecords() {
    const { user, appointments, getSlot } = useApp();
    const detail = useDetailed();
    return useMemo(function () {
        if (!user || user.role !== 'faculty') {
            return [];
        }
        return appointments
            .filter(function (a) {
                const slot = getSlot(a.slotId);
                return Boolean(slot && slot.facultyId === user.id);
            })
            .map(detail)
            .filter(function (record) {
                return Boolean(record && record.slot);
            })
            .sort(function (a, b) {
                return slotSortKey(a).localeCompare(slotSortKey(b));
            });
    }, [user, appointments, getSlot, detail]);
}

export function useStudentRecords() {
    const { user, appointments, getSlot } = useApp();
    const detail = useDetailed();
    return useMemo(function () {
        if (!user || user.role !== 'student') {
            return [];
        }
        return appointments
            .filter(function (appointment) {
                return appointment.studentId === user.id && Boolean(getSlot(appointment.slotId));
            })
            .map(detail)
            .filter(function (record) {
                return Boolean(record && record.slot);
            })
            .sort(function (a, b) {
                return slotSortKey(a).localeCompare(slotSortKey(b));
            });
    }, [user, appointments, getSlot, detail]);
}

export function useAppointment() {
    const { id } = useParams();
    const { user, getAppointment, getSlot } = useApp();
    const detail = useDetailed();
    const appointment = getAppointment(id);
    if (!appointment) {
        return null;
    }
    const slot = getSlot(appointment.slotId);
    if (!slot) {
        return null;
    }
    const ownsAppointment = user && user.role === 'student'
        ? appointment.studentId === user.id
        : Boolean(user && user.role === 'faculty' && slot.facultyId === user.id);
    return ownsAppointment ? detail(appointment) : null;
}
