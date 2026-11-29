"""Run paired native benchmarks, including subscription changes on every click."""
import json
from pathlib import Path
import selectors
import subprocess
import sys

PACKAGE = Path(__file__).resolve().parent
DEFAULT_OUTPUT = PACKAGE.parent / 'docs/performance/optimization'


def read_record(process):
    with selectors.DefaultSelector() as ready:
        ready.register(process.stdout, selectors.EVENT_READ)
        if not ready.select(timeout=60):
            raise TimeoutError('benchmark process did not respond within 60 seconds')
    line = process.stdout.readline()
    if not line:
        raise RuntimeError(f'benchmark process ended: {process.poll()}')
    return json.loads(line)


def jobs(cases, runs):
    for run in range(runs):
        for variant, scenarios in cases.items():
            ordered = scenarios if run % 2 == 0 else list(reversed(scenarios))
            for index, (depth, per_node) in enumerate(ordered):
                revisions = ['before', 'after'] if (run + index) % 2 == 0 else ['after', 'before']
                for revision in revisions:
                    yield run, variant, depth, per_node, revision


def main():
    runs = int(sys.argv[1]) if len(sys.argv) > 1 else 3
    output_dir = Path(sys.argv[2]).resolve() if len(sys.argv) > 2 else DEFAULT_OUTPUT
    processes, scenarios = {}, {}
    output_dir.mkdir(parents=True, exist_ok=True)
    try:
        for variant in ['supported', 'stress']:
            for revision in ['before', 'after']:
                process = subprocess.Popen([PACKAGE / f'dist/native-{revision}-{variant}', 'serve'],
                                           stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True)
                processes[revision, variant] = process
                cases = read_record(process)
                if variant in scenarios:
                    assert scenarios[variant] == cases
                scenarios[variant] = cases
        workloads = [('stable', scenarios, 'native.jsonl'),
                     ('rebind', {'supported': [[1, 16], [16, 1]], 'stress': [[256, 4]]}, 'rebinding-native.jsonl'),
                     ('cold', {'supported': [[1, 16], [16, 1]], 'stress': [[256, 4]]}, 'cold-native.jsonl')]
        for workload, matrix, filename in workloads:
            with (output_dir / filename).open('w') as output:
                for run, variant, depth, per_node, revision in jobs(matrix, runs):
                    process = processes[revision, variant]
                    prefix = f'{workload} ' if workload != 'stable' else ''
                    process.stdin.write(f'{prefix}{depth} {per_node} {20261114 + run}\n')
                    process.stdin.flush()
                    record = read_record(process)
                    record.update(variant=variant, revision=revision, run=run, workload=workload)
                    output.write(json.dumps(record) + '\n')
                    output.flush()
                    print(f'{workload} run={run + 1} {revision} {variant} depth={depth} per_node={per_node}', file=sys.stderr)
    finally:
        for process in processes.values():
            process.stdin.close()
            try:
                process.wait(timeout=5)
            except subprocess.TimeoutExpired:
                process.terminate()
                process.wait(timeout=5)
            process.stdout.close()


if __name__ == '__main__':
    main()
