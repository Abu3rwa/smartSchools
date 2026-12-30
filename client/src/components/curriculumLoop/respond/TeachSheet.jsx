import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { buildReteachLessonQuery } from '../../../utils/reteachPrefill';
import Sheet from './Sheet';
import { decisionFor } from './respondModel';
import { SkillLine } from './SheetParts';

const LIVE_LESSONS_ON = import.meta.env.VITE_LIVE_LESSONS_ENABLED === 'true';
const PRACTICE_FIRST = { individual: true, small_group: true };

/** Ways to teach a skill again. Nothing is marked as started until something is saved. */
const TeachSheet = ({ target, onClose, onSeeDetails, onGivePractice, onLiveLesson }) => {
    const { t } = useTranslation('respond');
    const navigate = useNavigate();
    const { scope, students, title } = target;
    const forFew = Boolean(PRACTICE_FIRST[target.decision]);

    const planLesson = () => {
        const query = buildReteachLessonQuery({
            ...scope,
            cycleId: target.roundId,
            decision: decisionFor({ suggested: target.decision, studentCount: students.length }),
            studentIds: students.map((student) => student.id),
            title: t('teach.lessonTitle', { skill: title }),
            returnTo: target.returnTo
        });
        navigate(`/portal/lessons?${new URLSearchParams(query)}`, { state: { reteachOutline: t('teach.outline', { skill: title }) } });
    };

    return (
        <Sheet title={t('teach.title')} subtitle={<SkillLine target={target} onSeeDetails={onSeeDetails} />} onClose={onClose} testId="teach-again">
            {target.assessOthersFirst && <p><strong>{t('teach.assessOthers', target.assessOthersFirst)}</strong></p>}
            <p>{forFew ? t('teach.few', { count: students.length }) : t('teach.most')}</p>
            <div className="rs-ways">
                {LIVE_LESSONS_ON && (
                    <button type="button" className="rs-way" onClick={onLiveLesson}>
                        <b>{t('teach.live')}</b><span>{forFew ? t('teach.liveFew') : t('teach.liveMost')}</span>
                    </button>
                )}
                <button type="button" className="rs-way" onClick={planLesson}>
                    <b>{t('teach.plan')}</b><span>{t('teach.planText')}</span>
                </button>
                <button type="button" className="rs-way" onClick={() => onGivePractice()}>
                    <b>{t('teach.practice')}</b><span>{t('teach.practiceText')}</span>
                </button>
            </div>
            <p className="rs-hint">{t('teach.honest')}</p>
        </Sheet>
    );
};

export default TeachSheet;
