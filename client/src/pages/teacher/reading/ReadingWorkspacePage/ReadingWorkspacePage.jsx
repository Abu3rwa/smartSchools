import { lazy, Suspense, useCallback, useDeferredValue, useMemo, useRef, useState } from "react";
import { HiArrowLeft } from "react-icons/hi";
import { useTranslation } from "react-i18next";
import toast from "react-hot-toast";
import readingService from "../../../../services/readingService.js";
import { nextSort } from "../ReadingTextsListPage/readingTablePresentation.js";
import ReadingList from "./ReadingList.jsx";
import ReadingDetail from "./ReadingDetail.jsx";
import { useReadingWorkspace } from "./hooks/useReadingWorkspace.js";
import {
  ALL_CLASSES,
  NO_CLASS,
  buildRows,
  classFromLink,
  classOptions,
  countByText,
  filterByShow,
  headerStats,
  searchRows,
  selectRow,
  sortRows,
} from "./workspaceModel.js";
import "../readingTable.css";
import "./ReadingWorkspacePage.css";

const AssignForm = lazy(() => import("./AssignForm.jsx"));
const ReadingCsvImportPanel = lazy(() => import("../ReadingTextsListPage/ReadingCsvImportPanel.jsx"));
const ReadingEditorModal = lazy(() => import("../ReadingTextsListPage/ReadingEditorModal.jsx"));
const ReadingLevelsView = lazy(() => import("./ReadingLevelsView.jsx"));

const CLASS_STORAGE = "rw-class";
const readStoredClass = () => {
  try {
    return window.localStorage.getItem(CLASS_STORAGE) || "";
  } catch {
    return "";
  }
};
const storeClass = (value) => {
  try {
    window.localStorage.setItem(CLASS_STORAGE, value);
  } catch {
    // Remembering the class is only a convenience.
  }
};

const STATS = [
  ["readings", "reading:texts.statsReadings"],
  ["assigned", "reading:texts.statsAssigned"],
  ["shared", "reading:texts.statsShared"],
  ["assignments", "reading:assignments.statsAssignments"],
  ["students", "reading:assignments.statsStudents"],
  ["submitted", "reading:assignments.statsSubmitted"],
];

