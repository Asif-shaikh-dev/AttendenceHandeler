import * as Location from 'expo-location';

// Returns { latitude, longitude, accuracy, mocked }. Throws an Error with a readable message.
export const getLocation = async () => {
  const { status } = await Location.requestForegroundPermissionsAsync();
  if (status !== 'granted') {
    const error = new Error('Location permission is required');
    error.denied = true;
    throw error;
  }

  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error('Could not get your location. Turn on GPS and try again')), 20000);
  });
  try {
    const { coords, mocked } = await Promise.race([
      Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High }),
      timeout,
    ]);
    return {
      latitude: coords.latitude,
      longitude: coords.longitude,
      accuracy: coords.accuracy ?? 0,
      mocked: mocked === true,
    };
  } finally {
    clearTimeout(timer);
  }
};
