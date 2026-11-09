import React from "react";
import { View, Text, StyleSheet, ActivityIndicator } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { THEME, getIconColor, getCardBackground } from "../../theme/theme2";

// Shows "Checking..." / "Face Registered" / "No Face Registered"
export default function StatusBadge({ checking, hasFaceRegistered }) {
  return (
    <View style={styles.statusContainer}>
      {checking ? (
        <View style={[styles.statusIndicator, styles.statusLoading]}>
          <ActivityIndicator size="small" color={getIconColor()} />
          <Text style={styles.statusText}>Checking registration status...</Text>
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
            color={getIconColor()}
          />
          <Text style={styles.statusText}>
            {hasFaceRegistered ? "Face Registered - Can Update" : "No Face Registered"}
          </Text>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  statusContainer: {
    paddingHorizontal: 20,
    marginBottom: 10,
    alignItems: "center",
  },
  statusIndicator: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: getCardBackground(0.15),
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 15,
    gap: 6,
  },
  statusLoading: { backgroundColor: getCardBackground(0.2) },
  statusInfo: { backgroundColor: "rgba(33, 150, 243, 0.8)" },
  statusWarning: { backgroundColor: "rgba(255, 152, 0, 0.8)" },
  statusText: {
    color: THEME.textColor,
    fontSize: 12,
    fontWeight: "600",
  },
});