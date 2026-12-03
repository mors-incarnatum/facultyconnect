import { useMemo } from 'react';
import { useAccountIdentity } from '../utils/accountIdentity.js';
import { useAccountSessionLifecycle } from '../utils/accountSessionLifecycle.js';
import { useAccountSessionRequests } from '../utils/accountSessionRequests.js';
import { useAccountProfileRequests } from '../utils/accountProfileRequests.js';
import { usePublicAccountRequests } from '../utils/publicAccountRequests.js';

export function useAccounts({ setSelection, onSignIn, onSignOut }) {
    const identity = useAccountIdentity(setSelection, onSignOut);
    const lifecycle = useAccountSessionLifecycle(identity.clearIdentity, identity.applyAuthenticatedActor, identity.sessionRequestRef);
    const publicRequests = usePublicAccountRequests();
    const sessionRequests = useAccountSessionRequests({
        clearIdentity: identity.clearIdentity,
        applyAuthenticatedActor: identity.applyAuthenticatedActor,
        onSignIn: onSignIn,
        setReady: lifecycle.setReady,
        setSessionError: lifecycle.setSessionError,
    });
    const profileRequests = useAccountProfileRequests(identity.updateActor);
    let user = null;
    if (identity.session) {
        user = identity.session.actor;
    }

    return useMemo(function () {
        return {
            faculty: identity.faculty,
            students: identity.students,
            setFaculty: identity.setFaculty,
            setStudents: identity.setStudents,
            user: user,
            session: identity.session,
            ready: lifecycle.ready,
            sessionError: lifecycle.sessionError,
            signIn: sessionRequests.signIn,
            signOut: sessionRequests.signOut,
            register: publicRequests.register,
            checkEmail: publicRequests.checkEmail,
            restoreSession: lifecycle.restoreSession,
            fetchProfile: profileRequests.fetchProfile,
            updateProfile: profileRequests.updateProfile,
            updateAcademic: profileRequests.updateAcademic,
            changePassword: profileRequests.changePassword,
        };
    }, [
        identity.faculty, identity.students, identity.setFaculty, identity.setStudents,
        user, identity.session, lifecycle.ready, lifecycle.sessionError,
        sessionRequests.signIn, sessionRequests.signOut, publicRequests.register, publicRequests.checkEmail,
        lifecycle.restoreSession, profileRequests.fetchProfile, profileRequests.updateProfile,
        profileRequests.updateAcademic, profileRequests.changePassword,
    ]);
}
