import { WsnSimulationEngine, type SimulationConfig, type SimulationSnapshot, type TopologyConfig } from '@wsn-lab/shared';

type WorkerCommand =
  | { type: 'init'; topology: TopologyConfig; config: SimulationConfig }
  | { type: 'step'; count?: number }
  | { type: 'run_to_end' }
  | { type: 'reset' };

let engine: WsnSimulationEngine | null = null;

self.onmessage = (ev: MessageEvent<WorkerCommand>) => {
  const msg = ev.data;
  if (msg.type === 'init') {
    engine = new WsnSimulationEngine(msg.topology, msg.config);
    const snapshot: SimulationSnapshot = engine.getSnapshot();
    self.postMessage({ type: 'snapshot', snapshot });
    return;
  }

  if (!engine) return;

  if (msg.type === 'reset') {
    engine.reset();
    self.postMessage({ type: 'snapshot', snapshot: engine.getSnapshot() });
    return;
  }

  if (msg.type === 'step') {
    const steps = msg.count ?? 1;
    let snap = engine.getSnapshot();
    for (let i = 0; i < steps; i++) {
      if (engine.isComplete()) break;
      snap = engine.step();
    }
    self.postMessage({ type: 'snapshot', snapshot: snap });
    return;
  }

  if (msg.type === 'run_to_end') {
    const snapshot = engine.runToCompletion();
    self.postMessage({ type: 'snapshot', snapshot });
  }
};
