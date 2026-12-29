# Import worker (dev and prod): reads ETS books with an AI model (OpenAI), audio marks with whisper. Build from the repo root:
#   docker build -f infra/docker/ocr-worker.Dockerfile -t msnhung-ocr-worker .
FROM python:3.12-slim
LABEL app=msnhung

# whisper model for audio marks, fetched at build time (own layer: source edits don't re-download it)
RUN pip install --no-cache-dir "faster-whisper>=1.1" "av>=11,<19" \
 && python -c "from faster_whisper import WhisperModel; WhisperModel('base.en', device='cpu', compute_type='int8')"
# the model is in the image: never ask the Hugging Face hub at runtime
ENV HF_HUB_OFFLINE=1

WORKDIR /app
COPY apps/ocr-worker/ ./
RUN pip install --no-cache-dir ".[test]"

CMD ["python", "-m", "worker.main"]
