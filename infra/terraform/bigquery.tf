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
