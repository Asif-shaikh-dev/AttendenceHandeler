import React from "react";
import { View, Text, StyleSheet, ActivityIndicator, Animated, Dimensions } from "react-native";
import { CameraView } from "expo-camera";
import { THEME, getIconColor, getBorderColor } from "../../theme/theme2";

const { height: screenHeight } = Dimensions.get("window");

// Live camera + dashed face guide + tips overlay
export default function CameraPreview({
  cameraRef,
  cameraKey,
  cameraReady,
  facing,
  pulseAnimation,
  processingStep,
  isProcessing,
}) {
  return (
    <View style={styles.cameraContainer}>
      {cameraReady ? (
        <CameraView
          key={cameraKey}
          ref={cameraRef}
          style={styles.camera}
          facing={facing}
          onCameraReady={() => console.log("Camera ready")}
        />
      ) : (
        <View
          style={[
            styles.camera,
            { backgroundColor: "#000", justifyContent: "center", alignItems: "center" },
          ]}
        >
          <ActivityIndicator size="large" color={getIconColor()} />
          <Text style={{ color: getIconColor(), marginTop: 10 }}>
            Initializing camera...
          </Text>
        </View>
      )}

      <View style={styles.overlay}>
        <Animated.View
          style={[styles.faceGuide, { transform: [{ scale: pulseAnimation }] }]}
        >
          <View style={styles.faceFrame} />
        </Animated.View>

        <View style={styles.guideContainer}>
          <Text style={styles.guideText}>
            {processingStep ||
              (isProcessing ? "Processing..." : "Position your face in the frame")}
          </Text>
          <View style={styles.tipsContainer}>
            <Text style={styles.tipText}>• Good lighting required</Text>
            <Text style={styles.tipText}>• Look directly at camera</Text>
            <Text style={styles.tipText}>• Remove glasses/mask if possible</Text>
            <Text style={styles.tipText}>• Keep face centered</Text>
          </View>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  cameraContainer: {
    height: screenHeight * 0.4,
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
  camera: { flex: 1 },
  overlay: {
    ...StyleSheet.absoluteFillObject,
    justifyContent: "space-between",
    alignItems: "center",
    paddingVertical: 30,
  },
  faceGuide: { alignItems: "center", justifyContent: "center" },
  faceFrame: {
    width: 150,
    height: 180,
    borderRadius: 75,
    borderWidth: 2,
    borderColor: getBorderColor(0.8),
    borderStyle: "dashed",
  },
  guideContainer: { alignItems: "center", paddingHorizontal: 20 },
  guideText: {
    color: THEME.textColor,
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
    color: THEME.textSecondary,
    fontSize: 10,
    lineHeight: 14,
    textAlign: "center",
  },
});