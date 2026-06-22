# ---- Stage 1: build the React SPA -----------------------------------------
FROM node:20-slim AS frontend
WORKDIR /app/frontend
COPY frontend/package*.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build            # emits /app/frontend/dist

# ---- Stage 2: python runtime ----------------------------------------------
FROM python:3.12-slim
WORKDIR /app/backend         # <-- frontend then serves at "/"
COPY backend/requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt
COPY backend/ ./
# place the built SPA where main.py serves it from
COPY --from=frontend /app/frontend/dist ./static
EXPOSE 8080
CMD ["sh", "-c", "uvicorn main:app --host 0.0.0.0 --port ${PORT:-8080}"]
