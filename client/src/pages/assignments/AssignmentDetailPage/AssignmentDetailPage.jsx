import { useParams } from 'react-router-dom';
import { useSelector } from 'react-redux';
import { selectUser } from '../../../store/slices/authSlice';
import useAssignmentDetailData from './hooks/useAssignmentDetailData';
import AssignmentDetailEmptyState from './components/AssignmentDetailEmptyState';
import AssignmentDetailContent from './components/AssignmentDetailContent';
import { StudentAssignment, StudentAssignmentLoading, StudentAssignmentMissing } from './student/StudentAssignment';
import './AssignmentDetailPage.css';

const StudentView = ({ assignmentId }) => {
  const { loading, assignment, lessonPlans, isMissing, reload } = useAssignmentDetailData(assignmentId);
  if (loading) return <StudentAssignmentLoading />;
  if (!assignment) return <StudentAssignmentMissing isMissing={isMissing} onRetry={reload} />;
  return <StudentAssignment assignment={assignment} lessonPlans={lessonPlans} />;
};

const ParentView = ({ assignmentId }) => {
  const { loading, assignment, lessonPlans } = useAssignmentDetailData(assignmentId);
  if (loading) {
    return (
      <div className="student-assignment-detail-page">
        <div className="loading-container">
          <div className="spinner" />
        </div>
      </div>
    );
  }
  if (!assignment) return <AssignmentDetailEmptyState />;
  return <AssignmentDetailContent assignment={assignment} lessonPlans={lessonPlans} />;
};

/** One assignment. Students and parents open the same address and see their own page. */
const AssignmentDetailPage = () => {
  const { assignmentId } = useParams();
  const user = useSelector(selectUser);
  const View = user?.role === 'parent' ? ParentView : StudentView;
  return <View key={assignmentId} assignmentId={assignmentId} />;
};

export default AssignmentDetailPage;
