import type { WorkspaceDocument } from "../types";

const nowIso = new Date().toISOString();

export const SAMPLE_DOCUMENTS: WorkspaceDocument[] = [
  {
    id: "doc_modular_pavilion_brief",
    ownerId: "local",
    title: "Modular Sustainable Research Pavilion — Technical Specification",
    fileType: "pdf",
    folder: "Architecture & Engineering",
    wordCount: 412,
    pageCount: 2,
    tags: ["Architecture", "Sustainability", "Structural"],
    createdAt: nowIso,
    updatedAt: nowIso,
    originalContent: `<h1>Modular Sustainable Research Pavilion — Technical Specification</h1>
<p>This technical brief outlines the structural engineering, environmental envelope, and renewable utilities of the Modular Glass and Steel Research Pavilion (Scale 1:150). Designed for rapid deployment in academic campuses, the facility integrates passive solar control with closed-loop water management.</p>
<h2>1. Structural Frame and Facade</h2>
<p>The primary load-bearing frame utilizes prefabricated modular steel beams and precision-milled bolted joints, reducing on-site erection time by 42% compared to cast-in-place concrete. Along the west and south elevations, double-height insulated glazing units (IGUs) are paired with external anodized aluminum louvers to mitigate peak afternoon solar heat gain while preserving natural daylight autonomy.</p>
<figure><img src="/src/assets/images/eren_sample_architecture_1797409468509.jpg" alt="Isometric cross-section of modular research pavilion" /><figcaption>Figure 1.1 — Isometric cross-section showing steel framing, rooftop solar array, HVAC routing, and ground floor laboratory bays.</figcaption></figure>
<hr data-eren-page="true" />
<h2>2. Energy, HVAC, and Water Systems</h2>
<p>Roof-mounted photovoltaic arrays generate an estimated 68 MWh annually, offsetting laboratory base loads. Adjacent to the solar array, an extensive green roof system retains up to 65% of storm runoff and lowers rooftop ambient temperatures by 4.5°C during summer months.</p>
<h3>Water Harvesting and Laboratory Zoning</h3>
<p>Captured rainwater is routed into a dual-stage filtration and rainwater harvesting tank located on the east service apron, supplying non-potable greywater for HVAC cooling towers and landscape irrigation. The ground floor houses wet chemistry benches, fume hoods, and an accessible reception area, whereas the upper floor accommodates quiet acoustic research pods and collaborative computational workspaces.</p>
<p>Key conclusion: Combining standardized steel modules with integrated roof microgrids yields a net-zero-ready research facility with 30-year lifecycle cost savings of 28%.</p>`,
    content: `<h1>Modular Sustainable Research Pavilion — Technical Specification</h1>
<p>This technical brief outlines the structural engineering, environmental envelope, and renewable utilities of the Modular Glass and Steel Research Pavilion (Scale 1:150). Designed for rapid deployment in academic campuses, the facility integrates passive solar control with closed-loop water management.</p>
<h2>1. Structural Frame and Facade</h2>
<p>The primary load-bearing frame utilizes prefabricated modular steel beams and precision-milled bolted joints, reducing on-site erection time by 42% compared to cast-in-place concrete. Along the west and south elevations, double-height insulated glazing units (IGUs) are paired with external anodized aluminum louvers to mitigate peak afternoon solar heat gain while preserving natural daylight autonomy.</p>
<figure><img src="/src/assets/images/eren_sample_architecture_1797409468509.jpg" alt="Isometric cross-section of modular research pavilion" /><figcaption>Figure 1.1 — Isometric cross-section showing steel framing, rooftop solar array, HVAC routing, and ground floor laboratory bays.</figcaption></figure>
<hr data-eren-page="true" />
<h2>2. Energy, HVAC, and Water Systems</h2>
<p>Roof-mounted photovoltaic arrays generate an estimated 68 MWh annually, offsetting laboratory base loads. Adjacent to the solar array, an extensive green roof system retains up to 65% of storm runoff and lowers rooftop ambient temperatures by 4.5°C during summer months.</p>
<h3>Water Harvesting and Laboratory Zoning</h3>
<p>Captured rainwater is routed into a dual-stage filtration and rainwater harvesting tank located on the east service apron, supplying non-potable greywater for HVAC cooling towers and landscape irrigation. The ground floor houses wet chemistry benches, fume hoods, and an accessible reception area, whereas the upper floor accommodates quiet acoustic research pods and collaborative computational workspaces.</p>
<p>Key conclusion: Combining standardized steel modules with integrated roof microgrids yields a net-zero-ready research facility with 30-year lifecycle cost savings of 28%.</p>`,
    pages: [
      {
        pageNumber: 1,
        title: "Page 1 — Structural Frame & Facade",
        content: `<h1>Modular Sustainable Research Pavilion — Technical Specification</h1>
<p>This technical brief outlines the structural engineering, environmental envelope, and renewable utilities of the Modular Glass and Steel Research Pavilion (Scale 1:150). Designed for rapid deployment in academic campuses, the facility integrates passive solar control with closed-loop water management.</p>
<h2>1. Structural Frame and Facade</h2>
<p>The primary load-bearing frame utilizes prefabricated modular steel beams and precision-milled bolted joints, reducing on-site erection time by 42% compared to cast-in-place concrete. Along the west and south elevations, double-height insulated glazing units (IGUs) are paired with external anodized aluminum louvers to mitigate peak afternoon solar heat gain while preserving natural daylight autonomy.</p>
<figure><img src="/src/assets/images/eren_sample_architecture_1797409468509.jpg" alt="Isometric cross-section of modular research pavilion" /><figcaption>Figure 1.1 — Isometric cross-section showing steel framing, rooftop solar array, HVAC routing, and ground floor laboratory bays.</figcaption></figure>`,
      },
      {
        pageNumber: 2,
        title: "Page 2 — Energy, HVAC & Water Systems",
        content: `<h2>2. Energy, HVAC, and Water Systems</h2>
<p>Roof-mounted photovoltaic arrays generate an estimated 68 MWh annually, offsetting laboratory base loads. Adjacent to the solar array, an extensive green roof system retains up to 65% of storm runoff and lowers rooftop ambient temperatures by 4.5°C during summer months.</p>
<h3>Water Harvesting and Laboratory Zoning</h3>
<p>Captured rainwater is routed into a dual-stage filtration and rainwater harvesting tank located on the east service apron, supplying non-potable greywater for HVAC cooling towers and landscape irrigation. The ground floor houses wet chemistry benches, fume hoods, and an accessible reception area, whereas the upper floor accommodates quiet acoustic research pods and collaborative computational workspaces.</p>
<p>Key conclusion: Combining standardized steel modules with integrated roof microgrids yields a net-zero-ready research facility with 30-year lifecycle cost savings of 28%.</p>`,
      },
    ],
  },
  {
    id: "doc_attention_mechanisms_notes",
    ownerId: "local",
    title: "Transformer Attention & Sequence Modeling — Study Guide",
    fileType: "md",
    folder: "Study Notes",
    wordCount: 338,
    pageCount: 2,
    tags: ["Machine Learning", "Transformers", "Study Notes"],
    createdAt: nowIso,
    updatedAt: nowIso,
    originalContent: `<h1>Transformer Attention & Sequence Modeling — Study Guide</h1>
<p>Modern sequence architectures replaced recurrent bottlenecks by computing parallelizable token-to-token relationships through self-attention. This guide summarizes the core mathematical formulation, positional encoding, and scaling trade-offs.</p>
<h2>1. Scaled Dot-Product Attention</h2>
<p>Every input token embedding is linearly projected into three vectors: Query (Q), Key (K), and Value (V). Attention weights are obtained by taking the dot product of Q with all Keys, scaling by the inverse square root of the key dimension d_k to prevent softmax saturation, and applying a softmax normalization before multiplying by Value vectors.</p>
<ul>
<li><strong>Query (Q):</strong> Represents what information the current token is seeking.</li>
<li><strong>Key (K):</strong> Represents the searchable index signature of each token in context.</li>
<li><strong>Value (V):</strong> Carries the actual semantic payload aggregated according to attention weights.</li>
</ul>
<hr data-eren-page="true" />
<h2>2. Multi-Head Attention and Context Limits</h2>
<p>Multi-head attention splits Q, K, and V across h independent representation subspaces. One head can track syntactic subject-verb agreement while another resolves coreference across distant paragraphs. However, standard self-attention incurs O(N²) memory and compute complexity with sequence length N.</p>
<p>To address long-context workloads, techniques such as FlashAttention (IO-aware tiling), Rotary Position Embeddings (RoPE), and Grouped-Query Attention (GQA) drastically reduce KV-cache memory bandwidth while preserving retrieval accuracy across tens of thousands of tokens.</p>`,
    content: `<h1>Transformer Attention & Sequence Modeling — Study Guide</h1>
<p>Modern sequence architectures replaced recurrent bottlenecks by computing parallelizable token-to-token relationships through self-attention. This guide summarizes the core mathematical formulation, positional encoding, and scaling trade-offs.</p>
<h2>1. Scaled Dot-Product Attention</h2>
<p>Every input token embedding is linearly projected into three vectors: Query (Q), Key (K), and Value (V). Attention weights are obtained by taking the dot product of Q with all Keys, scaling by the inverse square root of the key dimension d_k to prevent softmax saturation, and applying a softmax normalization before multiplying by Value vectors.</p>
<ul>
<li><strong>Query (Q):</strong> Represents what information the current token is seeking.</li>
<li><strong>Key (K):</strong> Represents the searchable index signature of each token in context.</li>
<li><strong>Value (V):</strong> Carries the actual semantic payload aggregated according to attention weights.</li>
</ul>
<hr data-eren-page="true" />
<h2>2. Multi-Head Attention and Context Limits</h2>
<p>Multi-head attention splits Q, K, and V across h independent representation subspaces. One head can track syntactic subject-verb agreement while another resolves coreference across distant paragraphs. However, standard self-attention incurs O(N²) memory and compute complexity with sequence length N.</p>
<p>To address long-context workloads, techniques such as FlashAttention (IO-aware tiling), Rotary Position Embeddings (RoPE), and Grouped-Query Attention (GQA) drastically reduce KV-cache memory bandwidth while preserving retrieval accuracy across tens of thousands of tokens.</p>`,
    pages: [
      {
        pageNumber: 1,
        title: "Page 1 — Scaled Dot-Product Attention",
        content: `<h1>Transformer Attention & Sequence Modeling — Study Guide</h1>
<p>Modern sequence architectures replaced recurrent bottlenecks by computing parallelizable token-to-token relationships through self-attention. This guide summarizes the core mathematical formulation, positional encoding, and scaling trade-offs.</p>
<h2>1. Scaled Dot-Product Attention</h2>
<p>Every input token embedding is linearly projected into three vectors: Query (Q), Key (K), and Value (V). Attention weights are obtained by taking the dot product of Q with all Keys, scaling by the inverse square root of the key dimension d_k to prevent softmax saturation, and applying a softmax normalization before multiplying by Value vectors.</p>
<ul>
<li><strong>Query (Q):</strong> Represents what information the current token is seeking.</li>
<li><strong>Key (K):</strong> Represents the searchable index signature of each token in context.</li>
<li><strong>Value (V):</strong> Carries the actual semantic payload aggregated according to attention weights.</li>
</ul>`,
      },
      {
        pageNumber: 2,
        title: "Page 2 — Multi-Head Attention & Context",
        content: `<h2>2. Multi-Head Attention and Context Limits</h2>
<p>Multi-head attention splits Q, K, and V across h independent representation subspaces. One head can track syntactic subject-verb agreement while another resolves coreference across distant paragraphs. However, standard self-attention incurs O(N²) memory and compute complexity with sequence length N.</p>
<p>To address long-context workloads, techniques such as FlashAttention (IO-aware tiling), Rotary Position Embeddings (RoPE), and Grouped-Query Attention (GQA) drastically reduce KV-cache memory bandwidth while preserving retrieval accuracy across tens of thousands of tokens.</p>`,
      },
    ],
  },
  {
    id: "doc_q4_strategy_report",
    ownerId: "local",
    title: "Q4 Enterprise Transformation & Operations Report",
    fileType: "docx",
    folder: "Business Reports",
    wordCount: 245,
    pageCount: 1,
    tags: ["Strategy", "Operations", "Q4"],
    createdAt: nowIso,
    updatedAt: nowIso,
    originalContent: `<h1>Q4 Enterprise Transformation & Operations Report</h1>
<p>During Q4 2026, regional operations teams achieved a 19.4% reduction in document review turnaround across compliance, procurement, and legal workflows. Automated intake pipelines processed 14,820 vendor contracts with zero missed SLA deadlines.</p>
<h2>Key Financial and Operational Highlights</h2>
<table><thead><tr><th>Division</th><th>Cycle Time Reduction</th><th>Annualized Savings</th></tr></thead><tbody><tr><td>Legal &amp; Compliance</td><td>24.1%</td><td>$1.42M</td></tr><tr><td>Supply Chain Procurement</td><td>17.8%</td><td>$980K</td></tr><tr><td>Engineering Documentation</td><td>16.2%</td><td>$640K</td></tr></tbody></table>
<p>Recommendation for Q1 2027: Expand structured intelligence workflows to regional manufacturing sites and standardize multilingual policy translation.</p>`,
    content: `<h1>Q4 Enterprise Transformation & Operations Report</h1>
<p>During Q4 2026, regional operations teams achieved a 19.4% reduction in document review turnaround across compliance, procurement, and legal workflows. Automated intake pipelines processed 14,820 vendor contracts with zero missed SLA deadlines.</p>
<h2>Key Financial and Operational Highlights</h2>
<table><thead><tr><th>Division</th><th>Cycle Time Reduction</th><th>Annualized Savings</th></tr></thead><tbody><tr><td>Legal &amp; Compliance</td><td>24.1%</td><td>$1.42M</td></tr><tr><td>Supply Chain Procurement</td><td>17.8%</td><td>$980K</td></tr><tr><td>Engineering Documentation</td><td>16.2%</td><td>$640K</td></tr></tbody></table>
<p>Recommendation for Q1 2027: Expand structured intelligence workflows to regional manufacturing sites and standardize multilingual policy translation.</p>`,
    pages: [
      {
        pageNumber: 1,
        title: "Page 1 — Executive Summary",
        content: `<h1>Q4 Enterprise Transformation & Operations Report</h1>
<p>During Q4 2026, regional operations teams achieved a 19.4% reduction in document review turnaround across compliance, procurement, and legal workflows. Automated intake pipelines processed 14,820 vendor contracts with zero missed SLA deadlines.</p>
<h2>Key Financial and Operational Highlights</h2>
<table><thead><tr><th>Division</th><th>Cycle Time Reduction</th><th>Annualized Savings</th></tr></thead><tbody><tr><td>Legal &amp; Compliance</td><td>24.1%</td><td>$1.42M</td></tr><tr><td>Supply Chain Procurement</td><td>17.8%</td><td>$980K</td></tr><tr><td>Engineering Documentation</td><td>16.2%</td><td>$640K</td></tr></tbody></table>
<p>Recommendation for Q1 2027: Expand structured intelligence workflows to regional manufacturing sites and standardize multilingual policy translation.</p>`,
      },
    ],
  },
];
