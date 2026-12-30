import { useTranslation } from 'react-i18next';
import { HiCheck, HiOutlineChatAlt2, HiOutlineDocumentText, HiOutlinePencilAlt } from 'react-icons/hi';
import { ringArcs, RING_LEVELS } from '../../../utils/levelRing';
import { toneVar } from '../../../constants';
import SupportProgress from '../../../../../../../components/curriculumLoop/SupportProgress';
import { Ring } from '../ClassRing';

// Small drawings of the real cards with made-up names. The step's own words say
// what they show, so screen readers skip them and nothing in them can be pressed.

const LEVELS = { beginning: 4, developing: 22, meets: 24, exceeds: 2 };

const Button = ({ children, main = false, press = false }) => (
    <span className={`ti-btn small ${main ? 'primary' : 'outline'}${press ? ' tg-press' : ''}`}>{children}</span>
);

const Person = ({ name, tone, reason, reasonTone, children }) => (
    <li>
        <span className="td-init" style={{ '--avatar': toneVar(tone) }}>{name.trim().slice(-1)}</span>
        <span className="tg-person">
            <b>{name}</b>
            <span className="tg-reason" style={{ '--tone': toneVar(reasonTone) }}>{reason}</span>
        </span>
        {children}
    </li>
);

const Day = ({ t, names }) => {
    const { t: tDay } = useTranslation('dashboard', { keyPrefix: 'teacherDashboard.todaySchedule' });
    return (
        <div className="tg-card tg-day">
            <div className="ti-day-line">
                <p>
                    <span className="ti-day-label">{tDay('next')}</span>
                    <strong>{t('picture.className')}</strong>
                    <span>{t('picture.subject')}</span>
                    <b className="ti-day-when">{tDay('startsIn', { m: 20 })}</b>
                </p>
                <span className="tg-textlink tg-press">{names.showDay}</span>
            </div>
            <div className="tg-soft">
                <small>{names.sitWith}</small>
                <ul className="tg-names">
                    {['studentA', 'studentB'].map((key) => <li key={key}>{t(`picture.${key}`)}</li>)}
                </ul>
            </div>
        </div>
    );
};

const RingPicture = ({ t }) => {
    const { t: tCard } = useTranslation('dashboard', { keyPrefix: 'teacherDashboard.improvement.classLevels' });
    return (
        <div className="tg-card tg-ringcard">
            <Ring arcs={ringArcs(LEVELS)} label={t('picture.className')}>
                <span className="ti-ring-name">{t('picture.className')}</span>
                <b className="tg-mark">{tCard('percentThere', { percent: '50%' })}</b>
            </Ring>
            <ul className="tg-levels">
                {RING_LEVELS.map((level) => (
                    <li key={level}><i data-level={level} />{tCard(`levels.${level}`)}<b>{LEVELS[level]}</b></li>
                ))}
            </ul>
        </div>
    );
};

const Counts = ({ t }) => {
    const { t: tEvidence } = useTranslation('dashboard', { keyPrefix: 'teacherDashboard.improvement.classLevels.evidence' });
    return (
        <div className="tg-card tg-countcard">
            <span className="ti-evidence-button tg-press"><HiOutlineDocumentText size={16} />{tEvidence('quizzes', { count: 2 })}</span>
            <div className="tg-soft">
                <strong>{tEvidence('title')}</strong>
                <ul className="tg-quizzes">
                    <li><HiCheck size={16} />{t('picture.quizOne')}</li>
                    <li><HiCheck size={16} />{t('picture.quizTwo')}</li>
                </ul>
                <small>{tEvidence('onlyReportCard')}</small>
            </div>
        </div>
    );
};

const People = ({ t, names }) => (
    <div className="tg-card">
        <h4>{names.people}</h4>
        <ul className="tg-people">
            <Person name={t('picture.studentA')} tone="blue" reason={names.notThere} reasonTone="red"><Button main press>{names.support}</Button></Person>
            <Person name={t('picture.studentB')} tone="purple" reason={names.practiceLate} reasonTone="amber"><Button>{names.remind}</Button></Person>
            <Person name={t('picture.studentC')} tone="cyan" reason={names.passedQuiz} reasonTone="emerald"><Button>{names.praise}</Button></Person>
        </ul>
    </div>
);

