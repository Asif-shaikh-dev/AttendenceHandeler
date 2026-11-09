import React from "react";
import { View, Text, StyleSheet } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { getCardBackground, getBorderColor } from "../../theme/theme2";

const getQualityColor = (score) => {
  if (score >= 90) return "#4CAF50";
  if (score >= 70) return "#FF9800";
  return "#F44336";
};

export default function QualityBadge({ score }) {
  const color = getQualityColor(score);
  return (
    <View style={[styles.qualityIndicator, { borderColor: getBorderColor() }]}>
      <Ionicons name="analytics" size={16} color={color} />
      <Text style={[styles.qualityText, { color }]}>Quality Score: {score}/100</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  qualityIndicator: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: getCardBackground(0.4),
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 12,
    marginBottom: 8,
    gap: 5,
    borderWidth: 1,
  },
  qualityText: { fontSize: 12, fontWeight: "600" },
});