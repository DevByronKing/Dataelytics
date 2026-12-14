"""Lista modelos Gemini ativos na conta via REST API v1beta (httpx)."""
import os
import httpx
from dotenv import load_dotenv

load_dotenv()
api_key = os.getenv("GEMINI_API_KEY", "").strip()

if not api_key:
    print("GEMINI_API_KEY não configurada no .env")
else:
    resp = httpx.get(
        f"https://generativelanguage.googleapis.com/v1beta/models?key={api_key}",
        timeout=10.0,
    )
    if resp.status_code == 200:
        print("Modelos disponíveis com suporte a generateContent:")
        for m in resp.json().get("models", []):
            if "generateContent" in m.get("supportedGenerationMethods", []):
                print(" -", m.get("name"))
    else:
        print(f"Erro HTTP {resp.status_code}: {resp.text[:300]}")
