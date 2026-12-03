// Shared Mongoose field projections for auth, workspace summaries, and profile views.
module.exports = {
    AUTH_USER_PROJECTION: 'id role name email pronouns avatar',
    USER_SUMMARY_PROJECTION: 'id role name email pronouns avatar rank department campus motto specialties office bio education consultationStyle consultationTip offersGeneralConsultations program yearLevel enrolledTerm enrolledSectionIds -_id',
    FACULTY_DETAIL_PROJECTION: 'id role name pronouns avatar rank department campus motto specialties office bio education consultationStyle consultationTip offersGeneralConsultations -_id',
    STUDENT_SUMMARY_PROJECTION: 'id role name pronouns avatar program yearLevel -_id',
    PUBLIC_FACULTY_PROJECTION: 'id role name pronouns avatar rank department campus motto specialties offersGeneralConsultations -_id'
};
