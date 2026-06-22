"""
iac.py — the actual Infrastructure-as-Code and contracts for P&L Explain.

This is the single source of truth for the in-app "Infrastructure as Code"
viewer AND the on-disk infra/ pack a Google Cloud architect can review. The
artifacts are deliberately real and provisionable — not slideware.
"""

IAC: dict[str, dict] = {
    "main.tf": {"lang": "hcl", "group": "Terraform", "content": '''
terraform {
  required_version = ">= 1.6"
  required_providers {
    google = { source = "hashicorp/google", version = "~> 5.0" }
  }
}

provider "google" {
  project = var.project_id
  region  = var.region
}

variable "project_id" { type = string }
variable "region"     { type = string, default = "europe-west2" }   # London
variable "env"        { type = string, default = "prod" }
'''},

    "cloudrun.tf": {"lang": "hcl", "group": "Terraform", "content": '''
# P&L Explain API + SPA, served from one container (frontend at "/").
resource "google_cloud_run_v2_service" "pnl_explain" {
  name     = "pnl-explain-${var.env}"
  location = var.region
  ingress  = "INGRESS_TRAFFIC_INTERNAL_LOAD_BALANCER"   # behind BeyondCorp

  template {
    service_account = google_service_account.pnl.email
    scaling { min_instance_count = 1, max_instance_count = 20 }
    containers {
      image = "${var.region}-docker.pkg.dev/${var.project_id}/risk/pnl-explain:latest"
      resources { limits = { cpu = "2", memory = "1Gi" } }
      env {
        name = "GEMINI_API_KEY"
        value_source { secret_key_ref { secret = "gemini-key", version = "latest" } }
      }
    }
  }
}

resource "google_service_account" "pnl" {
  account_id   = "pnl-explain-${var.env}"
  display_name = "P&L Explain runtime"
}
'''},

    "bigquery.tf": {"lang": "hcl", "group": "Terraform", "content": '''
resource "google_bigquery_dataset" "risk" {
  dataset_id  = "risk"
  location    = "EU"
  description = "P&L ledger, sensitivities and explained runs"
  default_table_expiration_ms = null   # retained for audit
}

resource "google_bigquery_table" "pnl_ledger" {
  dataset_id          = google_bigquery_dataset.risk.dataset_id
  table_id            = "pnl_ledger"
  schema              = file("${path.module}/../schemas/pnl_ledger.json")
  time_partitioning { type = "DAY", field = "business_date" }
  clustering          = ["desk_id", "bucket"]
}

resource "google_bigquery_table" "explained_runs" {
  dataset_id = google_bigquery_dataset.risk.dataset_id
  table_id   = "explained_runs"
  schema     = file("${path.module}/../schemas/explained_runs.json")
  time_partitioning { type = "DAY", field = "business_date" }
}
'''},

    "alloydb.tf": {"lang": "hcl", "group": "Terraform", "content": '''
# AlloyDB with pgvector for operational metadata + semantic LLM cache.
resource "google_alloydb_cluster" "risk" {
  cluster_id = "risk-${var.env}"
  location   = var.region
}

resource "google_alloydb_instance" "primary" {
  cluster       = google_alloydb_cluster.risk.name
  instance_id   = "primary"
  instance_type = "PRIMARY"
  machine_config { cpu_count = 4 }
  database_flags = { "alloydb.enable_pgvector" = "on" }
}
'''},

    "pubsub.tf": {"lang": "hcl", "group": "Terraform", "content": '''
# Streaming P&L + risk alert distribution.
resource "google_pubsub_topic" "risk_alerts"  { name = "risk-alerts-${var.env}" }
resource "google_pubsub_topic" "pnl_stream"   { name = "pnl-stream-${var.env}" }

resource "google_pubsub_subscription" "limits" {
  name  = "limits-control-sub"
  topic = google_pubsub_topic.risk_alerts.name
  ack_deadline_seconds = 20
  retry_policy { minimum_backoff = "1s", maximum_backoff = "60s" }
}
'''},

    "vertex.tf": {"lang": "hcl", "group": "Terraform", "content": '''
# Vertex AI: Gemini for narration + Vector Search for macro RAG.
resource "google_vertex_ai_index" "macro_rag" {
  display_name = "macro-context-rag"
  region       = var.region
  metadata {
    config {
      dimensions                  = 768
      approximate_neighbors_count = 50
      distance_measure_type       = "DOT_PRODUCT_DISTANCE"
      algorithm_config { tree_ah_config { leaf_node_embedding_count = 1000 } }
    }
  }
}

resource "google_vertex_ai_index_endpoint" "macro" {
  display_name = "macro-context-endpoint"
  region       = var.region
}
# Gemini is consumed via the Vertex AI API (generateContent); no resource needed.
'''},

    "registry.tf": {"lang": "hcl", "group": "Terraform", "content": '''
# Container image registry for the Cloud Run service.
resource "google_artifact_registry_repository" "risk" {
  location      = var.region
  repository_id = "risk"
  format        = "DOCKER"
  description   = "P&L Explain container images"
}

# Gemini API key held in Secret Manager, mounted into Cloud Run.
resource "google_secret_manager_secret" "gemini" {
  secret_id = "gemini-key"
  replication { auto {} }
}

resource "google_secret_manager_secret_iam_member" "pnl_access" {
  secret_id = google_secret_manager_secret.gemini.id
  role      = "roles/secretmanager.secretAccessor"
  member    = "serviceAccount:${google_service_account.pnl.email}"
}
'''},

    "pnl_ledger.json": {"lang": "json", "group": "BigQuery schema", "content": '''[
  {"name": "business_date", "type": "DATE",    "mode": "REQUIRED"},
  {"name": "desk_id",       "type": "STRING",  "mode": "REQUIRED"},
  {"name": "book",          "type": "STRING",  "mode": "NULLABLE"},
  {"name": "instrument",    "type": "STRING",  "mode": "NULLABLE"},
  {"name": "bucket",        "type": "STRING",  "mode": "REQUIRED"},
  {"name": "pnl_usd_m",     "type": "NUMERIC", "mode": "REQUIRED"},
  {"name": "var_used_m",    "type": "NUMERIC", "mode": "NULLABLE"},
  {"name": "source_feed",   "type": "STRING",  "mode": "NULLABLE"},
  {"name": "as_of",         "type": "TIMESTAMP","mode": "REQUIRED"}
]'''},

    "alloydb_pgvector.sql": {"lang": "sql", "group": "AlloyDB schema", "content": '''
CREATE EXTENSION IF NOT EXISTS vector;

-- Semantic cache: avoid re-calling Gemini for equivalent questions.
CREATE TABLE llm_cache (
  id            BIGSERIAL PRIMARY KEY,
  business_date DATE        NOT NULL,
  scope         TEXT        NOT NULL,
  question      TEXT        NOT NULL,
  embedding     VECTOR(768) NOT NULL,
  narrative     TEXT        NOT NULL,
  grounded      BOOLEAN     NOT NULL,
  created_at    TIMESTAMPTZ DEFAULT now()
);
CREATE INDEX ON llm_cache USING ivfflat (embedding vector_cosine_ops) WITH (lists = 100);

-- Operational metadata for the validation gate.
CREATE TABLE validation_log (
  run_id        TEXT        NOT NULL,
  figures_seen  INT         NOT NULL,
  figures_ok    INT         NOT NULL,
  rejected      INT         NOT NULL,
  ts            TIMESTAMPTZ DEFAULT now()
);
'''},

    "risk.alert.v1.json": {"lang": "json", "group": "Message contract", "content": '''{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "title": "risk.alert.v1",
  "type": "object",
  "required": ["event", "severity", "business_date"],
  "properties": {
    "event":        {"enum": ["VAR_BREACH", "STRESS_BREACH", "DATA_ANOMALY"]},
    "severity":     {"enum": ["info", "medium", "high"]},
    "desk":         {"type": "string"},
    "business_date":{"type": "string", "format": "date"},
    "utilisation_pct": {"type": "number"},
    "var_used_m":   {"type": "number"}
  }
}'''},

    "utilisation.v2.json": {"lang": "json", "group": "Message contract", "content": '''{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "title": "utilisation.v2",
  "type": "object",
  "required": ["desk", "utilisation_pct", "stressed"],
  "properties": {
    "desk":            {"type": "string"},
    "utilisation_pct": {"type": "number"},
    "stressed":        {"type": "boolean"},
    "breach":          {"type": "boolean"},
    "limit_m":         {"type": "number"}
  }
}'''},
}


def iac_files() -> list[dict]:
    return [{"name": k, "lang": v["lang"], "group": v["group"],
             "content": v["content"].strip("\n")} for k, v in IAC.items()]
