# Curriculum overview

Generated from `curriculum/concepts.yaml` by `curriculum/build.py`. Do not edit by hand.

**345 concepts** across 12 tracks (4 compare, 325 concept, 16 tip); 122 prerequisite links cross between tracks; longest chain is 18 concepts.

Level = how deep in the prerequisite chain a concept sits. Level 0 concepts can start on day one.

| Track | Concepts | Starts on day one |
|---|---|---|
| Foundations: how computers work | 34 | Binary & number systems |
| Data structures & algorithms | 35 | Big-O: how code scales |
| Interview patterns (Python) | 21 | (none: needs other tracks) |
| Languages: Python, TypeScript, Go | 27 | Python essentials for engineers, JavaScript types & coercion, Go essentials |
| Databases & PostgreSQL | 39 | (none: needs other tracks) |
| Backend engineering | 40 | Config & the twelve-factor app, The testing pyramid, Clean code & SOLID, Code review: be a great PR author |
| DevOps & cloud | 54 | Infrastructure as code: why, Cloud basics: regions, AZs, IaaS/PaaS/SaaS |
| Security & DevSecOps | 22 | Threat modeling (STRIDE) |
| Data engineering | 14 | (none: needs other tracks) |
| System design & architecture | 32 | Architecture is trade-offs: quality attributes |
| AI engineering & forward deployed engineering | 20 | How LLMs work: tokens & next-token prediction, What a forward deployed engineer does |
| Frontend (optional) | 7 | (none: needs other tracks) |

## Foundations: how computers work

Sources: teachyourselfcs, ossu, roadmap:computer-science

**Level 0**

- Binary & number systems

**Level 1**

- Bits, bytes & bitwise operations: needs Binary & number systems
- Floating point: why 0.1 + 0.2 != 0.3: needs Binary & number systems
- From logic gates to an adder: needs Binary & number systems

**Level 2**

- Text encoding: ASCII, Unicode, UTF-8: needs Bits, bytes & bitwise operations
- How a CPU runs instructions: needs From logic gates to an adder
- Network layers (TCP/IP model): needs Bits, bytes & bitwise operations
- Hashing, symmetric & asymmetric crypto: needs Bits, bytes & bitwise operations

**Level 3**

- Registers, cache, RAM, disk: needs How a CPU runs instructions
- Compilers vs interpreters vs JIT: needs How a CPU runs instructions
- What an operating system does: needs How a CPU runs instructions
- IP addresses, subnets & routing: needs Network layers (TCP/IP model)

**Level 4**

- CPU caches & locality: needs Registers, cache, RAM, disk
- Stack vs heap: needs Registers, cache, RAM, disk
- System calls: user space vs kernel: needs What an operating system does
- Processes: needs What an operating system does
- TCP vs UDP: needs IP addresses, subnets & routing

**Level 5**

- Pointers & references: needs Stack vs heap
- Threads: needs Processes
- Virtual memory & paging: needs Processes, Registers, cache, RAM, disk
- File systems, inodes & fsync: needs System calls: user space vs kernel
- TCP handshake, retransmits & congestion control: needs TCP vs UDP
- DNS: needs TCP vs UDP
- HTTP: requests, responses, methods, status codes: needs TCP vs UDP

**Level 6**

- Garbage collection: needs Pointers & references
- Scheduling & context switches: needs Threads
- Race conditions: needs Threads
- Blocking, non-blocking & async I/O: needs System calls: user space vs kernel, Threads
- TLS & HTTPS: needs HTTP: requests, responses, methods, status codes, Hashing, symmetric & asymmetric crypto
- HTTP/1.1 vs HTTP/2 vs HTTP/3: needs HTTP: requests, responses, methods, status codes, TCP handshake, retransmits & congestion control
- WebSockets & server-sent events: needs HTTP: requests, responses, methods, status codes

**Level 7**

- Mutexes, semaphores & deadlocks: needs Race conditions
- The event loop: needs Blocking, non-blocking & async I/O
- What happens when you type a URL: needs DNS, TLS & HTTPS, HTTP: requests, responses, methods, status codes

