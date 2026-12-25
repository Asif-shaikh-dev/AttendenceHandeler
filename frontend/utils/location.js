import * as Location from 'expo-location';

const position = async (accuracy, ms) => {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error('Could not get your location. Turn on GPS and try again')), ms);
  });
  try {
    return await Promise.race([Location.getCurrentPositionAsync({ accuracy }), timeout]);
  } finally {
    clearTimeout(timer);
  }
};

// GPS is slow or missing indoors, so after a few seconds a recent position, or a rough one
// from Wi-Fi and mobile towers, is used. The server allows for how rough it is.
const findPosition = async () => {
  try {
    return await position(Location.Accuracy.High, 8000);
  } catch {
    const recent = await Location.getLastKnownPositionAsync({ maxAge: 2 * 60 * 1000 }).catch(() => null);
    return recent || position(Location.Accuracy.Balanced, 12000);
  }
};

// Returns { latitude, longitude, accuracy, mocked }. Throws an Error with a readable message.
export const getLocation = async () => {
  const { status } = await Location.requestForegroundPermissionsAsync();
  if (status !== 'granted') {
    const error = new Error('Location permission is required');
    error.denied = true;
    throw error;
  }

  const { coords, mocked } = await findPosition();
  return {
    latitude: coords.latitude,
    longitude: coords.longitude,
    accuracy: coords.accuracy ?? 0,
    mocked: mocked === true,
  };
};
