"""Compare initial publication and rebinding against the frozen indexed engine."""
import json
from pathlib import Path
import subprocess
import sys
from compare import read_record

PACKAGE = Path(__file__).resolve().parent
OUTPUT = PACKAGE.parent / 'docs/performance/publication'
CANDIDATES = ['indexed', 'publication']
MATRICES = {'supported': [0, 1, 3, 4, 5], 'stress': [0, 3, 4]}


def main():
    processes, cases = {}, {}
    try:
        for variant in MATRICES:
            for candidate in CANDIDATES:
                binary = PACKAGE / f'dist/events-{candidate}-{variant}'
                matrix = json.loads(subprocess.check_output([binary, 'focus-cases'], text=True))
                if variant in cases:
                    assert cases[variant] == matrix
                cases[variant] = matrix
                process = subprocess.Popen([binary, 'serve'], stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True)
                processes[candidate, variant] = process
                read_record(process)
        with (OUTPUT / 'native.jsonl').open('w') as output:
            for run in range(3):
                for variant, indices in MATRICES.items():
                    ordered = indices if run % 2 == 0 else list(reversed(indices))
                    for position, index in enumerate(ordered):
                        offset = (position + run) % len(CANDIDATES)
                        for candidate in CANDIDATES[offset:] + CANDIDATES[:offset]:
                            process = processes[candidate, variant]
                            process.stdin.write(f'case {index} {20261117 + run}\n')
                            process.stdin.flush()
                            result = read_record(process)
                            result.update(candidate=candidate, index=index, run=run, workload=cases[variant][index][0])
                            output.write(json.dumps(result) + '\n')
                            output.flush()
                            print(f'{run + 1}/3 {candidate} {variant} {index}', file=sys.stderr)
        with (OUTPUT / 'cold-native.jsonl').open('w') as output:
            for run in range(3):
                for variant, depth, count in [('supported', 1, 16), ('supported', 16, 1), ('stress', 256, 4)]:
                    offset = run % len(CANDIDATES)
                    for candidate in CANDIDATES[offset:] + CANDIDATES[:offset]:
                        process = processes[candidate, variant]
                        process.stdin.write(f'cold-batches {depth} {count}\n')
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
