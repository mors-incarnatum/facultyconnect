import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useAuthState, useFacultyDirectory } from './useApp.js';
import { getJson } from '../utils/api.js';
import { departments } from '../utils/presentation.js';

const SEARCH_DEBOUNCE_MS = 200;

export function useFacultyResults() {
    const { faculty } = useFacultyDirectory();
    const { user } = useAuthState();
    const [params, setParams] = useSearchParams();
    const rawQ = params.get('q') || '';
    const rawDept = params.get('dept') || '';
    const q = rawQ;
    const dept = rawDept;
    const queryError = rawQ.length > 100
        ? 'Search terms must be 100 characters or fewer.'
        : /[\u0000-\u001f\u007f]/.test(rawQ)
            ? 'Remove control characters from the search.'
            : (rawDept && !departments.includes(rawDept) ? 'Choose a valid department filter.' : '');
    const enrollmentKey = user && user.role === 'student'
        ? `${user.enrolledTerm || ''}:${(user.enrolledSectionIds || []).join(',')}`
        : '';
    const [results, setResults] = useState(faculty);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState('');
    const [settledRequestKey, setSettledRequestKey] = useState('');
    const [retryCount, setRetryCount] = useState(0);
    const queryKey = JSON.stringify([q.trim(), dept, enrollmentKey]);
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
        if (queryError) {
            setResults([]);
            setError(queryError);
            setLoading(false);
            setSettledRequestKey(requestKey);
            return function () { controller.abort(); };
        }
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
    }, [q, dept, enrollmentKey, requestKey, queryError]);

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
        queryError: queryError,
        retrySearch: retrySearch,
        params: params,
        setParams: setParams,
    };
}
