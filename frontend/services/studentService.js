import axios from "../config/api";

export const getStudent = async (studentId) => {
  const { data } = await axios.get(`/students/${studentId}`);
  return data;
};