## Data structures & algorithms

Sources: teachyourselfcs, roadmap:datastructures-and-algorithms

**Level 0**

- Big-O: how code scales

**Level 1**

- Arrays & memory layout: needs Big-O: how code scales

**Level 2**

- Dynamic arrays & amortized cost: needs Arrays & memory layout
- Hash functions: needs Arrays & memory layout
- Stacks: needs Arrays & memory layout
- Simple sorts & stability: needs Arrays & memory layout
- Binary search: needs Arrays & memory layout
- Bit manipulation tricks: needs Bits, bytes & bitwise operations (cs)

**Level 3**

- Strings under the hood: needs Arrays & memory layout, Text encoding: ASCII, Unicode, UTF-8 (cs)
- Hash tables & collisions: needs Hash functions
- Recursion & the call stack: needs Stacks
- Greedy algorithms: needs Simple sorts & stability
- Bloom filters: needs Hash functions

**Level 4**

- Merge sort & divide and conquer: needs Recursion & the call stack, Simple sorts & stability
- Quicksort & partitioning: needs Recursion & the call stack, Simple sorts & stability
- Backtracking: needs Recursion & the call stack
- Dynamic programming: memoization: needs Recursion & the call stack, Hash tables & collisions

**Level 5**

- Dynamic programming: tabulation: needs Dynamic programming: memoization
- P vs NP, in plain words: needs Big-O: how code scales, Backtracking

**Level 6**

- Linked lists: needs Arrays & memory layout, Pointers & references (cs)

**Level 7**

- Queues & deques: needs Linked lists
- Trees: needs Recursion & the call stack, Linked lists

**Level 8**

- Tree traversals: pre/in/post/level order: needs Trees, Queues & deques
- Binary search trees: needs Trees, Binary search
- Heaps & priority queues: needs Trees
- Tries: needs Trees, Strings under the hood
- Graphs & how to represent them: needs Trees

**Level 9**

- Balanced trees (AVL, red-black): needs Binary search trees
- Breadth-first search: needs Graphs & how to represent them, Queues & deques
- Depth-first search: needs Graphs & how to represent them, Recursion & the call stack
- Union-find: needs Graphs & how to represent them

**Level 10**

- B-trees: why databases love them: needs Balanced trees (AVL, red-black), File systems, inodes & fsync (cs)
- Topological sort: needs Depth-first search
- Shortest paths: Dijkstra: needs Breadth-first search, Heaps & priority queues
- Minimum spanning trees: needs Union-find, Heaps & priority queues

## Interview patterns (Python)

Sources: neetcode-150, roadmap:leetcode

**Level 1**

- How to approach any coding interview problem: needs Big-O: how code scales (dsa), Python essentials for engineers (lang)

**Level 2**

- Pattern: two pointers: needs Arrays & memory layout (dsa), How to approach any coding interview problem
- Pattern: math & matrices: needs Arrays & memory layout (dsa), How to approach any coding interview problem

**Level 3**

- Pattern: stack: needs Stacks (dsa), How to approach any coding interview problem
- Pattern: binary search on the answer: needs Binary search (dsa), How to approach any coding interview problem
- Pattern: bit manipulation: needs Bit manipulation tricks (dsa), How to approach any coding interview problem

**Level 4**

- Pattern: arrays & hashing: needs Hash tables & collisions (dsa), How to approach any coding interview problem
- Pattern: monotonic stack: needs Pattern: stack
- Pattern: greedy: needs Greedy algorithms (dsa), How to approach any coding interview problem

**Level 5**

- Pattern: prefix sums: needs Pattern: arrays & hashing
- Pattern: sliding window: needs Pattern: two pointers, Pattern: arrays & hashing
- Pattern: backtracking: needs Backtracking (dsa), How to approach any coding interview problem
- Pattern: intervals: needs Pattern: greedy

**Level 6**

