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
