"""Verify and summarize the matched cold-start and subscription experiments."""
from collections import defaultdict
import csv
import json
from pathlib import Path
from statistics import median

OUTPUT = Path(__file__).resolve().parent.parent / 'docs/performance/publication'


def write_csv(name, rows):
    with (OUTPUT / name).open('w', newline='') as output:
        writer = csv.DictWriter(output, fieldnames=rows[0].keys())
        writer.writeheader()
        writer.writerows(rows)


def main():
    native = [json.loads(line) for line in (OUTPUT / 'native.jsonl').read_text().splitlines()]
    cold_native = [json.loads(line) for line in (OUTPUT / 'cold-native.jsonl').read_text().splitlines()]
    wasm = json.loads((OUTPUT / 'wasm.json').read_text())
    assert wasm['state'] == 'complete'
    groups, cold_groups = defaultdict(dict), defaultdict(dict)
    for environment, records, cold in [('native', native, cold_native), ('wasm', wasm['results'], wasm['cold'])]:
        assert len(records) == 48 and len(cold) == 18
        for record in records:
            for mode in record['modes']:
                expected = (1 if record['workload'] in ['sparse', 'sparse_rebind'] else
                            record['per_node'] if mode['mode'] == 'stop_leaf' else record['depth'] * record['per_node'])
                assert mode['callback_count_verified'] and mode['callbacks_per_click'] == expected
                assert len(mode['samples_us']) == record['rounds'] == 11
                key = (environment, record['variant'], record['workload'], record['depth'], record['per_node'], mode['mode'])
                groups[key].setdefault(record['candidate'], {})[record['run']] = mode['samples_us']
        for record in cold:
            assert record['callback_count_verified'] and record['width'] == 32 and record['rounds'] == 11
            for measure in ['setup_us', 'cold_us', 'second_us', 'vm_bytes_after_setup']:
                assert len(record[measure]) == 11
                key = (environment, record['variant'], record['depth'], record['per_node'], measure)
                cold_groups[key].setdefault(record['candidate'], {})[record['run']] = record[measure]
    def comparisons(groups, keys):
        rows = []
        for key, candidates in sorted(groups.items()):
            assert set(candidates) == {'indexed', 'publication'}
            before, after = candidates['indexed'], candidates['publication']
            assert set(before) == set(after) == {0, 1, 2}
            ratios = [median(after[run]) / median(before[run]) for run in range(3)]
            rows.append(dict(zip(keys, key)) | dict(
                before=median([v for values in before.values() for v in values]),
                after=median([v for values in after.values() for v in values]),
                matched_reduction_percent=100 * (1 - median(ratios)),
                matched_min_percent=100 * (1 - max(ratios)),
                matched_max_percent=100 * (1 - min(ratios))))
        return rows
    write_csv('comparison.csv', comparisons(groups, ['environment', 'variant', 'workload', 'depth', 'per_node', 'mode']))
    write_csv('cold.csv', comparisons(cold_groups, ['environment', 'variant', 'depth', 'per_node', 'measure']))
    print('96 warm and 36 cold records verified; 33 batch means per candidate and condition')


if __name__ == '__main__':
    main()
