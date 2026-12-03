import Field from '../../components/Field.jsx';

export function RequestTypeFields({ form, errors, handleChange, consultationTypes, eligibleCourseSections }) {
    let singleTypeLabel = 'General consultation';
    if (consultationTypes[0] === 'course-specific') {
        singleTypeLabel = 'Course-specific';
    }

    return (
        <>
            {consultationTypes.length > 1 && (
                <Field as="select" name="consultationType" label="Consultation type" required value={form.consultationType} onChange={handleChange}>
                    <option value="">Choose a consultation type</option>
                    <option value="course-specific">Course-specific</option>
                    <option value="general">General consultation</option>
                </Field>
            )}
            {consultationTypes.length === 1 && (
                <p className="muted small">Consultation type: <strong>{singleTypeLabel}</strong></p>
            )}
            {form.consultationType === 'course-specific' && (
                <Field as="select" name="courseSectionId" label="Course and section" required value={form.courseSectionId} onChange={handleChange} error={errors.courseSectionId}>
                    <option value="">Choose an enrolled course section</option>
                    {eligibleCourseSections.map(function (section) {
                        return <option key={section.id} value={section.id}>{section.courseCode} · {section.courseName} — {section.section}</option>;
                    })}
                </Field>
            )}
        </>
    );
}

export function RequestTopicFields({ form, errors, handleChange }) {
    return (
        <>
            {form.consultationType === 'general' && (
                <Field
                    name="subject"
                    required
                    error={errors.subject}
                    label="Subject"
                    value={form.subject}
                    onChange={handleChange}
                    placeholder="Academic guidance"
                    maxLength={120}
                />
            )}
            <Field
                name="topic"
                required
                error={errors.topic}
                label="Consultation topic"
                value={form.topic}
                onChange={handleChange}
                placeholder="Help understanding recursion"
                maxLength={160}
            />
            <Field
                name="description"
                label="Preparation notes"
                as="textarea"
                value={form.description}
                onChange={handleChange}
                error={errors.description}
                placeholder="Share what you have tried and what you would like to cover."
                maxLength={1000}
            />
        </>
    );
}
