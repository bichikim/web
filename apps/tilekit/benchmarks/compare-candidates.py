"""Compare actual event implementations with rotated execution order."""
import json
from pathlib import Path
import subprocess
import sys
from compare import read_record

PACKAGE = Path(__file__).resolve().parent
CANDIDATES = ['array', 'snapshot', 'linked', 'flat', 'routed']
OUTPUT = PACKAGE.parent / 'docs/performance/events'


def main():
    processes = {}
    matrices = {}
    OUTPUT.mkdir(parents=True, exist_ok=True)
    try:
        for variant in ['supported', 'stress']:
            for candidate in CANDIDATES:
                binary = PACKAGE / f'dist/events-{candidate}-{variant}'
                matrices[variant] = json.loads(subprocess.check_output([binary, 'cases'], text=True))
                process = subprocess.Popen([binary, 'serve'], stdin=subprocess.PIPE,
                                           stdout=subprocess.PIPE, text=True)
                processes[candidate, variant] = process
                read_record(process)
        with (OUTPUT / 'native.jsonl').open('w') as output:
            for run in range(3):
                for variant, matrix in matrices.items():
                    indices = list(range(len(matrix)))
                    if run % 2:
                        indices.reverse()
                    for index in indices:
                        offset = (index + run) % len(CANDIDATES)
                        candidates = CANDIDATES[offset:] + CANDIDATES[:offset]
                        for candidate in candidates:
                            process = processes[candidate, variant]
                            process.stdin.write(f'case {index} {20261114 + run}\n')
                            process.stdin.flush()
                            result = read_record(process)
                            workload, _, _ = matrix[index]
                            result.update(candidate=candidate, index=index, run=run, workload=workload)
                            output.write(json.dumps(result) + '\n')
                            output.flush()
                            print(f'{run + 1}/3 {candidate} {variant} {workload} {index}', file=sys.stderr)
        with (OUTPUT / 'cold-native.jsonl').open('w') as output:
            for run in range(3):
                for variant, depth, count in [('supported', 1, 16), ('supported', 16, 1), ('stress', 256, 4)]:
                    offset = run % len(CANDIDATES)
                    for candidate in CANDIDATES[offset:] + CANDIDATES[:offset]:
                        process = processes[candidate, variant]
                        process.stdin.write(f'cold {depth} {count} 1\n')
                        process.stdin.flush()
                        result = read_record(process)
                        result.update(candidate=candidate, variant=variant, run=run)
                        output.write(json.dumps(result) + '\n')
                        output.flush()
    finally:
        for process in processes.values():
            process.stdin.close()
            process.wait(timeout=10)
            process.stdout.close()


if __name__ == '__main__':
    main()
