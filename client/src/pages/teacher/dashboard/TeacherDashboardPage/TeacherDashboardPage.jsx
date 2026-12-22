import { useSelector } from 'react-redux';
import {
    selectHasFeature,
    selectSchoolFeaturesError,
    selectSchoolFeaturesKnown
} from '../../../../store/slices/schoolFeaturesSlice';
import ClassicDashboard from './components/ClassicDashboard';
import ImprovementDashboard from './components/improvement/ImprovementDashboard';
import { CardSkeleton } from './components/improvement/StatusBlocks';
import './TeacherDashboardPage.css';

const TeacherDashboardPage = () => {
    const hasAcademicExcellence = useSelector((state) => selectHasFeature(state, 'curriculumLoop'));
    const featuresKnown = useSelector(selectSchoolFeaturesKnown);
    const featuresError = useSelector(selectSchoolFeaturesError);

    if (hasAcademicExcellence) return <ImprovementDashboard />;
    // Waiting for the school's features avoids flashing the wrong layout.
    if (!featuresKnown && !featuresError) {
        return (
            <div className="tdash">
                <CardSkeleton rows={3} />
            </div>
        );
    }
    return <ClassicDashboard />;
};

export default TeacherDashboardPage;
