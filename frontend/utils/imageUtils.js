import * as ImageManipulator from 'expo-image-manipulator';

const MAX_SIDE = 1280;

// Takes a photo for the face service. Registration and attendance both use this,
// so the two photos are always prepared in the same way.
export const captureFacePhoto = async (cameraRef, facing) => {
  const photo = await cameraRef.current.takePictureAsync({ quality: 0.9, exif: false });

  const actions = [];
  // Front camera photos come out mirrored; flip them back.
  if (facing === 'front') actions.push({ flip: ImageManipulator.FlipType.Horizontal });
  if (Math.max(photo.width, photo.height) > MAX_SIDE) {
    actions.push({ resize: photo.height >= photo.width ? { height: MAX_SIDE } : { width: MAX_SIDE } });
  }

  const result = await ImageManipulator.manipulateAsync(photo.uri, actions, {
    compress: 0.85,
    format: ImageManipulator.SaveFormat.JPEG,
    base64: true,
  });
  if (!result.base64) throw new Error('Could not read the photo');
  return result;
};
