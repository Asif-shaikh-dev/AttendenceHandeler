import React from "react";
import { View, TouchableOpacity, StyleSheet, ActivityIndicator } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import Toast from "react-native-toast-message";
import { THEME, getIconColor, getCardBackground, getBorderColor } from "../../theme/theme2";

// [hidden switch] [capture] [help]
export default function CameraControls({ isProcessing, cameraReady, onCapture, onToggleFacing }) {
  return (
    <View style={styles.cameraControls}>
      {/* Invisible (opacity 0) - kept as a spacer so the capture button stays centred */}
      <TouchableOpacity
        style={[styles.switchButton, { opacity: 0 }]}
        onPress={onToggleFacing}
        disabled={isProcessing}
      >
        <Ionicons name="camera-reverse" size={24} color={getIconColor()} />
      </TouchableOpacity>

      <TouchableOpacity
        style={[
          styles.captureButton,
          (isProcessing || !cameraReady) && styles.processingButton,
        ]}
        onPress={onCapture}
        disabled={isProcessing || !cameraReady}
      >
        {isProcessing ? (
          <ActivityIndicator size="large" color={getIconColor()} />
        ) : (
          <Ionicons name="camera" size={36} color={getIconColor()} />
        )}
      </TouchableOpacity>

      <TouchableOpacity
        style={styles.switchButton}
        onPress={() =>
          Toast.show({
            type: "info",
            text1: "Tips for better registration",
            text2: "Ensure good lighting and face the camera directly",
          })
        }
      >
        <Ionicons name="help-circle" size={24} color={getIconColor()} />
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  cameraControls: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 30,
    paddingTop: 15,
    paddingBottom: 10,
  },
  switchButton: {
    backgroundColor: getCardBackground(0.15),
    padding: 12,
    borderRadius: 25,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.2,
    shadowRadius: 4,
  },
  captureButton: {
    backgroundColor: getCardBackground(0.2),
    padding: 18,
    borderRadius: 35,
    borderWidth: 3,
    borderColor: THEME.textColor,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 6,
  },
  processingButton: {
    backgroundColor: "rgba(0,0,0,0.6)",
    borderColor: getBorderColor(0.5),
  },
});