const Skills = ({ t, names }) => (
    <div className="tg-card">
        <h4>{names.skills}</h4>
        <div className="tg-row"><b>{t('picture.skill')}</b><b className="ti-decision">{names.group}</b></div>
        <span className="ti-progress">
            <span className="ti-progress-bar"><i style={{ width: '54%' }} /></span>
            {t('picture.notYetOf')}
        </span>
        <div className="tg-buttons"><Button main press>{names.practice}</Button><Button>{names.teach}</Button></div>
    </div>
);

const Choice = ({ icon: Icon, title, text, press }) => (
    <div className={`tg-choice${press ? ' tg-press' : ''}`}>
        <i><Icon size={20} /></i>
        <span><b>{title}</b><small>{text}</small></span>
    </div>
);

const Support = ({ t, names }) => (
    <div className="tg-card">
        <div className="tg-row"><h4>{t('picture.studentA')}</h4><small>{t('picture.skill')}</small></div>
        <b>{names.how}</b>
        <Choice icon={HiOutlineChatAlt2} title={names.explain} text={names.explainText} press />
        <Choice icon={HiOutlinePencilAlt} title={names.practice} text={names.practiceText} />
    </div>
);

const Explain = ({ t, names }) => (
    <div className="tg-card">
        <h4>{names.explain}</h4>
        <div className="tg-soft">
            <small>{names.ask}</small>
            <b>{t('picture.question')}</b>
            <span className="tg-sentence" dir="ltr">{t('picture.sentence')}</span>
            <span className="tg-answer"><HiCheck size={16} />{t('picture.answer')}</span>
        </div>
        <div className="tg-buttons even"><Button>{names.notYet}</Button><Button main press>{names.gotIt}</Button></div>
    </div>
);

const Quiz = ({ t, names }) => (
    <div className="tg-card">
        <div className="tg-row"><h4>{names.reportQuiz}</h4><small>{t('picture.studentA')}</small></div>
        <div className="tg-soft">
            <b>{t('picture.questionsReady')}</b>
            <span className="tg-lines"><i /><i /><i /></span>
        </div>
        <p className="tg-notice">{names.quizCounts}</p>
        <div className="tg-buttons even"><Button main press>{names.sendQuiz}</Button></div>
    </div>
);

const Passed = ({ t }) => (
    <div className="tg-card tg-result">
        <i className="tg-badge"><HiCheck size={28} /></i>
        <h4>{t('picture.studentA')}</h4>
        <SupportProgress step="done" percent={80} />
        <small>{t('picture.closed')}</small>
    </div>
);

const Again = ({ t, names }) => (
    <div className="tg-card">
        <h4>{names.people}</h4>
        <ul className="tg-people">
            <Person name={t('picture.studentA')} tone="blue" reason={names.quizNotPassed} reasonTone="red"><Button main press>{names.helpAgain}</Button></Person>
        </ul>
        <div className="tg-soft"><SupportProgress step="quiz_not_passed" percent={40} /></div>
    </div>
);

const Rounds = ({ t, names }) => (
    <div className="tg-card">
        <div className="tg-row"><h4>{names.allRounds}</h4><small>{t('picture.skill')}</small></div>
        <ul className="tg-rounds">
            <li><b>{t('picture.studentA')}</b><SupportProgress step="done" percent={80} /></li>
            <li><b>{t('picture.studentB')}</b><SupportProgress step="quiz_sent" /></li>
            <li><b>{t('picture.studentC')}</b><SupportProgress step="practice_sent" /></li>
        </ul>
    </div>
);

const PICTURES = {
    day: Day,
    ring: RingPicture,
    counts: Counts,
    people: People,
    skills: Skills,
    support: Support,
    explain: Explain,
    quiz: Quiz,
    passed: Passed,
    again: Again,
    rounds: Rounds
};

const GuidePicture = ({ step, t, names }) => {
    const Picture = PICTURES[step];
    return <Picture t={t} names={names} />;
};

export default GuidePicture;
