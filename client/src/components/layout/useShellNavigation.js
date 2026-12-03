import { useEffect, useEffectEvent, useRef } from 'react';

export function isLeavingAvailability(target) {
    return Boolean(target && target.startsWith('/') && !isAvailabilityPath(target));
}

function isAvailabilityPath(pathname) {
    return pathname.startsWith('/faculty/availability');
}

function isPrimaryUnmodifiedClick(event) {
    return !event.defaultPrevented
        && !(typeof event.button === 'number' && event.button !== 0)
        && !event.ctrlKey
        && !event.metaKey
        && !event.shiftKey
        && !event.altKey;
}

function getInternalLinkPath(target) {
    return target.closest('a')?.getAttribute('href')?.replace(/^#/, '');
}

export function getDraftGuardTarget(event, scheduleDraft) {
    if (!scheduleDraft || !isPrimaryUnmodifiedClick(event)) {
        return null;
    }
    const target = getInternalLinkPath(event.target);
    return isLeavingAvailability(target) ? target : null;
}

function hasOwn(object, property) {
    return Object.prototype.hasOwnProperty.call(object, property);
}

function clearHistoryFeedback() {
    const history = typeof window !== 'undefined' ? window.history : null;
    const currentState = history?.state;
    if (!currentState) {
        return;
    }

    const userState = currentState.usr;
    const inUserState = userState && hasOwn(userState, 'feedback');
    if (!inUserState && !hasOwn(currentState, 'feedback')) {
        return;
    }

    const nextState = Object.assign({}, currentState);
    if (inUserState) {
        nextState.usr = Object.assign({}, userState);
        delete nextState.usr.feedback;
    } else {
        delete nextState.feedback;
    }
    history.replaceState(nextState, '');
}

function clearRouteFeedback(state, pathnameChanged, setFeedback) {
    if (!state || !hasOwn(state, 'feedback')) {
        if (pathnameChanged) {
            setFeedback('');
        }
        return;
    }

    setFeedback(state.feedback || '');
    clearHistoryFeedback();
}

function updateDocumentTitle(mainRef) {
    const heading = mainRef.current?.querySelector('h1');
    const headingText = heading?.textContent?.trim();
    document.title = headingText ? `${headingText} · FacultyConnect` : 'FacultyConnect';
    return heading;
}

function restoreRouteFocusAndScroll({ pathnameChanged, state, pathname, heading, scrollPositions }) {
    if (!pathnameChanged && state?.returnScroll === undefined) {
        return;
    }
    if (heading) {
        heading.tabIndex = -1;
        heading.focus({ preventScroll: true });
    }
    const savedScroll = state?.returnScroll !== undefined
        ? state.returnScroll
        : (scrollPositions.current[pathname] || 0);
    window.scrollTo(0, savedScroll);
}

export function useRouteFocusAndScroll({ pathname, search, state, key, mainRef, setOpen, setFeedback }) {
    const prevPathname = useRef(pathname);
    const scrollPositions = useRef({});

    useEffect(function () {
        function remember() {
            scrollPositions.current[pathname] = window.scrollY;
        }
        window.addEventListener('scroll', remember);
        return function () {
            window.removeEventListener('scroll', remember);
        };
    }, [pathname]);

    const handleRouteEntry = useEffectEvent(function () {
        const pathnameChanged = prevPathname.current !== pathname;
        prevPathname.current = pathname;
        setOpen(false);
        clearRouteFeedback(state, pathnameChanged, setFeedback);
        const heading = updateDocumentTitle(mainRef);
        restoreRouteFocusAndScroll({ pathnameChanged, state, pathname, heading, scrollPositions });
    });

    useEffect(function () {
        handleRouteEntry();
    }, [pathname, search, key]);
}

export function useDraftGuardEffects({ pathname, search, scheduleDraft, navigate, bypassRef, onBlock }) {
    const lastAvailabilityPath = useRef('/faculty/availability');

    useEffect(function () {
        if (isAvailabilityPath(pathname)) {
            lastAvailabilityPath.current = pathname + search;
        }
    }, [pathname, search]);

    useEffect(function () {
        if (!scheduleDraft || bypassRef.current) {
            bypassRef.current = false;
            return;
        }
        if (!isAvailabilityPath(pathname)) {
            onBlock(pathname + search);
            navigate(lastAvailabilityPath.current || '/faculty/availability', { replace: true });
        }
    }, [pathname, search, scheduleDraft, navigate, bypassRef, onBlock]);
}
