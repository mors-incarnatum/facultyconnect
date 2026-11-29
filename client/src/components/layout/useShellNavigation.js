import { useEffect, useEffectEvent, useRef } from 'react';

export function isLeavingAvailability(target) {
    return Boolean(target && target.startsWith('/') && !target.startsWith('/faculty/availability'));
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
        if (state && Object.prototype.hasOwnProperty.call(state, 'feedback')) {
            setFeedback(state.feedback || '');
            if (typeof window !== 'undefined' && window.history && window.history.state) {
                const currentState = window.history.state;
                if (currentState.usr && Object.prototype.hasOwnProperty.call(currentState.usr, 'feedback')) {
                    const nextUsr = Object.assign({}, currentState.usr);
                    delete nextUsr.feedback;
                    window.history.replaceState(Object.assign({}, currentState, { usr: nextUsr }), '');
                } else if (Object.prototype.hasOwnProperty.call(currentState, 'feedback')) {
                    const nextState = Object.assign({}, currentState);
                    delete nextState.feedback;
                    window.history.replaceState(nextState, '');
                }
            }
        } else if (pathnameChanged) {
            setFeedback('');
        }
        const heading = mainRef.current?.querySelector('h1');
        const headingText = heading?.textContent?.trim();
        document.title = headingText ? `${headingText} · FacultyConnect` : 'FacultyConnect';
        if (pathnameChanged || state?.returnScroll !== undefined) {
            if (heading) {
                heading.tabIndex = -1;
                heading.focus({ preventScroll: true });
            }
            const savedScroll = state?.returnScroll !== undefined
                ? state.returnScroll
                : (scrollPositions.current[pathname] || 0);
            window.scrollTo(0, savedScroll);
        }
    });

    useEffect(function () {
        handleRouteEntry();
    }, [pathname, search, key]);
}

export function useDraftGuardEffects({ pathname, search, scheduleDraft, navigate, bypassRef, onBlock }) {
    const lastAvailabilityPath = useRef('/faculty/availability');

    useEffect(function () {
        if (pathname.startsWith('/faculty/availability')) {
            lastAvailabilityPath.current = pathname + search;
        }
    }, [pathname, search]);

    useEffect(function () {
        if (!scheduleDraft) {
            bypassRef.current = false;
            return;
        }
        if (bypassRef.current) {
            bypassRef.current = false;
            return;
        }
        if (!pathname.startsWith('/faculty/availability')) {
            onBlock(pathname + search);
            navigate(lastAvailabilityPath.current || '/faculty/availability', { replace: true });
        }
    }, [pathname, search, scheduleDraft, navigate, bypassRef, onBlock]);
}
