import os
import cv2
import numpy as np
import torch
import torch.nn.functional as F

from src.anti_spoof_predict import AntiSpoofPredict
from src.generate_patches import CropImage
from src.utility import parse_model_name
from src.data_io import transform as trans

MODEL_DIR = "./resources/anti_spoof_models"
DEVICE_ID = 0          # uses GPU if available, else CPU
THRESHOLD = 0.80       # real-confidence needed to call it "Real"


class FastPredict(AntiSpoofPredict):
    """Same as the repo's class, but loads each model only once."""
    def __init__(self, device_id):
        super().__init__(device_id)
        self.cache = {}

    def predict(self, img, model_path):
        if model_path not in self.cache:
            self._load_model(model_path)
            self.model.eval()
            self.cache[model_path] = self.model
        model = self.cache[model_path]
        x = trans.Compose([trans.ToTensor()])(img).unsqueeze(0).to(self.device)
        with torch.no_grad():
            out = F.softmax(model.forward(x), dim=1).cpu().numpy()
        return out


detector = FastPredict(DEVICE_ID)
cropper = CropImage()
models = os.listdir(MODEL_DIR)

cap = cv2.VideoCapture(1, cv2.CAP_DSHOW)         # use (1, cv2.CAP_DSHOW) for your external cam
cap.set(3, 640)
cap.set(4, 480)

while True:
    ok, frame = cap.read()
    if not ok:
        break

    bbox = detector.get_bbox(frame)    # [x, y, w, h]
    pred = np.zeros((1, 3))
    for name in models:
        h_in, w_in, _, scale = parse_model_name(name)
        param = {"org_img": frame, "bbox": bbox, "scale": scale,
                 "out_w": w_in, "out_h": h_in, "crop": scale is not None}
        pred += detector.predict(cropper.crop(**param),
                                 os.path.join(MODEL_DIR, name))

    real_score = pred[0][1] / len(models)     # class 1 = real
    is_real = real_score > THRESHOLD
    color = (0, 255, 0) if is_real else (0, 0, 255)
    text = f"{'REAL' if is_real else 'FAKE'} {real_score:.2f}"

    x, y, w, h = bbox
    cv2.rectangle(frame, (x, y), (x + w, y + h), color, 2)
    cv2.putText(frame, text, (x, max(25, y - 10)),
                cv2.FONT_HERSHEY_SIMPLEX, 0.8, color, 2)

    cv2.imshow("Liveness", frame)
    if cv2.waitKey(1) & 0xFF == ord("q"):
        break

cap.release()
cv2.destroyAllWindows()