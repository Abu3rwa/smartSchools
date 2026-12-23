// Slices that only their own lazy-loaded pages use are left out of the first
// bundle. Importing such a slice registers its reducer here, and the store
// (which owns `attach`) adds it before the page that imported it renders.
const registered = new Map();
let attach = null;

export const registerLazyReducer = (key, reducer) => {
    registered.set(key, reducer);
    attach?.(key, reducer);
    return reducer;
};

export const connectLazyReducers = (onRegister) => {
    attach = onRegister;
    registered.forEach((reducer, key) => onRegister(key, reducer));
};
