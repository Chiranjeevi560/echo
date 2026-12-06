# M8: Google SRE, Launch Coordination Checklist

Source: *Site Reliability Engineering*, Appendix E, <https://sre.google/sre-book/launch-checklist/>, CC BY-NC-ND 4.0 (no derivatives, so items are paraphrased, not quoted). Not kept in the repo (CC BY-NC-ND); the advisor's copy `sources/sre-launch-checklist.html` has SHA-256 `ae4b0e5fa8b99701a6d1deccbb84e9c0d4c54773a9ef3138c90f959222b23335`. 29 items. Register row G1. Applies to every ads and ML service launch.

| ID | Area | Type | Stage | Item (paraphrased) |
|---|---|---|---|---|
| SRE-01 | Architecture | REVIEW | L01 | Architecture sketch: server types and request types |
| SRE-02 | Architecture | GATE | L17 | Programmatic client requests are known and bounded |
| SRE-03 | Machines | REVIEW | L17 | Capacity and redundancy (N+2 where it applies) |
| SRE-04 | Machines | REVIEW | L17 | New domains and load balancing are planned |
| SRE-05 | Capacity | REVIEW | L17 | Traffic estimates, launch spike, six months out |
| SRE-06 | Capacity | GATE | L17 | Load test, end-to-end test, capacity at max latency |
| SRE-07 | Capacity | GATE | L21 | Impact on other Echo services measured |
| SRE-08 | Capacity | GATE | L12 | Storage capacity planned |
| SRE-09 | Reliability | GATE | L18 | Behaviour when a machine, zone or region fails |
| SRE-10 | Reliability | GATE | L18 | Behaviour when the network between zones fails |
| SRE-11 | Reliability | GATE | L18 | Each backend: how its death is detected and handled |
| SRE-12 | Reliability | GATE | L18 | Restart without affecting users |
| SRE-13 | Reliability | GATE | L09 | Load balancing, rate limits, timeouts, retries, errors |
| SRE-14 | Reliability | GATE | L18 | Backup, restore, disaster recovery |
| SRE-15 | Monitoring | GATE | L24 | Internal state and end-to-end behaviour monitored, alerts managed |
| SRE-16 | Monitoring | GATE | L24 | The monitoring is itself monitored |
| SRE-17 | Monitoring | GATE | L22 | Money-critical alerts and logs |
| SRE-18 | Security | REVIEW | L14 | Security design review and code audit, spam risk, auth, TLS |
| SRE-19 | Security | GATE | L14 | Pre-launch access control and blocklists |
| SRE-20 | Automation | GATE | L13 | Change control for servers, data and config |
| SRE-21 | Automation | GATE | L19 | Release process, repeatable builds, live canaries, staged rollout |
| SRE-22 | Growth | GATE | L17 | Spare capacity, 10x growth, growth alerts |
| SRE-23 | Growth | REVIEW | L17 | Scaling bottlenecks known |
| SRE-24 | Growth | REVIEW | L17 | Caching and sharding plan |
| SRE-25 | Dependencies | GATE | L24 | Third-party systems monitored, launch spikes planned |
| SRE-26 | Dependencies | GATE | L09 | Graceful degradation; never overrun a third party |
| SRE-27 | Dependencies | REVIEW | L21 | Partners and shared services are not harmed |
| SRE-28 | Schedule | REVIEW | L23 | Hard deadlines and external events; no risky-day launches |
| SRE-29 | Schedule | REVIEW | L23 | Runbooks for this service and the ones it touches |
