import { useState, useEffect } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import Toast from "react-native-toast-message";
import { getStudent } from "../services/studentService";
import { checkRegistration } from "../services/faceService";

// Loads the logged-in student and whether a face is already registered.
export default function useStudentRegistration() {
  const [student, setStudent] = useState(null);
  const [hasFaceRegistered, setHasFaceRegistered] = useState(false);
  const [checkingRegistration, setCheckingRegistration] = useState(false);

  useEffect(() => {
    loadStudentData();
  }, []);

  const checkExistingRegistration = async (studentId) => {
    try {
      setCheckingRegistration(true);
      const registered = await checkRegistration(studentId);
      setHasFaceRegistered(registered);

      if (registered) {
        Toast.show({
          type: "info",
          text1: "Face Already Registered",
          text2: "You can update your face registration if needed",
        });
      }
    } catch (error) {
      console.log("Error checking face registration:", error);
      Toast.show({
        type: "error",
        text1: "Registration Check Failed",
        text2: "Please try again",
      });
      setHasFaceRegistered(false);
    } finally {
      setCheckingRegistration(false);
    }
  };

  const loadStudentData = async () => {
    try {
      const studentId = await AsyncStorage.getItem("studentId");
      if (studentId) {
        setStudent(await getStudent(studentId));
        await checkExistingRegistration(studentId);
      }
    } catch (error) {
      console.log("Error loading student:", error);
      Toast.show({
        type: "error",
        text1: "Error loading student data",
        text2: "Please try again",
      });
    }
  };

  return { student, hasFaceRegistered, setHasFaceRegistered, checkingRegistration };
}
