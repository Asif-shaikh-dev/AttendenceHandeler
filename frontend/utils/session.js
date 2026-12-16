// The current login. It lives only in memory, so closing the app logs the user out
// and no token is left on the phone.
let session = null; // { role: "student" | "teacher", token, user }

export const setSession = (next) => { session = next; };
export const getSession = () => session;
