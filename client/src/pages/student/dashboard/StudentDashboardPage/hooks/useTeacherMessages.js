import { useCallback, useEffect, useState } from 'react';
import notificationService from '../../../../../services/notificationService';

const MESSAGE_LIMIT = 3;

/** Unread short messages from teachers. They are optional, so a failed load leaves them out. */
const useTeacherMessages = () => {
    const [messages, setMessages] = useState([]);

    useEffect(() => {
        let cancelled = false;
        notificationService
            .getUnreadTeacherMessages(MESSAGE_LIMIT)
            .then((rows) => {
                if (!cancelled) setMessages(rows);
            })
            .catch(() => {});
        return () => {
            cancelled = true;
        };
    }, []);

    const dismiss = useCallback(async (id) => {
        await notificationService.markAsRead(id);
        setMessages((current) => current.filter((message) => message._id !== id));
    }, []);

    return { messages, dismiss };
};

export default useTeacherMessages;
