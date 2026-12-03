import { useCallback } from 'react';
import { getJson, postJson } from './api.js';
import { accountFailure, isInvalidAccountResponse, isInvalidUserResponse } from './accountResponse.js';

export function useAccountProfileRequests(updateActor) {
    const fetchProfile = useCallback(async function () {
        const res = await getJson('/account/profile', { cache: 'no-store' });
        if (isInvalidUserResponse(res)) {
            return accountFailure(res, 'Unable to load profile details.');
        }
        updateActor(res.data.user);
        let courseSections;
        if (Array.isArray(res.data.courseSections)) {
            courseSections = res.data.courseSections;
        }
        return {
            ok: true,
            user: res.data.user,
            courseSections: courseSections,
        };
    }, [updateActor]);

    const saveUserDetails = useCallback(async function (path, payload, fallback) {
        const res = await postJson(path, payload);
        if (isInvalidUserResponse(res)) {
            return accountFailure(res, fallback);
        }
        updateActor(res.data.user);
        return { ok: true, user: res.data.user };
    }, [updateActor]);

    const updateProfile = useCallback(function (payload) {
        return saveUserDetails('/account/profile', payload, 'Unable to save profile details.');
    }, [saveUserDetails]);

    const updateAcademic = useCallback(async function (payload) {
        const res = await postJson('/account/academic', payload);
        if (isInvalidUserResponse(res)) {
            return accountFailure(res, 'Unable to save academic details.');
        }
        updateActor(res.data.user);
        return {
            ok: true,
            user: res.data.user,
            courseSections: res.data.courseSections,
            matchedExistingCount: res.data.matchedExistingCount || 0,
            warnings: res.data.warnings || null,
        };
    }, [updateActor]);

    const changePassword = useCallback(async function (payload) {
        const res = await postJson('/account/password', payload);
        if (isInvalidAccountResponse(res)) {
            return accountFailure(res, 'Unable to update password.');
        }
        return { ok: true };
    }, []);

    return { fetchProfile, updateProfile, updateAcademic, changePassword };
}