- Pattern: 1-D dynamic programming: needs Dynamic programming: tabulation (dsa), How to approach any coding interview problem

**Level 7**

- Pattern: linked list (fast & slow pointers): needs Linked lists (dsa), Pattern: two pointers
- Pattern: 2-D dynamic programming: needs Pattern: 1-D dynamic programming

**Level 9**

- Pattern: trees: needs Tree traversals: pre/in/post/level order (dsa), Binary search trees (dsa), How to approach any coding interview problem
- Pattern: heap / top-k: needs Heaps & priority queues (dsa), How to approach any coding interview problem

**Level 10**

- Pattern: tries: needs Tries (dsa), Pattern: trees
- Pattern: graphs (grids, islands, BFS/DFS): needs Breadth-first search (dsa), Depth-first search (dsa), How to approach any coding interview problem

**Level 11**

- Pattern: advanced graphs: needs Pattern: graphs (grids, islands, BFS/DFS), Shortest paths: Dijkstra (dsa), Topological sort (dsa), Union-find (dsa)

## Languages: Python, TypeScript, Go

Sources: roadmap:python, roadmap:typescript, roadmap:javascript, roadmap:golang, roadmap:nodejs

**Level 0**

- Python essentials for engineers
- JavaScript types & coercion
- Go essentials

**Level 1**

- Python iterators & generators: needs Python essentials for engineers
- Python decorators & closures: needs Python essentials for engineers
- Python type hints: needs Python essentials for engineers
- Python envs & packaging (venv, uv): needs Python essentials for engineers
- JavaScript closures & scope: needs JavaScript types & coercion
- ES modules vs CommonJS: needs JavaScript types & coercion
- TypeScript: structural typing: needs JavaScript types & coercion
- Go structs & interfaces: needs Go essentials
- Go error handling: needs Go essentials

**Level 2**

- JavaScript this & prototypes: needs JavaScript closures & scope
- TypeScript: narrowing & discriminated unions: needs TypeScript: structural typing
- TypeScript generics: needs TypeScript: structural typing

**Level 3**

- TypeScript mapped & conditional types: needs TypeScript generics

**Level 6**

- Python: everything is an object (mutability, references): needs Python essentials for engineers, Pointers & references (cs)
- Goroutines: needs Go essentials, Threads (cs)

**Level 7**

- The GIL & Python concurrency: needs Threads (cs), Python: everything is an object (mutability, references)
- Channels & select: needs Goroutines
- Go memory: escape analysis & GC: needs Go essentials, Stack vs heap (cs), Garbage collection (cs)

**Level 8**

- Python asyncio: needs Python iterators & generators, The event loop (cs)
- Promises & async/await: needs The event loop (cs), JavaScript closures & scope
- Go context & cancellation: needs Channels & select

**Level 9**

- Node.js runtime: V8 + libuv: needs The event loop (cs), Promises & async/await

**Level 10**

- Node.js streams & backpressure: needs Node.js runtime: V8 + libuv
- Node.js worker threads & cluster: needs Node.js runtime: V8 + libuv, Threads (cs)

## Databases & PostgreSQL

Sources: roadmap:sql, roadmap:postgresql-dba, roadmap:redis, roadmap:mongodb

**Level 6**

- What a database gives you that files don't: needs File systems, inodes & fsync (cs)

**Level 7**

- The relational model: needs What a database gives you that files don't
- Transactions & ACID: needs What a database gives you that files don't

**Level 8**

- Keys & constraints: needs The relational model
- SQL: SELECT, WHERE, ORDER BY: needs The relational model
- Isolation levels & anomalies: needs Transactions & ACID, Race conditions (cs)
- Row locks, lock queues & deadlocks: needs Transactions & ACID, Mutexes, semaphores & deadlocks (cs)
- Write-ahead log: needs Transactions & ACID, File systems, inodes & fsync (cs)
- NoSQL: document, key-value, wide-column, graph: needs The relational model

**Level 9**

