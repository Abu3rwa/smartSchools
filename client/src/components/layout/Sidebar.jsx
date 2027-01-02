import { useEffect, useRef, useState } from "react";
import { NavLink, useLocation } from "react-router-dom";
import { useSelector, useDispatch } from "react-redux";
import { useTranslation } from "react-i18next";
import { useTheme, useMediaQuery, Tooltip } from "@mui/material";
import { selectUser } from "../../store/slices/authSlice";
import {
  selectSidebarOpen,
  toggleSidebar,
  setSidebarOpen,
  selectAppName,
} from "../../store/slices/uiSlice";
import { selectSchoolFeatures } from "../../store/slices/schoolFeaturesSlice";
import {
  HiOutlineChevronLeft,
  HiOutlineChevronRight,
  HiOutlineBars3,
  HiOutlineLockClosed,
  HiOutlineMagnifyingGlass,
  HiOutlineXMark,
  HiOutlineChevronDown,
} from "react-icons/hi2";
import { visibleNavItems, isActiveNavItem } from "./header/navItems";
import useNavAlerts from "./header/useNavAlerts";
import "./Sidebar.css";

const COLLAPSED_SECTIONS_KEY = "sidebar.collapsedSections";

const readCollapsedSections = () => {
  try {
    const stored = JSON.parse(localStorage.getItem(COLLAPSED_SECTIONS_KEY));
    return Array.isArray(stored)
      ? stored.filter((key) => typeof key === "string")
      : [];
  } catch {
    return [];
  }
};

