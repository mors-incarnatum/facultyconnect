import { useCallback, useEffect, useState } from 'react';
import { loadCourseCatalog } from '../utils/courseCatalog.js';

function catalogLoadError(err) {
    return err?.message || 'Unable to load course sections.';
}

function loadInternalCatalog(setCatalog, setLoading, setError) {
    setLoading(true);
    setError('');
    return loadCourseCatalog()
        .then(setCatalog)
        .catch(function (err) { setError(catalogLoadError(err)); })
        .finally(function () { setLoading(false); });
}

function selectCatalogSource(useExternal, external, internal) {
    if (useExternal) return external;
    return internal;
}

export default function useCourseSectionCatalog({
    catalog,
    catalogLoading,
    catalogError,
    onRetryCatalog,
}) {
    const [internalCatalog, setInternalCatalog] = useState([]);
    const [internalLoading, setInternalLoading] = useState(false);
    const [internalError, setInternalError] = useState('');
    const usesExternalCatalog = catalog !== undefined;

    const fetchInternalCatalog = useCallback(function () {
        return loadInternalCatalog(setInternalCatalog, setInternalLoading, setInternalError);
    }, []);

    useEffect(function () {
        if (!usesExternalCatalog) fetchInternalCatalog();
    }, [usesExternalCatalog, fetchInternalCatalog]);

    const state = selectCatalogSource(
        usesExternalCatalog,
        { sections: catalog || [], isLoading: catalogLoading, loadError: catalogError, handleRetry: onRetryCatalog },
        { sections: internalCatalog, isLoading: internalLoading, loadError: internalError, handleRetry: fetchInternalCatalog }
    );
    return state;
}
