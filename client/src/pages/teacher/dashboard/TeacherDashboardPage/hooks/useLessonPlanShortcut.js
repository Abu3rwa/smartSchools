import { useCallback, useState } from 'react';
import { format } from 'date-fns';
import { useNavigate } from 'react-router-dom';
import lessonService from '../../../../../services/lessonService';
import { buildNewLessonQuery } from '../../../../../utils/newLessonPrefill';

/** Opens today's lesson plan for a class, or a new one filled in for it. */
const useLessonPlanShortcut = () => {
    const navigate = useNavigate();
    const [opening, setOpening] = useState(false);

    const openLessonPlan = useCallback(async ({ classId, subjectId }) => {
        const date = format(new Date(), 'yyyy-MM-dd');
        setOpening(true);
        try {
            const response = await lessonService.getLessons({
                class: classId,
                subject: subjectId,
                startDate: date,
                endDate: `${date}T23:59:59.999Z`,
                limit: 1
            });
            const [lesson] = response.data.lessons;
            navigate(lesson
                ? `/portal/lessons/${lesson._id}`
                : `/portal/lessons?${buildNewLessonQuery({ classId, subjectId, date })}`);
        } catch {
            // The API client has already told the teacher what went wrong.
            setOpening(false);
        }
    }, [navigate]);

    return { openLessonPlan, opening };
};

export default useLessonPlanShortcut;
