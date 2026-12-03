import { Link } from 'react-router-dom';
import PageHead from '../../components/PageHead.jsx';
import StatusState from '../../components/StatusState.jsx';

function isProfileLoadingState(loadingProfile, currentProfile, profileError) {
    if (loadingProfile) {
        return true;
    }
    if (currentProfile) {
        return false;
    }
    return !profileError;
}

export function resolveFacultyProfileView({ profileError, loadingProfile, currentProfile }) {
    if (profileError && !loadingProfile) {
        return 'error';
    }
    if (isProfileLoadingState(loadingProfile, currentProfile, profileError)) {
        return 'loading';
    }
    if (currentProfile && currentProfile.faculty) {
        return 'profile';
    }
    return 'not-found';
}

export default function FacultyProfileState({ view, profileError, retry }) {
    if (view === 'error') {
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
                            <button className="btn primary" type="button" onClick={retry}>Try again</button>
                            <Link className="btn" to="/student/faculty">Back to faculty</Link>
                        </>
                    }
                />
            </>
        );
    }
    if (view === 'loading') {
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
    if (view === 'not-found') {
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
    return null;
}
