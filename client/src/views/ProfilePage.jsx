import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useAuthState } from '../hooks/useApp.js';
import Avatar from '../components/Avatar.jsx';
import PageHead from '../components/PageHead.jsx';
import StatusState from '../components/StatusState.jsx';
import PersonalTab from '../components/profile/PersonalTab.jsx';
import AcademicTab from '../components/profile/AcademicTab.jsx';
import AccountTab from '../components/profile/AccountTab.jsx';

const VALID_TABS = ['personal', 'academic', 'account'];

function resolveNextTabIndex(key, index) {
    if (key === 'ArrowRight') {
        return (index + 1) % VALID_TABS.length;
    }
    if (key === 'ArrowLeft') {
        return (index - 1 + VALID_TABS.length) % VALID_TABS.length;
    }
    if (key === 'Home') {
        return 0;
    }
    if (key === 'End') {
        return VALID_TABS.length - 1;
    }
    return index;
}

function readAffiliation(baseUser, isStudent, activeTab, academicMetaPreview) {
    if (activeTab === 'academic' && academicMetaPreview) {
        return academicMetaPreview.affiliation || '';
    }
    if (!isStudent) {
        return baseUser.department || '';
    }
    if (baseUser.program && baseUser.program !== 'Undeclared') {
        return baseUser.program;
    }
    return '';
}

function resolvePersonalHeaderState(baseUser, activeTab, personalPreview) {
    const state = {
        name: baseUser.name || '',
        avatar: baseUser.avatar || '',
        pronouns: (baseUser.pronouns || '').trim(),
        previewSrc: '',
    };
    if (activeTab !== 'personal' || !personalPreview) {
        return state;
    }
    if (personalPreview.name.trim()) {
        state.name = personalPreview.name.trim();
    }
    state.avatar = personalPreview.avatar;
    state.pronouns = (personalPreview.pronouns || '').trim();
    state.previewSrc = personalPreview.photoData || '';
    return state;
}

function buildHeaderMeta({ profileUser, user, activeTab, personalPreview, academicMetaPreview, isStudent }) {
    const baseUser = profileUser || user || {};
    const personal = resolvePersonalHeaderState(baseUser, activeTab, personalPreview);
    const previewPerson = Object.assign({}, baseUser, {
        name: personal.name,
        avatar: personal.avatar,
    });
    const affiliation = readAffiliation(baseUser, isStudent, activeTab, academicMetaPreview);
    let headerIdentity = previewPerson.name;
    if (personal.pronouns) {
        headerIdentity = `${previewPerson.name} (${personal.pronouns})`;
    }
    let roleLabel = 'Faculty';
    if (isStudent) {
        roleLabel = 'Student';
    }
    return {
        previewPerson: previewPerson,
        previewSrc: personal.previewSrc,
        headerSubtitle: [headerIdentity, roleLabel, affiliation].filter(Boolean).join(' · '),
    };
}

function buildProfileTabs(isStudent, classCount) {
    let personalLabel = 'Directory profile';
    let academicLabel = 'Teaching load';
    if (isStudent) {
        personalLabel = 'Personal details';
        academicLabel = 'Enrollment';
    }
    return [
        { id: 'personal', label: personalLabel },
        { id: 'academic', label: academicLabel, count: classCount },
        { id: 'account', label: 'Account' },
    ];
}

function resolveTabClassCount(activeTab, academicMetaPreview, savedCourseSections) {
    if (activeTab === 'academic' && academicMetaPreview) {
        return academicMetaPreview.classCount;
    }
    return savedCourseSections.length;
}

function resolveActiveTab(searchParams) {
    const requestedTab = searchParams.get('tab');
    if (VALID_TABS.includes(requestedTab)) {
        return requestedTab;
    }
    return 'personal';
}

function ProfileTabBar({ tabs, activeTab, tabRefs, onSelectTab, onTabKeyDown }) {
    return (
        <div className="profile-tabs" role="tablist" aria-label="Profile sections">
            {tabs.map(function (tab, index) {
                const selected = activeTab === tab.id;
                let tabIndex = -1;
                let tabClassName = 'profile-tab';
                if (selected) {
                    tabIndex = 0;
                    tabClassName = 'profile-tab active';
                }
                return (
                    <button
                        key={tab.id}
                        ref={function (el) { tabRefs.current[tab.id] = el; }}
                        type="button"
                        role="tab"
                        id={`profile-tab-${tab.id}`}
                        aria-selected={selected}
                        aria-controls={`profile-panel-${tab.id}`}
                        tabIndex={tabIndex}
                        className={tabClassName}
                        onClick={function () { onSelectTab(tab.id); }}
                        onKeyDown={function (event) { onTabKeyDown(event, index); }}
                    >
                        <span>{tab.label}</span>
                        {typeof tab.count === 'number' && (
                            <span className="profile-tab-count">{tab.count}</span>
                        )}
                    </button>
                );
            })}
        </div>
    );
}

