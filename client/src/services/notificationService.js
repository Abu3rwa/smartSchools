import api from '../config/api';

const notificationService = {
    // Send grade update notification
    sendGradeUpdateNotification: async (studentId, gradeData) => {
        const response = await api.post('/notifications/grade-update', { studentId, gradeData });
        return response.data;
    },

    // Send daily report
    sendDailyReport: async (studentId, date) => {
        const response = await api.post(`/notifications/daily-report/${studentId}`, { date });
        return response.data;
    },

    // Send monthly report
    sendMonthlyReport: async (studentId, month, academicYear) => {
        const response = await api.post(`/notifications/monthly-report/${studentId}`, { month, academicYear });
        return response.data;
    },

    // Send weekly report
    sendWeeklyReport: async (studentId, weekStartDate, weekEndDate) => {
        const response = await api.post(`/notifications/weekly-report/${studentId}`, { weekStartDate, weekEndDate });
        return response.data;
    },

    // Send class notifications
    sendClassNotifications: async (classId, type, data) => {
        const response = await api.post(`/notifications/class/${classId}`, { type, ...data });
        return response.data;
    },

    // Get notification history
    getNotificationHistory: async (params = {}) => {
        const response = await api.get('/notifications', { params });
        return response.data;
    },

    getUnreadTeacherMessages: async (limit) => {
        const response = await api.get('/notifications', {
            params: { type: 'student_practice_message', status: 'pending', limit },
            skipErrorToast: true
        });
        return response.data.data.notifications;
    },

    markAsRead: async (id) => {
        await api.patch(`/notifications/${id}/read`, null, { skipErrorToast: true });
    },

    getGmailCleanupStatus: async () => {
        const response = await api.get('/notifications/gmail-cleanup/status');
        return response.data.data;
    },

    getGmailAuthorizationUrl: async () => {
        const response = await api.get('/google-classroom/auth/url', {
            params: { returnTo: 'notifications' }
        });
        return response.data.authUrl;
    },

    previewGmailCleanup: async (payload) => {
        const response = await api.post('/notifications/gmail-cleanup/preview', payload);
        return response.data.data;
    },

    trashGmailSentMessages: async (previewToken, confirmation) => {
        const response = await api.post('/notifications/gmail-cleanup/trash', {
            previewToken,
            confirmation
        });
        return response.data.data;
    },

    // Get single notification
    getNotification: async (id) => {
        const response = await api.get(`/notifications/${id}`);
        return response.data;
    },

    // Resend notification
    resendNotification: async (id) => {
        const response = await api.post(`/notifications/${id}/resend`);
        return response.data;
    },

    // Run attendance reminder job using school-configured delay
    runAttendanceReminder: async () => {
        const response = await api.post('/attendance-taking-reminders/run');
        return response.data;
    },

    // Get school attendance reminder settings
    getAttendanceReminderSettings: async () => {
        const response = await api.get('/schools/me/attendance-reminder-settings');
        return response.data;
    },

    // Update school attendance reminder settings
    updateAttendanceReminderSettings: async (payload) => {
        const response = await api.patch('/schools/me/attendance-reminder-settings', payload);
        return response.data;
    },

    // Get attendance reminder history
    getAttendanceReminders: async (params = {}) => {
        const response = await api.get('/attendance-taking-reminders', { params });
        return response.data;
    }
};

export default notificationService;
