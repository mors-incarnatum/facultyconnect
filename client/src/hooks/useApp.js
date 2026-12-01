import { createContext, useContext } from 'react';

export const AuthContext = createContext(null);
export const FacultyRecordsContext = createContext(null);
export const StudentRecordsContext = createContext(null);
export const ClockContext = createContext(null);
export const WorkspaceControlContext = createContext(null);
export const FeedbackContext = createContext(null);
export const AppointmentDataContext = createContext(null);
export const StudentWorkspaceContext = createContext(null);
export const FacultyWorkspaceContext = createContext(null);

function useContextValue(context, hookName) {
    const value = useContext(context);
    if (!value) {
        throw new Error(`${hookName} must be used within AppProvider.`);
    }
    return value;
}

export const useAuthState = () => useContextValue(AuthContext, 'useAuthState');
export const useFacultyDirectory = () => useContextValue(FacultyRecordsContext, 'useFacultyDirectory');
export const useStudentRecordsState = () => useContextValue(StudentRecordsContext, 'useStudentRecordsState');
export const useClockState = () => useContextValue(ClockContext, 'useClockState');
export const useWorkspaceControl = () => useContextValue(WorkspaceControlContext, 'useWorkspaceControl');
export const useFeedback = () => useContextValue(FeedbackContext, 'useFeedback');
export const useAppointmentData = () => useContextValue(AppointmentDataContext, 'useAppointmentData');
export const useStudentWorkspace = () => useContextValue(StudentWorkspaceContext, 'useStudentWorkspace');
export const useFacultyWorkspace = () => useContextValue(FacultyWorkspaceContext, 'useFacultyWorkspace');
