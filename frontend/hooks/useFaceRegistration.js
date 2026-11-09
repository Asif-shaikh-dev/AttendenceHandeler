import { useState } from "react";
import { Alert } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import Toast from "react-native-toast-message";
import { validateFace, checkDuplicate, registerFace } from "../services/faceService";
import { flipHorizontal, stripDataPrefix, withJpegPrefix } from "../utils/imageUtils";

// The capture -> validate -> duplicate check -> register flow.
export default function useFaceRegistration({
  cameraRef,
  facing,
  remountCamera,
  student,
  setHasFaceRegistered,
  fadeIn,
  onRegistered,
}) {
  const [isProcessing, setIsProcessing] = useState(false);
  const [capturedImage, setCapturedImage] = useState(null);
  const [validationResult, setValidationResult] = useState(null);
  const [duplicateCheckResult, setDuplicateCheckResult] = useState(null);
  const [processingStep, setProcessingStep] = useState("");
  const [qualityScore, setQualityScore] = useState(null);

  const restartCamera = () => {
    setCapturedImage(null);
    setValidationResult(null);
    setDuplicateCheckResult(null);
    setQualityScore(null);
    setProcessingStep("");
    setIsProcessing(false);
    remountCamera();
  };

  const preValidateFace = async (base64Image) => {
    try {
      setProcessingStep("Validating image quality...");
      const data = await validateFace(base64Image);

      if (data.success) {
        setValidationResult(data);
        setQualityScore(data.quality_score || 0);
        return data.ready;
      }

      Alert.alert(
        "Image Quality Issue",
        `${data.message}\n\nSuggestions:\n${data.suggestions?.join("\n• ") || "Please try again"}`,
        [{ text: "OK", onPress: () => restartCamera() }]
      );
      return false;
    } catch (error) {
      console.log("Validation error:", error.response?.data || error);
      Toast.show({
        type: "error",
        text1: "Validation Failed",
        text2: error.response?.data?.message || "Please try again",
      });
      restartCamera();
      return false;
    }
  };

  const checkForDuplicates = async (base64Image) => {
    try {
      setProcessingStep("Checking for duplicate faces...");
      const studentId = await AsyncStorage.getItem("studentId");
      const data = await checkDuplicate(base64Image, studentId, 0.45);

      if (data.success) {
        setDuplicateCheckResult(data);

        if (data.is_duplicate) {
          const duplicate = data.duplicate;
          Alert.alert(
            "Duplicate Face Detected",
            `This face is already registered by:\n\n` +
              `Name: ${duplicate.name}\n` +
              `Roll No: ${duplicate.rollNo}\n` +
              `Similarity: ${(duplicate.similarity * 100).toFixed(1)}%\n\n` +
              `Each face can only be registered once for security reasons.`,
            [{ text: "OK", onPress: () => restartCamera() }]
          );
          return false;
        }

        Toast.show({
          type: "success",
          text1: "No Duplicate Found",
          text2: "Face is unique and ready for registration",
        });
        return true;
      }
      return false;
    } catch (error) {
      console.log("Duplicate check error:", error);
      Toast.show({
        type: "error",
        text1: "Duplicate Check Failed",
        text2: "Please try again",
      });
      restartCamera();
      return false;
    }
  };

  const takePicture = async () => {
    if (!cameraRef.current) return;

    try {
      setIsProcessing(true);
      setProcessingStep("Capturing image...");

      const photo = await cameraRef.current.takePictureAsync({
        quality: 0.8,
        base64: true,
        skipProcessing: false,
        mirror: false,
        exif: false,
      });

      const finalPhoto = facing === "front" ? await flipHorizontal(photo.uri) : photo;

      if (!finalPhoto.base64) {
        throw new Error("Failed to capture image with base64 data");
      }

      setCapturedImage(finalPhoto);
      fadeIn();

      const cleanBase64 = stripDataPrefix(finalPhoto.base64);

      if (!(await preValidateFace(cleanBase64))) return;
      if (!(await checkForDuplicates(cleanBase64))) return;

      setProcessingStep("Ready for registration");
      Toast.show({
        type: "success",
        text1: "Image Verified",
        text2: "Ready for face registration",
      });
    } catch (error) {
      console.log("Error taking picture:", error);
      Toast.show({
        type: "error",
        text1: "Camera Error",
        text2: "Failed to capture image",
      });
      restartCamera();
    } finally {
      setIsProcessing(false);
      setProcessingStep("");
    }
  };

  const handleRegistrationError = (errorData) => {
    if (errorData.errorCode === "DUPLICATE_FACE") {
      Alert.alert("Duplicate Face Detected", errorData.message, [
        { text: "OK", onPress: () => restartCamera() },
      ]);
    } else {
      Toast.show({
        type: "error",
        text1: "Registration Failed",
        text2: errorData.message || "Please try again",
      });
      restartCamera();
    }
  };

  const registerFaceWithBackend = async () => {
    try {
      setIsProcessing(true);
      setProcessingStep("Registering face...");

      if (!capturedImage || !capturedImage.base64) {
        throw new Error("No image captured for registration");
      }

      const studentId = await AsyncStorage.getItem("studentId");
      const data = await registerFace({
        studentId,
        imageData: withJpegPrefix(capturedImage.base64),
        studentInfo: {
          name: student?.name,
          rollNo: student?.rollNo,
          division: student?.division,
          year: student?.year,
        },
      });

      if (data.success) {
        setHasFaceRegistered(true);
        Toast.show({
          type: "success",
          text1: "Face Registered Successfully!",
          text2: "You can now use face recognition for attendance",
          visibilityTime: 4000,
        });
        setTimeout(() => restartCamera(), 3000);
        onRegistered?.();
      } else {
        handleRegistrationError(data);
      }
    } catch (error) {
      console.log("Face registration error:", error);
      Toast.show({
        type: "error",
        text1: "Registration Failed",
        text2: error.response?.data?.message || "Please try again",
      });
      handleRegistrationError(error.response?.data || { message: "Network error" });
    } finally {
      setIsProcessing(false);
      setProcessingStep("");
    }
  };

  return {
    isProcessing,
    capturedImage,
    validationResult,
    duplicateCheckResult,
    processingStep,
    qualityScore,
    takePicture,
    restartCamera,
    registerFaceWithBackend,
  };
}
