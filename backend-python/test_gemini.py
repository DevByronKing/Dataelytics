"""Teste rápido de conectividade com a API REST do Google Gemini (sem SDK legado depreciado)."""
import os
import httpx
from dotenv import load_dotenv

load_dotenv()
api_key = os.getenv("GEMINI_API_KEY", "").strip()
model = os.getenv("GEMINI_MODEL", "gemini-3.8-flash")

print(f"Testando modelo '{model}' com chave: {api_key[:8]}..." if api_key else "GEMINI_API_KEY não encontrada no .env")

if api_key:
    url = f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent?key={api_key}"
    resp = httpx.post(
        url,
        json={"contents": [{"parts": [{"text": "Responda apenas 'OK' se estiver operacional."}]}]},
        timeout=10.0,
    )
    if resp.status_code == 200:
        text = resp.json()["candidates"][0]["content"]["parts"][0]["text"].strip()
        print(f"\n✅ SUCESSO! Gemini ({model}) respondeu: {text}")
    else:
        print(f"\n❌ ERRO HTTP {resp.status_code}: {resp.text[:300]}")
