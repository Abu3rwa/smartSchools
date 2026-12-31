// Where a problem can happen. A school starts with this list and can rename,
// hide or add places in Student growth > Settings.
export const DEFAULT_BEHAVIOR_PLACES = Object.freeze([
    { key: 'classroom', en: 'Classroom', ar: 'الصف' },
    { key: 'hallway', en: 'Hallway', ar: 'الممر' },
    { key: 'playground', en: 'Playground', ar: 'الساحة' },
    { key: 'cafeteria', en: 'Cafeteria', ar: 'المقصف' },
    { key: 'bathroom', en: 'Bathroom', ar: 'دورة المياه' },
    { key: 'gym', en: 'Gym', ar: 'صالة الرياضة' },
    { key: 'library', en: 'Library', ar: 'المكتبة' },
    { key: 'bus', en: 'Bus', ar: 'الحافلة' },
    { key: 'office', en: 'Office', ar: 'المكتب' },
    { key: 'auditorium', en: 'Auditorium', ar: 'المسرح' },
    { key: 'parking_lot', en: 'Parking lot', ar: 'موقف السيارات' },
    { key: 'other', en: 'Other', ar: 'مكان آخر' }
].map((place) => Object.freeze({ ...place, isActive: true })));

export const DEFAULT_PLACE_KEY = 'classroom';
export const MAX_BEHAVIOR_PLACES = 40;
