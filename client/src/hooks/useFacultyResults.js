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
    const [settledRequestKey, setSettledRequestKey] = useState('');
    const [retryCount, setRetryCount] = useState(0);
    const queryKey = JSON.stringify([q.trim(), dept, studentId, enrollmentKey]);
    const [queryGeneration, setQueryGeneration] = useState(function () {
        return { key: queryKey, value: 0 };
    });
    let generation = queryGeneration.value;
    if (queryGeneration.key !== queryKey) {
        generation += 1;
        setQueryGeneration({ key: queryKey, value: generation });
    }
    const requestKey = JSON.stringify([queryKey, generation, retryCount]);
    const stale = settledRequestKey !== requestKey;
    const prevRef = useRef({ initialized: false, dept: dept, enrollmentKey: enrollmentKey });

    useEffect(function () {
        const controller = new AbortController();
        const isInitial = !prevRef.current.initialized;
        const deptChanged = prevRef.current.dept !== dept;
        const enrollmentChanged = prevRef.current.enrollmentKey !== enrollmentKey;
        prevRef.current = { initialized: true, dept: dept, enrollmentKey: enrollmentKey };
        setError('');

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
            const res = await getJson(`/faculty${suffix}`, { signal: controller.signal });
            if (res.aborted || controller.signal.aborted) {
                return;
            }
            if (res.ok && Array.isArray(res.data)) {
                setResults(res.data);
            } else {
                setResults([]);
                setError(res.error || 'Unable to load faculty directory.');
            }
            setSettledRequestKey(requestKey);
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
    }, [q, dept, studentId, enrollmentKey, requestKey]);

    function retrySearch() {
        setRetryCount(function (current) { return current + 1; });
    }

    return {
        q: q,
        dept: dept,
        results: results,
        loading: loading,
        stale: stale,
        error: error,
        retrySearch: retrySearch,
        params: params,
        setParams: setParams,
    };
}
