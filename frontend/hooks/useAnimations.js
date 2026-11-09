import { useRef, useEffect, useCallback } from "react";
import { Animated } from "react-native";

export function usePulseAnimation() {
  const pulse = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1.1, duration: 1000, useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 1, duration: 1000, useNativeDriver: true }),
      ])
    );
    loop.start();
    return () => loop.stop(); // old code never stopped the loop
  }, [pulse]);

  return pulse;
}

export function useFadeIn() {
  const fadeAnimation = useRef(new Animated.Value(0)).current;

  const fadeIn = useCallback(() => {
    Animated.timing(fadeAnimation, {
      toValue: 1,
      duration: 500,
      useNativeDriver: true,
    }).start();
  }, [fadeAnimation]);

  return { fadeAnimation, fadeIn };
}
