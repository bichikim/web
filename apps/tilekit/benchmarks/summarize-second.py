"""Verify matched dispatch counts and summarize initial-click GC experiments."""
from collections import defaultdict
import csv
import json
from pathlib import Path
from statistics import median

OUTPUT = Path(__file__).resolve().parent.parent / 'docs/performance/second-click'


def write_csv(name, rows):
    with (OUTPUT / name).open('w', newline='') as output:
        writer = csv.DictWriter(output, fieldnames=rows[0].keys())
        writer.writeheader()
        writer.writerows(rows)


def compare(groups, fields):
    rows = []
    for key, candidates in sorted(groups.items()):
        assert set(candidates) == {'publication', 'prepared'}
        before, after = candidates['publication'], candidates['prepared']
        assert set(before) == set(after) == {0, 1, 2}
        ratios = [median(after[run]) / median(before[run]) for run in range(3)]
        rows.append(dict(zip(fields, key)) | dict(
            before=median([v for values in before.values() for v in values]),
            after=median([v for values in after.values() for v in values]),
            matched_reduction_percent=100 * (1 - median(ratios)),
            matched_min_percent=100 * (1 - max(ratios)),
            matched_max_percent=100 * (1 - min(ratios))))
    return rows


def main():
    wasm = json.loads((OUTPUT / 'wasm.json').read_text())
    assert wasm['state'] == 'complete'
    native = lambda name: [json.loads(line) for line in (OUTPUT / f'{name}-native.jsonl').read_text().splitlines()]
    warm, sequences = defaultdict(dict), defaultdict(dict)
    retention_rows = []
    for environment, records, sequence, retention in [
        ('native', [json.loads(line) for line in (OUTPUT / 'native.jsonl').read_text().splitlines()], native('sequence'), native('retention')),
        ('wasm', wasm['results'], wasm['sequence'], wasm['retention']),
    ]:
        assert len(records) == 48 and len(sequence) == 18 and len(retention) == 12
        for record in records:
            for mode in record['modes']:
                expected = (1 if record['workload'] == 'sparse' else
                            record['per_node'] if mode['mode'] == 'stop_leaf' else record['depth'] * record['per_node'])
                assert mode['callback_count_verified'] and mode['callbacks_per_click'] == expected
                assert len(mode['samples_us']) == record['rounds'] == 11
                key = (environment, record['variant'], record['workload'], record['depth'], record['per_node'], mode['mode'])
                warm[key].setdefault(record['candidate'], {})[record['run']] = mode['samples_us']
        for record in sequence:
            assert record['callback_count_verified'] and record['width'] == 32 and record['rounds'] == 11
            assert len(record['times_us']) == 5
            measurements = [('setup', record['setup_us']), *[(f'click_{i+1}', times) for i, times in enumerate(record['times_us'])],
                            ('first_five', list(map(sum, zip(*record['times_us'])))),
                            ('setup_and_five', [setup + sum(times) for setup, times in zip(record['setup_us'], zip(*record['times_us']))])]
            for name, times in measurements:
                assert len(times) == 11
                key = (environment, record['variant'], record['depth'], record['per_node'], name)
                sequences[key].setdefault(record['candidate'], {})[record['run']] = times
        for record in retention:
            assert record['callback_count_verified'] and record['clicks'] == 20_000 and record['sample_interval'] == 32
            assert len(record['memory']) == 626 and max(record['memory']) < 8 * 1024 * 1024
            retention_rows.append(dict(environment=environment, candidate=record['candidate'], run=record['run'],
                                       rebind=record['rebind'], setup_bytes=record['memory'][0],
                                       sampled_peak_bytes=max(record['memory']), final_bytes=record['memory'][-1], total_us=record['total_us']))
    write_csv('comparison.csv', compare(warm, ['environment', 'variant', 'workload', 'depth', 'per_node', 'mode']))
    write_csv('sequence.csv', compare(sequences, ['environment', 'variant', 'depth', 'per_node', 'measure']))
    write_csv('retention.csv', retention_rows)
    print('Verified 96 warm, 36 initial-sequence and 24 sustained-workload records')


if __name__ == '__main__':
    main()
