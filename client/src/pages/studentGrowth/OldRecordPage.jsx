import { useCallback } from 'react';
import { Navigate, useParams, useSearchParams } from 'react-router-dom';
import { studentGrowthApi } from '../../api/studentGrowthApi';
import { useGrowth, useGrowthText } from './growthHooks';
import { Loaded } from './parts';
import { recordAddress } from './utils/growthRules';
import './studentGrowth.css';

/** /plp/records/:id. The server says whose record it is, only to someone who may open it. */
export default function OldRecordPage() {
    const { i18n } = useGrowthText();
    const { id } = useParams();
    const [params] = useSearchParams();
    const goalId = params.get('goalId') || '';
    const taskId = params.get('taskId') || '';
    const load = useCallback((signal) => studentGrowthApi.recordPlace(id, {
        ...(goalId ? { goalId } : {}), ...(taskId ? { taskId } : {})
    }, signal), [id, goalId, taskId]);
    const place = useGrowth(load);
    return (
        <div className="sg-page" dir={i18n.dir()}>
            <Loaded state={place}>{(data) => <Navigate to={recordAddress(data, taskId)} replace />}</Loaded>
        </div>
    );
}