function ProfileTabPanel({
    activeTab,
    profileUser,
    user,
    savedCourseSections,
    role,
    isStudent,
    onProfileSaved,
    onPreviewChange,
    onAcademicSaved,
    onAcademicMetaChange,
}) {
    if (activeTab === 'personal') {
        return (
            <PersonalTab
                profileUser={profileUser}
                user={user}
                isStudent={isStudent}
                onProfileSaved={onProfileSaved}
                onPreviewChange={onPreviewChange}
            />
        );
    }
    if (activeTab === 'academic') {
        return (
            <AcademicTab
                profileUser={profileUser}
                savedCourseSections={savedCourseSections}
                role={role}
                isStudent={isStudent}
                onAcademicSaved={onAcademicSaved}
                onMetaPreviewChange={onAcademicMetaChange}
            />
        );
    }
    return (
        <AccountTab
            profileUser={profileUser}
            isStudent={isStudent}
        />
    );
}

/**
 * Thin profile workspace shell coordinating URL tab state, hydration, and tab panels.
 */
export default function ProfilePage() {
    const { user, fetchProfile } = useAuthState();
    const [searchParams, setSearchParams] = useSearchParams();
    const activeTab = resolveActiveTab(searchParams);

    const [profileUser, setProfileUser] = useState(user);
    const [savedCourseSections, setSavedCourseSections] = useState([]);
    const [loadingProfile, setLoadingProfile] = useState(true);
    const [loadError, setLoadError] = useState('');
    const [personalPreview, setPersonalPreview] = useState(null);
    const [academicMetaPreview, setAcademicMetaPreview] = useState(null);
    const tabRefs = useRef({});

    const loadProfile = useCallback(async function () {
        setLoadingProfile(true);
        setLoadError('');
        const res = await fetchProfile();
        if (!res.ok) {
            setLoadError(res.error || 'Unable to load your profile.');
            setLoadingProfile(false);
            return;
        }
        setProfileUser(res.user);
        setSavedCourseSections(res.courseSections || []);
        setLoadingProfile(false);
    }, [fetchProfile]);

    useEffect(function () {
        loadProfile();
    }, [loadProfile]);

    const handleProfileSaved = useCallback(function (savedUser) {
        setProfileUser(savedUser);
        setPersonalPreview(null);
    }, []);

    const handleAcademicSaved = useCallback(function (savedUser, nextSections) {
        setProfileUser(savedUser);
        setSavedCourseSections(nextSections);
    }, []);

    const role = (profileUser && profileUser.role) || (user && user.role) || 'student';
    const isStudent = role === 'student';
    const classCount = resolveTabClassCount(activeTab, academicMetaPreview, savedCourseSections);

    const headerMeta = useMemo(function () {
        return buildHeaderMeta({
            profileUser: profileUser,
            user: user,
            activeTab: activeTab,
            personalPreview: personalPreview,
            academicMetaPreview: academicMetaPreview,
            isStudent: isStudent,
        });
    }, [profileUser, user, activeTab, personalPreview, academicMetaPreview, isStudent]);

    function selectTab(tab) {
        if (tab === 'personal') {
            setSearchParams({}, { replace: true });
            return;
        }
        setSearchParams({ tab: tab }, { replace: true });
    }

    function handleTabKeyDown(event, index) {
        if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) {
            return;
        }
        event.preventDefault();
        const nextTab = VALID_TABS[resolveNextTabIndex(event.key, index)];
        selectTab(nextTab);
        const target = tabRefs.current[nextTab];
        if (target) {
            target.focus();
        }
    }

    if (loadingProfile) {
        return (
            <div className="profile-shell">
                <PageHead title="My profile" subtitle="Manage your details, classes, and account security." />
                <StatusState tone="loading" title="Loading your profile" description="Fetching your saved account and class records." />
            </div>
        );
    }

    if (loadError) {
        return (
            <div className="profile-shell">
                <PageHead title="My profile" subtitle="Manage your details, classes, and account security." />
                <StatusState
                    tone="error"
                    title="Unable to load your profile"
                    description={loadError}
                    actions={<button type="button" className="btn primary" onClick={loadProfile}>Retry</button>}
                />
            </div>
        );
    }

    return (
        <div className="profile-shell">
            <div className="profile-header-bar">
                <Avatar person={headerMeta.previewPerson} previewSrc={headerMeta.previewSrc} size="lg" />
                <div>
                    <PageHead title="My profile" subtitle={headerMeta.headerSubtitle} />
                </div>
            </div>

            <ProfileTabBar
                tabs={buildProfileTabs(isStudent, classCount)}
                activeTab={activeTab}
                tabRefs={tabRefs}
                onSelectTab={selectTab}
                onTabKeyDown={handleTabKeyDown}
            />

            <ProfileTabPanel
                activeTab={activeTab}
                profileUser={profileUser}
                user={user}
                savedCourseSections={savedCourseSections}
                role={role}
                isStudent={isStudent}
                onProfileSaved={handleProfileSaved}
                onPreviewChange={setPersonalPreview}
                onAcademicSaved={handleAcademicSaved}
                onAcademicMetaChange={setAcademicMetaPreview}
            />
        </div>
    );
}