const Sidebar = () => {
  const dispatch = useDispatch();
  const location = useLocation();
  const { t, i18n } = useTranslation(["layout.sidebar"]);
  const user = useSelector(selectUser);
  const sidebarOpen = useSelector(selectSidebarOpen);
  const appName = useSelector(selectAppName);
  const theme = useTheme();
  const isDesktop = useMediaQuery(theme.breakpoints.up("md"));
  const schoolFeatures = useSelector(selectSchoolFeatures);
  const isRtl = i18n.dir() === "rtl";
  const [searchInput, setSearchInput] = useState({
    path: location.pathname,
    value: "",
  });
  const [collapsedSections, setCollapsedSections] = useState(
    readCollapsedSections,
  );
  const searchInputRef = useRef(null);

  // A navigation clears the filter without an extra state update
  const searchQuery =
    searchInput.path === location.pathname ? searchInput.value.trim() : "";
  const updateSearchQuery = (value) =>
    setSearchInput({ path: location.pathname, value });

  const unreadCount = useNavAlerts(user?.role);

  // Close drawer on mobile only when route changes (not when opening)
  const prevPathRef = useRef(location.pathname);
  useEffect(() => {
    if (!isDesktop && prevPathRef.current !== location.pathname) {
      prevPathRef.current = location.pathname;
      dispatch(setSidebarOpen(false));
    } else {
      prevPathRef.current = location.pathname;
    }
  }, [location.pathname, isDesktop, dispatch]);

  // Ctrl/Cmd+K or "/" focuses the sidebar filter on desktop
  useEffect(() => {
    if (!isDesktop) return undefined;

    const openSearch = () => {
      if (!sidebarOpen) dispatch(setSidebarOpen(true));
      window.setTimeout(() => searchInputRef.current?.focus(), 0);
    };

    const handleKeyDown = (event) => {
      const active = document.activeElement;
      const isTyping =
        active instanceof HTMLInputElement ||
        active instanceof HTMLTextAreaElement ||
        active?.isContentEditable;

      if (event.ctrlKey || event.metaKey) {
        // leave Ctrl/Cmd+Shift+K (browser devtools) and form fields alone
        if (event.shiftKey || isTyping || event.key.toLowerCase() !== "k")
          return;
        event.preventDefault();
        openSearch();
        return;
      }
      if (event.altKey || event.key !== "/" || isTyping) return;
      event.preventDefault();
      openSearch();
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [dispatch, isDesktop, sidebarOpen]);

  const toggleSection = (sectionKey) => {
    const next = collapsedSections.includes(sectionKey)
      ? collapsedSections.filter((key) => key !== sectionKey)
      : [...collapsedSections, sectionKey];
    setCollapsedSections(next);
    try {
      localStorage.setItem(COLLAPSED_SECTIONS_KEY, JSON.stringify(next));
    } catch {
      // Storage can be full or blocked; the in-memory state still works
    }
  };

  const SECTION_ORDER = [
    "overview",
    "communication",
    "teaching",
    "assessment",
    "support",
    "operations",
    "finance",
    "tutoring",
    "hr",
    "plp",
    "insights",
    "admin",
    "account",
  ];

  const filteredNavItems = visibleNavItems(user, {
    liveLessonsEnabled: import.meta.env.VITE_LIVE_LESSONS_ENABLED === "true",
  });

  const matchesSearch = (item) => {
    if (!searchQuery) return true;
    return [
      t(`layout.sidebar:items.${item.labelKey}`),
      t(`layout.sidebar:sections.${item.section || "overview"}`),
      item.path,
    ]
      .join(" ")
      .toLowerCase()
      .includes(searchQuery.toLowerCase());
  };

  // The section holding the open page never auto-collapses
  const activeSectionKeys = new Set(
    filteredNavItems
      .filter((item) => isActiveNavItem(item, location.pathname))
      .map((item) => item.section || "overview"),
  );

  // Group by section (preserve order), only include sections that have items
  const itemsBySection = SECTION_ORDER.reduce((acc, sectionKey) => {
    const items = filteredNavItems.filter(
      (item) =>
        (item.section || "overview") === sectionKey && matchesSearch(item),
    );
    if (items.length > 0) acc.push({ key: sectionKey, items });
    return acc;
  }, []);

  return (
    <aside className={`sidebar ${sidebarOpen ? "open" : "collapsed"}`}>
      {/* Logo */}
      <div className="sidebar-header">
        <div className="logo">
          <div className="logo-icon">
            <img src="/logo.svg" alt="Logo" width={55} height={55} />
          </div>
          {sidebarOpen && <span className="logo-text">{appName}</span>}
        </div>
        <button
          className="toggle-btn"
          onClick={() => dispatch(toggleSidebar())}
          aria-label={
            sidebarOpen
              ? t("layout.sidebar:actions.collapseSidebar")
              : t("layout.sidebar:actions.expandSidebar")
          }
        >
          {sidebarOpen ? (
            isRtl ? (
              <HiOutlineChevronRight size={20} />
            ) : (
              <HiOutlineChevronLeft size={20} />
            )
          ) : (
            <HiOutlineBars3 size={24} />
          )}
        </button>
      </div>

      {/* Filter */}
      {sidebarOpen && (
        <div className="sidebar-search">
          <HiOutlineMagnifyingGlass size={16} />
          <input
            ref={searchInputRef}
            type="text"
            className="sidebar-search-input"
            value={searchQuery}
            onChange={(event) => updateSearchQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key !== "Escape") return;
              updateSearchQuery("");
              event.currentTarget.blur();
            }}
            placeholder={t("layout.sidebar:actions.search")}
            aria-label={t("layout.sidebar:actions.search")}
          />
          <span className="sidebar-search-hint" aria-hidden="true">
            {t("layout.sidebar:actions.searchHint")}
          </span>
          {searchQuery && (
            <button
              type="button"
              className="sidebar-search-clear"
              onClick={() => updateSearchQuery("")}
              aria-label={t("layout.sidebar:actions.clearSearch")}
            >
              <HiOutlineXMark size={12} />
            </button>
          )}
        </div>
      )}

      {/* Navigation */}
      <nav className="sidebar-nav">
        {itemsBySection.map(({ key: sectionKey, items }, sectionIndex) => {
          const isSectionCollapsed =
            !searchQuery &&
            !activeSectionKeys.has(sectionKey) &&
            collapsedSections.includes(sectionKey);

          return (
            <div
              key={sectionKey}
              className={`sidebar-nav-section ${
                isSectionCollapsed ? "sidebar-section-collapsed" : ""
              }`}
            >
              {sidebarOpen && (
                <button
                  type="button"
                  className="sidebar-section-title"
                  onClick={() => toggleSection(sectionKey)}
                  aria-expanded={!isSectionCollapsed}
                  aria-label={t(
                    isSectionCollapsed
                      ? "layout.sidebar:actions.expandSection"
                      : "layout.sidebar:actions.collapseSection",
                    { section: t(`layout.sidebar:sections.${sectionKey}`) },
                  )}
                >
                  <span>{t(`layout.sidebar:sections.${sectionKey}`)}</span>
                  {!searchQuery && isSectionCollapsed && (
                    <span className="sidebar-section-count">
                      {items.length}
                    </span>
                  )}
                  {!searchQuery && (
                    <HiOutlineChevronDown
                      className="sidebar-section-chevron"
                      size={14}
                    />
                  )}
                </button>
              )}
              {!sidebarOpen && sectionIndex > 0 && (
                <div className="sidebar-section-divider" />
              )}
              {!isSectionCollapsed &&
                items.map((item) => {
                  const isLocked =
                    item.feature && schoolFeatures?.[item.feature] === false;
                  const itemClassName = `nav-item ${isLocked ? "locked" : ""}`;
                  const label = t(`layout.sidebar:items.${item.labelKey}`);

                  const row = (
                    <NavLink
                      key={item.path}
                      to={item.path}
                      end={item.end || false}
                      className={`${itemClassName} ${
                        isActiveNavItem(item, location.pathname) ? "active" : ""
                      }`}
                    >
                      <item.icon className="nav-icon" size={20} />
                      {sidebarOpen && (
                        <span className="nav-label">{label}</span>
                      )}
                      {isLocked && sidebarOpen && (
                        <HiOutlineLockClosed
                          className="nav-feature-lock"
                          size={14}
                        />
                      )}
                      {/* {isLocked && sidebarOpen && (
                        <span className="nav-badge nav-badge-upgrade">
                          {t("layout.sidebar:actions.upgrade")}
                        </span>
                      )} */}
                      {isLocked && !sidebarOpen && (
                        <span
                          className="nav-lock-dot"
                          aria-label={t("layout.sidebar:actions.featureLocked")}
                        >
                          <HiOutlineLockClosed size={10} />
                        </span>
                      )}
                      {item.showsUnread && unreadCount > 0 && (
                        <span className="nav-badge">{unreadCount}</span>
                      )}
                    </NavLink>
                  );

                  if (sidebarOpen || !isDesktop) return row;

                  return (
                    <Tooltip
                      key={item.path}
                      arrow
                      placement={isRtl ? "left" : "right"}
                      title={`${label} · ${t(
                        `layout.sidebar:sections.${sectionKey}`,
                      )}`}
                    >
                      {row}
                    </Tooltip>
                  );
                })}
            </div>
          );
        })}
        {searchQuery && itemsBySection.length === 0 && (
          <div className="sidebar-empty">
            <HiOutlineMagnifyingGlass size={18} />
            <span className="sidebar-empty-title">
              {t("layout.sidebar:actions.noResults")}
            </span>
            <span className="sidebar-empty-hint">
              {t("layout.sidebar:actions.noResultsHint")}
            </span>
          </div>
        )}
      </nav>

      {/* User info */}
      {/* {sidebarOpen && user && (
        <div className="sidebar-footer">
          <div className="user-info">
            <div className="user-avatar">
              {user.firstName?.charAt(0)}
              {user.lastName?.charAt(0)}
            </div>
            <div className="user-details">
              <span className="user-name">
                {user.firstName} {user.lastName}
              </span>
              <span className="user-role">{user.role}</span>
              {user.role === "department_principal" && (
                <span
                  className="scope-badge"
                  title={
                    user.department
                      ? "Viewing only your department"
                      : "Viewing all school data"
                  }
                >
                  {user.department?.name
                    ? `Department: ${user.department.name}`
                    : "Whole-school principal"}
                </span>
              )}
            </div>
          </div>
        </div>
      )} */}
    </aside>
  );
};

export default Sidebar;
