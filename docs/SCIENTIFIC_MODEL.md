# Scientific Modeling Assumptions, Formulas & Limitations

## 1. Non-Double-Counting Energy Accounting

In every simulation tick, each active non-sink node tracks seven mutually exclusive energy categories:

```text
E_total = E_sense + E_cpu + E_tx + E_rx/listen + E_control + E_recovery + E_learning
```

- **`E_sense`**: Fixed per-sample sensing acquisition cost (`3.5 mJ`) charged only when a source node executes a sensing task.
- **`E_cpu`**: Packet inspection and queue scheduling cost (`1.2 mJ` per forwarded packet).
- **`E_tx`**: First-order radio model `(50 nJ/bit + 100 pJ/bit/m^2 * d^2) * packetBits`, scaled by hop-level ARQ retries when enabled.
- **`E_rx/listen`**: Baseline duty-cycled idle listening floor scaled by neighbor degree plus per-packet reception cost (`50 nJ/bit * packetBits`). Depleted and browned-out nodes pay zero listening energy.
- **`E_control`**: Strategy-specific route probing, ETX beaconing, queue backpressure sharing, and sampled trust audits.
- **`E_recovery`**: Explicit restart and routing-rejoin energy penalty (`restartEnergyCostJ`) incurred when an intermittent harvesting node recovers from brownout past the hysteresis watermark.
- **`E_learning`**: Explicitly isolates AI/RL inference (`aiInferenceEnergyMj` per hop decision), state/reward telemetry, and periodic Q-table retraining costs (`aiRetrainIntervalTicks`). Non-AI threshold/MPC baselines pay `0 J` in `E_learning`.

## 2. Service-Equivalent Evaluation

Rather than dividing deliveries solely by admitted/generated packets (which allows aggressive admission control or node blackouts to inflate PDR), the simulator tracks `sensingOpportunitiesRequired` across the fixed schedule and computes:

- `serviceEquivalentOnTimeRatio = onTimeDeliveries / sensingOpportunitiesRequired`
- `energyPerUsefulObservationJ = totalEnergyJ / onTimeDeliveries`
- Explicit exposure of `packetsSuppressedByAdmission`, `missedDeadlines`, and `meanAoITicks`.

## 3. Correlated Failures & Harvesting Brownout Physics

- **Correlated Fault Zones (`G02`)**: Links traversing a spatial `correlationZone` fail jointly per tick when the zone experiences an interference or shading event, exposing failures of topologically disjoint paths that occupy the same physical corridor.
- **Brownout Hysteresis (`G06`)**: Harvesting nodes carry finite capacitor capacities (`0.85–1.1 J`). Dropping below `brownoutThresholdFrac` triggers `brownout` state for `recoveryDurationTicks`, drops uncheckpointed volatile queue packets (unless `harvesting-recovery-aware`), and demands recovery hysteresis + `restartEnergyCostJ` before rejoining active routing.

## 4. Network Lifetime Definitions

Lifetime is never reported ambiguously; every run binds to one of four explicit metrics:
1. `first_node_death`: First tick any non-sink node reaches `0 J` residual battery.
2. `critical_node_death`: First tick a relay/anchor/gateway node depletes OR `>= 30%` of non-sink nodes deplete.
3. `network_partition`: First tick sink-reachable traffic sources drop below `50%`.
4. `service_reliability_failure`: First tick after `t=15` where reachable sources drop below `70%`.

## 5. Statistical Replication & LCA Boundaries

- Multi-seed benchmarks treat each independent PRNG seed run (`N >= 3..20`) as one experimental replication, computing Student-t 95% confidence intervals and Cohen's `d` effect sizes across runs—never over autocorrelated packets within a single trace.
- Life Cycle Assessment (`computeLifecycleSustainability`) explicitly separates electrical Joules from `kgCO2e` and models node embodied hardware, battery cell manufacturing, gateway grid power, and counterfactual maintenance dispatch trips.

## 6. Documented Model Limitations

1. Discrete-time slotted ticks abstract sub-millisecond CSMA/CA backoff and asynchronous preamble wake-up timing (such as ContikiMAC or 6TiSCH TSCH cells) into per-tick link capacities and reliability probabilities.
2. Battery State-of-Health fade uses a cycle-wear linear approximation (`0.012 * dE / E_init`) rather than electrochemical impedance or Peukert temperature curves.
3. Tabular Q-learning captures local next-hop reward dynamics and exploration overhead under shift (`G08`/`G09`), rather than simulating full gradient backpropagation hardware for deep neural models.
