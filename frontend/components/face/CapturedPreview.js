import React from "react";
import {
  View,
  Text,
  Image,
  Animated,
  StyleSheet,
  TouchableOpacity,
  ActivityIndicator,
  Dimensions,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import QualityBadge from "./QualityBadge";
import { THEME, getIconColor, getCardBackground, getBorderColor } from "../../theme/theme2";

const { width: screenWidth, height: screenHeight } = Dimensions.get("window");

// The captured photo + validation results + Retake / Register buttons
export default function CapturedPreview({
  capturedImage,
  fadeAnimation,
  isProcessing,
  processingStep,
  qualityScore,
  validationResult,
  duplicateCheckResult,
  hasFaceRegistered,
  onRetake,
  onRegister,
}) {
  return (
    <Animated.View style={[styles.previewContainer, { opacity: fadeAnimation }]}>
      <Image source={{ uri: capturedImage.uri }} style={styles.previewImage} />

      {isProcessing && processingStep && (
        <View style={styles.processingIndicator}>
          <ActivityIndicator size="small" color={getIconColor()} />
          <Text style={styles.processingText}>{processingStep}</Text>
        </View>
      )}

      {!isProcessing && (
        <>
          {qualityScore !== null && qualityScore !== undefined && (
            <QualityBadge score={qualityScore} />
          )}

          {validationResult && !validationResult.ready && (
            <View style={styles.warningContainer}>
              <Ionicons name="warning" size={20} color="#FF9800" />
              <Text style={styles.warningText}>
                {validationResult.issues?.join(", ") ||
                  "Image quality could be improved"}
              </Text>
            </View>
          )}

          {duplicateCheckResult && !duplicateCheckResult.is_duplicate && (
            <View style={styles.successIndicator}>
              <Ionicons name="shield-checkmark" size={20} color={THEME.textColor} />
              <Text style={styles.successText}>No duplicate detected ✓</Text>
            </View>
          )}

          <View style={styles.previewButtons}>
            <TouchableOpacity
              style={[styles.actionButton, styles.retakeButton]}
              onPress={onRetake}
            >
              <Ionicons name="refresh" size={20} color={getIconColor()} />
              <Text style={styles.buttonText}>Retake</Text>
            </TouchableOpacity>

            {validationResult && duplicateCheckResult && (
              <TouchableOpacity
                style={[styles.actionButton, styles.registerButton]}
                onPress={onRegister}
              >
                <Ionicons name="checkmark-circle" size={20} color={getIconColor()} />
                <Text style={styles.buttonText}>
                  {hasFaceRegistered ? "Update" : "Register"}
                </Text>
              </TouchableOpacity>
            )}
          </View>
        </>
      )}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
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
  processingText: { color: THEME.textColor, fontSize: 12, fontWeight: "600" },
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
  warningText: { color: "#FF9800", fontSize: 11, fontWeight: "500", flex: 1 },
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
  successText: { color: THEME.textColor, fontSize: 12, fontWeight: "600" },
  previewButtons: { flexDirection: "row", gap: 12, marginTop: 8 },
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
    backgroundColor: getCardBackground(0.2),
    borderWidth: 1,
    borderColor: getBorderColor(0.5),
  },
  registerButton: { backgroundColor: "rgba(76, 175, 80, 0.9)" },
  buttonText: { color: THEME.textColor, fontSize: 12, fontWeight: "bold" },
});
