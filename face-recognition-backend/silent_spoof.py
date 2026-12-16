import os
import sys
import threading
import cv2
import numpy as np
import torch
import torch.nn.functional as F

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
REPO_DIR = os.path.join(BASE_DIR, "Silent-Face-Anti-Spoofing")
sys.path.insert(0, REPO_DIR)

from src.anti_spoof_predict import AntiSpoofPredict
from src.generate_patches import CropImage
from src.utility import parse_model_name
from src.data_io import transform as trans


def to_4_by_3(img_bgr, out_w=640, out_h=480):
    """Center-crop to 4:3 (the ratio the models were trained on), then resize.
    Crops instead of stretching, so the face is not distorted."""
    h, w = img_bgr.shape[:2]
    target = 4 / 3
    if w / h > target:                      # too wide -> trim sides
        new_w = int(h * target)
        x0 = (w - new_w) // 2
        img_bgr = img_bgr[:, x0:x0 + new_w]
    elif w / h < target:                    # too tall -> trim top/bottom
        new_h = int(w / target)
        y0 = (h - new_h) // 2
        img_bgr = img_bgr[y0:y0 + new_h, :]
    return cv2.resize(img_bgr, (out_w, out_h))


class SilentSpoofDetector:
    def __init__(self, model_dir=None, threshold=0.80, device_id=0):

        self.threshold = threshold
        self.model_dir = model_dir or os.path.join(
            REPO_DIR, "resources", "anti_spoof_models")
        self.lock = threading.Lock()   # the OpenCV face detector is not thread-safe

        # The repo loads its face detector via relative paths, so switch folders
        # only while it initializes.
        old_cwd = os.getcwd()
        os.chdir(REPO_DIR)
        try:
            self.predictor = AntiSpoofPredict(device_id)
        finally:
            os.chdir(old_cwd)

        self.cropper = CropImage()
        self.models = []
        for name in os.listdir(self.model_dir):
            if not name.endswith(".pth"):
                continue
            self.predictor._load_model(os.path.join(self.model_dir, name))
            self.predictor.model.eval()
            self.models.append((name, self.predictor.model))
        print(f"Silent-Face loaded {len(self.models)} models")
        self.model_path = self.model_dir
        self.model_name = "MiniFASNet"

    def detect(self, image_rgb):
        """image_rgb: numpy array in RGB (as face_recognition uses).
        Returns {'is_real': bool, 'real_score': float, 'label': 'real'|'fake'}"""
        img = cv2.cvtColor(image_rgb, cv2.COLOR_RGB2BGR)   # this model expects BGR
        img = to_4_by_3(img)

        with self.lock:
            bbox = self.predictor.get_bbox(img)
            pred = np.zeros((1, 3))
            for name, model in self.models:
                h_in, w_in, _, scale = parse_model_name(name)
                patch = self.cropper.crop(
                    org_img=img, bbox=bbox, scale=scale,
                    out_w=w_in, out_h=h_in, crop=scale is not None)
                x = trans.Compose([trans.ToTensor()])(patch).unsqueeze(0)
                x = x.to(self.predictor.device)
                with torch.no_grad():
                    pred += F.softmax(model(x), dim=1).cpu().numpy()

        real_score = float(pred[0][1] / len(self.models))   # class 1 = real
        is_real = real_score > self.threshold
        return {"is_real": is_real,
                "real_score": round(real_score, 4),
                "label": "real" if is_real else "fake"}
    
        # ---- same interface as the old YOLOSpoofDetector ----
    @property
    def confidence_threshold(self):
        return self.threshold

    @property
    def enabled(self):
        return len(self.models) > 0

    def check_liveness(self, image_rgb):
        """Returns (is_real, confidence, class_name), same as the YOLO version."""
        try:
            r = self.detect(image_rgb)
        except Exception as e:
            print(f"Silent-Face error: {e}")
            return False, 0.0, "error"
        # confidence of the predicted class (real score if real, else fake score)
        conf = r["real_score"] if r["is_real"] else round(1 - r["real_score"], 4)
        return r["is_real"], conf, r["label"]

    def get_status(self):
        return {
            "enabled": self.enabled,
            "model": self.model_name,
            "models_loaded": len(self.models),
            "threshold": self.threshold,
        }