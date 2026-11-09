import React from "react";
import {
  View,
  Text,
  StyleSheet,
  SafeAreaView,
  ActivityIndicator,
  Platform,
  KeyboardAvoidingView,
} from "react-native";
import { useNavigation } from "@react-navigation/native";
import { useCameraPermissions } from "expo-camera";
import { LinearGradient } from "expo-linear-gradient";

import { THEME, getIconColor } from "../theme/theme2";

import { usePulseAnimation, useFadeIn } from "../hooks/useAnimations";
import useCameraControls from "../hooks/useCameraControls";
import useStudentRegistration from "../hooks/useStudentRegistration";
import useFaceRegistration from "../hooks/useFaceRegistration";

import PermissionRequest from "../components/face/PermissionRequest";
import StatusBadge from "../components/face/StatusBadge";
import CameraPreview from "../components/face/CameraPreview";
import CameraControls from "../components/face/CameraControls";
import CapturedPreview from "../components/face/CapturedPreview";

export default function EnhancedSecureFaceRegistrationScreen() {
  const navigation = useNavigation();
  const [permission, requestPermission] = useCameraPermissions();

  const pulseAnimation = usePulseAnimation();
  const { fadeAnimation, fadeIn } = useFadeIn();
  const camera = useCameraControls();
  const { student, hasFaceRegistered, setHasFaceRegistered, checkingRegistration } =
    useStudentRegistration();

  const registration = useFaceRegistration({
    cameraRef: camera.cameraRef,
    facing: camera.facing,
    remountCamera: camera.remountCamera,
    student,
    setHasFaceRegistered,
    fadeIn,
    onRegistered: () => navigation.replace("Auth"),
  });

  if (!permission) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color={getIconColor(0.8)} />
      </View>
    );
  }

  if (!permission.granted) {
    return <PermissionRequest onRequest={requestPermission} />;
  }

  return (
    <LinearGradient colors={THEME.gradientColors} style={styles.container}>
      <SafeAreaView style={styles.safeArea}>
        <KeyboardAvoidingView
          style={{ flex: 1 }}
          behavior={Platform.OS === "ios" ? "padding" : "height"}
          keyboardVerticalOffset={Platform.OS === "ios" ? 0 : 20}
        >
          <View style={styles.header}>
            <Text style={styles.title}>Secure Face Registration</Text>
            <Text style={styles.subtitle}>
              {hasFaceRegistered
                ? "Update your face registration"
                : "Register your face for attendance"}
            </Text>
          </View>

          <StatusBadge checking={checkingRegistration} hasFaceRegistered={hasFaceRegistered} />

          {registration.capturedImage ? (
            <CapturedPreview
              capturedImage={registration.capturedImage}
              fadeAnimation={fadeAnimation}
              isProcessing={registration.isProcessing}
              processingStep={registration.processingStep}
              qualityScore={registration.qualityScore}
              validationResult={registration.validationResult}
              duplicateCheckResult={registration.duplicateCheckResult}
              hasFaceRegistered={hasFaceRegistered}
              onRetake={registration.restartCamera}
              onRegister={registration.registerFaceWithBackend}
            />
          ) : (
            <View style={styles.cameraSection}>
              <CameraPreview
                cameraRef={camera.cameraRef}
                cameraKey={camera.cameraKey}
                cameraReady={camera.cameraReady}
                facing={camera.facing}
                pulseAnimation={pulseAnimation}
                processingStep={registration.processingStep}
                isProcessing={registration.isProcessing}
              />
              <CameraControls
                isProcessing={registration.isProcessing}
                cameraReady={camera.cameraReady}
                onCapture={registration.takePicture}
                onToggleFacing={camera.toggleFacing}
              />
            </View>
          )}
        </KeyboardAvoidingView>
      </SafeAreaView>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  safeArea: { flex: 1, paddingTop: 40 },
  loadingContainer: { flex: 1, justifyContent: "center", alignItems: "center" },
  header: {
    paddingHorizontal: 20,
    paddingTop: 10,
    paddingBottom: 10,
    alignItems: "center",
  },
  title: {
    fontSize: 24,
    fontWeight: "bold",
    color: THEME.textColor,
    marginBottom: 5,
    textAlign: "center",
  },
  subtitle: {
    fontSize: 14,
    color: THEME.textSecondary,
    textAlign: "center",
    lineHeight: 18,
  },
  cameraSection: { flex: 1, paddingHorizontal: 20, justifyContent: "center" },
});