import { useEffect, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { useStudentWorkspace } from '../../hooks/useApp.js';
import PageHead from '../../components/PageHead.jsx';
import StatusState from '../../components/StatusState.jsx';
import { getJson } from '../../utils/api.js';
import FacultyProfileDetails from './components/FacultyProfileDetails.jsx';
import AvailableSlotsList from './components/AvailableSlotsList.jsx';
import { isSafeRecordId } from '../../utils/validation.js';

function resolveBackTarget(state, currentPath) {
    if (state && typeof state.searchReturnTo === 'string' && state.searchReturnTo !== currentPath) {
        return state.searchReturnTo;
    }
    if (state && typeof state.returnTo === 'string' && state.returnTo !== currentPath) {
        return state.returnTo;
    }
    return '/student/faculty';
}

export default function FacultyProfilePage() {
    const { id } = useParams();
    const location = useLocation();
    const { syncFacultyAvailability, bookableFacultyIds, findClassConflict } = useStudentWorkspace();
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
            if (!res.ok || !res.data || !res.data.ok) setProfileError((res.data && res.data.error) || res.error || 'Unable to load faculty profile.');
            if (res.ok && res.data && res.data.ok) syncFacultyAvailability(id, res.data);
            setLoadingProfile(false);
        }

        loadFacultyProfile();
        return function () {
            controller.abort();
        };
    }, [id, retryCount, syncFacultyAvailability]);

    const currentProfile = profileData && profileData.faculty && profileData.faculty.id === id ? profileData : null;
    const f = currentProfile && currentProfile.faculty;
    if (profileError && !loadingProfile) {
        return (
            <>
                <PageHead title="Faculty profile" />
                <StatusState
                    tone="error"
                    icon="alert"
                    eyebrow="Unable to load profile"
                    title="Could not load faculty details"
                    as="h2"
                    description={profileError}
                    actions={
                        <>
                            <button
                                className="btn primary"
                                type="button"
                                onClick={function () { setRetryCount(function (count) { return count + 1; }); }}
                            >
                                Try again
                            </button>
                            <Link className="btn" to="/student/faculty">Back to faculty</Link>
                        </>
                    }
                />
            </>
        );
    }
    if (loadingProfile || (!currentProfile && !profileError)) {
        return (
            <>
                <PageHead title="Faculty profile" subtitle="Loading faculty details…" />
                <StatusState
                    tone="loading"
                    title="Loading faculty profile"
                    as="h2"
                    description="Fetching consultation hours and availability…"
                />
            </>
        );
    }
    if (!f) {
        return (
            <>
                <PageHead title="Faculty member not found" />
                <StatusState
                    tone="warning"
                    icon="user"
                    eyebrow="Not found"
                    title="Faculty member not found"
                    as="h2"
                    description="This faculty profile could not be found in the directory."
                    actions={<Link className="btn primary" to="/student/faculty">Back to faculty</Link>}
                />
            </>
        );
    }

    const slots = currentProfile && Array.isArray(currentProfile.availableSlots)
        ? currentProfile.availableSlots.slice().sort(function (a, b) {
            return (a.date + a.start).localeCompare(b.date + b.start);
        }) : [];

    const backTarget = resolveBackTarget(location.state, location.pathname);
    const subtitle = [f.rank, f.department].filter(Boolean).join(' · ');
    const requestState = {
        searchReturnTo: backTarget,
        returnTo: location.pathname,
    };

    return (
        <>
            <PageHead title={f.name} subtitle={subtitle} />
            <p style={{ marginBottom: 16 }}>
                <Link to={backTarget}>← Back to faculty</Link>
            </p>
            <div className="two-col">
                <FacultyProfileDetails faculty={f} />
                <AvailableSlotsList
                    slots={slots}
                    requestState={requestState}
                    findClassConflict={findClassConflict}
                    canConsult={bookableFacultyIds.includes(f.id) || f.offersGeneralConsultations === true}
                />
            </div>
        </>
    );
}
