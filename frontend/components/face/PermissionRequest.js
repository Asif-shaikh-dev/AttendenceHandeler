import React from "react";
import { Text, StyleSheet, TouchableOpacity, SafeAreaView } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { Ionicons } from "@expo/vector-icons";
import { THEME, getIconColor, getCardBackground, getBorderColor } from "../../theme/theme2";

export default function PermissionRequest({ onRequest }) {
  return (
    <LinearGradient colors={THEME.gradientColors} style={styles.container}>
      <SafeAreaView style={styles.permissionContainer}>
        <Ionicons name="camera-outline" size={80} color={getIconColor()} />
        <Text style={styles.permissionTitle}>Camera Access Required</Text>
        <Text style={styles.permissionMessage}>
          We need camera access to register your face for secure attendance
          verification.
        </Text>
        <TouchableOpacity onPress={onRequest} style={styles.permissionButton}>
          <Text style={styles.permissionButtonText}>Grant Camera Permission</Text>
        </TouchableOpacity>
      </SafeAreaView>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  permissionContainer: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: 30,
  },
  permissionTitle: {
    fontSize: 24,
    fontWeight: "bold",
    color: THEME.textColor,
    marginTop: 20,
    marginBottom: 15,
  },
  permissionMessage: {
    fontSize: 16,
    color: THEME.textSecondary,
    textAlign: "center",
    marginBottom: 30,
    lineHeight: 24,
  },
  permissionButton: {
    backgroundColor: getCardBackground(0.2),
    paddingHorizontal: 30,
    paddingVertical: 15,
    borderRadius: 25,
    borderWidth: 1,
    borderColor: getBorderColor(0.3),
  },
  permissionButtonText: {
    color: THEME.textColor,
    fontSize: 16,
    fontWeight: "bold",
  },
});