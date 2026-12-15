# OCR worker (dev and prod): Python + Tesseract. Build from the repo root:
#   docker build -f infra/docker/ocr-worker.Dockerfile -t msnhung-ocr-worker .
FROM python:3.12-slim

RUN apt-get update \
 && apt-get install -y --no-install-recommends tesseract-ocr tesseract-ocr-kor \
 && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY apps/ocr-worker/ ./
RUN pip install --no-cache-dir ".[test]"

CMD ["python", "-m", "worker.main"]
