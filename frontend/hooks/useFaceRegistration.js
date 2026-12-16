import { useState } from 'react';
import { Alert } from 'react-native';
import Toast from 'react-native-toast-message';
import { errorMessage } from '../config/api';
import { validateFace, registerFace } from '../services/faceService';
import { captureFacePhoto } from '../utils/imageUtils';

// The capture -> validate -> register flow.
export default function useFaceRegistration({ cameraRef, facing, remountCamera, fadeIn, onRegistered }) {
  const [isProcessing, setIsProcessing] = useState(false);
  const [capturedImage, setCapturedImage] = useState(null);
  const [validationResult, setValidationResult] = useState(null);
  const [processingStep, setProcessingStep] = useState('');

  const restartCamera = () => {
    setCapturedImage(null);
    setValidationResult(null);
    remountCamera();
  };

  const fail = (title, error) => {
    const tips = error.response?.data?.suggestions || [];
    const text = [errorMessage(error), ...tips.map((tip) => `• ${tip}`)].join('\n');
    Alert.alert(title, text, [{ text: 'OK', onPress: restartCamera }], { cancelable: false });
  };

  const run = async (step, title, work) => {
    if (isProcessing) return;
    setIsProcessing(true);
    setProcessingStep(step);
    try {
      await work();
    } catch (error) {
      fail(title, error);
    } finally {
      setIsProcessing(false);
      setProcessingStep('');
    }
  };

  const takePicture = () =>
    run('Capturing image...', 'Photo not accepted', async () => {
      if (!cameraRef.current) return;
      const photo = await captureFacePhoto(cameraRef, facing);
      setCapturedImage(photo);
      fadeIn();

      setProcessingStep('Checking the photo...');
      setValidationResult(await validateFace(photo.base64));
    });

  const registerFaceWithBackend = () =>
    run('Registering face...', 'Registration failed', async () => {
      await registerFace(capturedImage.base64);
      Toast.show({
        type: 'success',
        text1: 'Face Registered Successfully!',
        text2: 'You can now use face recognition for attendance',
        visibilityTime: 4000,
      });
      onRegistered();
    });

  return {
    isProcessing,
    capturedImage,
    validationResult,
    processingStep,
    takePicture,
    restartCamera,
    registerFaceWithBackend,
  };
}
