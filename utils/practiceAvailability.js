/** Whether now is inside a practice's availability window. No window is open. */
export const isWithinAvailability = (availability) => {
  if (!availability) return true;
  const now = new Date();
  if (availability.startAt && now < new Date(availability.startAt))
    return false;
  if (availability.endAt && now > new Date(availability.endAt)) return false;
  return true;
};