- Normalization (and when to break it): needs Keys & constraints
- SQL joins: needs SQL: SELECT, WHERE, ORDER BY
- SQL: GROUP BY & HAVING: needs SQL: SELECT, WHERE, ORDER BY
- MVCC in Postgres: needs Isolation levels & anomalies
- Postgres architecture: processes & shared buffers: needs Processes (cs), Write-ahead log
- Streaming & logical replication: needs Write-ahead log
- Backups & point-in-time recovery: needs Write-ahead log
- Roles, privileges & row-level security: needs Keys & constraints
- Zero-downtime schema migrations: needs Row locks, lock queues & deadlocks, Keys & constraints
- When would you use MongoDB? `compare`: needs NoSQL: document, key-value, wide-column, graph
- Redis: an in-memory data structure server: needs Hash tables & collisions (dsa), NoSQL: document, key-value, wide-column, graph

**Level 10**

- SQL subqueries & CTEs: needs SQL joins
- SQL window functions: needs SQL: GROUP BY & HAVING
- VACUUM, bloat & autovacuum: needs MVCC in Postgres
- Connection pooling (PgBouncer): needs Postgres architecture: processes & shared buffers
- Postgres extensions (pg_stat_statements, pgvector, PostGIS): needs Postgres architecture: processes & shared buffers
- ORMs & the N+1 problem: needs SQL joins
- Redis data structures in practice: needs Redis: an in-memory data structure server
- Redis persistence: RDB vs AOF: needs Redis: an in-memory data structure server, Write-ahead log

**Level 11**

- Indexes: how they work: needs B-trees: why databases love them (dsa), SQL: SELECT, WHERE, ORDER BY
- LSM trees vs B-trees: needs B-trees: why databases love them (dsa), Write-ahead log

**Level 12**

- Composite & covering indexes: needs Indexes: how they work
- Postgres index types: B-tree, GIN, GiST, BRIN: needs Indexes: how they work
- Reading EXPLAIN ANALYZE: needs Indexes: how they work, SQL joins
- Table partitioning: needs Indexes: how they work

**Level 13**

- Nested loop vs hash vs merge join: needs Reading EXPLAIN ANALYZE, Hash tables & collisions (dsa), Merge sort & divide and conquer (dsa)
- Postgres tuning: memory, checkpoints, stats: needs Postgres architecture: processes & shared buffers, Reading EXPLAIN ANALYZE
- JSONB in Postgres: needs SQL: SELECT, WHERE, ORDER BY, Postgres index types: B-tree, GIN, GiST, BRIN
- Postgres full-text search: needs Postgres index types: B-tree, GIN, GiST, BRIN

**Level 14**

- When would you use Elasticsearch? (inverted indexes) `compare`: needs NoSQL: document, key-value, wide-column, graph, Postgres full-text search

## Backend engineering

Sources: roadmap:backend, roadmap:api-design, roadmap:nodejs, best-practices:backend-performance, best-practices:code-review

**Level 0**

- Config & the twelve-factor app
- The testing pyramid
- Clean code & SOLID
- Code review: be a great PR author `tip`

**Level 1**

- Mocks, stubs & fakes: needs The testing pyramid
- Design patterns that actually matter: needs Clean code & SOLID
- Code review: be a great reviewer `tip`: needs Code review: be a great PR author

**Level 2**

- Dependency injection: needs Design patterns that actually matter

**Level 3**

- Storing passwords (bcrypt, argon2): needs Hashing, symmetric & asymmetric crypto (cs)

**Level 4**

- Caching: cache-aside, TTLs, invalidation: needs Hash tables & collisions (dsa)

**Level 6**

- REST, really explained: needs HTTP: requests, responses, methods, status codes (cs)
- File uploads & presigned URLs: needs HTTP: requests, responses, methods, status codes (cs)
- Sessions & cookies: needs HTTP: requests, responses, methods, status codes (cs)
- HTTP caching: Cache-Control, ETags: needs HTTP: requests, responses, methods, status codes (cs), Caching: cache-aside, TTLs, invalidation
- Structured logging: needs HTTP: requests, responses, methods, status codes (cs)

