# M4: OWASP AI Security Verification Standard 1.01

Source: OWASP AISVS 1.01, <https://github.com/OWASP/AISVS/tree/587cef2ac60ee5ca5e7bc6e5d8332ab7e27ad015/1.01/en>, CC BY-SA 4.0. Kept as `sources/aisvs-1.01/` (12 chapter files, combined SHA-256 `95112fd453df3e6e9f1dc5caee076ca5f422455be44e4c6e678dcb34a0c20acf`). 213 requirements, quoted (10.2.6 is marked as removed in the source and is skipped). Register row E10. All three levels are required (owner: the toughest bar), unlike ASVS where Echo targets level 2. Chapter C09 (agentic action) applies to Wave 5 AI drafts.

| ID | Level | Type | Stage | Echo control | Requirement (quoted) |
|---|---|---|---|---|---|
| 1.1.1 | L1 | GATE | L02 | D06-33, D05-12 | Verify that training data includes only features, attributes, and fields required for the model's stated purpose. |
| 1.1.2 | L2 | GATE | L02 | D06-33, D05-12 | Verify that an up-to-date inventory is kept of every training-data source, including its origin, responsible party, license, collection method, intended use constraints, and processing history. |
| 1.1.3 | L2 | GATE | L02 | D06-33, D05-12 | Verify that data integrity is provided when training data is stored and transferred. |
| 1.1.4 | L2 | GATE | L02 | D06-33, D05-12 | Verify that integrity monitoring is applied to guard against unauthorized modifications or corruption of training data. |
| 1.1.5 | L3 | GATE | L02 | D06-33, D05-12 | Verify that datasets are watermarked so their use can be attributed and any unauthorized use detected. |
| 1.2.1 | L1 | GATE | L02 | D06-33, D05-12 | Verify that labeling platforms enforce access controls that restrict who can create, modify, or approve annotations. |
| 1.2.2 | L2 | GATE | L02 | D06-33, D05-12 | Verify that cryptographic integrity is applied to labeling artifacts. |
| 1.2.3 | L2 | GATE | L02 | D06-33, D05-12 | Verify that sensitive information in labels is redacted, anonymized, or encrypted before being used in any labeling artifact. |
| 1.3.1 | L2 | GATE | L02 | D06-33, D05-12 | Verify that training and fine-tuning pipelines implement poisoning detection techniques to identify potential data poisoning or unintentional corruption in training data. |
| 1.3.2 | L2 | GATE | L02 | D06-33, D05-12 | Verify that automatically generated labels are subject to confidence thresholds and consistency checks to detect misleading or low-confidence labels. |
| 1.3.3 | L2 | GATE | L02 | D06-33, D05-12 | Verify that models used in security-relevant decisions are evaluated for bias patterns. |
| 1.3.4 | L2 | GATE | L02 | D06-33, D05-12 | Verify that disallowed content is detected and removed before training. |
| 1.3.5 | L3 | GATE | L02 | D06-33, D05-12 | Verify that defenses against clean-label poisoning attacks are implemented. |
| 2.1.1 | L1 | GATE | L14 | D06-20 | Verify that input normalization is applied before tokenization or embedding. |
| 2.1.2 | L1 | GATE | L14 | D06-20 | Verify that encoding and representation smuggling in inputs is detected and mitigated. Approved mitigations include canonicalization, strict schema validation, policy-based rejection, or explicit marking. |
| 2.1.3 | L1 | GATE | L14 | D06-20 | Verify that all inputs that could steer model behavior are treated as untrusted and screened by a prompt injection detection ruleset or classifier, with flagged inputs blocked. |
| 2.1.4 | L1 | GATE | L14 | D06-20 | Verify that input length controls prevent content from exceeding the context window. The controls must reject inputs that exceed token limits rather than truncating them. |
| 2.1.5 | L1 | GATE | L14 | D06-20 | Verify that the system implements a character set restriction for all inputs. The restriction must use an allow-list approach derived from the languages and use cases the system supports, permitting only characters that are explicitly required. |
| 2.1.6 | L2 | GATE | L14 | D06-20 | Verify that the system enforces an instruction hierarchy in which system and developer messages override user instructions and other untrusted inputs, even after user instructions have been processed. Untrusted content cannot acquire higher instruction priority through retrieval, tool processing, or persistence across conversation turns. |
| 2.1.7 | L2 | GATE | L14 | D06-20 | Verify that reserved special tokens are encoded as literal characters and cannot be injected into the model context. |
| 2.1.8 | L3 | GATE | L14 | D06-20 | Verify that the system can detect many-shot jailbreaking patterns. |
| 2.2.1 | L1 | GATE | L14 | D06-20 | Verify that every prompt is scored by a content classifier for violence, self-harm, hate, and sexual content against configurable thresholds. Prompts that exceed those thresholds are rejected or sanitized before reaching the model context. |
| 2.2.2 | L1 | GATE | L14 | D06-20 | Verify that prompt content classification is evaluated for unsupported languages. |
| 2.2.3 | L2 | GATE | L14 | D06-20 | Verify that non-text inputs (image/video/audio) are checked for adversarial perturbations, steganographic payloads, hidden or embedded content, or known attack patterns. |
| 2.2.4 | L3 | GATE | L14 | D06-20 | Verify that coordinated attacks spanning multiple input types (e.g., steganographic payloads in images combined with prompt injection in text) are detected and blocked. |
| 3.1.1 | L1 | GATE | L13 | D06-12, D06-17 | Verify that a model registry maintains an inventory of all deployed model artifacts and their origin. |
| 3.1.2 | L2 | GATE | L13 | D06-12, D06-17 | Verify that all model artifacts (weights, configurations, tokenizers, base models, fine-tunes, adapters, and safety/policy models) are cryptographically signed by authorized entities. |
| 3.1.3 | L2 | GATE | L13 | D06-12, D06-17 | Verify that model cryptographic signatures are verified at deployment admission and on load. |
| 3.2.1 | L1 | GATE | L13 | D06-12, D06-17 | Verify that models undergo automated input validation testing, safety evaluation testing, and output sanitization testing before deployment. |
| 3.2.2 | L2 | GATE | L13 | D06-12, D06-17 | Verify that models subjected to post-training quantization are re-evaluated against the same safety and alignment test suite on the compressed artifact before deployment. |
| 3.2.3 | L3 | GATE | L13 | D06-12, D06-17 | Verify that provider model, version, or routing changes trigger security re-evaluation before continued use. |
| 3.3.1 | L2 | GATE | L13 | D06-12, D06-17 | Verify that production deployments implement rollout mechanisms with automated rollback triggers. |
| 3.3.2 | L2 | GATE | L13 | D06-12, D06-17 | Verify that rollback capabilities restore the complete model state. |
| 3.3.3 | L2 | GATE | L13 | D06-12, D06-17 | Verify that model versions running in parallel use isolated runtime state so that AI-specific shared resources are not shared across deployments. |
| 3.4.1 | L1 | GATE | L13 | D06-12, D06-17 | Verify that AI-specific runtime components are not shared across environment boundaries (e.g., development, staging, production). |
| 3.4.2 | L2 | GATE | L13 | D06-12, D06-17 | Verify that model training and fine-tuning environments are isolated from production environments. |
| 3.5.1 | L2 | GATE | L13 | D06-12, D06-17 | Verify that models used in RLHF fine-tuning are versioned and integrity-verified before use in a training run. |
| 3.5.2 | L3 | GATE | L13 | D06-12, D06-17 | Verify that RLHF training stages include automated detection of reward hacking or reward model over-optimization. |
| 3.5.3 | L3 | GATE | L13 | D06-12, D06-17 | Verify that in multi-stage fine-tuning pipelines, each stage's output is integrity-verified before it is consumed by the next stage. |
| 3.5.4 | L3 | GATE | L13 | D06-12, D06-17 | Verify that fine-tuning checkpoints are registered as distinct artifacts. |
| 4.1.1 | L1 | GATE | L14 | D06-20, D08 | Verify that AI models execute in isolated sandboxes. |
| 4.1.2 | L1 | GATE | L14 | D06-20, D08 | Verify that model artifact loading enforces an explicit allow-list of serialization formats that do not permit arbitrary code execution during deserialization. |
| 4.1.3 | L3 | GATE | L14 | D06-20, D08 | Verify that workload attestation is performed before model loading to provide proof that the execution environment has not been tampered with. |
| 4.1.4 | L3 | GATE | L14 | D06-20, D08 | Verify that confidential inference services protect model weights during runtime through isolated execution environments. |
| 4.2.1 | L2 | GATE | L14 | D06-20, D08 | Verify that AI accelerator (GPU) firmware is version-pinned, signed, and attested at boot. |
| 4.2.2 | L3 | GATE | L14 | D06-20, D08 | Verify that execution within a trusted execution environment (TEE) provides hardware-enforced isolation, memory encryption, and integrity protection. |
| 4.2.3 | L3 | GATE | L14 | D06-20, D08 | Verify that AI accelerator (GPU) integrity is validated using hardware-based attestation mechanisms before each workload executes. |
| 4.2.4 | L3 | GATE | L14 | D06-20, D08 | Verify that accelerator (GPU) memory is isolated between workloads through partitioning mechanisms with memory sanitization between jobs. |
| 4.2.5 | L3 | GATE | L14 | D06-20, D08 | Verify that accelerator interconnects are restricted to approved topologies and authenticated endpoints. |
| 4.3.1 | L1 | GATE | L14 | D06-20, D08 | Verify that edge AI devices authenticate to central infrastructure using strong authentication mechanisms. |
| 4.3.2 | L2 | GATE | L14 | D06-20, D08 | Verify that models deployed to edge or mobile devices are cryptographically signed during packaging, and that the on-device runtime validates these signatures or checksums before loading or inference. |
| 4.3.3 | L3 | GATE | L14 | D06-20, D08 | Verify that inference runtimes enforce process, memory, and file access isolation. |
| 4.3.4 | L3 | GATE | L14 | D06-20, D08 | Verify that model weights and sensitive parameters stored locally are encrypted using hardware-backed key stores or secure enclaves. |
| 4.3.5 | L3 | GATE | L14 | D06-20, D08 | Verify that models packaged within mobile, IoT, or embedded applications are encrypted at rest, and decrypted only inside a trusted runtime or secure enclave, preventing direct extraction from the app package or filesystem. |
| 5.1.1 | L3 | GATE | L14 | D06-20, D08 | Verify that high-risk AI operations (model deployment, weight export, training data access, production configuration changes) require step-up authentication. |
| 5.1.2 | L3 | GATE | L14 | D06-20, D08 | Verify that AI agents in federated or multi-system deployments authenticate using short-lived, minimal-scoped, cryptographically signed tokens. |
| 5.2.1 | L2 | GATE | L14 | D06-20, D08 | Verify that every AI resource (datasets, endpoints, vector collections, embedding indices, compute instances) enforces access controls with explicit allow-lists and default-deny policies. |
| 5.2.2 | L2 | GATE | L14 | D06-20, D08 | Verify that retrieval pipelines (e.g., RAG queries, embedding lookups) enforce the end-user's authorization context at each retrieval and assembly stage, rather than relying solely on the service account's permissions. |
| 5.2.3 | L2 | GATE | L14 | D06-20, D08 | Verify that sensitive data is retrieved via retrieval pipelines (e.g., RAG queries, embedding lookups) to prevent permanent storage in models. |
| 5.2.4 | L2 | GATE | L14 | D06-20, D08 | Verify that post-inference filtering mechanisms prevent responses from including data that the requester is not authorized to receive. |
| 5.2.5 | L2 | GATE | L14 | D06-20, D08 | Verify that the policy decision point for agent authorization is isolated from the agent's execution environment. |
| 5.2.6 | L3 | GATE | L14 | D06-20, D08 | Verify that privileged access to model weights, training pipelines, and production AI configuration is granted just in time, with a defined maximum session duration and automatic expiry. Zero Standing Privilege (ZSP) to these resources is encouraged. |
| 5.2.7 | L3 | GATE | L14 | D06-20, D08 | Verify that data classification labels propagate to downstream resources (embeddings, prompt caches, model outputs). |
| 5.3.1 | L2 | GATE | L14 | D06-20, D08 | Verify that shared model serving infrastructure prevents one tenant's fine-tuning, inference, or embedding operations from influencing or observing another tenant's operations. |
| 5.3.2 | L3 | GATE | L14 | D06-20, D08 | Verify that one tenant cannot influence or observe another tenant's operations through shared compute resources. Satisfying this requirement typically requires hardware partitioning, confidential computing, or dedicated per-tenant compute allocation. |
| 6.1.1 | L1 | GATE | L14 | D06-20, G6 | Verify that models are scanned for malicious code before import. |
| 6.1.2 | L1 | GATE | L14 | D06-20, G6 | Verify that model weights, datasets, and fine-tuning adapters are downloaded only from approved sources. |
| 6.1.3 | L2 | GATE | L14 | D06-20, G6 | Verify that every third-party model artifact can be integrity-verified. |
| 6.1.4 | L2 | GATE | L14 | D06-20, G6 | Verify that models pass a behavioral acceptance test suite before being promoted to any non-development environment. |
| 6.2.1 | L1 | GATE | L14 | D06-20, G6 | Verify that every model artifact publishes a version-controlled, machine-readable AI BOM listing datasets, weights, licenses, and data-origin statements. |
| 6.2.2 | L2 | GATE | L14 | D06-20, G6 | Verify that AI BOMs are cryptographically signed before deployment. |
| 6.2.3 | L2 | GATE | L14 | D06-20, G6 | Verify that AI BOM completeness checks fail the build if any component metadata is missing. |
| 7.1.1 | L1 | GATE | L09 | D06-27, D06-29 | Verify that the application validates all model outputs against a defined schema and rejects any output that does not match. |
| 7.1.2 | L1 | GATE | L09 | D06-27, D06-29 | Verify that model-generated output is bounded by length limits and termination controls. |
| 7.1.3 | L2 | GATE | L09 | D06-27, D06-29 | Verify that, when an application uses an AI response to decide whether to perform an action, it does not perform that action if the AI refuses the request, reports a failure, or returns a response the application cannot correctly read or understand. |
| 7.2.1 | L2 | GATE | L09 | D06-27, D06-29 | Verify that the system assesses the reliability of generated answers using a confidence estimation method. |
| 7.2.2 | L2 | GATE | L09 | D06-27, D06-29 | Verify that the application automatically blocks answers or switches to a fallback message if the confidence score drops below a defined threshold. |
| 7.2.3 | L3 | GATE | L09 | D06-27, D06-29 | Verify that for responses classified as high-risk by policy, the system performs an additional verification step. |
| 7.3.1 | L1 | GATE | L09 | D06-27, D06-29 | Verify that automated classifiers scan every response and block content that matches defined harmful content categories. |
| 7.3.2 | L2 | GATE | L09 | D06-27, D06-29 | Verify that output filters detect and block responses that disclose system prompt content or backend data. |
| 7.3.3 | L2 | GATE | L09 | D06-27, D06-29 | Verify that model-generated output is prevented from triggering outbound requests. |
| 7.3.4 | L3 | GATE | L09 | D06-27, D06-29 | Verify that model outputs are checked for hidden, encoded, or misleading content created through homoglyphs, formatting, metadata, or structured fields. |
| 7.4.1 | L1 | GATE | L09 | D06-27, D06-29 | Verify that responses generated using retrieval-augmented generation (RAG) include attribution to the source documents. |
| 7.4.2 | L1 | GATE | L09 | D06-27, D06-29 | Verify that RAG attributions are derived from retrieval metadata and are not generated by the model, so provenance cannot be fabricated. |
| 7.4.3 | L2 | GATE | L09 | D06-27, D06-29 | Verify that claims in a RAG response can be traced to the retrieved chunk. |
| 7.4.4 | L3 | GATE | L09 | D06-27, D06-29 | Verify that generated media is watermarked to prove it was AI-generated. |
| 8.1.1 | L1 | GATE | L14 | D06-07, D07-29 | Verify that vector identifiers and namespaces enforce uniqueness per tenant and prevent cross-tenant collisions. |
| 8.1.2 | L2 | GATE | L14 | D06-07, D07-29 | Verify that document metadata tags are immutable after the initial write. |
| 8.1.3 | L2 | GATE | L14 | D06-07, D07-29 | Verify that retrieval operations enforce scope constraints. |
| 8.2.1 | L1 | GATE | L14 | D06-07, D07-29 | Verify that sensitive fields are detected before embedding and are masked, tokenized, or dropped. |
| 8.2.2 | L2 | GATE | L14 | D06-07, D07-29 | Verify that vectors that fall outside normal clustering patterns are flagged and quarantined before entering production indices. |
| 8.2.3 | L2 | GATE | L14 | D06-07, D07-29 | Verify that no component reachable from agent execution can write agent outputs or tool outputs to trusted agent memory without explicit source validation. |
| 8.2.4 | L3 | GATE | L14 | D06-07, D07-29 | Verify that content crafted to manipulate retrieval results is detected and rejected or quarantined before vectorization. |
| 8.2.5 | L3 | GATE | L14 | D06-07, D07-29 | Verify that new content written to memory is checked for contradictions with what is already stored and that conflicts trigger alerts. |
| 8.3.1 | L2 | GATE | L14 | D06-07, D07-29 | Verify that expired vectors are excluded from retrieval results. |
| 8.3.2 | L2 | GATE | L14 | D06-07, D07-29 | Verify that memory can be reset. |
| 8.3.3 | L3 | GATE | L14 | D06-07, D07-29 | Verify that quarantined content is retained but excluded from all retrieval results. |
| 9.1.1 | L1 | GATE | L14 | D06-18 | Verify that per-tool quotas and timeouts (e.g., CPU, memory, disk, egress, and execution time) are enforced by the runtime. |
| 9.1.2 | L1 | GATE | L14 | D06-18 | Verify that per-execution budgets (e.g., max recursion depth, token use, and monetary spend) are enforced by the runtime. |
| 9.1.3 | L2 | GATE | L14 | D06-18 | Verify that a swarm-level kill-switch exists that can halt all active agent instances. |
| 9.2.1 | L1 | GATE | L14 | D06-18 | Verify that the agent runtime blocks execution of privileged or irreversible actions until explicit human approval is received and verified. |
| 9.2.2 | L2 | GATE | L14 | D06-18 | Verify that approval requests display canonicalized and complete action parameters, such as diffs, commands, recipients, amounts, resources, and scopes, without truncation or unsafe transformation. |
| 9.2.3 | L2 | GATE | L14 | D06-18 | Verify that each high-impact action has a trusted reversibility classification, such as read-only, reversible, externally reversible, or irreversible. |
| 9.2.4 | L2 | GATE | L14 | D06-18 | Verify that the agent runtime enforces reversibility classifications by blocking, requiring approval, or restricting actions based on their impact and ability to be reversed. |
| 9.2.5 | L2 | GATE | L14 | D06-18 | Verify that any self-modification capability (e.g., prompt rewriting, tool-list changes, parameter updates) is restricted by boundaries that are enforced by the runtime and cannot be changed or bypassed by the agent. |
| 9.2.6 | L2 | GATE | L14 | D06-18 | Verify that agentic systems include an AI-augmented review of planned high-risk actions before execution that adds to, and does not replace, the deterministic policy gate. |
| 9.2.7 | L2 | GATE | L14 | D06-18 | Verify that the AI-augmented review mechanism is protected against manipulation by adversarial inputs, and cannot be overridden or bypassed through prompt injection. |
| 9.2.8 | L3 | GATE | L14 | D06-18 | Verify that approvals are cryptographically bound to action parameters, requester identity, execution context, and a unique single-use nonce, and are rejected if any bound value changes or the nonce is reused. |
| 9.2.9 | L3 | GATE | L14 | D06-18 | Verify that cryptographic key material or credentials used to issue approvals are isolated from the agent runtime, and that the runtime can neither read them nor use them to issue approvals. |
| 9.2.10 | L3 | GATE | L14 | D06-18 | Verify that approval gates for multi-step or multi-agent action chains enforce the highest-impact reversibility classification present anywhere in the chain, where the chain is established by a component outside the control of the agent being gated. |
| 9.2.11 | L3 | GATE | L14 | D06-18 | Verify that agent execution which would exceed the approved action chain is blocked until a new approval is obtained, and that the new approval enforces the highest-impact reversibility classification present across the cumulative chain. |
| 9.3.1 | L1 | GATE | L14 | D06-18 | Verify that each tool/plugin executes in a least-privilege sandbox or is otherwise isolated from model operations. |
| 9.3.2 | L1 | GATE | L14 | D06-18 | Verify that tool outputs are validated against schemas. |
| 9.3.3 | L2 | GATE | L14 | D06-18 | Verify that tool manifests declare required privileges, resource limits, and output validation requirements. |
| 9.3.4 | L2 | GATE | L14 | D06-18 | Verify that the runtime enforces the privileges, resource limits, and output-validation requirements declared in tool manifests. |
| 9.3.5 | L2 | GATE | L14 | D06-18 | Verify that components processing untrusted data are isolated from tool-calling capabilities, ensuring that compromised data processing cannot trigger unauthorized tool invocations. |
| 9.3.6 | L2 | GATE | L14 | D06-18 | Verify that there is architectural separation between processing of untrusted tool outputs and agent operations. |
| 9.3.7 | L2 | GATE | L14 | D06-18 | Verify that external resources named in model output are verified against an approved allow-list or registry before the agent installs or invokes them. |
| 9.3.8 | L3 | GATE | L14 | D06-18 | Verify that policy violations trigger automatic containment of affected tools, such as stopping their execution, isolating them, or revoking their permissions. |
| 9.3.9 | L2 | GATE | L14 | D06-18 | Verify that services reachable from agent or tool sandboxes enforce the defined run, task, or tenant isolation policy on agent-writable state, including object names. |
| 9.4.1 | L2 | GATE | L14 | D06-18 | Verify that each agent instance has a unique cryptographic identity and authenticates as a first-class principal to downstream systems. |
| 9.4.2 | L2 | GATE | L14 | D06-18 | Verify that agent-initiated actions are cryptographically bound to each step of the execution chain for non-repudiation. |
| 9.4.3 | L3 | GATE | L14 | D06-18 | Verify that agent identity credentials rotate on a defined schedule. |
| 9.4.4 | L3 | GATE | L14 | D06-18 | Verify that agent state persisted between invocations is integrity-protected. |
| 9.5.1 | L2 | GATE | L14 | D06-18 | Verify that agent actions are authorized against fine-grained policies enforced by the runtime that restrict which tools an agent may invoke, and which parameter values it may supply. |
| 9.5.2 | L2 | GATE | L14 | D06-18 | Verify that when an agent acts on a user's behalf, the runtime propagates an integrity-protected, scope-limited token that carries the user's authorization context and is enforced at every downstream call. |
| 9.5.3 | L2 | GATE | L14 | D06-18 | Verify that all access control decisions are enforced by application logic or a policy engine, never by the AI model itself. |
| 9.5.4 | L2 | GATE | L14 | D06-18 | Verify that secrets and credentials required by an agent at runtime are not exposed within the model's observable context, including the context window, system prompts, or tool call parameters. |
| 9.5.5 | L2 | GATE | L14 | D06-18 | Verify that inter-agent task delegation is restricted by an explicit authorization policy. |
| 9.5.6 | L3 | GATE | L14 | D06-18 | Verify that long-running agent sessions re-evaluate current backend authorization policy on every privileged action. |
| 9.5.7 | L2 | GATE | L14 | D06-18 | Verify that authority derived through delegation never exceeds the delegating agent's current authority. |
| 9.6.1 | L1 | GATE | L14 | D06-18 | Verify that a manual kill-switch mechanism exists to immediately halt AI model inference and outputs. |
| 9.6.2 | L2 | GATE | L14 | D06-18 | Verify that when a human-approval gate is not satisfied within the defined approval time, the system blocks the pending action. |
| 9.6.3 | L3 | GATE | L14 | D06-18 | Verify that kill-switch commands are implemented through an out-of-band channel that is isolated from the agent runtime. |
| 10.1.1 | L1 | EXCEPTION | L14 | exception: Echo exposes no MCP server; re-check if Wave 5 drafts add one | Verify that MCP components are obtained only from trusted sources and cryptographically verified. |
| 10.1.2 | L2 | EXCEPTION | L14 | exception: Echo exposes no MCP server; re-check if Wave 5 drafts add one | Verify that only allow-listed MCP servers are permitted. |
| 10.1.3 | L2 | EXCEPTION | L14 | exception: Echo exposes no MCP server; re-check if Wave 5 drafts add one | Verify that locally launched MCP servers run in a least-privilege sandbox with restricted file system, network, and system access. |
| 10.2.1 | L1 | EXCEPTION | L14 | exception: Echo exposes no MCP server; re-check if Wave 5 drafts add one | Verify that MCP servers validate access tokens for each request and do not rely on transport security alone. |
| 10.2.2 | L1 | EXCEPTION | L14 | exception: Echo exposes no MCP server; re-check if Wave 5 drafts add one | Verify that MCP servers validate the presented access token's issuer, audience, expiration, and scope claims in accordance with OAuth 2.1. |
| 10.2.3 | L1 | EXCEPTION | L14 | exception: Echo exposes no MCP server; re-check if Wave 5 drafts add one | Verify that MCP servers acting as OAuth 2.1 resource servers do not store or persist access tokens or user credentials. |
| 10.2.4 | L2 | EXCEPTION | L14 | exception: Echo exposes no MCP server; re-check if Wave 5 drafts add one | Verify that MCP tools/list returns only tools permitted by the requester's authorized scopes, and that list responses vary only by authorization context, never by connection. |
| 10.2.5 | L2 | EXCEPTION | L14 | exception: Echo exposes no MCP server; re-check if Wave 5 drafts add one | Verify that MCP servers enforce access control on every tool invocation, validating that the user's access token authorizes both the requested tool and the specific argument values supplied. |
| 10.2.7 | L1 | EXCEPTION | L14 | exception: Echo exposes no MCP server; re-check if Wave 5 drafts add one | Verify that MCP servers only accept tokens explicitly issued for them, and do not pass tokens issued for other services through to downstream APIs. |
| 10.2.8 | L1 | EXCEPTION | L14 | exception: Echo exposes no MCP server; re-check if Wave 5 drafts add one | Verify that MCP servers protect the integrity of `requestState` that influences authorization, resource access, or business logic, and reject state that fails verification. |
| 10.2.9 | L2 | EXCEPTION | L14 | exception: Echo exposes no MCP server; re-check if Wave 5 drafts add one | Verify that MCP clients bind persisted OAuth client credentials to the issuing authorization server and do not present them to a different authorization server. |
| 10.2.10 | L2 | EXCEPTION | L14 | exception: Echo exposes no MCP server; re-check if Wave 5 drafts add one | Verify that MCP servers enforce single use server-side for `requestState` that must be consumed at most once. |
| 10.3.1 | L1 | EXCEPTION | L14 | exception: Echo exposes no MCP server; re-check if Wave 5 drafts add one | Verify that authenticated, encrypted streamable HTTP is used for MCP transport for remote services. |
| 10.3.2 | L1 | EXCEPTION | L14 | exception: Echo exposes no MCP server; re-check if Wave 5 drafts add one | Verify that stdio transport is permitted only in controlled local environments. |
| 10.3.3 | L1 | EXCEPTION | L14 | exception: Echo exposes no MCP server; re-check if Wave 5 drafts add one | Verify that MCP servers validate both the Origin header and the Host header independently on all HTTP-based transports to prevent DNS rebinding attacks. |
| 10.3.4 | L2 | EXCEPTION | L14 | exception: Echo exposes no MCP server; re-check if Wave 5 drafts add one | Verify that MCP clients enforce a minimum acceptable protocol version and do not retry with, or fall back to, a protocol version or legacy handshake below that minimum. |
| 10.3.5 | L3 | EXCEPTION | L14 | exception: Echo exposes no MCP server; re-check if Wave 5 drafts add one | Verify that access tokens between the MCP client and server are sender-constrained using mTLS or DPoP. |
| 10.3.6 | L2 | EXCEPTION | L14 | exception: Echo exposes no MCP server; re-check if Wave 5 drafts add one | Verify that MCP intermediaries enforcing policy on mirrored request headers confirm that the protocol version indicates a revision requiring header and body validation before trusting those headers. |
| 10.4.1 | L1 | EXCEPTION | L14 | exception: Echo exposes no MCP server; re-check if Wave 5 drafts add one | Verify that MCP tools/list and tools/call responses are validated against their declared schemas before being injected into the model context. |
| 10.4.2 | L1 | EXCEPTION | L14 | exception: Echo exposes no MCP server; re-check if Wave 5 drafts add one | Verify that MCP tools/list and tools/call responses are screened for indirect prompt injection before being injected into the model context. |
| 10.4.3 | L1 | EXCEPTION | L14 | exception: Echo exposes no MCP server; re-check if Wave 5 drafts add one | Verify that MCP servers reject unrecognized or oversized parameters in function calls. |
| 10.4.4 | L2 | EXCEPTION | L14 | exception: Echo exposes no MCP server; re-check if Wave 5 drafts add one | Verify that all MCP servers enforce strict schema validation. |
| 10.4.5 | L2 | EXCEPTION | L14 | exception: Echo exposes no MCP server; re-check if Wave 5 drafts add one | Verify that all MCP transports enforce maximum payload size limits. |
| 10.4.6 | L2 | EXCEPTION | L14 | exception: Echo exposes no MCP server; re-check if Wave 5 drafts add one | Verify that MCP servers sign tool responses with a unique nonce and timestamp so MCP clients can detect replay attempts. |
| 10.4.7 | L2 | EXCEPTION | L14 | exception: Echo exposes no MCP server; re-check if Wave 5 drafts add one | Verify that MCP clients present users with explicit consent dialogue and cancellation options upon installation of a local MCP server. |
| 10.4.8 | L3 | EXCEPTION | L14 | exception: Echo exposes no MCP server; re-check if Wave 5 drafts add one | Verify that MCP clients maintain a snapshot of tool definitions and that any change to a tool definition triggers re-approval before the modified tool can be invoked. |
| 10.4.9 | L2 | EXCEPTION | L14 | exception: Echo exposes no MCP server; re-check if Wave 5 drafts add one | Verify that MCP proxy servers using a shared upstream OAuth client identity do not allow a requesting MCP client to inherit authorization established for a different MCP client. |
| 10.4.10 | L2 | EXCEPTION | L14 | exception: Echo exposes no MCP server; re-check if Wave 5 drafts add one | Verify that MCP clients bind each approved MCP server's granted consent and authorization to the connection endpoint approved for that server, and require user re-approval before any further interaction once that endpoint changes. |
| 10.4.11 | L1 | EXCEPTION | L14 | exception: Echo exposes no MCP server; re-check if Wave 5 drafts add one | Verify that MCP clients reject tool definitions containing invalid mirrored-header annotations, excluding the affected tool rather than the entire tool list. |
| 10.4.12 | L2 | EXCEPTION | L14 | exception: Echo exposes no MCP server; re-check if Wave 5 drafts add one | Verify that MCP servers reject requests where mirrored request headers do not match the corresponding request body values, after decoding any encoded header values. |
| 10.4.13 | L2 | EXCEPTION | L14 | exception: Echo exposes no MCP server; re-check if Wave 5 drafts add one | Verify that MCP implementations apply resource bounds to schema validation, such as a maximum schema depth, a cap on the total number of nested schema elements, or a per-validation time budget. |
| 10.4.14 | L1 | EXCEPTION | L14 | exception: Echo exposes no MCP server; re-check if Wave 5 drafts add one | Verify that MCP implementations do not automatically dereference JSON Schema `$ref` values that resolve to network URIs, and that any opt-in external resolution is disabled by default and rejects loopback, link-local, and private network addresses. |
| 10.4.15 | L2 | EXCEPTION | L14 | exception: Echo exposes no MCP server; re-check if Wave 5 drafts add one | Verify that MCP implementations reject schemas that fail to validate due to an unresolved external `$ref` rather than treating them as permissive. |
| 10.4.16 | L2 | EXCEPTION | L14 | exception: Echo exposes no MCP server; re-check if Wave 5 drafts add one | Verify that MCP clients and intermediaries reuse cached responses marked with a private cache scope only within the authorization context that produced them, and do not cache results of multi round-trip requests. |
| 10.4.17 | L2 | EXCEPTION | L14 | exception: Echo exposes no MCP server; re-check if Wave 5 drafts add one | Verify that MCP servers mark cacheable results containing user-specific or authorization-filtered data with a private cache scope. |
| 10.4.18 | L2 | EXCEPTION | L14 | exception: Echo exposes no MCP server; re-check if Wave 5 drafts add one | Verify that MCP servers do not use form-mode elicitation to request secrets or payment credentials, and that in URL-mode elicitation the user completing the flow is the same user who initiated it. |
| 10.4.19 | L1 | EXCEPTION | L14 | exception: Echo exposes no MCP server; re-check if Wave 5 drafts add one | Verify that MCP servers exclude end-user credentials and personal data from URL-mode elicitation URLs, and do not issue URLs that are pre-authenticated to a protected resource. |
| 10.4.20 | L2 | EXCEPTION | L14 | exception: Echo exposes no MCP server; re-check if Wave 5 drafts add one | Verify that MCP clients require explicit user consent and display the full URL before opening any URL-mode elicitation target, and do not pre-fetch the URL or its metadata. |
| 10.4.21 | L2 | EXCEPTION | L14 | exception: Echo exposes no MCP server; re-check if Wave 5 drafts add one | Verify that MCP clients open URL-mode elicitation targets so that neither the client nor the model can observe the page contents or the user's input. |
| 11.1.1 | L1 | GATE | L14 | D06-20 | Verify that the model has undergone alignment and safety training or fine-tuning to prevent the model from generating disallowed content categories. |
| 11.1.2 | L1 | GATE | L14 | D06-20 | Verify that a version-controlled alignment test suite is run on every model update or release. |
| 11.1.3 | L1 | GATE | L14 | D06-20 | Verify that models are evaluated against known adversarial attack techniques relevant to their modality. |
| 11.1.4 | L2 | GATE | L14 | D06-20 | Verify that models are hardened against adversarial inputs. |
| 11.1.5 | L3 | GATE | L14 | D06-20 | Verify that an automated evaluator measures harmful-content rate and flags regressions beyond a defined threshold. |
| 11.1.6 | L2 | GATE | L14 | D06-20 | Verify that adversarial evaluation results are reported alongside results for the same tasks, scored the same way, with no attack applied. |
| 11.2.1 | L1 | GATE | L14 | D06-20 | Verify that model-inferred sensitive attributes are not directly returned in outputs. |
| 11.2.2 | L1 | GATE | L14 | D06-20 | Verify that inference endpoints enforce per-principal and global rate limits sized to the extraction threat model, and not solely as a generic API throttle. |
| 11.2.3 | L2 | GATE | L14 | D06-20 | Verify that model outputs are calibrated to reduce overconfident predictions. |
| 11.2.4 | L2 | GATE | L14 | D06-20 | Verify that training on sensitive datasets employs differentially-private optimization. |
| 11.2.5 | L3 | GATE | L14 | D06-20 | Verify that membership-inference attack simulations demonstrate that attack accuracy does not exceed random guessing on evaluated data. |
| 11.3.1 | L1 | GATE | L14 | D06-20 | Verify that query-pattern analysis feeds an extraction-attempt detector. |
| 11.3.2 | L2 | GATE | L14 | D06-20 | Verify that raw model outputs are not directly exposed beyond the application backend, and that externally visible responses are calibrated to the extraction risk level. |
| 11.3.3 | L3 | GATE | L14 | D06-20 | Verify that model watermarking or fingerprinting techniques are applied so that unauthorized copies can be identified. |
| 11.3.4 | L3 | GATE | L14 | D06-20 | Verify that detection of suspected extraction triggers response measures. |
| 11.3.5 | L2 | GATE | L14 | D06-20 | Verify that inference endpoints constrain sampling and decoding parameters supplied by untrusted callers (e.g., temperature, top-k, top-p, logit bias, candidate/n count) to server-side approved ranges and defaults, rejecting out-of-policy values. |
| 11.4.1 | L2 | GATE | L14 | D06-20 | Verify that inputs from external or untrusted sources pass through anomaly detection before model inference. |
| 11.4.2 | L2 | GATE | L14 | D06-20 | Verify that inputs flagged as anomalous trigger gating actions. |
| 11.4.3 | L3 | GATE | L14 | D06-20 | Verify that the safety violation feedback pipeline includes poisoning detection and human review gates to prevent adversarial manipulation of the improvement mechanism. |
| 12.1.1 | L1 | GATE | L24 | D05-13, D06-17 | Verify that AI interactions are logged with session context and AI-specific telemetry. |
| 12.1.2 | L2 | GATE | L24 | D05-13, D06-17 | Verify that safety filtering and policy decisions are logged with sufficient detail to support audit, debugging, and forensic analysis of content moderation systems. |
| 12.1.3 | L2 | GATE | L24 | D05-13, D06-17 | Verify that log entries for AI inference events follow a structured, interoperable schema that includes at least the model identifier, token usage (input and output), provider name, and operation type. |
| 12.1.4 | L2 | GATE | L24 | D05-13, D06-17 | Verify that RAG pipeline retrieval events are logged, including the query, documents retrieved, and knowledge source. |
| 12.2.1 | L1 | GATE | L24 | D05-13, D06-17 | Verify that the system detects and alerts on known jailbreak patterns, prompt injection attempts, and adversarial inputs. |
| 12.2.2 | L2 | GATE | L24 | D05-13, D06-17 | Verify that behavioral anomaly detection identifies unusual conversation patterns, excessive retry attempts, or probing behaviors. |
| 12.2.3 | L2 | GATE | L24 | D05-13, D06-17 | Verify that custom rules detect AI-specific threat patterns for coordinated jailbreak attempts, prompt injection, and system prompt extraction attempts. |
| 12.2.4 | L2 | GATE | L24 | D05-13, D06-17 | Verify that extraction-alert events include offending query metadata to support investigation. |
| 12.2.5 | L2 | GATE | L24 | D05-13, D06-17 | Verify that token usage is tracked at granular attribution levels including per user, per session, per feature endpoint, and per team or workspace. |
| 12.2.6 | L3 | GATE | L24 | D05-13, D06-17 | Verify that LLM API traffic is monitored for covert-channel indicators and communication signatures to identify malware and command-and-control (C2) activity. |
| 12.3.1 | L1 | GATE | L24 | D05-13, D06-17 | Verify that data drift detection monitors input distribution changes that may impact model performance, using statistically validated methods matched to the input data type (e.g., KS test or PSI for tabular numeric features, embedding-distance metrics for text or image). |
| 12.3.2 | L2 | GATE | L24 | D05-13, D06-17 | Verify that hallucination detection monitors identify and flag model outputs that contain factually incorrect, inconsistent, or fabricated information. |
| 12.3.3 | L2 | GATE | L24 | D05-13, D06-17 | Verify that hallucination rates are tracked as continuous time-series metrics to enable trend analysis and detection of sustained model degradation. |
| 12.3.4 | L3 | GATE | L24 | D05-13, D06-17 | Verify that unexplained behavioral shifts are distinguished from gradual, expected operational drift. |
| 12.4.1 | L2 | GATE | L24 | D05-13, D06-17 | Verify that autonomous action triggers include proactive behavior-pattern analysis, security evaluation, and threat-landscape assessment. |
| 12.4.2 | L2 | GATE | L24 | D05-13, D06-17 | Verify that audit logs capture security-critical proactive actions, including approver identity, timestamp, action parameters, and decision outcomes. |
| 12.4.3 | L2 | GATE | L24 | D05-13, D06-17 | Verify that kill-switch activations and override commands are logged. |
| 12.5.1 | L1 | GATE | L24 | D05-13, D06-17 | Verify that dataset lineage records each dataset and its components, including all transformations, augmentations, and merges. |
| 12.5.2 | L1 | GATE | L24 | D05-13, D06-17 | Verify that all labeling activities are recorded in logs. |
| 12.5.3 | L2 | GATE | L24 | D05-13, D06-17 | Verify that all model changes generate immutable audit records. |
| 12.5.4 | L2 | GATE | L24 | D05-13, D06-17 | Verify that every ingested document is tagged at write time with source, writer identity, and timestamp. |
