import { buildMatchingResponse, canRepeatMatches, getMatchingColumns, readMatchingSelections } from '../../utils/mapPracticeMatching';
import useMatchSwap from './useMatchSwap';
import './AssessmentAnswers.css';

/**
 * Terms stay in authored order and only the choices arrive shuffled, so a term is always
 * identified by the same words while its position in the list gives nothing away.
 * No choice is ever locked: picking one that another term has swaps the two.
 */
const MatchingAnswerInput = ({ question, value, onChange, labels, results, disabled }) => {
  const { terms, choices } = getMatchingColumns(question);
  const selections = readMatchingSelections(value);
  const verdicts = new Map((results || []).map((row) => [String(row.term), row.isCorrect]));
  const used = labels?.used || ((choice, term) => `${choice} (used for ${term})`);
  const nowIs = labels?.nowIs || ((term, choice) => `${term} is now ${choice}.`);
  const nowEmpty = labels?.nowEmpty || ((term) => `${term} is now empty.`);
  const swap = useMatchSwap({
    selections,
    canRepeat: canRepeatMatches(question),
    onChange: (next) => onChange(buildMatchingResponse(next)),
    describe: (term, choice) => (choice ? nowIs(term, choice) : nowEmpty(term))
  });

  if (!terms.length) {
    return <p className="assessment-answer-hint">{labels?.empty || 'This matching question has no pairs yet.'}</p>;
  }

  return (
    <div className="assessment-matching">
      <p className="assessment-answer-hint">{labels?.hint || 'Match each item with its correct partner.'}</p>
      {terms.map((term, index) => {
        const verdict = verdicts.get(term);
        const stateClass = verdict === true ? ' correct' : verdict === false ? ' incorrect' : '';
        return (
          <label className={`assessment-matching-row${stateClass}${swap.isMoved(term) ? ' moved' : ''}`} key={`${index}-${term}`}>
            <span className="assessment-matching-term">
              {term}
              {verdict != null && (
                <span className="assessment-matching-verdict">
                  {verdict ? labels?.correct || 'Correct' : labels?.incorrect || 'Wrong'}
                </span>
              )}
            </span>
            <select
              className={`assessment-matching-select${stateClass}`}
              value={selections.get(term) || ''}
              disabled={disabled}
              {...swap.selectProps(term)}
            >
              <option value="">{labels?.choose || 'Choose a match'}</option>
              {choices.map((choice, choiceIndex) => {
                const holder = choice === selections.get(term) ? undefined : swap.usedBy(choice, term);
                return (
                  <option key={`${index}-${choiceIndex}-${choice}`} value={choice}>
                    {holder === undefined ? choice : used(choice, holder)}
                  </option>
                );
              })}
            </select>
          </label>
        );
      })}
      <p className="assessment-matching-live" aria-live="polite">{swap.message}</p>
    </div>
  );
};

export default MatchingAnswerInput;