**Level 7**

- API design: resources, naming, status codes: needs REST, really explained
- When would you use GraphQL? `compare`: needs REST, really explained
- gRPC & protobuf: needs REST, really explained, HTTP/1.1 vs HTTP/2 vs HTTP/3 (cs)
- Webhooks: needs REST, really explained
- Real-time backends: needs WebSockets & server-sent events (cs)
- JWTs: what they are and aren't: needs Sessions & cookies, Hashing, symmetric & asymmetric crypto (cs)
- Authorization: RBAC vs ABAC: needs Sessions & cookies
- Backend perf: measure before you optimise `tip`: needs Structured logging

**Level 8**

- API error design: needs API design: resources, naming, status codes
- API versioning: needs API design: resources, naming, status codes
- Idempotency keys: needs API design: resources, naming, status codes
- OpenAPI & contract-first APIs: needs API design: resources, naming, status codes
- OAuth 2.0 & OpenID Connect: needs JWTs: what they are and aren't
- Background jobs & workers: needs Queues & deques (dsa)

**Level 9**

- Message brokers: queues vs logs: needs Background jobs & workers
- Retries, backoff & jitter: needs Idempotency keys
- Integration tests with real databases: needs The testing pyramid, SQL: SELECT, WHERE, ORDER BY (db)
- Backend perf: move work off the request path `tip`: needs Background jobs & workers

**Level 10**

- Caching with Redis (and stampedes): needs Caching: cache-aside, TTLs, invalidation, Redis: an in-memory data structure server (db)
- Rate limiting: token bucket & friends: needs Redis: an in-memory data structure server (db)
- Kafka: partitions, offsets, consumer groups: needs Message brokers: queues vs logs

**Level 11**

- Backend perf: fix the database first `tip`: needs ORMs & the N+1 problem (db), Connection pooling (PgBouncer) (db)
- Backend perf: cache the right things `tip`: needs Caching with Redis (and stampedes)

**Level 12**

- Pagination: offset vs cursor: needs API design: resources, naming, status codes, Indexes: how they work (db)

**Level 13**

- Backend perf: smaller, compressed, paginated payloads `tip`: needs Pagination: offset vs cursor, HTTP caching: Cache-Control, ETags

## DevOps & cloud

Sources: roadmap:devops, roadmap:linux, roadmap:shell-bash, roadmap:git-github, roadmap:docker, roadmap:kubernetes, roadmap:terraform, roadmap:aws, roadmap:cloud-computing, best-practices:aws

**Level 0**

- Infrastructure as code: why
- Cloud basics: regions, AZs, IaaS/PaaS/SaaS

**Level 1**

- Terraform: providers, resources, plan/apply: needs Infrastructure as code: why
- AWS IAM: needs Cloud basics: regions, AZs, IaaS/PaaS/SaaS
- S3: needs Cloud basics: regions, AZs, IaaS/PaaS/SaaS
- Lambda & serverless: needs Cloud basics: regions, AZs, IaaS/PaaS/SaaS

**Level 2**

- Terraform state & locking: needs Terraform: providers, resources, plan/apply
- Terraform modules: needs Terraform: providers, resources, plan/apply
- AWS: least-privilege IAM `tip`: needs AWS IAM

**Level 3**

- Git internals: commits are snapshots: needs Hash functions (dsa)

**Level 4**

- Merge vs rebase: needs Git internals: commits are snapshots
- AWS VPC networking: needs Cloud basics: regions, AZs, IaaS/PaaS/SaaS, IP addresses, subnets & routing (cs)

**Level 5**

- Git workflows: trunk-based & PRs: needs Merge vs rebase
- EC2 & auto scaling: needs AWS VPC networking

**Level 6**

- The Linux filesystem layout: needs File systems, inodes & fsync (cs)
- GitHub Actions: needs Git workflows: trunk-based & PRs
- Load balancers: L4 vs L7: needs TCP vs UDP (cs), HTTP: requests, responses, methods, status codes (cs)
- AWS: keeping the bill sane `tip`: needs EC2 & auto scaling, S3

