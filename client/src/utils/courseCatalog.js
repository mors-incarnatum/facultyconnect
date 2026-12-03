import { getJson } from './api.js';

/** Load and validate the public course-section catalog response. */
export async function loadCourseCatalog() {
    const result = await getJson('/course-sections');
    if (!result?.ok) {
        throw new Error(result?.error || 'Unable to load course sections.');
    }

    const courseSections = result.data?.courseSections;
    if (!Array.isArray(courseSections)) {
        throw new Error('The course catalog could not be loaded. Please try again.');
    }

    return courseSections;
}
