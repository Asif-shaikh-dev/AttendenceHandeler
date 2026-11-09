// All calls to the Python face API. No UI, no state.
import axiosPy from "../config/pyapi";

export const checkRegistration = async (studentId) => {
  const { data } = await axiosPy.get(`/face/check-registration/${studentId}`);
  // Backend sends `has_registration` (snake_case). Old code read `hasRegistration`,
  // which was always undefined. Accept both.
  return Boolean(data.has_registration ?? data.hasRegistration);
};

export const validateFace = async (imageData) => {
  const { data } = await axiosPy.post("/face/validate", { imageData });
  return data;
};

export const checkDuplicate = async (imageData, excludeStudentId, threshold = 0.45) => {
  const { data } = await axiosPy.post("/face/check-duplicate", {
    imageData,
    excludeStudentId,
    threshold,
  });
  return data;
};

export const registerFace = async ({ studentId, imageData, studentInfo }) => {
  const { data } = await axiosPy.post("/face/register", {
    studentId,
    imageData,
    studentInfo,
  });
  return data;
};
