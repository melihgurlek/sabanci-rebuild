import os
import io
import uuid
import base64
import json
from typing import Optional, List, Dict, Any
from contextlib import asynccontextmanager

import numpy as np
import torch
import torch.nn as nn
import torch.nn.functional as F

# Disable cuDNN to avoid "Invalid handle. Cannot load symbol cudnnGetVersion"
torch.backends.cudnn.enabled = False

from PIL import Image
from torchvision import transforms

import timm
from pytorch_grad_cam import GradCAM
from pytorch_grad_cam.utils.model_targets import ClassifierOutputTarget
from pytorch_grad_cam.utils.image import show_cam_on_image

from fastapi import FastAPI, File, UploadFile, Form, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse
from pydantic import BaseModel
from openai import OpenAI

from dotenv import load_dotenv

load_dotenv()

# ---------------------------------------------------------------------------
# Config
# ---------------------------------------------------------------------------

DEVICE = torch.device("cuda" if torch.cuda.is_available() else "cpu")

ALZ_LABELS = ["Mild Demented", "Moderate Demented", "Non Demented", "Very Mild Demented"]
TUMOR_LABELS = ["Glioma", "Meningioma", "No Tumor", "Pituitary"]

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
ALZ_CHECKPOINT = os.environ.get("ALZ_CHECKPOINT", os.path.join(BASE_DIR, "..", "alz_best.pt"))
TUMOR_CHECKPOINT = os.environ.get("TUMOR_CHECKPOINT", os.path.join(BASE_DIR, "..", "tumor_best.pt"))
DEEPSEEK_API_KEY = os.environ.get("DEEPSEEK_API_KEY", "")

# ---------------------------------------------------------------------------
# Model
# ---------------------------------------------------------------------------

def build_model(num_classes: int, dropout: float = 0.3) -> nn.Module:
    model = timm.create_model("efficientnet_b3", pretrained=False)
    in_features = model.classifier.in_features
    model.classifier = nn.Sequential(
        nn.Dropout(dropout),
        nn.Linear(in_features, num_classes),
    )
    return model


def load_checkpoint(model: nn.Module, path: str) -> nn.Module:
    state = torch.load(path, map_location=DEVICE, weights_only=True)
    model.load_state_dict(state)
    model.to(DEVICE)
    model.eval()
    return model


# ---------------------------------------------------------------------------
# Inference helpers
# ---------------------------------------------------------------------------

val_tf = transforms.Compose([
    transforms.Resize((224, 224)),
    transforms.ToTensor(),
    transforms.Normalize([0.485, 0.456, 0.406], [0.229, 0.224, 0.225]),
])

tta_transforms = [
    transforms.Compose([
        transforms.Resize((224, 224)),
        transforms.ToTensor(),
        transforms.Normalize([0.485, 0.456, 0.406], [0.229, 0.224, 0.225]),
    ]),
    transforms.Compose([
        transforms.Resize((224, 224)),
        transforms.RandomHorizontalFlip(p=1.0),
        transforms.ToTensor(),
        transforms.Normalize([0.485, 0.456, 0.406], [0.229, 0.224, 0.225]),
    ]),
    transforms.Compose([
        transforms.Resize((240, 240)),
        transforms.CenterCrop(224),
        transforms.ToTensor(),
        transforms.Normalize([0.485, 0.456, 0.406], [0.229, 0.224, 0.225]),
    ]),
    transforms.Compose([
        transforms.Resize((224, 224)),
        transforms.RandomRotation(degrees=(10, 10)),
        transforms.ToTensor(),
        transforms.Normalize([0.485, 0.456, 0.406], [0.229, 0.224, 0.225]),
    ]),
    transforms.Compose([
        transforms.Resize((224, 224)),
        transforms.RandomRotation(degrees=(-10, -10)),
        transforms.ToTensor(),
        transforms.Normalize([0.485, 0.456, 0.406], [0.229, 0.224, 0.225]),
    ]),
]


def predict_with_uncertainty(
    model: nn.Module,
    orig_pil: Image.Image,
    n_mc: int = 20,
    use_tta: bool = True,
) -> Dict[str, Any]:
    image_tensor = val_tf(orig_pil)
    all_probs = []

    # MC Dropout passes (train mode keeps dropout active)
    model.train()
    with torch.no_grad():
        inp = image_tensor.unsqueeze(0).to(DEVICE)
        for _ in range(n_mc):
            p = F.softmax(model(inp), dim=1).cpu().numpy()[0]
            all_probs.append(p)

    # TTA passes (deterministic)
    if use_tta:
        model.eval()
        with torch.no_grad():
            for tf in tta_transforms:
                t = tf(orig_pil).unsqueeze(0).to(DEVICE)
                p = F.softmax(model(t), dim=1).cpu().numpy()[0]
                all_probs.append(p)

    model.eval()
    all_probs_arr = np.array(all_probs)
    mean_probs = all_probs_arr.mean(axis=0)
    std_probs = all_probs_arr.std(axis=0)
    pred_class = int(mean_probs.argmax())

    return {
        "class_idx": pred_class,
        "confidence": float(mean_probs[pred_class]),
        "uncertainty": float(std_probs[pred_class]),
        "all_probs": mean_probs.tolist(),
    }


