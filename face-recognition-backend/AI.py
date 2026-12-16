import os
import threading
import logging

import cv2
import numpy as np
import torch
import ultralytics

logger = logging.getLogger(__name__)


class YOLOSpoofDetector:
    """
    Changes vs. the original:
      - A lock around inference: one YOLO model object is NOT thread-safe
        (Waitress runs 12 threads per instance). Concurrent calls could error,
        and errors fell through to "real" (fail-open).
      - Warm-up call at startup, so the predictor is built once (not by 6
        threads at the same time on the first requests).
      - Uses the GPU automatically if CUDA torch is installed, else CPU.
      - Optional env vars:  YOLO_IMGSZ (default 640), YOLO_TORCH_THREADS
    Anything other than a confident "real" counts as not real, including errors.
    Select this model with SPOOF_MODEL=yolo in .env.
    """

    def __init__(self, model_path='models/best12kTrain.pt', confidence_threshold=0.8):
        self.model = None
        self.model_path = model_path
        self.confidence_threshold = confidence_threshold
        self.class_names = ["fake", "real"]
        self.enabled = False

        self.imgsz = int(os.environ.get("YOLO_IMGSZ", "640"))
        self.device = 0 if torch.cuda.is_available() else "cpu"
        self._lock = threading.Lock()

        n_threads = os.environ.get("YOLO_TORCH_THREADS")
        if n_threads:
            torch.set_num_threads(int(n_threads))

        try:
            logger.info(f"Loading YOLO model from {model_path}...")
            self.model = ultralytics.YOLO(model_path)
            try:
                self._warm_up()
            except Exception as e:
                if self.device != "cpu":
                    logger.warning(f"GPU warm-up failed ({e}); falling back to CPU")
                    self.device = "cpu"
                    self._warm_up()
                else:
                    raise
            self.enabled = True
            logger.info(f"YOLO Spoof Detection: ENABLED (device={self.device}, imgsz={self.imgsz})")
        except Exception as e:
            logger.error(f"Failed to load YOLO model: {e}")
            logger.warning(" Spoof detection will be DISABLED")
            self.enabled = False

    def _predict(self, img_bgr):
        # The generator from stream=True runs inference lazily, so we use a
        # plain call and finish all model work inside the lock.
        with self._lock:
            return list(self.model.predict(
                img_bgr, imgsz=self.imgsz, device=self.device, verbose=False))

    def _warm_up(self):
        self._predict(np.zeros((self.imgsz, self.imgsz, 3), dtype=np.uint8))

    def check_liveness(self, image_array, face_box=None, return_details=False):
        """
        face_box is accepted to match SilentSpoofDetector; YOLO reads the whole photo.
        Returns (is_real, confidence, class_name)
        or (is_real, confidence, class_name, details) if return_details=True.
        """
        if not self.enabled:
            logger.error("YOLO model not loaded")
            return (False, 0.0, 'error', {}) if return_details else (False, 0.0, 'error')

        try:
            h, w = image_array.shape[:2]
            if w > 640 or h > 640:
                scale = 640 / max(w, h)
                image_array = cv2.resize(image_array, (int(w * scale), int(h * scale)))

            img_bgr = cv2.cvtColor(image_array, cv2.COLOR_RGB2BGR)
            results = self._predict(img_bgr)

            best_detection = None
            highest_confidence = 0.0

            for r in results:
                for box in r.boxes:
                    conf = float(box.conf[0])
                    if conf < self.confidence_threshold:
                        continue

                    cls = int(box.cls[0])
                    class_name = self.class_names[cls]

                    if conf > highest_confidence:
                        highest_confidence = conf
                        x1, y1, x2, y2 = [int(v) for v in box.xyxy[0]]
                        best_detection = {
                            'class': class_name,
                            'confidence': conf,
                            'bbox': (x1, y1, x2, y2),
                            'is_real': class_name == 'real'
                        }

            if best_detection is None:
                result = (False, 0.0, 'no_detection')
                details = {'detected': False, 'reason': 'no_detection'}
            else:
                result = (best_detection['is_real'],
                          best_detection['confidence'],
                          best_detection['class'])
                details = {
                    'detected': True,
                    'class': best_detection['class'],
                    'confidence': best_detection['confidence'],
                    'confidence_percent': round(best_detection['confidence'] * 100, 2),
                    'bbox': best_detection['bbox'],
                    'threshold': self.confidence_threshold
                }

            return result + (details,) if return_details else result

        except Exception as e:
            logger.error(f"YOLO detection error: {e}")
            result = (False, 0.0, 'error')
            details = {'detected': False, 'reason': 'error', 'error': str(e)}
            return result + (details,) if return_details else result

    def process_image_file(self, image_path):
        try:
            img = cv2.imread(image_path)
            if img is None:
                raise ValueError(f"Could not read image: {image_path}")
            img_rgb = cv2.cvtColor(img, cv2.COLOR_BGR2RGB)
            return self.check_liveness(img_rgb, return_details=True)
        except Exception as e:
            logger.error(f"Error processing image file: {e}")
            return False, 0.0, 'error', {'error': str(e)}

    def get_status(self):
        return {
            'enabled': self.enabled,
            'model_path': self.model_path,
            'confidence_threshold': self.confidence_threshold,
            'class_names': self.class_names,
            'model_type': 'YOLO',
            'device': str(self.device),
            'imgsz': self.imgsz
        }


if __name__ == '__main__':
    logging.basicConfig(level=logging.INFO)
    detector = YOLOSpoofDetector(model_path='models/best5000Train.pt',
                                 confidence_threshold=0.8)
    is_real, confidence, class_name, details = detector.process_image_file("7.jpg")
    print(f"\nResult: {class_name.upper()}")
    print(f"Confidence: {confidence:.2%}")
    print(f"Is Real: {is_real}")
    print(f"Details: {details}")