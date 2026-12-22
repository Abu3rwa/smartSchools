/** The students a lesson was made for, or null when it is for the whole class. */
export const lessonParticipants = (lesson, classId) => {
  const isOwnClass = String(lesson.classId?._id || lesson.classId || "") === String(classId);
  return isOwnClass && lesson.participantIds?.length ? lesson.participantIds.map(String) : null;
};
