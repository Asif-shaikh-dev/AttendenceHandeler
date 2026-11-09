import { useState, useEffect, useRef, useCallback } from "react";

export default function useCameraControls() {
  const cameraRef = useRef(null);
  const timerRef = useRef(null);
  const [facing, setFacing] = useState("front");
  const [cameraReady, setCameraReady] = useState(false);
  const [cameraKey, setCameraKey] = useState(0);

  useEffect(() => {
    const t = setTimeout(() => setCameraReady(true), 500);
    return () => {
      clearTimeout(t);
      clearTimeout(timerRef.current);
    };
  }, []);

  // Re-create the CameraView (changing `key` forces a fresh mount)
  const remountCamera = useCallback(() => {
    setCameraKey((k) => k + 1);
    setCameraReady(false);
    timerRef.current = setTimeout(() => setCameraReady(true), 100);
  }, []);

  const toggleFacing = useCallback(() => {
    setFacing((f) => (f === "front" ? "back" : "front"));
    remountCamera();
  }, [remountCamera]);

  return { cameraRef, facing, cameraReady, cameraKey, remountCamera, toggleFacing };
}
