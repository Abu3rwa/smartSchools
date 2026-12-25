/** Students who fell behind after the practice was sent. */
const AddStudents = ({ round, addingId, onAdd, t }) => (round.uncovered?.length > 0 ? (
    <p className="ti-uncovered">
        <span>{t('uncovered', { count: round.uncovered.length })}</span>
        <button type="button" className="ti-btn outline small" disabled={Boolean(addingId)} onClick={() => onAdd(round)}>
            {addingId === round.id ? t('adding') : t('addThem')}
        </button>
    </p>
) : null);

export default AddStudents;
