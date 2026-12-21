import { useCallback, useEffect, useState } from "react";
import { HiOutlineBookmark, HiOutlineMagnifyingGlass, HiOutlinePlus, HiOutlineTrash } from "react-icons/hi2";
import api from "../../../config/api";
import { buildLiveQuestionPayload, prepareLiveQuestion } from "../../../utils/liveLessonQuestionDraft.js";

const KIND_LABELS = {
  mcq: "Multiple choice",
  tf: "True or false",
  multi_select: "Choose all",
  matching: "Matching",
  ordering: "Ordering",
  fill_in_blank: "Fill in the blank",
  numeric: "Number",
  text: "Written answer",
};

/**
 * The teacher's question bank in the lesson editor. "Save" keeps the current question as it stands
 * for reuse; "Insert" adds a saved question to this lesson as a new question slide.
 */
export default function QuestionBankPanel({ lessonId, activeSlide, subject, grade, onInsert }) {
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState([]);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const load = useCallback(async (query = "") => {
    setLoading(true);
    setError("");
    try {
      const response = await api.get("/live/question-bank", { params: query ? { q: query } : {} });
      setItems(response.data?.data?.items || []);
    } catch (requestError) {
      setError(requestError.response?.data?.message || "Could not load the question bank.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (open) void load();
  }, [open, load]);

  const saveCurrent = async () => {
    setSaving(true);
    setError("");
    setMessage("");
    try {
      await api.post("/live/question-bank", {
        question: buildLiveQuestionPayload(activeSlide.question),
        title: activeSlide.title || "",
        subject: subject || "",
        grade: grade || "",
        ...(lessonId ? { lessonId } : {}),
      });
      setMessage("Saved to your question bank.");
      if (open) void load(search);
    } catch (requestError) {
      setError(requestError.response?.data?.message || "Could not save this question.");
    } finally {
      setSaving(false);
    }
  };

  const remove = async (item) => {
    setError("");
    try {
      await api.delete(`/live/question-bank/${item._id}`);
      setItems((current) => current.filter((row) => row._id !== item._id));
    } catch (requestError) {
      setError(requestError.response?.data?.message || "Could not delete this question.");
    }
  };

  const canSave = Boolean(activeSlide?.question);

  return (
    <section className="live-bank" aria-label="Question bank">
      <div className="live-bank-actions">
        {activeSlide?.question && (
          <button
            type="button"
            className="live-secondary-button"
            onClick={saveCurrent}
            disabled={!canSave || saving}
          >
            <HiOutlineBookmark /> {saving ? "Saving…" : "Save question to bank"}
          </button>
        )}
        <button
          type="button"
          className="live-secondary-button"
          aria-expanded={open}
          onClick={() => setOpen((value) => !value)}
        >
          <HiOutlinePlus /> {open ? "Close question bank" : "Insert from question bank"}
        </button>
      </div>
      {message && <p className="live-bank-message" role="status">{message}</p>}
      {error && <p className="live-bank-error" role="alert">{error}</p>}
      {open && (
        <div className="live-bank-list">
          <form
            className="live-bank-search"
            onSubmit={(event) => {
              event.preventDefault();
              void load(search.trim());
            }}
          >
            <HiOutlineMagnifyingGlass aria-hidden="true" />
            <input
              type="search"
              value={search}
              placeholder="Search your saved questions"
              aria-label="Search your saved questions"
              onChange={(event) => setSearch(event.target.value)}
            />
          </form>
          {loading ? (
            <p className="live-bank-empty">Loading…</p>
          ) : items.length === 0 ? (
            <p className="live-bank-empty">
              No saved questions yet. Open a question slide in a saved lesson and press “Save question to bank”.
            </p>
          ) : (
            <ul>
              {items.map((item) => (
                <li key={item._id}>
                  <div>
                    <strong dir="auto">{item.question?.prompt || item.title}</strong>
                    <small>
                      {KIND_LABELS[item.kind] || item.kind}
                      {item.subject ? ` · ${item.subject}` : ""}
                      {item.grade ? ` · ${item.grade}` : ""}
                    </small>
                  </div>
                  <button
                    type="button"
                    className="live-secondary-button"
                    onClick={() => onInsert({ ...item, question: prepareLiveQuestion(item.question) })}
                  >
                    Insert
                  </button>
                  <button
                    type="button"
                    className="live-bank-delete"
                    aria-label="Delete from question bank"
                    onClick={() => void remove(item)}
                  >
                    <HiOutlineTrash />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}
