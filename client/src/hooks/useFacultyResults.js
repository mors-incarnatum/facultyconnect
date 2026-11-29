import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useApp } from './useApp.js';
import { getJson } from '../utils/api.js';

const SEARCH_DEBOUNCE_MS = 200;

export function useFacultyResults() {
    const { faculty, user } = useApp();
    const [params, setParams] = useSearchParams();
    const q = params.get('q') || '';
    const dept = params.get('dept') || '';
    const studentId = user && user.role === 'student' ? user.id : '';
    const enrollmentKey = user && user.role === 'student'
        ? `${user.enrolledTerm || ''}:${(user.enrolledSectionIds || []).join(',')}`
        : '';
    const [results, setResults] = useState(faculty);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState('');
    const prevRef = useRef({ initialized: false, dept: dept, enrollmentKey: enrollmentKey });

    useEffect(function () {
        const controller = new AbortController();
        const isInitial = !prevRef.current.initialized;
        const deptChanged = prevRef.current.dept !== dept;
        const enrollmentChanged = prevRef.current.enrollmentKey !== enrollmentKey;
        prevRef.current = { initialized: true, dept: dept, enrollmentKey: enrollmentKey };

        const queryObj = {};
        if (q.trim()) {
            queryObj.q = q.trim();
        }
        if (dept) {
            queryObj.dept = dept;
        }
        if (studentId) {
            queryObj.studentId = studentId;
        }
        const queryString = new URLSearchParams(queryObj).toString();
        const suffix = queryString ? `?${queryString}` : '';

        async function searchFaculty() {
            setLoading(true);
            setError('');
            const res = await getJson(`/faculty${suffix}`, { signal: controller.signal });
            if (res.aborted) {
                return;
            }
            if (res.ok && Array.isArray(res.data)) {
                setResults(res.data);
            } else {
                setResults([]);
                setError(res.error || 'Unable to load faculty directory.');
            }
            setLoading(false);
        }

        const delay = isInitial || deptChanged || enrollmentChanged ? 0 : SEARCH_DEBOUNCE_MS;
        const timer = delay > 0 ? setTimeout(searchFaculty, delay) : null;
        if (delay === 0) {
            searchFaculty();
        }

        return function () {
            if (timer) {
                clearTimeout(timer);
            }
            controller.abort();
        };
    }, [q, dept, studentId, enrollmentKey]);

    return {
        q: q,
        dept: dept,
        results: results,
        loading: loading,
        error: error,
        params: params,
        setParams: setParams,
    };
}
