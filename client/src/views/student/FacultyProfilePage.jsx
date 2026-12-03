import useFacultyProfileLoad from './useFacultyProfileLoad.js';
import { Link, useLocation, useParams } from 'react-router-dom';
import { useStudentWorkspace } from '../../hooks/useApp.js';
import PageHead from '../../components/PageHead.jsx';
import FacultyProfileDetails from './components/FacultyProfileDetails.jsx';
import AvailableSlotsList from './components/AvailableSlotsList.jsx';
import FacultyProfileState, { resolveFacultyProfileView } from './FacultyProfileState.jsx';

function hasUsableReturnPath(path, currentPath) {
    if (typeof path !== 'string') {
        return false;
    }
    return path !== currentPath;
}

function isMatchingFacultyProfile(profileData, id) {
    if (!profileData || !profileData.faculty) {
        return false;
    }
    return profileData.faculty.id === id;
}

function resolveBackTarget(state, currentPath) {
    if (state && hasUsableReturnPath(state.searchReturnTo, currentPath)) {
        return state.searchReturnTo;
    }
    if (state && hasUsableReturnPath(state.returnTo, currentPath)) {
        return state.returnTo;
    }
    return '/student/faculty';
}

export default function FacultyProfilePage() {
    const { id } = useParams();
    const location = useLocation();
    const { syncFacultyAvailability, bookableFacultyIds, findClassConflict } = useStudentWorkspace();
    const {
        profileData, loadingProfile, profileError, retry,
    } = useFacultyProfileLoad(id, syncFacultyAvailability);

    let currentProfile = null;
    if (isMatchingFacultyProfile(profileData, id)) {
        currentProfile = profileData;
    }
    const f = currentProfile && currentProfile.faculty;
    const profileView = resolveFacultyProfileView({
        profileError: profileError,
        loadingProfile: loadingProfile,
        currentProfile: currentProfile,
    });
    if (profileView !== 'profile') {
        return <FacultyProfileState view={profileView} profileError={profileError} retry={retry} />;
    }

    let slots = [];
    if (currentProfile && Array.isArray(currentProfile.availableSlots)) {
        slots = currentProfile.availableSlots.slice().sort(function (a, b) {
            return (a.date + a.start).localeCompare(b.date + b.start);
        });
    }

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
