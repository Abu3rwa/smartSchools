import { useCallback, useEffect, useState } from "react";
import toast from "react-hot-toast";
import ConfirmDialog from "../../../../components/common/ConfirmDialog";
import skillpathService from "../../../../services/skillpathService";
import { skillpathError } from "../../../skillpath/utils/skillpathErrors";
import QuestionForm from "./QuestionForm";
import QuestionLine from "./QuestionLine";

/** The questions students practise now for one standard. */
const StandardQuestions = ({ scope, standardId, standards, onChanged, t, i18n }) => {
  const [questions, setQuestions] = useState(null);
  const [editing, setEditing] = useState("");
  const [removing, setRemoving] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const { classId, subjectId } = scope;

  const load = useCallback(async () => {
    try {
      const data = await skillpathService.getQuestions({ classId, subjectId, standardId });
      setQuestions(data.questions);
    } catch (failure) {
      setError(skillpathError(t, i18n, failure, "errors.loadTeach"));
    }
  }, [classId, subjectId, standardId, t, i18n]);

  useEffect(() => { load(); }, [load]);

  const act = async (work) => {
    setBusy(true);
    setError("");
    try {
      await work();
      setEditing("");
      setRemoving(null);
      await load();
      onChanged();
      return true;
    } catch (failure) {
      const [problem] = failure?.response?.data?.data?.problems || [];
      setError(problem ? t(`check.reasons.${problem.code}`) : skillpathError(t, i18n, failure));
      setRemoving(null);
      return false;
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (await act(() => skillpathService.removeQuestion(removing.packId, removing.itemId))) toast.success(t("teach.questionRemoved"));
  };

  if (!questions) return error ? <p className="spt-error" role="alert">{error}</p> : <p role="status">{t("common.loading")}</p>;
  return (
    <div>
      {error && !editing ? <p className="spt-error" role="alert">{error}</p> : null}
      {questions.map((question) => {
        const key = `${question.packId}:${question.itemId}`;
        return editing === key ? (
          <QuestionForm
            key={key}
            question={question}
            standards={standards}
            busy={busy}
            error={error}
            onSave={(change) => act(() => skillpathService.changeQuestion(question.packId, question.itemId, change))}
            onCancel={() => { setEditing(""); setError(""); }}
            t={t}
          />
        ) : (
          <QuestionLine
            key={key}
            question={question}
            busy={busy}
            onEdit={() => { setEditing(key); setError(""); }}
            onRemove={() => setRemoving(question)}
            t={t}
          />
        );
      })}
      <ConfirmDialog
        open={Boolean(removing)}
        title={t("check.remove")}
        message={t("teach.confirmRemove")}
        confirmLabel={t("check.remove")}
        cancelLabel={t("common.cancel")}
        closeLabel={t("common.close")}
        busy={busy}
        onConfirm={remove}
        onCancel={() => setRemoving(null)}
        tone="danger"
      />
    </div>
  );
};

export default StandardQuestions;
