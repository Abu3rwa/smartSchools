import {
  HiOutlineAcademicCap,
  HiOutlineBookOpen,
  HiOutlineClipboardList,
  HiOutlinePencil,
  HiOutlinePresentationChartBar,
  HiOutlineSparkles,
  HiOutlineStar,
} from "react-icons/hi";

// My work has its own place on the page; test results and attendance are under My progress in the header.
export const studentNavLinks = [
  {
    path: "/portal/my-grades",
    icon: HiOutlineClipboardList,
    labelKey: "myGrades",
  },
  {
    path: "/portal/games",
    icon: HiOutlineStar,
    labelKey: "games",
    feature: "interactiveGames",
  },
  {
    path: "/portal/skillpath",
    icon: HiOutlineStar,
    labelKey: "skillpath",
  },
  {
    path: "/portal/map-test-prep/student",
    icon: HiOutlineAcademicCap,
    labelKey: "mapTestPrep",
    feature: "mapTestPrep",
  },
  {
    path: "/portal/spelling/student",
    icon: HiOutlinePencil,
    labelKey: "spelling",
  },
  {
    path: "/portal/vocabulary/student",
    icon: HiOutlineBookOpen,
    labelKey: "vocabulary",
  },
  {
    path: "/portal/reading",
    icon: HiOutlineBookOpen,
    labelKey: "reading",
    feature: "readingAssistant",
  },
  {
    path: "/portal/writing",
    icon: HiOutlinePencil,
    labelKey: "myWriting",
    feature: "writingAssistant",
  },
  {
    path: "/portal/tutor",
    icon: HiOutlineSparkles,
    labelKey: "aiTutor",
    feature: "studentAiTutor",
  },
  {
    path: "/portal/plp",
    icon: HiOutlineSparkles,
    labelKey: "plp",
  },
  {
    path: "/portal/live-lessons/join",
    icon: HiOutlinePresentationChartBar,
    labelKey: "liveLessons",
    liveLessons: true,
  },
];
