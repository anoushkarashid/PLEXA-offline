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