**Level 7**

- Shell essentials: pipes & redirects: needs The Linux filesystem layout
- CI/CD pipelines: needs GitHub Actions
- Reverse proxies (nginx): needs Load balancers: L4 vs L7
- CloudFront & Route 53: needs DNS (cs), HTTP caching: Cache-Control, ETags (backend), Cloud basics: regions, AZs, IaaS/PaaS/SaaS
- Observability: logs, metrics, traces: needs Structured logging (backend)

**Level 8**

- Users, groups & permissions: needs Shell essentials: pipes & redirects
- Processes & signals on Linux: needs Processes (cs), Shell essentials: pipes & redirects
- Bash scripting that doesn't bite: needs Shell essentials: pipes & redirects
- grep, sed, awk & jq: needs Shell essentials: pipes & redirects
- Network debugging: curl, dig, ss, tcpdump: needs Shell essentials: pipes & redirects, DNS (cs)
- SSH & keys: needs Shell essentials: pipes & redirects, Hashing, symmetric & asymmetric crypto (cs)
- Blue-green, canary & rolling deploys: needs CI/CD pipelines, Load balancers: L4 vs L7
- Metrics & Prometheus: needs Observability: logs, metrics, traces
- Distributed tracing (OpenTelemetry): needs Observability: logs, metrics, traces

**Level 9**

- systemd & services: needs Processes & signals on Linux
- Containers: namespaces & cgroups: needs Processes & signals on Linux
- SLOs, error budgets & alerting: needs Metrics & Prometheus

**Level 10**

- Dockerfiles: needs Containers: namespaces & cgroups
- RDS & Aurora: needs AWS VPC networking, Streaming & logical replication (db)
- ECS, Fargate & EKS: needs AWS VPC networking, Containers: namespaces & cgroups
- SQS, SNS & EventBridge: needs Message brokers: queues vs logs (backend), Cloud basics: regions, AZs, IaaS/PaaS/SaaS
- Incident response & postmortems: needs SLOs, error budgets & alerting

**Level 11**

- Image layers & build cache: needs Dockerfiles
- Docker networking & volumes: needs Dockerfiles, IP addresses, subnets & routing (cs)
- AWS: multi-AZ, backups & failure `tip`: needs RDS & Aurora, EC2 & auto scaling

**Level 12**

- Docker Compose: needs Docker networking & volumes
- Small, fast, safe images (multi-stage) `tip`: needs Image layers & build cache

**Level 13**

- Why Kubernetes exists: needs Docker Compose

**Level 14**

- Pods, ReplicaSets & Deployments: needs Why Kubernetes exists

**Level 15**

- Services & Ingress: needs Pods, ReplicaSets & Deployments, Load balancers: L4 vs L7
- ConfigMaps & Secrets: needs Pods, ReplicaSets & Deployments
- Probes, requests & limits: needs Pods, ReplicaSets & Deployments
- StatefulSets & persistent volumes: needs Pods, ReplicaSets & Deployments

**Level 16**

- Autoscaling (HPA): needs Probes, requests & limits
- Helm charts: needs ConfigMaps & Secrets

**Level 17**

- GitOps (Argo CD): needs Helm charts, CI/CD pipelines

## Security & DevSecOps

Sources: roadmap:devsecops, best-practices:api-security

**Level 0**

- Threat modeling (STRIDE)

**Level 1**

- Secrets management: needs Config & the twelve-factor app (backend)
- Compliance basics: SOC 2, GDPR: needs Threat modeling (STRIDE)

**Level 6**

- OWASP Top 10 tour: needs HTTP: requests, responses, methods, status codes (cs)
- CORS, demystified: needs HTTP: requests, responses, methods, status codes (cs)

**Level 7**

- Cross-site scripting: needs OWASP Top 10 tour
- CSRF: needs Sessions & cookies (backend), OWASP Top 10 tour
- SSRF: needs OWASP Top 10 tour
- Encryption at rest & in transit: needs TLS & HTTPS (cs)
- API security: TLS, HSTS & CORS `tip`: needs TLS & HTTPS (cs), CORS, demystified

