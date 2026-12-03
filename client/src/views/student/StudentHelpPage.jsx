import HelpGuide from '../shared/HelpGuide.jsx';

const STEPS = [
    ['Find faculty', 'Search by name, department, or subject, then compare open consultation times.'],
    ['Request a time', 'Pick a slot and say what you want to discuss. The slot is held for you while the faculty member reviews it.'],
    ['Track the status', 'Pending, confirmed, declined, completed, or cancelled: every status is shown in My appointments.'],
    ['Update or cancel', 'Edit or delete your topic, or cancel if you can no longer attend.'],
];

export default function StudentHelpPage() {
    return (
        <HelpGuide
            subtitle="A quick guide to how consultations work in FacultyConnect."
            steps={STEPS}
            style={{ maxWidth: 760 }}
        />
    );
}
