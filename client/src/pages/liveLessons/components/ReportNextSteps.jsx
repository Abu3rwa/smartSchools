import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { HiOutlineArrowPath, HiOutlinePencilSquare } from "react-icons/hi2";
import api from "../../../config/api";

/**
 * The respond step of the lesson, on the report: start a reteach draft from the questions the class
 * missed, and leave a note that shows before this lesson is taught next time.
 */
export default function ReportNextSteps({ sessionId, initialNote = "" }) {
  const navigate = useNavigate();
  const [note, setNote] = useState(initialNote);
  const [savedNote, setSavedNote] = useState(initialNote);
  const [savingNote, setSavingNote] = useState(false);
  const [reteaching, setReteaching] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const startReteach = async () => {
    setReteaching(true);
    setError("");
    setMessage("");
    try {
      const response = await api.post(`/live/sessions/${sessionId}/reteach-draft`);
      const draftId = response.data?.data?.draftId;
      if (draftId) navigate(`/portal/live-lessons/ai-builder/${draftId}`);
    } catch (requestError) {
      const data = requestError.response?.data;
      if (data?.code === "NOTHING_TO_RETEACH") setMessage(data.message);
      else setError(data?.message || "Could not start a reteach lesson.");
    } finally {
      setReteaching(false);
    }
  };

  const saveNote = async () => {
    setSavingNote(true);
    setError("");
    setMessage("");
    try {
      const response = await api.patch(`/live/sessions/${sessionId}/note`, { note });
      const stored = response.data?.data?.note ?? note;
      setNote(stored);
      setSavedNote(stored);
      setMessage("Note saved. It shows before you teach this lesson again.");
    } catch (requestError) {
      setError(requestError.response?.data?.message || "Could not save the note.");
    } finally {
      setSavingNote(false);
    }
  };

  return (
    <section className="live-review-card live-report-next-steps no-print" aria-label="Next steps">
      <div className="live-report-next-step">
        <div>
          <h3>Reteach what the class missed</h3>
          <p>
            Starts a short lesson in the AI builder from the questions under 70% correct, with new
            questions on the same ideas. Nothing is generated until you build it there.
          </p>
        </div>
        <button type="button" className="live-session-primary" onClick={startReteach} disabled={reteaching}>
          <HiOutlineArrowPath /> {reteaching ? "Starting…" : "Reteach"}
        </button>
      </div>
      <div className="live-report-next-step live-report-note">
        <label htmlFor={`live-note-${sessionId}`}>
          <HiOutlinePencilSquare /> Note for next time
        </label>
        <textarea
          id={`live-note-${sessionId}`}
          value={note}
          maxLength={1000}
          rows={2}
          placeholder="For example: slide 6 needed more examples."
          onChange={(event) => setNote(event.target.value)}
        />
        <button
          type="button"
          className="live-session-secondary"
          onClick={saveNote}
          disabled={savingNote || note.trim() === savedNote.trim()}
        >
          {savingNote ? "Saving…" : "Save note"}
        </button>
      </div>
      {message && <p className="live-report-next-message" role="status">{message}</p>}
      {error && <p className="live-report-export-error" role="alert">{error}</p>}
    </section>
  );
}
