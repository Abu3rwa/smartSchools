import { memo } from "react";
import { HiOutlineSortAscending, HiOutlineSortDescending } from "react-icons/hi";
import { useTranslation } from "react-i18next";
import { coverName } from "../../../student/reading/myReading/coverName.js";
import history from "../../../../assets/reading-covers/history.svg";
import technology from "../../../../assets/reading-covers/technology.svg";
import nature from "../../../../assets/reading-covers/nature.svg";
import science from "../../../../assets/reading-covers/science.svg";
import people from "../../../../assets/reading-covers/people.svg";
import story from "../../../../assets/reading-covers/story.svg";
import { readingQuestionCounts } from "../ReadingTextsListPage/readingTablePresentation.js";
import { publishStateOf, SHOW_OPTIONS, SORT_KEYS } from "./workspaceModel.js";

const COVERS = { history, technology, nature, science, people, story };

const SHOW_LABELS = {
  all: "reading:workspace.showAll",
  pending: "reading:assignments.statusPending",
  complete: "reading:assignments.statusComplete",
  none: "reading:workspace.notAssigned",
  removed: "reading:assignments.statusRemoved",
  every: "reading:assignments.statusAll",
};

const sortLabel = (key) => `reading:texts.columns.${key}`;

const ReadingRow = memo(function ReadingRow({ row, selected, allClasses, onSelect, formatDate }) {
  const { t } = useTranslation(["reading"]);
  const { text, assignment } = row;
  const publish = assignment && !row.removed ? publishStateOf(assignment) : "";
  const questions = readingQuestionCounts(text);
  const rate = row.total > 0 ? Math.min(100, Math.round((row.done / row.total) * 100)) : 0;

  const details = [];
  if (assignment && allClasses) {
    details.push(row.className || t("reading:assignments.multipleClasses"));
  } else if (row.inLibrary) {
    if (text.originalComplexity != null) {
      details.push(t("reading:workspace.level", { level: text.originalComplexity }));
    }
    details.push(t("reading:texts.questionCount", { total: questions.objective + questions.thinking }));
  } else if (text.subjectArea) {
    details.push(text.subjectArea);
  }
  if (row.repeated) details.push(formatDate(assignment.dueDate));

  return (
    <li>
      <button
        type="button"
        className={`rw-row${selected ? " is-selected" : ""}`}
        aria-current={selected ? "true" : undefined}
        onClick={() => onSelect(row)}
      >
        <img src={COVERS[coverName({ _id: text._id, text })]} alt="" width="40" height="40" loading="lazy" />
        <span className="rw-row-body">
          <span className="rw-row-title">{text.title || "—"}</span>
          <span className="rw-row-line">
            <span>{details.join(" · ")}</span>
            {assignment ? (
              <span className="rw-row-numbers">
                {row.done}/{row.total}
                {row.average !== null && ` · ${row.average}%`}
              </span>
            ) : (
              <span className="rw-muted">{t("reading:workspace.notAssigned")}</span>
            )}
          </span>
          {assignment && (
            <span className="rw-track" aria-hidden="true">
              <span style={{ inlineSize: `${rate}%` }} />
            </span>
          )}
          {(row.removed || publish === "unpublished" || publish === "scheduled" || text.isShared) && (
            <span className="rw-labels">
              {row.removed && <em>{t("reading:workspace.removedShort")}</em>}
              {(publish === "unpublished" || publish === "scheduled") && (
                <em>
                  {publish === "unpublished"
                    ? t("reading:assignments.publish.unpublished")
                    : t("reading:workspace.scheduled")}
                </em>
              )}
              {text.isShared && <em>{t("reading:texts.sharedShort")}</em>}
            </span>
          )}
        </span>
      </button>
    </li>
  );
});

export default function ReadingList({
  rows,
  selectedKey,
  allClasses,
  loading,
  hasAnything,
  search,
  onSearch,
  show,
  onShow,
  sort,
  onSort,
  onSelect,
  formatDate,
}) {
  const { t } = useTranslation(["reading"]);
  const ascending = sort.direction === "asc";
  const SortIcon = ascending ? HiOutlineSortAscending : HiOutlineSortDescending;

  return (
    <section className="rw-list rw-card" aria-label={t("reading:texts.tableCaption")}>
      <div className="rw-list-controls">
        <input
          type="search"
          className="rw-input"
          value={search}
          onChange={(event) => onSearch(event.target.value)}
          aria-label={t("reading:texts.searchLabel")}
          placeholder={t("reading:texts.searchPlaceholder")}
        />
        <div className="rw-list-selects">
          <select
            className="rw-input"
            value={show}
            onChange={(event) => onShow(event.target.value)}
            aria-label={t("reading:workspace.show")}
          >
            {SHOW_OPTIONS.map((option) => (
              <option key={option} value={option}>{t(SHOW_LABELS[option])}</option>
            ))}
          </select>
          <select
            className="rw-input"
            value={sort.key}
            onChange={(event) => onSort(event.target.value)}
            aria-label={t("reading:workspace.sortBy")}
          >
            {SORT_KEYS.map((key) => (
              <option key={key} value={key}>{t(sortLabel(key))}</option>
            ))}
          </select>
          <button
            type="button"
            className="rw-btn rw-sort-direction"
            onClick={() => onSort(sort.key)}
            aria-label={t(ascending ? "reading:workspace.ascending" : "reading:workspace.descending")}
          >
            <SortIcon size={20} aria-hidden="true" />
          </button>
        </div>
      </div>

      {loading ? (
        <ul className="rw-rows" aria-busy="true">
          {[0, 1, 2, 3, 4].map((index) => <li key={index} className="rw-skeleton rw-skeleton-row" />)}
        </ul>
      ) : rows.length === 0 ? (
        <div className="rw-empty">
          <h3>{t(hasAnything ? "reading:texts.noMatchesTitle" : "reading:texts.emptyTitle")}</h3>
          <p>{t(hasAnything ? "reading:texts.noMatchesSubtitle" : "reading:texts.emptySubtitle")}</p>
        </div>
      ) : (
        <ul className="rw-rows">
          {rows.map((row) => (
            <ReadingRow
              key={row.key}
              row={row}
              selected={row.key === selectedKey}
              allClasses={allClasses}
              onSelect={onSelect}
              formatDate={formatDate}
            />
          ))}
        </ul>
      )}
    </section>
  );
}