**Level 8**

- Least privilege everywhere: needs Authorization: RBAC vs ABAC (backend)
- Shift-left & DevSecOps culture: needs CI/CD pipelines (devops)
- Audit logs & security monitoring: needs Observability: logs, metrics, traces (devops)

**Level 9**

- SQL injection: needs SQL: SELECT, WHERE, ORDER BY (db), OWASP Top 10 tour
- Zero trust: needs Least privilege everywhere, Encryption at rest & in transit
- SAST, DAST & dependency scanning: needs Shift-left & DevSecOps culture
- API security: authentication done right `tip`: needs OAuth 2.0 & OpenID Connect (backend)

**Level 10**

- Supply chain security: SBOMs & signing: needs SAST, DAST & dependency scanning
- API security: validate everything `tip`: needs SQL injection

**Level 11**

- API security: rate limits & abuse `tip`: needs Rate limiting: token bucket & friends (backend)

**Level 13**

- Container security: needs Small, fast, safe images (multi-stage) (devops)

**Level 16**

- Kubernetes security: RBAC & network policies: needs ConfigMaps & Secrets (devops), Least privilege everywhere

## Data engineering

Sources: roadmap:data-engineer

**Level 1**

- DataFrames: pandas & Polars: needs Python essentials for engineers (lang)

**Level 8**

- OLTP vs OLAP: needs The relational model (db)

**Level 9**

- Columnar storage & Parquet: needs OLTP vs OLAP

**Level 10**

- Data warehouses: needs Columnar storage & Parquet

**Level 11**

- Data lakes & lakehouses (Iceberg, Delta): needs Data warehouses, S3 (devops)
- ETL vs ELT: needs Data warehouses
- Dimensional modeling: star schemas: needs Normalization (and when to break it) (db), Data warehouses
- Stream processing: needs Kafka: partitions, offsets, consumer groups (backend)
- Change data capture (Debezium): needs Streaming & logical replication (db), Kafka: partitions, offsets, consumer groups (backend)

**Level 12**

- Batch processing: MapReduce to Spark: needs ETL vs ELT
- Orchestration with Airflow: needs ETL vs ELT, Python essentials for engineers (lang)
- dbt: SQL as software: needs ETL vs ELT, SQL window functions (db)

**Level 13**

- Spark essentials: needs Batch processing: MapReduce to Spark, DataFrames: pandas & Polars
- Data quality & data contracts: needs dbt: SQL as software

## System design & architecture

Sources: roadmap:system-design, roadmap:software-architect, roadmap:software-design-architecture

**Level 0**

- Architecture is trade-offs: quality attributes

**Level 1**

- Architecture decision records: needs Architecture is trade-offs: quality attributes
- Drawing architecture: the C4 model: needs Architecture is trade-offs: quality attributes

**Level 3**

- Layered, hexagonal & clean architecture: needs Dependency injection (backend)
- Consistent hashing: needs Hash functions (dsa)

**Level 5**

- Latency numbers every engineer should know: needs Registers, cache, RAM, disk (cs), TCP vs UDP (cs)

**Level 6**

- Back-of-the-envelope estimation: needs Latency numbers every engineer should know

**Level 7**

- Vertical vs horizontal scaling: needs Load balancers: L4 vs L7 (devops)
- CDNs: needs HTTP caching: Cache-Control, ETags (backend)

**Level 8**

- Stateless services: needs Vertical vs horizontal scaling
- System design interviews: the framework: needs Back-of-the-envelope estimation, Vertical vs horizontal scaling

**Level 9**

- Monolith vs microservices `compare`: needs Stateless services
- Design: URL shortener: needs System design interviews: the framework, Caching: cache-aside, TTLs, invalidation (backend)

**Level 10**

