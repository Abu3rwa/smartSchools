/** The part of the day, as the key of its greeting. */
export const getGreetingKey = (now = new Date()) => {
    const hour = now.getHours();
    if (hour < 12) return 'morning';
    return hour < 17 ? 'afternoon' : 'evening';
};