export default function ReadingWorkspacePage() {
  const { t, i18n } = useTranslation(["reading"]);
  const data = useReadingWorkspace();
  const {
    texts, assignments, classes, academicYear, loading, params, write, results,
  } = data;

  const [storedClass, setStoredClass] = useState(readStoredClass);
  const [search, setSearch] = useState("");
  const [show, setShow] = useState("all");
  const [sort, setSort] = useState({ key: "added", direction: "desc" });
  const [pinned, setPinned] = useState(null);
  const [editing, setEditing] = useState(null);
  const [editorLoading, setEditorLoading] = useState(false);
  const [editorSaving, setEditorSaving] = useState(false);
  const busy = useRef({ form: false, audio: false });
  const deferredSearch = useDeferredValue(search);

  const assignmentParam = params.get("assignment") || "";
  const textParam = params.get("text") || "";
  const studentParam = params.get("student") || "";
  const view = params.get("view") || "";

  const options = useMemo(() => classOptions(classes, assignments), [classes, assignments]);
  const classNames = useMemo(() => new Map(options.map((option) => [option.id, option.name])), [options]);
  const wanted = params.get("class")
    || classFromLink(assignments, { assignmentId: assignmentParam, textId: textParam })
    || storedClass;
  const classKey = classNames.has(wanted) ? wanted : ALL_CLASSES;

  const counts = useMemo(() => countByText(assignments), [assignments]);
  const rows = useMemo(
    () => buildRows({ texts, assignments, classKey, classNames }),
    [texts, assignments, classKey, classNames],
  );
  const sorted = useMemo(() => sortRows(rows, sort, counts), [rows, sort, counts]);
  const visible = useMemo(
    () => searchRows(filterByShow(sorted, show), deferredSearch),
    [sorted, show, deferredSearch],
  );
  const stats = useMemo(() => headerStats(texts, assignments, classKey), [texts, assignments, classKey]);

  const selected = loading ? null : selectRow({
    rows, visible, assignmentId: assignmentParam, textId: textParam, pinned,
  });
  // Keeps the open reading in place while the list is searched or sorted.
  if (selected && pinned?.key !== selected.key) {
    setPinned({ key: selected.key, textId: selected.textId });
  }

  const importing = view === "import";
  const levelsView = view === "levels";
  const assigning = view === "assign" && Boolean(selected?.inLibrary);
  // Below 900px only one column shows: the list until something is chosen.
  const showDetail = Boolean(assignmentParam || textParam || view);

  const formats = useMemo(() => {
    const date = (value, fallback = "—") => (value
      ? new Date(value).toLocaleDateString(i18n.language, { day: "2-digit", month: "short", year: "numeric" })
      : fallback);
    return {
      date,
      due: (value) => date(value, t("reading:assignments.noDueDate")),
      time: (value) => new Date(value).toLocaleTimeString(i18n.language, { hour: "2-digit", minute: "2-digit" }),
      dateTime: (value) => new Date(value).toLocaleString(i18n.language, {
        day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit",
      }),
    };
  }, [i18n.language, t]);

  const setFormBusy = useCallback((value) => { busy.current.form = value; }, []);
  const setAudioBusy = useCallback((value) => { busy.current.audio = value; }, []);
  const confirmLeave = useCallback(() => {
    if (!busy.current.form && !busy.current.audio) return true;
    if (!window.confirm(t("reading:workspace.leaveConfirm"))) return false;
    busy.current = { form: false, audio: false };
    return true;
  }, [t]);

  const go = useCallback((changes, writeOptions) => {
    if (confirmLeave()) write(changes, writeOptions);
  }, [confirmLeave, write]);

  const selectReading = useCallback((row) => {
    go({
      class: classKey,
      assignment: row.assignmentId || "",
      text: row.assignmentId ? "" : row.textId,
      student: "",
      view: "",
    });
  }, [go, classKey]);

  const changeClass = (value) => {
    if (!confirmLeave()) return;
    storeClass(value);
    setStoredClass(value);
    // Same reading, in the new class, when that class has it.
    setPinned(selected ? { key: "", textId: selected.textId } : null);
    write({
      class: value,
      assignment: "",
      text: showDetail && selected ? selected.textId : "",
      student: "",
      view: importing ? "import" : "",
    }, { replace: true });
  };

  const openPanel = (next) => go({
    class: classKey,
    assignment: next === "levels" ? "" : (selected?.assignmentId || ""),
    text: next === "levels" ? "" : (selected?.assignmentId ? "" : selected?.textId || ""),
    student: "",
    view: next,
  });

  const openStudent = (studentId) => write({
    class: classKey, assignment: selected.assignmentId, text: "", student: studentId, view: "",
  });

  const closeDetail = () => go({ assignment: "", text: "", student: "", view: "" });

  const handleShare = async (text) => {
    try {
      await readingService.updateTextSharing(text._id, !text.isShared);
      await data.refreshTexts();
      toast.success(text.isShared ? t("reading:texts.shareDisabled") : t("reading:texts.shareEnabled"));
    } catch (error) {
      toast.error(error.response?.data?.message || t("reading:texts.sharingFailed"));
    }
  };
  const handleEdit = async (text) => {
    setEditorLoading(true);
    try {
      const response = await readingService.getTextById(text._id);
      setEditing(response.data?.data);
    } catch (error) {
      toast.error(error.response?.data?.message || t("reading:texts.editFailed"));
    } finally {
      setEditorLoading(false);
    }
  };
  const handleSave = async (payload) => {
    setEditorSaving(true);
    try {
      await readingService.updateText(editing._id, payload);
      setEditing(null);
      await data.refreshTexts();
      toast.success(t("reading:texts.editSuccess"));
    } finally {
      setEditorSaving(false);
    }
  };
  const handleDelete = async (text) => {
    if (!window.confirm(t("reading:texts.deleteConfirm", { title: text.title }))) return;
    try {
      await readingService.deleteText(text._id);
      await data.refreshTexts();
      toast.success(t("reading:texts.deleteSuccess"));
    } catch (error) {
      toast.error(error.response?.data?.message || t("reading:texts.deleteFailed"));
    }
  };

  const handleCreated = async (record, classId) => {
    busy.current = { form: false, audio: false };
    // The new record has no class name or counts yet, so read the list again first.
    await data.refreshAssignments();
    write({
      class: classKey === ALL_CLASSES ? ALL_CLASSES : classId,
      assignment: String(record?._id || ""),
      text: "",
      student: "",
      view: "",
    });
  };

  const panelFallback = <div className="rw-skeleton rw-skeleton-block" />;
  const realClass = classKey !== ALL_CLASSES && classKey !== NO_CLASS
    && classes.some((item) => String(item._id) === classKey);

  return (
    <div className="rw-page">
      <header className="rw-top">
        <div>
          <h1>{t("reading:workspace.title")}</h1>
          {academicYear && <span className="rw-muted">{t("reading:texts.academicYearChip", { year: academicYear })}</span>}
        </div>
        <dl className="rw-stats">
          {STATS.map(([key, label]) => (
            <div key={key}>
              <dt>{t(label)}</dt>
              <dd>{loading ? "–" : stats[key]}</dd>
            </div>
          ))}
        </dl>
        <select
          className="rw-input rw-class"
          value={classKey}
          onChange={(event) => changeClass(event.target.value)}
          aria-label={t("reading:assignments.classFilterLabel")}
        >
          <option value={ALL_CLASSES}>{t("reading:assignments.allClasses")}</option>
          {options.map((option) => (
            <option key={option.id} value={option.id}>
              {option.id === NO_CLASS ? t("reading:assignments.multipleClasses") : option.name}
            </option>
          ))}
        </select>
        <button type="button" className="rw-btn is-primary" onClick={() => openPanel("import")}>
          {t("reading:texts.importReading")}
        </button>
        <button type="button" className="rw-btn" onClick={() => openPanel("levels")}>
          {t("reading:workspace.levels.button")}
        </button>
      </header>

      {(data.textsFailed || data.assignmentsFailed) && (
        <div className="rw-error" role="alert">
          <span>{t("reading:workspace.loadFailed")}</span>
          <button
            type="button"
            className="rw-btn"
            onClick={() => {
              data.refreshTexts();
              data.refreshAssignments();
            }}
          >
            {t("reading:workspace.tryAgain")}
          </button>
        </div>
      )}

      <div className={`rw-body${showDetail ? " is-detail" : ""}`}>
        <ReadingList
          rows={visible}
          selectedKey={selected?.key}
          allClasses={classKey === ALL_CLASSES}
          loading={loading}
          hasAnything={rows.length > 0}
          search={search}
          onSearch={setSearch}
          show={show}
          onShow={setShow}
          sort={sort}
          // The same key again is the direction button; a new key starts the usual way.
          onSort={(key) => setSort((current) => nextSort(current, key))}
          onSelect={selectReading}
          formatDate={formats.due}
        />

        <main className="rw-detail rw-card">
          <button type="button" className="rw-btn rw-back" onClick={closeDetail}>
            <HiArrowLeft size={16} className="rw-flip" aria-hidden="true" />
            {t("reading:workspace.allReadings")}
          </button>

          {importing ? (
            <Suspense fallback={panelFallback}>
              <ReadingCsvImportPanel
                onImported={data.refreshTexts}
                onClose={() => openPanel("")}
              />
            </Suspense>
          ) : levelsView ? (
            <Suspense fallback={panelFallback}>
              <ReadingLevelsView
                classId={realClass ? classKey : null}
                className={classNames.get(classKey) || ""}
              />
            </Suspense>
          ) : loading ? (
            panelFallback
          ) : selected ? (
            <ReadingDetail
              row={selected}
              onAssign={() => openPanel("assign")}
              assignForm={assigning ? (
                <Suspense fallback={panelFallback}>
                  <AssignForm
                    key={selected.textId}
                    text={selected.text}
                    classes={classes}
                    initialClassId={realClass ? classKey : ""}
                    onCreated={handleCreated}
                    onCancel={() => openPanel("")}
                    onBusyChange={setFormBusy}
                  />
                </Suspense>
              ) : null}
              header={{
                canManage: data.canManage,
                editorLoading,
                onEdit: handleEdit,
                onShare: handleShare,
                onDelete: handleDelete,
                formatDate: formats.date,
              }}
              work={{
                entry: results[selected.assignmentId],
                canChange: Boolean(selected.assignment && data.canRemoveAssignment(selected.assignment)),
                view,
                studentId: studentParam,
                ensureResults: data.ensureResults,
                loadResults: data.loadResults,
                onRemove: data.removeAssignment,
                onPublish: data.updatePublish,
                onEvidenceUse: data.updateEvidenceUse,
                onTab: openPanel,
                onStudent: openStudent,
                onBusyChange: setAudioBusy,
                formatDate: formats.date,
                formatDueDate: formats.due,
                formatTime: formats.time,
                formatDateTime: formats.dateTime,
              }}
            />
          ) : (
            <div className="rw-empty">
              <h3>{t("reading:texts.emptyTitle")}</h3>
              <p>{t("reading:texts.emptySubtitle")}</p>
            </div>
          )}
        </main>
      </div>

      {editing && (
        <Suspense fallback={null}>
          <ReadingEditorModal
            key={editing._id}
            reading={editing}
            saving={editorSaving}
            onClose={() => setEditing(null)}
            onSave={handleSave}
          />
        </Suspense>
      )}
    </div>
  );
}
