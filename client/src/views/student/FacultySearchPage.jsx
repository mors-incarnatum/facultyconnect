import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAppointmentData, useAuthState, useStudentWorkspace } from '../../hooks/useApp.js';
import PageHead from '../../components/PageHead.jsx';
import StatusState from '../../components/StatusState.jsx';
import { useFacultyResults } from '../../hooks/useFacultyResults.js';
import FacultySearchControls from './components/FacultySearchControls.jsx';
import FacultyDirectoryList from './components/FacultyDirectoryList.jsx';
import FacultyCalendarPane from './components/FacultyCalendarPane.jsx';
import FacultyPreviewAside from './components/FacultyPreviewAside.jsx';
import { isSafeRecordId } from '../../utils/validation.js';

function collectUpcomingSlots(results, availableSlotsFor) {
    return results
        .flatMap(function (f) {
            return availableSlotsFor(f.id).slice(0, 2).map(function (s) {
                return { s: s, f: f };
            });
        })
        .sort(function (a, b) {
            return (a.s.date + a.s.start).localeCompare(b.s.date + b.s.start);
        })
        .slice(0, 3);
}

export default function FacultySearchPage({ view }) {
    const { isAvailable, isRecommendedSlot, recommendedSlotsFor, selection, setSelection, bookableFacultyIds, findClassConflict } = useStudentWorkspace();
    const { getSlot } = useAppointmentData();
    const { user } = useAuthState();
    const navigate = useNavigate();
    const location = useLocation();
    const { q, dept, results, loading = false, stale = false, error = '', queryError, retrySearch, params, setParams } = useFacultyResults();
    const preview = useRef(null);
    const [filters, setFilters] = useState({ q: q, dept: dept });
    const [sameTime, setSameTime] = useState([]);

    useEffect(function () {
        setFilters({ q: q, dept: dept });
        setSameTime([]);
    }, [q, dept]);

    function handleChange(event) {
        const { name, value } = event.target;
        setFilters(function (prev) {
            return Object.assign({}, prev, { [name]: value });
        });
    }

    function handleSubmit(e) {
        e.preventDefault();
        const next = {};
        if (filters.q.trim()) {
            next.q = filters.q.trim();
        }
        if (filters.dept) {
            next.dept = filters.dept;
        }
        setParams(next);
    }

    function handleClearSearch() {
        setFilters({ q: '', dept: '' });
        setParams({});
    }

    function handleSelectView(nextView) {
        let target = '/student/faculty';
        if (nextView === 'calendar') {
            target = '/student/faculty/calendar';
        }
        navigate(`${target}${location.search}`, { state: location.state });
    }

    const rawFacultyParam = params.get('faculty') || '';
    let selectedFacultyParam = null;
    if (!rawFacultyParam || isSafeRecordId(rawFacultyParam)) {
        selectedFacultyParam = rawFacultyParam || selection.facultyId;
    }
    const selFaculty = results.find(function (f) {
        return f.id === selectedFacultyParam;
    }) || results[0] || null;
    function canBookFaculty(faculty) {
        return Boolean(faculty && (bookableFacultyIds.includes(faculty.id) || faculty.offersGeneralConsultations === true));
    }
    const canSelectFaculty = canBookFaculty(selFaculty);
    let options = [];
    if (canSelectFaculty) {
        options = recommendedSlotsFor(selFaculty.id);
    }
    const rawSlotParam = params.get('slot') || '';
    let safeSlotId = null;
    if (!rawSlotParam || isSafeRecordId(rawSlotParam)) {
        safeSlotId = rawSlotParam || selection.slotId;
    }
    const chosen = getSlot(safeSlotId);
    function isSelectableFacultySlot(canSelect, slot, faculty) {
        if (!canSelect) {
            return false;
        }
        if (!slot || slot.facultyId !== faculty.id) {
            return false;
        }
        return isAvailable(slot);
    }

    function shouldShowPreviewAside(isStale, isLoading, loadError) {
        if (isStale) {
            return false;
        }
        if (isLoading) {
            return false;
        }
        return !loadError;
    }

    let selSlot = options[0] || null;
    if (isSelectableFacultySlot(canSelectFaculty, chosen, selFaculty)) {
        selSlot = chosen;
    }
    const invalidFilter = Boolean(queryError);

    function choose(facultyId, slotId) {
        setSelection({ facultyId: facultyId, slotId: slotId });
        const next = new URLSearchParams(params);
        next.set('faculty', facultyId);
        if (slotId) {
            next.set('slot', slotId);
        } else {
            next.delete('slot');
        }
        setParams(next);
        if (window.matchMedia('(max-width: 1100px)').matches && preview.current) {
            preview.current.scrollIntoView({ block: 'start', behavior: 'smooth' });
        }
    }

    function pickFaculty(f) {
        const firstSlot = recommendedSlotsFor(f.id)[0];
        let firstSlotId = null;
        if (firstSlot) {
            firstSlotId = firstSlot.id;
        }
        choose(f.id, firstSlotId);
    }

    function pickSlot(s) {
        choose(s.facultyId, s.id);
    }

    function handlePickSlots(pickedSlots) {
        if (!pickedSlots || !pickedSlots.length) {
            return;
        }
        pickSlot(pickedSlots[0]);
        if (pickedSlots.length > 1) {
            setSameTime(pickedSlots);
        } else {
            setSameTime([]);
        }
    }

    const onward = Object.assign({}, location.state, {
        returnTo: location.pathname + location.search,
    });
    const bookableResults = results.filter(canBookFaculty);
    let upNext = [];
    if (view === 'calendar') {
        upNext = collectUpcomingSlots(bookableResults, recommendedSlotsFor);
    }
    const showToolbar = view === 'list' || results.length === 0;

    let pageSubtitle = 'Explore available times while keeping faculty details close at hand.';
    let layoutClass = 'two-col calendar-directory';
    if (view === 'list') {
        pageSubtitle = 'Compare faculty, then choose a consultation time that works for you.';
        layoutClass = 'two-col faculty-directory';
    }

    let retryHandler = retrySearch;
    let retryText = 'Try again';
    if (invalidFilter) {
        retryHandler = handleClearSearch;
        retryText = 'Clear search';
    }

    let canConsultSelected = false;
    if (selFaculty) {
        canConsultSelected = canBookFaculty(selFaculty);
    }

    let mainPaneContent;
    if (loading && results.length === 0) {
        mainPaneContent = (
            <StatusState
                tone="loading"
                title="Loading faculty"
                as="h2"
                description="Fetching matching faculty profiles and schedules."
            />
        );
    } else if (stale) {
        mainPaneContent = (
            <StatusState
                tone="loading"
                title="Updating faculty directory…"
                as="h2"
                description="Your previous results are being replaced. Choose a faculty member after the new search finishes."
            />
        );
    } else if (error) {
        mainPaneContent = (
            <StatusState
                tone="error"
                icon="wifi-off"
                eyebrow="Connection error"
                title="Faculty directory is unavailable"
                as="h2"
                description="Review the error message, then retry or change your filters."
                actions={
                    <button type="button" className="btn primary" onClick={retrySearch}>
                        Try again
                    </button>
                }
            />
        );
    } else if (results.length === 0) {
        mainPaneContent = (
            <StatusState
                tone="empty"
                icon="search"
                eyebrow="No results"
                title="No faculty match your search"
                as="h2"
                description="Try a different keyword or department, or clear your filters to browse the full faculty directory."
                actions={
                    <>
                        <Link className="btn primary" to="/student/courses">View term schedule</Link>
                        <button type="button" className="btn" onClick={handleClearSearch}>Clear search</button>
                    </>
                }
            />
        );
    } else if (view === 'list') {
        mainPaneContent = (
            <FacultyDirectoryList
                results={results}
                selFaculty={selFaculty}
                availableSlotsFor={recommendedSlotsFor}
                canBookFaculty={canBookFaculty}
                onPickFaculty={pickFaculty}
            />
        );
    } else {
        mainPaneContent = (
            <FacultyCalendarPane
                results={bookableResults}
                userId={user && user.id}
                selSlot={selSlot}
                sameTime={sameTime.filter(isRecommendedSlot)}
                upNext={upNext}
                onSelectView={handleSelectView}
                onPickSlots={handlePickSlots}
                onPickSlot={pickSlot}
            />
        );
    }

    return (
        <>
            <PageHead
                title="Find your academic guide"
                subtitle={pageSubtitle}
            />
            <FacultySearchControls
                view={view}
                filters={filters}
                q={q}
                dept={dept}
                resultCount={results.length}
                loading={loading}
                error={error}
                onRetry={retryHandler}
                retryLabel={retryText}
                showToolbar={showToolbar || loading || stale}
                onChange={handleChange}
                onSubmit={handleSubmit}
                onSelectView={handleSelectView}
            />

            <div className={layoutClass}>
                <div>
                    {mainPaneContent}
                </div>

                {shouldShowPreviewAside(stale, loading, error) && (
                    <FacultyPreviewAside
                        view={view}
                        selFaculty={selFaculty}
                        selSlot={selSlot}
                        options={options}
                        onward={onward}
                        previewRef={preview}
                        findClassConflict={findClassConflict}
                        canConsult={canConsultSelected}
                        onPickSlot={pickSlot}
                    />
                )}
            </div>
        </>
    );
}
