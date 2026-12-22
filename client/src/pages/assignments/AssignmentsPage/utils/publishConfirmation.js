const audienceKey = (audience) =>
  ["students", "parents"].includes(audience) ? audience : "both";

/** The publish button says who will be told, or just "Publish assignment". */
export const getPublishLabelKey = ({ notifyOnAssign, notifyAudience }) =>
  notifyOnAssign
    ? `assignments:drawer.publishNotify.${audienceKey(notifyAudience)}`
    : "assignments:drawer.publishAssignment";

/**
 * One question that covers everything the save will send out. Empty when
 * nothing leaves the app, so no question is needed.
 */
export const buildPublishConfirmation = ({
  t,
  publishing,
  notifyOnAssign,
  notifyAudience,
  classroomPost,
}) => {
  if (!(publishing && notifyOnAssign)) {
    return classroomPost
      ? t("assignments:classroom.confirmPost", classroomPost)
      : "";
  }
  const notice = t(
    `assignments:publishConfirm.${audienceKey(notifyAudience)}`,
  );
  return classroomPost
    ? `${notice}\n\n${t("assignments:publishConfirm.classroom", classroomPost)}`
    : notice;
};
