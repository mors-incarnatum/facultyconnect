const DEFAULT_DEDUPE_WINDOW_MS = 750;

/**
 * Coordinates workspace hydration requests, deduplication, preemption, and staleness tracking.
 */
export class WorkspaceSyncCoordinator {
    constructor() {
        this.controller = null;
        this.inFlight = null;
        this.lastHydrated = null;
        this.dataVersion = 0;
    }

    /**
     * Marks local workspace data as mutated so in-flight refreshes know their snapshot is stale.
     */
    markDataChanged() {
        this.dataVersion += 1;
        this.lastHydrated = null;
    }

    /**
     * Returns whether the given workspace key was hydrated within windowMs.
     */
    isRecentlyHydrated(key, windowMs) {
        if (!this.lastHydrated || this.lastHydrated.key !== key) {
            return false;
        }
        return Date.now() - this.lastHydrated.at < windowMs;
    }

    /**
     * Aborts the active controller if one exists and returns whether a controller was aborted.
     */
    abortCurrentController() {
        if (!this.controller) {
            return false;
        }
        this.controller.abort();
        this.controller = null;
        return true;
    }

    /**
     * Plans a workspace refresh: dedupes recent non-blocking hits, joins matching in-flight work,
     * or aborts stale requests and starts a new AbortController.
     */
    beginRefresh(key, options = {}) {
        const blocking = Boolean(options && options.blocking);
        const force = Boolean(options && options.force);

        if (!blocking && !force) {
            if (this.isRecentlyHydrated(key, DEFAULT_DEDUPE_WINDOW_MS)) {
                return { action: 'dedupe', result: { ok: true, deduped: true } };
            }
        }

        let preempted = false;
        if (this.inFlight && this.inFlight.key === key) {
            if (!blocking) {
                return { action: 'join', promise: this.inFlight.promise };
            }
            // A blocking refresh must own its loading/error lifecycle rather than
            // joining a non-blocking request that cannot finish that lifecycle.
            preempted = this.abortCurrentController();
            this.inFlight = null;
        }

        if (this.abortCurrentController()) {
            preempted = true;
        }

        const controller = new AbortController();
        this.controller = controller;
        return {
            action: 'start',
            controller: controller,
            startingVersion: this.dataVersion,
            preempted: preempted,
        };
    }

    /**
     * Registers the active in-flight refresh promise for non-blocking deduplication.
     */
    registerInFlight(key, promise) {
        this.inFlight = { key: key, promise: promise };
    }

    /**
     * Returns whether controller is still the active, un-aborted request controller.
     */
    isControllerActive(controller) {
        if (!controller || controller.signal.aborted) {
            return false;
        }
        return this.controller === controller;
    }

    /**
     * Returns whether no local data mutation occurred since startingVersion.
     */
    isVersionCurrent(startingVersion) {
        return this.dataVersion === startingVersion;
    }

    /**
     * Returns whether controller is still active and dataVersion matches startingVersion.
     */
    isCurrent(controller, startingVersion) {
        return this.isControllerActive(controller) && this.isVersionCurrent(startingVersion);
    }

    /**
     * Records a successful workspace hydration timestamp for key.
     */
    markHydrated(key) {
        this.lastHydrated = { key: key, at: Date.now() };
    }

    /**
     * Clears matching in-flight promise and controller references once a request settles.
     */
    finishInFlight(promise, controller) {
        if (this.inFlight && this.inFlight.promise === promise) {
            this.inFlight = null;
        }
        if (controller && this.controller === controller) {
            this.controller = null;
        }
    }

    /**
     * Aborts any active refresh and clears in-flight and hydration tracking state.
     */
    abortAndReset() {
        this.abortCurrentController();
        this.inFlight = null;
        this.lastHydrated = null;
    }
}