def get_gradcam_base64(
    model: nn.Module,
    orig_pil: Image.Image,
    predicted_class: int,
) -> str:
    model.eval()
    image_tensor = val_tf(orig_pil)
    target_layers = [model.blocks[-1]]
    cam = GradCAM(model=model, target_layers=target_layers)
    targets = [ClassifierOutputTarget(predicted_class)]
    input_t = image_tensor.unsqueeze(0).to(DEVICE)
    grayscale_cam = cam(input_tensor=input_t, targets=targets)
    heatmap = grayscale_cam[0]

    rgb = np.array(orig_pil.resize((224, 224))) / 255.0
    overlay = show_cam_on_image(rgb.astype(np.float32), heatmap, use_rgb=True)
    overlay_img = Image.fromarray(overlay)

    buf = io.BytesIO()
    overlay_img.save(buf, format="PNG")
    return base64.b64encode(buf.getvalue()).decode()


def uncertainty_level(u: float) -> str:
    if u < 0.05:
        return "high"
    if u < 0.15:
        return "moderate"
    return "low"


# ---------------------------------------------------------------------------
# Global state
# ---------------------------------------------------------------------------

models: Dict[str, nn.Module] = {}
patients_db: Dict[str, Dict] = {}
chat_sessions: Dict[str, List[Dict]] = {}
settings: Dict[str, str] = {"deepseek_api_key": DEEPSEEK_API_KEY}


@asynccontextmanager
async def lifespan(app: FastAPI):
    print(f"Loading models on device: {DEVICE}")
    try:
        alz = build_model(num_classes=4, dropout=0.3)
        alz = load_checkpoint(alz, ALZ_CHECKPOINT)
        models["alzheimer"] = alz
        print("Alzheimer model loaded.")
    except Exception as e:
        print(f"WARNING: Could not load Alzheimer model: {e}")

    try:
        tumor = build_model(num_classes=4, dropout=0.5)
        tumor = load_checkpoint(tumor, TUMOR_CHECKPOINT)
        models["tumor"] = tumor
        print("Tumor model loaded.")
    except Exception as e:
        print(f"WARNING: Could not load Tumor model: {e}")

    yield
    print("Shutting down.")


# ---------------------------------------------------------------------------
# App
# ---------------------------------------------------------------------------

