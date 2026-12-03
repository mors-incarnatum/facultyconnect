import { useEffect, useState } from 'react';
import { getJson } from '../../utils/api.js';
import { isSafeRecordId } from '../../utils/validation.js';

export default function useFacultyProfileLoad(id, syncFacultyAvailability) {
    const [profileData, setProfileData] = useState(null);
    const [loadingProfile, setLoadingProfile] = useState(true);
    const [profileError, setProfileError] = useState('');
    const [retryCount, setRetryCount] = useState(0);

    useEffect(function () {
        const controller = new AbortController();

        async function loadFacultyProfile() {
            setLoadingProfile(true);
            setProfileError('');
            if (!isSafeRecordId(id)) {
                setProfileError('This faculty profile link is invalid.');
                setLoadingProfile(false);
                return;
            }
            const res = await getJson(`/faculty/${encodeURIComponent(id)}`, {
                signal: controller.signal,
            });
            if (res.aborted) {
                return;
            }
            setProfileData(res.ok && res.data && res.data.ok ? res.data : null);
            if (!res.ok || !res.data || !res.data.ok) {
                setProfileError((res.data && res.data.error) || res.error || 'Unable to load faculty profile.');
            }
            if (res.ok && res.data && res.data.ok) {
                syncFacultyAvailability(id, res.data);
            }
            setLoadingProfile(false);
        }

        loadFacultyProfile();
        return function () { controller.abort(); };
    }, [id, retryCount, syncFacultyAvailability]);

    return {
        profileData: profileData,
        loadingProfile: loadingProfile,
        profileError: profileError,
        retry: function () { setRetryCount(function (count) { return count + 1; }); },
    };
}
