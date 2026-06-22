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