app = FastAPI(title="NeuroBridge API", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


# ---------------------------------------------------------------------------
# Settings endpoints
# ---------------------------------------------------------------------------

class SettingsUpdate(BaseModel):
    deepseek_api_key: Optional[str] = None
    backend_url: Optional[str] = None


@app.get("/api/settings")
def get_settings():
    key = settings.get("deepseek_api_key", "")
    masked = ("*" * (len(key) - 4) + key[-4:]) if len(key) > 4 else ("*" * len(key))
    return {"deepseek_api_key_set": bool(key), "deepseek_api_key_masked": masked}


@app.put("/api/settings")
def update_settings(body: SettingsUpdate):
    if body.deepseek_api_key is not None:
        settings["deepseek_api_key"] = body.deepseek_api_key
    return {"status": "ok"}


# ---------------------------------------------------------------------------
# Patient CRUD
# ---------------------------------------------------------------------------

class PatientCreate(BaseModel):
    name: str = ""
    dob: str = ""
    sex: str = ""
    biomarkers: List[str] = []
    previous_cancers: List[str] = []
    status: str = "Living"


class PatientUpdate(BaseModel):
    name: Optional[str] = None
    dob: Optional[str] = None
    sex: Optional[str] = None
    biomarkers: Optional[List[str]] = None
    previous_cancers: Optional[List[str]] = None
    status: Optional[str] = None


@app.get("/api/patients")
def list_patients():
    return list(patients_db.values())


@app.post("/api/patients")
def create_patient(body: PatientCreate):
    pid = str(uuid.uuid4())[:8].upper()
    patient = {
        "id": pid,
        "name": body.name,
        "dob": body.dob,
        "sex": body.sex,
        "biomarkers": body.biomarkers,
        "previous_cancers": body.previous_cancers,
        "status": body.status,
        "analyses": {},
    }
    patients_db[pid] = patient
    return patient


@app.get("/api/patients/{patient_id}")
def get_patient(patient_id: str):
    if patient_id not in patients_db:
        raise HTTPException(status_code=404, detail="Patient not found")
    return patients_db[patient_id]


@app.put("/api/patients/{patient_id}")
def update_patient(patient_id: str, body: PatientUpdate):
    if patient_id not in patients_db:
        raise HTTPException(status_code=404, detail="Patient not found")
    p = patients_db[patient_id]
    if body.name is not None:
        p["name"] = body.name
    if body.dob is not None:
        p["dob"] = body.dob
    if body.sex is not None:
        p["sex"] = body.sex
    if body.biomarkers is not None:
        p["biomarkers"] = body.biomarkers
    if body.previous_cancers is not None:
        p["previous_cancers"] = body.previous_cancers
    if body.status is not None:
        p["status"] = body.status
    return p


@app.delete("/api/patients/{patient_id}")
def delete_patient(patient_id: str):
    if patient_id not in patients_db:
        raise HTTPException(status_code=404, detail="Patient not found")
    del patients_db[patient_id]
    chat_sessions.pop(patient_id, None)
    return {"status": "deleted"}


# ---------------------------------------------------------------------------
# Analysis endpoint
# ---------------------------------------------------------------------------

@app.post("/api/analyze")
async def analyze(
    file: UploadFile = File(...),
    analysis_type: str = Form(...),  # "tumor" or "alzheimer"
    patient_id: Optional[str] = Form(None),
    include_gradcam: str = Form("false"),
):
    if analysis_type not in models:
        raise HTTPException(
            status_code=400,
            detail=f"Model '{analysis_type}' not loaded. Check checkpoint paths.",
        )

    contents = await file.read()
    try:
        orig_pil = Image.open(io.BytesIO(contents)).convert("RGB")
    except Exception:
        raise HTTPException(status_code=400, detail="Invalid image file.")

    model = models[analysis_type]
    labels = ALZ_LABELS if analysis_type == "alzheimer" else TUMOR_LABELS

    result = predict_with_uncertainty(model, orig_pil)
    
    heatmap_b64 = None
    if include_gradcam.lower() == "true":
        heatmap_b64 = get_gradcam_base64(model, orig_pil, result["class_idx"])

    analysis = {
        "analysis_type": analysis_type,
        "prediction": labels[result["class_idx"]],
        "class_idx": result["class_idx"],
        "confidence": result["confidence"],
        "uncertainty": result["uncertainty"],
        "uncertainty_level": uncertainty_level(result["uncertainty"]),
        "all_probs": {labels[i]: result["all_probs"][i] for i in range(len(labels))},
        "gradcam_b64": heatmap_b64,
        "labels": labels,
    }

    if patient_id and patient_id in patients_db:
        patients_db[patient_id]["analyses"][analysis_type] = analysis

    return analysis


# ---------------------------------------------------------------------------
# DeepSeek report generation
# ---------------------------------------------------------------------------

class ReportRequest(BaseModel):
    patient_id: Optional[str] = None
    patient_name: Optional[str] = None
    patient_dob: Optional[str] = None
    patient_sex: Optional[str] = None
    previous_cancers: Optional[List[str]] = []
    analysis_type: str
    prediction: str
    confidence: float
    uncertainty: float
    uncertainty_level: str
    all_probs: Dict[str, float]


def get_deepseek_client() -> OpenAI:
    key = settings.get("deepseek_api_key", "")
    if not key:
        raise HTTPException(status_code=400, detail="DeepSeek API key not configured. Go to Settings to add it.")
    return OpenAI(api_key=key, base_url="https://api.deepseek.com")


def build_report_prompt(req: ReportRequest) -> str:
    name = req.patient_name or "Unknown"
    dob = req.patient_dob or "Unknown"
    sex = req.patient_sex or "Unknown"
    cancers = ", ".join(req.previous_cancers) if req.previous_cancers else "None"
    probs_str = "\n".join(
        f"  - {cls}: {prob:.1%}" for cls, prob in req.all_probs.items()
    )
    confidence_label = uncertainty_level(req.uncertainty)
    analysis_label = "Dementia & Alzheimer's Staging" if req.analysis_type == "alzheimer" else "Brain Tumor Classification"

    return f"""You are an expert neuroradiology AI assistant generating a brief clinical report based on MRI analysis results. Be concise, professional, and use clinical language. Do NOT make final clinical decisions—frame findings as AI-assisted observations requiring physician review.

Patient Information:
- Name: {name}
- Date of Birth: {dob}
- Sex: {sex}
- Previous Cancers: {cancers}

Analysis Type: {analysis_label}
Primary Finding: {req.prediction}
Model Confidence: {req.confidence:.1%}
Model Uncertainty: {req.uncertainty:.4f} ({confidence_label} confidence)

Class Probability Distribution:
{probs_str}

Please write a structured clinical report with these sections:
1. **Summary**: One sentence summary of the primary AI finding.
2. **Findings**: Describe what the MRI analysis suggests, including the probability distribution across classes.
3. **Confidence Assessment**: Comment on the model's confidence and uncertainty level.
4. **Clinical Correlation**: Note what clinical follow-up or correlation is recommended.
5. **Disclaimer**: Brief statement that this is AI-assisted analysis for research purposes only.

Keep the report under 300 words."""


@app.post("/api/report")
def generate_report(req: ReportRequest):
    client = get_deepseek_client()
    prompt = build_report_prompt(req)

    try:
        response = client.chat.completions.create(
            model="deepseek-chat",
            messages=[{"role": "user", "content": prompt}],
            temperature=0.3,
            max_tokens=600,
        )
        report_text = response.choices[0].message.content

        if req.patient_id and req.patient_id in patients_db:
            patients_db[req.patient_id][f"report_{req.analysis_type}"] = report_text

        return {"report": report_text}
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"DeepSeek API error: {str(e)}")


