import React, { useState, useEffect, useRef } from "react";
import * as ImageManipulator from "expo-image-manipulator";
import { useNavigation } from "@react-navigation/native";
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Alert,
  ActivityIndicator,
  SafeAreaView,
  Image,
  Animated,
  Dimensions,
  Platform,
  KeyboardAvoidingView,
} from "react-native";
import { CameraView, useCameraPermissions } from "expo-camera";
import { LinearGradient } from "expo-linear-gradient";
import { Ionicons } from "@expo/vector-icons";
import AsyncStorage from "@react-native-async-storage/async-storage";
import axios from "../config/api";
import axiosPy from "../config/pyapi";
import Toast from "react-native-toast-message";

const { width: screenWidth, height: screenHeight } = Dimensions.get("window");

export default function EnhancedSecureFaceRegistrationScreen() {
  const [permission, requestPermission] = useCameraPermissions();
  const [facing, setFacing] = useState("front");
  const [isProcessing, setIsProcessing] = useState(false);
  const [capturedImage, setCapturedImage] = useState(null);
  const [student, setStudent] = useState(null);
  const [hasFaceRegistered, setHasFaceRegistered] = useState(false);
  const [checkingRegistration, setCheckingRegistration] = useState(false);
  const [validationResult, setValidationResult] = useState(null);
  const [duplicateCheckResult, setDuplicateCheckResult] = useState(null);
  const [processingStep, setProcessingStep] = useState("");
  const [qualityScore, setQualityScore] = useState(null);
  const [cameraReady, setCameraReady] = useState(false);
  const [cameraKey, setCameraKey] = useState(0); // For forcing camera restart
  const navigation = useNavigation();
  const cameraRef = useRef(null);
  const pulseAnimation = useRef(new Animated.Value(1)).current;
  const fadeAnimation = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    loadStudentData();
    startPulseAnimation();

    // Delay camera initialization to fix blank screen
    const timer = setTimeout(() => {
      setCameraReady(true);
    }, 500);

    return () => clearTimeout(timer);
  }, []);

  const startPulseAnimation = () => {
    Animated.loop(
      Animated.sequence([
        Animated.timing(pulseAnimation, {
          toValue: 1.1,
          duration: 1000,
          useNativeDriver: true,
        }),
        Animated.timing(pulseAnimation, {
          toValue: 1,
          duration: 1000,
          useNativeDriver: true,
        }),
      ])
    ).start();
  };

  const fadeIn = () => {
    Animated.timing(fadeAnimation, {
      toValue: 1,
      duration: 500,
      useNativeDriver: true,
    }).start();
  };

  const loadStudentData = async () => {
    try {
      const studentId = await AsyncStorage.getItem("studentId");
      if (studentId) {
        const response = await axios.get(`/students/${studentId}`);
        setStudent(response.data);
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

  const checkExistingRegistration = async (studentId) => {
    try {
      setCheckingRegistration(true);
      const response = await axiosPy.get(
        `/face/check-registration/${studentId}`
      );
      setHasFaceRegistered(response.data.hasRegistration);

      if (response.data.hasRegistration) {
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
 

const preValidateFace = async (base64Image) => {
  try {
    setProcessingStep("Validating image quality...");

    // ✅ FIX 1: Correct endpoint path
    const response = await axiosPy.post("/face/validate", {
      imageData: base64Image, // Send clean base64 without prefix
    });

    // ✅ FIX 2: Handle correct response structure
    if (response.data.success) {
      setValidationResult(response.data);
      console.log("Validation response:", response.data);

      // Backend returns quality_score (not quality.score)
      setQualityScore(response.data.quality_score || 0);

      // Backend returns ready (not ready_for_registration)
      return response.data.ready;
    } else {
      Alert.alert(
        "Image Quality Issue",
        `${response.data.message}\n\nSuggestions:\n${response.data.suggestions?.join("\n• ") || "Please try again"}`,
        [{ text: "OK", onPress: () => restartCamera() }]
      );
      return false;
    }
  } catch (error) {
    console.log("Validation error:", error);
    console.log("Error response:", error.response?.data);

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
      const response = await axiosPy.post("/face/check-duplicate", {
        imageData: base64Image,
        excludeStudentId: studentId,
        threshold: 0.45, // Use stricter threshold
      });

      if (response.data.success) {
        setDuplicateCheckResult(response.data);

        if (response.data.is_duplicate) {
          const duplicate = response.data.duplicate;
          // console.log("Duplicate detected:", is_duplicate);
          Alert.alert(
            "Duplicate Face Detected",
            `This face is already registered by:\n\n` +
              `Name: ${duplicate.name}\n` +
              `Roll No: ${duplicate.rollNo}\n` +
              `Similarity: ${(duplicate.similarity * 100).toFixed(1)}%\n\n` +
              `Each face can only be registered once for security reasons.`,
            [
              {
                text: "OK",
                onPress: () => restartCamera(), // Restart camera on duplicate
              },
            ]
          );
          return false;
        } else {
          Toast.show({
            type: "success",
            text1: "No Duplicate Found",
            text2: "Face is unique and ready for registration",
          });
          return true;
        }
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

  // FIXED: Restart camera function
  const restartCamera = () => {
    setCapturedImage(null);
    setValidationResult(null);
    setDuplicateCheckResult(null);
    setQualityScore(null);
    setProcessingStep("");
    setIsProcessing(false);

    // Force camera restart by changing key
    setCameraKey((prev) => prev + 1);
    setCameraReady(false);

    setTimeout(() => {
      setCameraReady(true);
    }, 100);
  };

  const takePicture = async () => {
    if (!cameraRef.current) return;

    try {
      setIsProcessing(true);
      setProcessingStep("Capturing image...");

      // Use it in your takePicture function

      // Take picture with specific settings
      const photo = await cameraRef.current.takePictureAsync({
        quality: 0.8, // Reduced quality for better processing
        base64: true,
        skipProcessing: false,
        mirror: false,
        exif: false, // Disable EXIF data
      });

      let finalPhoto = photo;

      // Handle front camera flip
      if (facing === "front") {
        const manipulated = await ImageManipulator.manipulateAsync(
          photo.uri,
          [{ flip: ImageManipulator.FlipType.Horizontal }],
          {
            compress: 0.8,
            format: ImageManipulator.SaveFormat.JPEG,
            base64: true,
          }
        );
        finalPhoto = manipulated;
      }

      // Ensure we have valid base64 data
      if (!finalPhoto.base64) {
        throw new Error("Failed to capture image with base64 data");
      }

      setCapturedImage(finalPhoto);
      fadeIn();

      // Clean the base64 string - remove data URL prefix if present
      let cleanBase64 = finalPhoto.base64;
      if (cleanBase64.includes(",")) {
        cleanBase64 = cleanBase64.split(",")[1];
      }
      // const debugResult = await debugImageProcessing(cleanBase64);
      // if (debugResult) {
      //   console.log('Image processing debug info:', debugResult);
      // }

      // Step 1: Pre-validate image quality
      const isValidImage = await preValidateFace(cleanBase64);
      if (!isValidImage) {
        return;
      }

      // Step 2: Check for duplicates
      const isDuplicateCheckPassed = await checkForDuplicates(cleanBase64);
      if (!isDuplicateCheckPassed) {
        return;
      }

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

  const registerFaceWithBackend = async () => {
    try {
      setIsProcessing(true);
      setProcessingStep("Registering face...");

      if (!capturedImage || !capturedImage.base64) {
        throw new Error("No image captured for registration");
      }

      const studentId = await AsyncStorage.getItem("studentId");

      // Clean the base64 string
      let cleanBase64 = capturedImage.base64;
      if (cleanBase64.includes(",")) {
        cleanBase64 = cleanBase64.split(",")[1];
      }

      // Send with proper data URL prefix for server
      const imageDataWithPrefix = `data:image/jpeg;base64,${cleanBase64}`;

      const response = await axiosPy.post("/face/register", {
        studentId,
        imageData: imageDataWithPrefix, // Send with proper prefix
        studentInfo: {
          name: student?.name,
          rollNo: student?.rollNo,
          division: student?.division,
          year: student?.year,
        },
      });

      if (response.data.success) {
        setHasFaceRegistered(true);

        Toast.show({
          type: "success",
          text1: "Face Registered Successfully!",
          text2: "You can now use face recognition for attendance",
          visibilityTime: 4000,
        });

        setTimeout(() => {
          restartCamera();
        }, 3000);
        navigation.replace("Auth");
      } else {
        handleRegistrationError(response.data);
      }
    } catch (error) {
      console.log("Face registration error:", error);
      Toast.show({
        type: "error",
        text1: "Registration Failed",
        text2: error.response?.data?.message || "Please try again",
      });
      handleRegistrationError(
        error.response?.data || { message: "Network error" }
      );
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

  // Add this function to test your image processing
  // const debugImageProcessing = async (base64Data) => {
  //   try {
  //     console.log('=== DEBUG IMAGE PROCESSING ===');
  //     console.log('Base64 data type:', typeof base64Data);
  //     console.log('Base64 data length:', base64Data ? base64Data.length : 0);
  //     console.log('Base64 starts with:', base64Data ? base64Data.substring(0, 50) : 'null');
  //     console.log('Contains comma:', base64Data ? base64Data.includes(',') : 'null');

  //     // Clean the base64 string
  //     let cleanBase64 = base64Data;
  //     if (cleanBase64 && cleanBase64.includes(',')) {
  //       cleanBase64 = cleanBase64.split(',')[1];
  //       console.log('Cleaned base64 length:', cleanBase64.length);
  //     }

  //     // Prepare the request data
  //     const requestData = {
  //       imageData: `data:image/jpeg;base64,${cleanBase64}` // Add proper prefix
  //     };

  //     console.log('Request data keys:', Object.keys(requestData));
  //     console.log('ImageData starts with:', requestData.imageData.substring(0, 50));

  //     // Log the axios config
  //     console.log('Axios base URL:', axiosPy.defaults.baseURL);
  //     console.log('Making request to:', '/face/debug-image');

  //     const response = await axiosPy.post('/face/debug-image', requestData, {
  //       timeout: 30000, // 30 second timeout
  //       headers: {
  //         'Content-Type': 'application/json'
  //       }
  //     });

  //     console.log('Debug response status:', response.status);
  //     console.log('Debug results:', JSON.stringify(response.data, null, 2));
  //     return response.data;

  //   } catch (error) {
  //     console.log('=== DEBUG ERROR ===');
  //     console.log('Error type:', error.constructor.name);
  //     console.log('Error message:', error.message);

  //     if (error.response) {
  //       console.log('Response status:', error.response.status);
  //       console.log('Response headers:', error.response.headers);
  //       console.log('Response data:', JSON.stringify(error.response.data, null, 2));
  //     } else if (error.request) {
  //       console.log('Request error - no response received');
  //       console.log('Request config:', error.config);
  //     } else {
  //       console.log('Setup error:', error.message);
  //     }

  //     return null;
  //   }
  // };

  const toggleCameraFacing = () => {
    const newFacing = facing === "front" ? "back" : "front";
    setFacing(newFacing);

    // Force camera restart on toggle to fix initialization
    setCameraKey((prev) => prev + 1);
    setCameraReady(false);

    setTimeout(() => {
      setCameraReady(true);
    }, 100);
  };

  const getQualityColor = (score) => {
    if (score >= 90) return "#4CAF50";
    if (score >= 70) return "#FF9800";
    return "#F44336";
  };

  if (!permission) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color="#667eea" />
      </View>
    );
  }

  if (!permission.granted) {
    return (
      <LinearGradient colors={["#667eea", "#764ba2"]} style={styles.container}>
        <SafeAreaView style={styles.permissionContainer}>
          <Ionicons name="camera-outline" size={80} color="white" />
          <Text style={styles.permissionTitle}>Camera Access Required</Text>
          <Text style={styles.permissionMessage}>
            We need camera access to register your face for secure attendance
            verification.
          </Text>
          <TouchableOpacity
            onPress={requestPermission}
            style={styles.permissionButton}
          >
            <Text style={styles.permissionButtonText}>
              Grant Camera Permission
            </Text>
          </TouchableOpacity>
        </SafeAreaView>
      </LinearGradient>
    );
  }

  return (
    <LinearGradient colors={["#667eea", "#764ba2"]} style={styles.container}>
      <SafeAreaView style={styles.safeArea}>
        <KeyboardAvoidingView
          style={{ flex: 1 }}
          behavior={Platform.OS === "ios" ? "padding" : "height"}
          keyboardVerticalOffset={Platform.OS === "ios" ? 0 : 20}
        >
          {/* Fixed Header - No ScrollView to prevent camera interference */}
          <View style={styles.header}>
            <Text style={styles.title}>Secure Face Registration</Text>
            <Text style={styles.subtitle}>
              {hasFaceRegistered
                ? "Update your face registration"
                : "Register your face for attendance"}
            </Text>
          </View>

          {/* Status Indicator */}
          <View style={styles.statusContainer}>
            {checkingRegistration ? (
              <View style={[styles.statusIndicator, styles.statusLoading]}>
                <ActivityIndicator size="small" color="white" />
                <Text style={styles.statusText}>
                  Checking registration status...
                </Text>
              </View>
            ) : (
              <View
                style={[
                  styles.statusIndicator,
                  hasFaceRegistered ? styles.statusWarning : styles.statusInfo,
                ]}
              >
                <Ionicons
                  name={hasFaceRegistered ? "refresh" : "person-add"}
                  size={16}
                  color="white"
                />
                <Text style={styles.statusText}>
                  {hasFaceRegistered
                    ? "Face Registered - Can Update"
                    : "No Face Registered"}
                </Text>
              </View>
            )}
          </View>

          {/* Main Content - Fixed Layout */}
          {capturedImage ? (
            <Animated.View
              style={[styles.previewContainer, { opacity: fadeAnimation }]}
            >
              <Image
                source={{ uri: capturedImage.uri }}
                style={styles.previewImage}
              />

              {/* Show processing indicator when validating/checking */}
              {isProcessing && processingStep && (
                <View style={styles.processingIndicator}>
                  <ActivityIndicator size="small" color="white" />
                  <Text style={styles.processingText}>{processingStep}</Text>
                </View>
              )}
              {/* 
// CORRECTED quality indicator section in EnhancedSecureFaceRegistrationScreen.jsx
// Replace the validation results section (around lines 476-502) */}

              {!isProcessing && (
                <>
                  {/* ✅ Quality Score - Backend returns quality_score directly */}
                  {qualityScore !== null && qualityScore !== undefined && (
                    <View
                      style={[
                        styles.qualityIndicator,
                        { borderColor: getQualityColor(qualityScore) },
                      ]}
                    >
                      <Ionicons
                        name="analytics"
                        size={16}
                        color={getQualityColor(qualityScore)}
                      />
                      <Text
                        style={[
                          styles.qualityText,
                          { color: getQualityColor(qualityScore) },
                        ]}
                      >
                        Quality Score: {qualityScore}/100
                      </Text>
                    </View>
                  )}

                  {/* ✅ Validation Results - Backend returns ready, not ready_for_registration */}
                  {validationResult && !validationResult.ready && (
                    <View style={styles.warningContainer}>
                      <Ionicons name="warning" size={20} color="#FF9800" />
                      <Text style={styles.warningText}>
                        {validationResult.issues?.join(", ") ||
                          "Image quality could be improved"}
                      </Text>
                    </View>
                  )}

                  {/* ✅ Duplicate Check Success - Backend uses is_duplicate */}
                  {duplicateCheckResult &&
                    !duplicateCheckResult.is_duplicate && (
                      <View style={styles.successIndicator}>
                        <Ionicons
                          name="shield-checkmark"
                          size={20}
                          color="#4CAF50"
                        />
                        <Text style={styles.successText}>
                          No duplicate detected ✓
                        </Text>
                      </View>
                    )}
                </>
              )}

              {/* Always show buttons when NOT processing */}
              {!isProcessing && (
                <View style={styles.previewButtons}>
                  {/* Always show Retake button */}
                  <TouchableOpacity
                    style={[styles.actionButton, styles.retakeButton]}
                    onPress={restartCamera}
                  >
                    <Ionicons name="refresh" size={20} color="white" />
                    <Text style={styles.buttonText}>Retake</Text>
                  </TouchableOpacity>

                  {/* Only show Register button when validation is complete and successful */}
                  {validationResult &&
                    duplicateCheckResult && (
                      <TouchableOpacity
                        style={[styles.actionButton, styles.registerButton]}
                        onPress={registerFaceWithBackend}
                      >
                        <Ionicons
                          name="checkmark-circle"
                          size={20}
                          color="white"
                        />
                        <Text style={styles.buttonText}>
                          {hasFaceRegistered ? "Update" : "Register"}
                        </Text>
                      </TouchableOpacity>
                    )}
                </View>
              )}
            </Animated.View>
          ) : (
            <View style={styles.cameraSection}>
              {/* Camera Container - Fixed Size */}
              <View style={styles.cameraContainer}>
                {cameraReady ? (
                  <CameraView
                    key={cameraKey} // Force restart with key change
                    ref={cameraRef}
                    style={styles.camera}
                    facing={facing}
                    onCameraReady={() => console.log("Camera ready")}
                  />
                ) : (
                  <View
                    style={[
                      styles.camera,
                      {
                        backgroundColor: "#000",
                        justifyContent: "center",
                        alignItems: "center",
                      },
                    ]}
                  >
                    <ActivityIndicator size="large" color="white" />
                    <Text style={{ color: "white", marginTop: 10 }}>
                      Initializing camera...
                    </Text>
                  </View>
                )}

                {/* Face Guide Overlay */}
                <View style={styles.overlay}>
                  <Animated.View
                    style={[
                      styles.faceGuide,
                      { transform: [{ scale: pulseAnimation }] },
                    ]}
                  >
                    <View style={styles.faceFrame} />
                  </Animated.View>

                  <View style={styles.guideContainer}>
                    <Text style={styles.guideText}>
                      {processingStep ||
                        (isProcessing
                          ? "Processing..."
                          : "Position your face in the frame")}
                    </Text>
                    <View style={styles.tipsContainer}>
                      <Text style={styles.tipText}>
                        • Good lighting required
                      </Text>
                      <Text style={styles.tipText}>
                        • Look directly at camera
                      </Text>
                      <Text style={styles.tipText}>
                        • Remove glasses/mask if possible
                      </Text>
                      <Text style={styles.tipText}>• Keep face centered</Text>
                    </View>
                  </View>
                </View>
              </View>

              {/* Camera Controls */}
              <View style={styles.cameraControls}>
                <TouchableOpacity
                  style={[styles.switchButton, { opacity: 0 }]}
                  onPress={toggleCameraFacing}
                  disabled={isProcessing}
                >
                  <Ionicons name="camera-reverse" size={24} color="white" />
                </TouchableOpacity>

                <TouchableOpacity
                  style={[
                    styles.captureButton,
                    (isProcessing || !cameraReady) && styles.processingButton,
                  ]}
                  onPress={takePicture}
                  disabled={isProcessing || !cameraReady}
                >
                  {isProcessing ? (
                    <ActivityIndicator size="large" color="white" />
                  ) : (
                    <Ionicons name="camera" size={36} color="white" />
                  )}
                </TouchableOpacity>

                <TouchableOpacity
                  style={styles.switchButton}
                  onPress={() => {
                    Toast.show({
                      type: "info",
                      text1: "Tips for better registration",
                      text2:
                        "Ensure good lighting and face the camera directly",
                    });
                  }}
                >
                  <Ionicons name="help-circle" size={24} color="white" />
                </TouchableOpacity>
              </View>
            </View>
          )}

          {/* Student Info - Fixed Position */}
          {student && (
            <View style={styles.studentInfoCard}>
              <View style={styles.studentAvatar}>
                <Ionicons name="person" size={30} color="white" />
              </View>
              <View style={styles.studentDetails}>
                <Text style={styles.studentName}>{student.name}</Text>
                <Text style={styles.studentMeta}>
                  Roll No: {student.rollNo} • {student.year} -{" "}
                  {student.division}
                </Text>
              </View>
            </View>
          )}
        </KeyboardAvoidingView>
      </SafeAreaView>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  safeArea: {
    flex: 1,
    paddingTop: 40,
  },
  loadingContainer: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
  },
  permissionContainer: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: 30,
  },
  permissionTitle: {
    fontSize: 24,
    fontWeight: "bold",
    color: "white",
    marginTop: 20,
    marginBottom: 15,
  },
  permissionMessage: {
    fontSize: 16,
    color: "rgba(255,255,255,0.9)",
    textAlign: "center",
    marginBottom: 30,
    lineHeight: 24,
  },
  permissionButton: {
    backgroundColor: "rgba(255,255,255,0.2)",
    paddingHorizontal: 30,
    paddingVertical: 15,
    borderRadius: 25,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.3)",
  },
  permissionButtonText: {
    color: "white",
    fontSize: 16,
    fontWeight: "bold",
  },
  header: {
    paddingHorizontal: 20,
    paddingTop: 10,
    paddingBottom: 10,
    alignItems: "center",
  },
  title: {
    fontSize: 24,
    fontWeight: "bold",
    color: "white",
    marginBottom: 5,
    textAlign: "center",
  },
  subtitle: {
    fontSize: 14,
    color: "rgba(255,255,255,0.8)",
    textAlign: "center",
    lineHeight: 18,
  },
  statusContainer: {
    paddingHorizontal: 20,
    marginBottom: 10,
    alignItems: "center",
  },
  statusIndicator: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "rgba(255,255,255,0.15)",
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 15,
    gap: 6,
  },
  statusLoading: {
    backgroundColor: "rgba(255,255,255,0.2)",
  },
  statusInfo: {
    backgroundColor: "rgba(33, 150, 243, 0.8)",
  },
  statusWarning: {
    backgroundColor: "rgba(255, 152, 0, 0.8)",
  },
  statusText: {
    color: "white",
    fontSize: 12,
    fontWeight: "600",
  },
  cameraSection: {
    flex: 1,
    paddingHorizontal: 20,
    justifyContent: "center",
  },
  cameraContainer: {
    height: screenHeight * 0.4, // Fixed height to prevent scrolling issues
    borderRadius: 20,
    overflow: "hidden",
    position: "relative",
    backgroundColor: "#000",
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 8,
  },
  camera: {
    flex: 1,
  },
  overlay: {
    ...StyleSheet.absoluteFillObject,
    justifyContent: "space-between",
    alignItems: "center",
    paddingVertical: 30,
  },
  faceGuide: {
    alignItems: "center",
    justifyContent: "center",
  },
  faceFrame: {
    width: 150,
    height: 180,
    borderRadius: 75,
    borderWidth: 2,
    borderColor: "rgba(255,255,255,0.8)",
    borderStyle: "dashed",
  },
  guideContainer: {
    alignItems: "center",
    paddingHorizontal: 20,
  },
  guideText: {
    color: "white",
    fontSize: 14,
    fontWeight: "bold",
    textAlign: "center",
    backgroundColor: "rgba(0,0,0,0.7)",
    paddingHorizontal: 15,
    paddingVertical: 8,
    borderRadius: 20,
    marginBottom: 10,
  },
  tipsContainer: {
    backgroundColor: "rgba(0,0,0,0.6)",
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
  },
  tipText: {
    color: "rgba(255,255,255,0.9)",
    fontSize: 10,
    lineHeight: 14,
    textAlign: "center",
  },
  cameraControls: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 30,
    paddingTop: 15,
    paddingBottom: 10,
  },
  switchButton: {
    backgroundColor: "rgba(255,255,255,0.15)",
    padding: 12,
    borderRadius: 25,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.2,
    shadowRadius: 4,
  },
  captureButton: {
    backgroundColor: "rgba(255,255,255,0.2)",
    padding: 18,
    borderRadius: 35,
    borderWidth: 3,
    borderColor: "white",
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 6,
  },
  processingButton: {
    backgroundColor: "rgba(0,0,0,0.6)",
    borderColor: "rgba(255,255,255,0.5)",
  },
  previewContainer: {
    flex: 1,
    alignItems: "center",
    paddingHorizontal: 20,
    justifyContent: "center",
  },
  previewImage: {
    width: screenWidth - 60,
    height: screenHeight * 0.35,
    borderRadius: 20,
    marginBottom: 15,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 8,
  },
  qualityIndicator: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "rgba(255,255,255,0.15)",
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 12,
    marginBottom: 8,
    gap: 5,
    borderWidth: 1,
  },
  qualityText: {
    fontSize: 12,
    fontWeight: "600",
  },
  warningContainer: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "rgba(255, 152, 0, 0.2)",
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 12,
    marginBottom: 8,
    gap: 6,
    maxWidth: screenWidth - 80,
  },
  warningText: {
    color: "#FF9800",
    fontSize: 11,
    fontWeight: "500",
    flex: 1,
  },
  successIndicator: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "rgba(76, 175, 80, 0.2)",
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 15,
    marginBottom: 10,
    gap: 6,
    shadowColor: "#4CAF50",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.2,
    shadowRadius: 4,
    elevation: 3,
  },
  successText: {
    color: "#4CAF50",
    fontSize: 12,
    fontWeight: "600",
  },
  previewButtons: {
    flexDirection: "row",
    gap: 12,
    marginTop: 8,
  },
  actionButton: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 20,
    minWidth: 90,
    gap: 6,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.2,
    shadowRadius: 4,
    elevation: 3,
  },
  retakeButton: {
    backgroundColor: "rgba(255,255,255,0.2)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.5)",
  },
  registerButton: {
    backgroundColor: "rgba(76, 175, 80, 0.9)",
  },
  buttonText: {
    color: "white",
    fontSize: 12,
    fontWeight: "bold",
  },
  studentInfoCard: {
    flexDirection: "row",
    backgroundColor: "rgba(255,255,255,0.15)",
    borderRadius: 15,
    padding: 12,
    marginHorizontal: 20,
    marginBottom: 10,
    alignItems: "center",
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.2,
    shadowRadius: 4,
    borderColor: "rgb(56, 81, 203)",
    borderWidth: 1,
  },
  studentAvatar: {
    backgroundColor: "rgba(255,255,255,0.2)",
    width: 50,
    height: 50,
    borderRadius: 25,
    justifyContent: "center",
    alignItems: "center",
    marginRight: 12,
  },
  studentDetails: {
    flex: 1,
  },
  studentName: {
    color: "white",
    fontSize: 16,
    fontWeight: "bold",
    marginBottom: 2,
  },
  studentMeta: {
    color: "rgba(255,255,255,0.8)",
    fontSize: 12,
    lineHeight: 16,
  },
  processingIndicator: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(33, 150, 243, 0.8)",
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 15,
    marginHorizontal: 20,
    marginBottom: 10,
    gap: 6,
  },
  processingText: {
    color: "white",
    fontSize: 12,
    fontWeight: "600",
  },
});
