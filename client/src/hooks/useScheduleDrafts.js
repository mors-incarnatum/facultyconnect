import { useCallback, useEffect, useState } from 'react';

export function useScheduleDrafts(facultyId) {
    const [drafts, setDrafts] = useState({});
    let scheduleDraft;
    if (facultyId) {
        scheduleDraft = drafts[facultyId];
    }

    const setScheduleDraft = useCallback(function (draft) {
        if (!facultyId) {
            return;
        }
        setDrafts(function (prev) {
            if (draft == null) {
                if (!Object.prototype.hasOwnProperty.call(prev, facultyId)) {
                    return prev;
                }
                const next = Object.assign({}, prev);
                delete next[facultyId];
                return next;
            }
            return Object.assign({}, prev, { [facultyId]: draft });
        });
    }, [facultyId]);

    useEffect(function () {
        if (!scheduleDraft) {
            return;
        }

        function handleBeforeUnload(event) {
            event.preventDefault();
            event.returnValue = '';
        }

        window.addEventListener('beforeunload', handleBeforeUnload);
        return function () {
            window.removeEventListener('beforeunload', handleBeforeUnload);
        };
    }, [scheduleDraft]);

    return {
        scheduleDraft: scheduleDraft,
        setScheduleDraft: setScheduleDraft,
    };
}
