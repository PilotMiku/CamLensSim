import { basename } from 'node:path';
import type { FullConfig, Reporter, Suite, TestCase, TestRun } from '@playwright/test/reporter';

// Relative SwiftShader costs, not timeouts. In the previous three-way split
// pathTracing.spec.ts alone took longer than the fastest entire shard.
function cost(test: TestCase) {
  switch (basename(test.location.file, '.spec.ts')) {
    case 'portrait': return test.title.startsWith('switches portrait') ? 10 : 2;
    case 'print': return 9;
    case 'pathTracing': return 7;
    case 'solarPenumbra':
    case 'sunlight':
    case 'quality': return 6;
    case 'lighting': return test.title.startsWith('traces sunlight') ? 5 : 1;
    case 'simulator': return test.title.startsWith('afternoon sunlight') ? 5 : 2;
    case 'photography': return 4;
    case 'solarLighting':
    case 'exposure': return 3;
    default: return 1;
  }
}

// Every runner sees the same complete suite. Assign expensive cases first,
// then fill spare capacity with smaller ones, including newly added tests.
export default class BalanceShards implements Reporter {
  async preprocess({ config, suite, testRun }: { config: FullConfig; suite: Suite; testRun: TestRun }) {
    const shard = config.shard;
    if (!shard) return;
    testRun.skipSharding();
    const loads = Array<number>(shard.total).fill(0);
    const tests = suite.allTests().sort((a, b) => cost(b) - cost(a) || a.id.localeCompare(b.id));
    for (const test of tests) {
      const index = loads.indexOf(Math.min(...loads));
      loads[index] += cost(test);
      if (index + 1 !== shard.current) testRun.exclude(test);
    }
  }
}
