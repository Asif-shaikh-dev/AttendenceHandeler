import * as ImageManipulator from "expo-image-manipulator";

// "data:image/jpeg;base64,AAAA" -> "AAAA"
export const stripDataPrefix = (b64) =>
  b64 && b64.includes(",") ? b64.split(",")[1] : b64;

// "AAAA" -> "data:image/jpeg;base64,AAAA"
export const withJpegPrefix = (b64) =>
  `data:image/jpeg;base64,${stripDataPrefix(b64)}`;

// Front camera photos come out mirrored; flip them back.
export const flipHorizontal = (uri) =>
  ImageManipulator.manipulateAsync(
    uri,
    [{ flip: ImageManipulator.FlipType.Horizontal }],
    { compress: 0.8, format: ImageManipulator.SaveFormat.JPEG, base64: true }
  );
