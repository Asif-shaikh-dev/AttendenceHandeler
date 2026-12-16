// Face registration calls. The server works out the student from the login.
import api from '../config/api';

export const checkRegistration = async () => (await api.get('/students/me/face')).data.registered;

// Checks photo quality and that the face is not registered to someone else.
export const validateFace = async (imageData) =>
  (await api.post('/students/me/face/validate', { imageData })).data;

export const registerFace = async (imageData) =>
  (await api.post('/students/me/face', { imageData })).data;
