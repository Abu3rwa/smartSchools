import { useTranslation } from 'react-i18next';
import ChoiceList from '../../../../../components/student/question/ChoiceList';
import MatchingAnswerInput from '../../../../../components/assessment/MatchingAnswerInput';
import OrderingAnswerInput from '../../../../../components/assessment/OrderingAnswerInput';
import FillInBlankAnswerInput from '../../../../../components/assessment/FillInBlankAnswerInput';
import NumericAnswerInput from '../../../../../components/assessment/NumericAnswerInput';

const STEPS = ['answer', 'prove', 'explain'];

const Written = ({ question, value, onChange, t }) => (
    <div className="sq-write">
        {question.passage?.text ? (
            <ol className="sq-steps">
                {STEPS.map((step) => (
                    <li key={step}>{t(`question.steps.${step}`)}</li>
                ))}
            </ol>
        ) : null}
        <label>
            <span>{t('question.write.label')}</span>
            <textarea rows={6} dir="auto" value={value ?? ''} onChange={(event) => onChange(event.target.value)} />
        </label>
        <p className="sq-kept">{String(value ?? '').trim() ? t('question.write.kept') : ''}</p>
    </div>
);

/** The answer to one question, whatever kind it is. */
const AnswerArea = ({ question, value, onChange }) => {
    const { t } = useTranslation('studentPractice');
    const { questionType: type } = question;

    if (type === 'short_answer') return <Written question={question} value={value} onChange={onChange} t={t} />;
    if (type === 'numeric_response') {
        return (
            <NumericAnswerInput
                question={question}
                value={value ?? ''}
                onChange={onChange}
                labels={{
                    prompt: t('question.write.label'), unit: t('question.number.unit'), decimals: t('question.number.decimals'),
                    fractions: t('question.number.fractions'), percent: t('question.number.percent')
                }}
            />
        );
    }
    if (type === 'fill_in_blank') {
        return (
            <FillInBlankAnswerInput
                question={question}
                value={value}
                onChange={onChange}
                labels={{ hint: t('question.blank.hint'), placeholder: t('question.blank.placeholder'), blank: t('question.blank.name') }}
            />
        );
    }
    if (type === 'matching') {
        return (
            <MatchingAnswerInput
                question={question}
                value={value}
                onChange={onChange}
                labels={{
                    hint: t('question.match.hint'), choose: t('question.match.choose'), empty: t('question.noChoices'),
                    used: (choice, term) => t('question.match.used', { choice, term }),
                    nowIs: (term, choice) => t('question.match.nowIs', { term, choice }),
                    nowEmpty: (term) => t('question.match.nowEmpty', { term })
                }}
            />
        );
    }
    if (type === 'ordering') {
        return (
            <OrderingAnswerInput
                question={question}
                value={value}
                onChange={onChange}
                labels={{
                    hint: t('question.order.hint'), empty: t('question.noChoices'), emptyAnswer: t('question.order.none'),
                    moveUp: (text) => t('question.order.up', { text }), moveDown: (text) => t('question.order.down', { text }),
                    remove: (text) => t('question.order.removeOne', { text }), removeLabel: t('question.order.remove'),
                    add: t('question.order.add'), allPlaced: t('question.order.all')
                }}
            />
        );
    }
    const multiple = type === 'multiple_select';
    const options = (question.options || []).map((option) => ({ id: option.label, text: option.text || option.label }));
    if (!options.length) return <p>{t('question.noChoices')}</p>;
    return (
        <ChoiceList
            options={options}
            value={multiple ? value || [] : value}
            onChange={onChange}
            multiple={multiple}
            letters={type !== 'true_false'}
            label={t(multiple ? 'question.choices.many' : 'question.choices.one')}
        />
    );
};

export default AnswerArea;
