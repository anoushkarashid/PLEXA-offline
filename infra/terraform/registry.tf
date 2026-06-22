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
