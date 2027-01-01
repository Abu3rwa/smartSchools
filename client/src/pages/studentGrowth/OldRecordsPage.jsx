import { Navigate, useLocation } from 'react-router-dom';
import { newAddress } from './utils/growthRules';

/** /plp/records, from before the pages were joined. Keeps the teacher a supervisor chose. */
export default function OldRecordsPage() {
    return <Navigate to={newAddress('records', useLocation().search)} replace />;
}
