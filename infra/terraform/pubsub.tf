# Streaming P&L + risk alert distribution.
resource "google_pubsub_topic" "risk_alerts"  { name = "risk-alerts-${var.env}" }
resource "google_pubsub_topic" "pnl_stream"   { name = "pnl-stream-${var.env}" }

resource "google_pubsub_subscription" "limits" {
  name  = "limits-control-sub"
  topic = google_pubsub_topic.risk_alerts.name
  ack_deadline_seconds = 20
  retry_policy { minimum_backoff = "1s", maximum_backoff = "60s" }
}
