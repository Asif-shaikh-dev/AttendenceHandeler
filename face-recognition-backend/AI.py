import cv2
import numpy as np
import ultralytics
import math
import logging

logger = logging.getLogger(__name__)

class YOLOSpoofDetector:
    """
    YOLO-based face spoof detection
    Detects if a face is real or fake (photo/video/screen)
    """
    
    def __init__(self, model_path='models/best5000Train.pt', confidence_threshold=0.8):
        """
        Initialize YOLO spoof detector
        
        Args:
            model_path: Path to YOLO model weights
            confidence_threshold: Minimum confidence for detection (0.0 to 1.0)
        """
        self.model = None
        self.model_path = model_path
        self.confidence_threshold = confidence_threshold
        self.class_names = ["fake", "real"]
        self.enabled = False
        
        try:
            logger.info(f"Loading YOLO model from {model_path}...")
            self.model = ultralytics.YOLO(model_path)
            self.enabled = True
            logger.info("YOLO Spoof Detection: ENABLED")
        except Exception as e:
            logger.error(f"Failed to load YOLO model: {e}")
            logger.warning(" Spoof detection will be DISABLED")
            self.enabled = False
    
    def check_liveness(self, image_array, return_details=False):
        """
        Check if face in image is real or fake
        
        Args:
            image_array: RGB image as numpy array (H, W, 3)
            return_details: If True, return detailed detection info
            
        Returns:
            If return_details=False: (is_real, confidence, class_name)
            If return_details=True: (is_real, confidence, class_name, detection_details)
        """
        if not self.enabled:
            logger.warning("YOLO model not loaded, returning default (real)")
            return (True, 1.0, 'real', {}) if return_details else (True, 1.0, 'real')
        
        try:
            h, w = image_array.shape[:2]
            if w > 640 or h > 640:  # YOLO default size
                scale = 640 / max(w, h)
                new_w, new_h = int(w * scale), int(h * scale)
                image_array = cv2.resize(image_array, (new_w, new_h))
        
            # Convert RGB to BGR for OpenCV/YOLO
            img_bgr = cv2.cvtColor(image_array, cv2.COLOR_RGB2BGR)
            
            # Run YOLO detection
            results = self.model(img_bgr, stream=True, verbose=False)
            
            best_detection = None
            highest_confidence = 0.0
            
            for r in results:
                boxes = r.boxes
                for box in boxes:
                    # Get confidence
                    conf = float(box.conf[0])
                    
                    # Only consider detections above threshold
                    if conf < self.confidence_threshold:
                        continue
                    
                    # Get class
                    cls = int(box.cls[0])
                    class_name = self.class_names[cls]
                    
                    # Track best detection
                    if conf > highest_confidence:
                        highest_confidence = conf
                        
                        # Get bounding box
                        x1, y1, x2, y2 = box.xyxy[0]
                        x1, y1, x2, y2 = int(x1), int(y1), int(x2), int(y2)
                        
                        best_detection = {
                            'class': class_name,
                            'confidence': conf,
                            'bbox': (x1, y1, x2, y2),
                            'is_real': class_name == 'real'
                        }
            
            # No detection found
            if best_detection is None:
                logger.debug("No spoof detection found, assuming real")
                result = (True, 1.0, 'real')
                details = {'detected': False, 'reason': 'no_detection'}
            else:
                is_real = best_detection['is_real']
                confidence = best_detection['confidence']
                class_name = best_detection['class']
                
                result = (is_real, confidence, class_name)
                details = {
                    'detected': True,
                    'class': class_name,
                    'confidence': confidence,
                    'confidence_percent': round(confidence * 100, 2),
                    'bbox': best_detection['bbox'],
                    'threshold': self.confidence_threshold
                }
                
                logger.debug(f"YOLO Detection: {class_name} ({confidence:.2f})")
            
            if return_details:
                return result + (details,)
            return result
            
        except Exception as e:
            logger.error(f"YOLO detection error: {e}")
            # On error, default to real (fail-open for better UX)
            result = (True, 0.0, 'error')
            details = {'detected': False, 'reason': 'error', 'error': str(e)}
            
            if return_details:
                return result + (details,)
            return result
    
    def process_image_file(self, image_path):
        """
        Process an image file directly (for testing)
        
        Args:
            image_path: Path to image file
            
        Returns:
            (is_real, confidence, class_name, details)
        """
        try:
            img = cv2.imread(image_path)
            if img is None:
                raise ValueError(f"Could not read image: {image_path}")
            
            # Convert BGR to RGB
            img_rgb = cv2.cvtColor(img, cv2.COLOR_BGR2RGB)
            
            return self.check_liveness(img_rgb, return_details=True)
            
        except Exception as e:
            logger.error(f"Error processing image file: {e}")
            return False, 0.0, 'error', {'error': str(e)}
    
    def get_status(self):
        """Get detector status"""
        return {
            'enabled': self.enabled,
            'model_path': self.model_path,
            'confidence_threshold': self.confidence_threshold,
            'class_names': self.class_names,
            'model_type': 'YOLO'
        }


# Example usage for testing
if __name__ == '__main__':
    logging.basicConfig(level=logging.INFO)
    
    # Initialize detector
    detector = YOLOSpoofDetector(
        model_path='models/best5000Train.pt',
        confidence_threshold=0.8
    )
    
    # Test with an image
    test_image = "7.jpg"
    is_real, confidence, class_name, details = detector.process_image_file(test_image)
    
    print(f"\nResult: {class_name.upper()}")
    print(f"Confidence: {confidence:.2%}")
    print(f"Is Real: {is_real}")
    print(f"Details: {details}")