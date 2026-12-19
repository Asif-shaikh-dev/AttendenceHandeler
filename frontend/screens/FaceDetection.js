import React from 'react';
import { View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import useCameraControls from '../hooks/useCameraControls';
import useStudentRegistration from '../hooks/useStudentRegistration';
import useFaceRegistration from '../hooks/useFaceRegistration';
import CameraPage, { Shutter } from '../components/CameraPage';
import { Button, Empty, Screen, TopBar, Txt } from '../components/ui';

export default function FaceDetection() {
  const navigation = useNavigation();
  const camera = useCameraControls();
  const faceStatus = useStudentRegistration();
  const face = useFaceRegistration({
    cameraRef: camera.cameraRef,
    facing: camera.facing,
    remountCamera: camera.remountCamera,
    onRegistered: () => navigation.goBack(),
  });
  const result = face.validationResult;

  if (faceStatus === 'registered') {
    return (
      <Screen>
        <TopBar onBack={() => navigation.goBack()} />
        <Empty icon="checkmark-circle-outline" title="Your face is registered" text="To change it, ask your teacher to reset it first." />
      </Screen>
    );
  }

  return (
    <CameraPage
      title="Register your face"
      subtitle="You do this once"
      camera={camera}
      photo={face.capturedImage}
      onBack={() => navigation.goBack()}
      hint={face.processingStep
        ? { text: face.processingStep }
        : !face.capturedImage && { text: 'Look straight at the camera, in good light' }}
    >
      {result && !face.isProcessing ? (
        <>
          <Txt color="#FFFFFF" center>
            {result.ready
              ? 'This photo is clear. Use it?'
              : result.suggestions?.join('. ') || 'This photo is not clear enough. Take another one.'}
          </Txt>
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <Button title="Take again" kind="plain" onPress={face.restartCamera} style={{ flex: 1 }} />
            {result.ready && <Button title="Use this photo" onPress={face.registerFaceWithBackend} style={{ flex: 1 }} />}
          </View>
        </>
      ) : (
        <>
          <Txt color="#D9D9E0" center>Take off your mask, and your glasses if you can.</Txt>
          <Shutter onPress={face.takePicture} busy={face.isProcessing} disabled={!camera.cameraReady} />
        </>
      )}
    </CameraPage>
  );
}
