import { useTranslation } from 'react-i18next';
import LiveGroupModal from '../../../../academicExcellence/TeacherAcademicExcellencePage/components/LiveGroupModal';
import '../../../../academicExcellence/TeacherAcademicExcellencePage/TeacherAcademicExcellencePage.css';

/** The Academic Excellence live group window, loaded only when a teacher asks for it. */
const LiveGroupDialog = ({ target, onClose }) => {
    const { t, ready } = useTranslation('curriculumLoop');
    // The window names the group on its first render, so its texts must be there.
    if (!ready) return null;
    return <LiveGroupModal target={target} t={t} onClose={onClose} />;
};

export default LiveGroupDialog;