# ---------------------------------------------------------------------------
# Streaming chat endpoint
# ---------------------------------------------------------------------------

class ChatMessage(BaseModel):
    role: str
    content: str


class ChatRequest(BaseModel):
    patient_id: Optional[str] = None
    message: str
    patient_context: Optional[Dict[str, Any]] = None
    analysis_context: Optional[Dict[str, Any]] = None


def build_system_prompt(
    patient_context: Optional[Dict],
    analysis_context: Optional[Dict],
) -> str:
    base = """You are NeuroBridge AI Assistant, an expert medical AI specializing in neuroimaging analysis. You help clinicians understand MRI analysis results for brain tumors and Alzheimer's disease staging. Always be:
- Professional and clinically precise
- Clear that you are an AI assistant for research purposes only
- Helpful in explaining technical concepts in accessible language
- Appropriately cautious about definitive clinical conclusions

"""
    if patient_context:
        name = patient_context.get("name", "Unknown")
        dob = patient_context.get("dob", "Unknown")
        sex = patient_context.get("sex", "Unknown")
        cancers = ", ".join(patient_context.get("previous_cancers", [])) or "None"
        base += f"Current Patient: {name} | DOB: {dob} | Sex: {sex} | Previous Cancers: {cancers}\n\n"

    if analysis_context:
        analysis_type = analysis_context.get("analysis_type", "")
        pred = analysis_context.get("prediction", "")
        conf = analysis_context.get("confidence", 0)
        unc = analysis_context.get("uncertainty", 0)
        unc_level = analysis_context.get("uncertainty_level", "")
        all_probs = analysis_context.get("all_probs", {})
        probs_str = ", ".join(f"{k}: {v:.1%}" for k, v in all_probs.items())
        base += f"Latest Analysis ({analysis_type}): Prediction={pred}, Confidence={conf:.1%}, Uncertainty={unc:.4f} ({unc_level} confidence)\nClass probabilities: {probs_str}\n\n"

    return base.strip()


@app.post("/api/chat/stream")
async def chat_stream(req: ChatRequest):
    client = get_deepseek_client()
    session_key = req.patient_id or "anonymous"

    if session_key not in chat_sessions:
        chat_sessions[session_key] = []

    system_prompt = build_system_prompt(req.patient_context, req.analysis_context)
    chat_sessions[session_key].append({"role": "user", "content": req.message})

    # Keep last 20 messages to stay within context limits
    history = chat_sessions[session_key][-20:]

    messages = [{"role": "system", "content": system_prompt}] + history

    async def generate():
        try:
            stream = client.chat.completions.create(
                model="deepseek-chat",
                messages=messages,
                temperature=0.5,
                max_tokens=800,
                stream=True,
            )
            full_response = ""
            for chunk in stream:
                delta = chunk.choices[0].delta.content or ""
                full_response += delta
                yield f"data: {json.dumps({'content': delta})}\n\n"

            chat_sessions[session_key].append(
                {"role": "assistant", "content": full_response}
            )
            yield f"data: {json.dumps({'done': True})}\n\n"
        except Exception as e:
            yield f"data: {json.dumps({'error': str(e)})}\n\n"

    return StreamingResponse(
        generate(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )


@app.delete("/api/chat/{patient_id}")
def clear_chat(patient_id: str):
    chat_sessions.pop(patient_id, None)
    return {"status": "cleared"}


# ---------------------------------------------------------------------------
# Health check
# ---------------------------------------------------------------------------

@app.get("/api/health")
def health():
    return {
        "status": "ok",
        "device": str(DEVICE),
        "models_loaded": list(models.keys()),
        "deepseek_configured": bool(settings.get("deepseek_api_key")),
    }
