import { useCallback, useEffect, useRef } from 'react';
import { getJson, postJson } from './api.js';
import { accountFailure, isInvalidAccountResponse } from './accountResponse.js';

export function usePublicAccountRequests() {
    const checkControllerRef = useRef(null);
    const checkSeqRef = useRef(0);

    useEffect(function () {
        return function () {
            if (checkControllerRef.current) {
                checkControllerRef.current.abort();
            }
        };
    }, []);

    const checkEmail = useCallback(async function (email) {
        const trimmed = typeof email === 'string'
            ? email.trim().toLowerCase()
            : '';
        if (checkControllerRef.current) {
            checkControllerRef.current.abort();
        }
        if (!trimmed) {
            return { available: null };
        }
        const controller = new AbortController();
        checkControllerRef.current = controller;
        const seq = ++checkSeqRef.current;
        const queryString = new URLSearchParams({ email: trimmed }).toString();
        const res = await getJson(`/getCheckEmail?${queryString}`, { signal: controller.signal });
        if (res.aborted || seq !== checkSeqRef.current) {
            return { available: null, aborted: true };
        }
        if (isInvalidAccountResponse(res)) {
            return { available: null, error: res.error || 'Unable to check email availability.' };
        }
        return { available: Boolean(res.data.available), error: '' };
    }, []);

    const register = useCallback(async function (payload) {
        const res = await postJson('/register', payload);
        if (isInvalidAccountResponse(res)) {
            return accountFailure(res, 'Unable to create account.');
        }
        return { ok: true, user: res.data.user };
    }, []);

    return { checkEmail, register };
}