- Replication patterns & read replicas: needs Streaming & logical replication (db)
- Timeouts, circuit breakers & bulkheads: needs Retries, backoff & jitter (backend)
- The modular monolith: needs Monolith vs microservices
- API gateways & BFFs: needs Monolith vs microservices
- Event-driven architecture: needs Message brokers: queues vs logs (backend)
- Design: news feed: needs Design: URL shortener, Message brokers: queues vs logs (backend)
- Design: chat system: needs Design: URL shortener, Real-time backends (backend)
- Design: notification system: needs System design interviews: the framework, Message brokers: queues vs logs (backend)

**Level 11**

- Sharding: needs Replication patterns & read replicas, Consistent hashing
- CAP & PACELC: needs Replication patterns & read replicas
- Domain-driven design & bounded contexts: needs The modular monolith
- CQRS & event sourcing: needs Event-driven architecture
- Distributed transactions & sagas: needs Transactions & ACID (db), Event-driven architecture
- Design: rate limiter: needs System design interviews: the framework, Rate limiting: token bucket & friends (backend)
- Design: a TikTok-style video feed: needs Design: news feed, CDNs

**Level 12**

- Consistency models: strong to eventual: needs CAP & PACELC
- The outbox pattern: needs Distributed transactions & sagas

**Level 13**

- Consensus & Raft: needs Consistency models: strong to eventual

**Level 16**

- Service meshes: needs API gateways & BFFs, Services & Ingress (devops)

## AI engineering & forward deployed engineering

Sources: roadmap:ai-agents, roadmap:prompt-engineering, roadmap:claude-code, roadmap:forward-deployed-engineer

**Level 0**

- How LLMs work: tokens & next-token prediction
- What a forward deployed engineer does

**Level 1**

- Embeddings: needs How LLMs work: tokens & next-token prediction
- Prompt engineering: needs How LLMs work: tokens & next-token prediction
- LLM cost & latency: caching, model choice: needs How LLMs work: tokens & next-token prediction
- FDE: scoping the customer's real problem: needs What a forward deployed engineer does

**Level 2**

- Context engineering: needs Prompt engineering
- Structured output: needs Prompt engineering
- Evals: testing LLM apps: needs Prompt engineering
- FDE: demos & stakeholders: needs FDE: scoping the customer's real problem

**Level 3**

- Tool use / function calling: needs Structured output

**Level 4**

- Agents: the loop: needs Tool use / function calling
- Model Context Protocol: needs Tool use / function calling

**Level 5**

- Multi-agent systems: needs Agents: the loop
- Claude Code: CLAUDE.md, skills, hooks, subagents: needs Agents: the loop

**Level 7**

- Prompt injection & guardrails: needs Agents: the loop, OWASP Top 10 tour (sec)

**Level 9**

- FDE: integrating with customer systems: needs What a forward deployed engineer does, API design: resources, naming, status codes (backend), OAuth 2.0 & OpenID Connect (backend)

**Level 10**

- FDE: prototype to production: needs FDE: integrating with customer systems, Evals: testing LLM apps

**Level 11**

- Vector search: HNSW & pgvector: needs Embeddings, Postgres extensions (pg_stat_statements, pgvector, PostGIS) (db), Graphs & how to represent them (dsa)

**Level 12**

- Retrieval-augmented generation: needs Vector search: HNSW & pgvector, Context engineering

## Frontend (optional)

Sources: roadmap:frontend, roadmap:react, roadmap:nextjs, best-practices:frontend-performance

**Level 2**

- React: components & state: needs JavaScript closures & scope (lang)

**Level 3**

- React hooks: needs React: components & state

**Level 4**

- React re-renders & reconciliation: needs React hooks

**Level 6**

- How browsers render a page: needs HTTP: requests, responses, methods, status codes (cs)

**Level 7**

- Next.js rendering: SSR, SSG, RSC: needs React re-renders & reconciliation, HTTP caching: Cache-Control, ETags (backend)
- Core Web Vitals: needs How browsers render a page

**Level 8**

- Frontend perf: ship less, load smarter `tip`: needs Core Web Vitals
