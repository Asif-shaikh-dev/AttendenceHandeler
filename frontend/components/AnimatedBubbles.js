import React, { useEffect, useRef } from 'react';
import { Animated, Dimensions, StyleSheet, View } from 'react-native';

const { width, height } = Dimensions.get('window');

const Bubble = ({ index }) => {
  const size = Math.random() * 80 + 20;
  const left = Math.random() * width;
  const duration = Math.random() * 10000 + 15000;

  const startY = Math.random() * height * 0.7; // Start from random position in lower 70% of screen
  const translateY = useRef(new Animated.Value(startY)).current;

  useEffect(() => {
    Animated.loop(
      Animated.timing(translateY, {
        toValue: -200,
        duration,
        useNativeDriver: true,
      })
    ).start();
  }, []);

  return (
    <Animated.View
      style={[
        styles.bubble,
        {
          width: size,
          height: size,
          left,
          transform: [{ translateY }],
          backgroundColor: 'rgba(255, 255, 255, 0.2)',
        },
      ]}
    />
  );
};

const AnimatedBubbles = () => {
  return (
    <View style={StyleSheet.absoluteFill}>
      {Array.from({ length: 10 }, (_, i) => (
        <Bubble key={i} index={i} />
      ))}
    </View>
  );
};

export default React.memo(AnimatedBubbles);

const styles = StyleSheet.create({
  bubble: {
    position: 'absolute',
    bottom: -80,
    borderRadius: 100,
  },
});