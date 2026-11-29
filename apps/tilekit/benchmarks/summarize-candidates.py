"""Summarize matched event workloads and verify every recorded callback count."""
from collections import defaultdict
import csv
import json
from pathlib import Path
import statistics
from summarize import percentile

OUTPUT = Path(__file__).resolve().parent.parent / 'docs/performance/events'


def write_csv(name, rows):
    with (OUTPUT / name).open('w', newline='') as output:
        writer = csv.DictWriter(output, fieldnames=rows[0].keys())
        writer.writeheader()
        writer.writerows(rows)


def summarize(prefix, expected_runs, expected_groups, expected_cold):
    native = [json.loads(line) for line in (OUTPUT / f'{prefix}native.jsonl').read_text().splitlines()]
    wasm = json.loads((OUTPUT / f'{prefix}wasm.json').read_text())
    assert len(native) == expected_runs and wasm['state'] == 'complete' and len(wasm['results']) == expected_runs
    groups = defaultdict(list)
    for environment, records in [('native', native), ('wasm', wasm['results'])]:
        for record in records:
            groups[environment, record['candidate'], record['variant'], record['index']].append(record)
    rows = []
    for (environment, candidate, variant, index), records in sorted(groups.items()):
        assert len(records) == 3
        first = records[0]
        row = dict(environment=environment, candidate=candidate, variant=variant, index=index,
                   workload=first['workload'], depth=first['depth'], per_node=first['per_node'], runs=len(records))
        for mode in ['full', 'stop_leaf', 'stop_root']:
            samples = []
            for record in records:
                data = next(data for data in record['modes'] if data['mode'] == mode)
                if record['workload'] == 'negative':
                    expected = 0
                elif record['workload'] in ['sparse', 'sparse_rebind']:
                    expected = 2 if record['workload'] == 'sparse' and record['per_node'] == 2 and mode != 'stop_leaf' else 1
                else:
                    expected = record['per_node'] if mode == 'stop_leaf' else record['depth'] * record['per_node']
                assert data['callback_count_verified'] and data['callbacks_per_click'] == expected
                assert len(data['samples_us']) == record['rounds'] == 11
                samples.extend(data['samples_us'])
            row.update({f'{mode}_median_us': statistics.median(samples),
                        f'{mode}_p10_us': percentile(samples, .1), f'{mode}_p90_us': percentile(samples, .9)})
        rows.append(row)
    assert len(rows) == expected_groups
    write_csv(f'{prefix}summary.csv', rows)
    baselines = {(row['environment'], row['variant'], row['index']): row for row in rows if row['candidate'] == 'array'}
    comparisons = []
    for row in rows:
        if row['candidate'] != 'array':
            baseline = baselines[row['environment'], row['variant'], row['index']]
            result = {key: row[key] for key in ['environment', 'candidate', 'variant', 'index', 'workload', 'depth', 'per_node']}
            for mode in ['full', 'stop_leaf', 'stop_root']:
                before, after = baseline[f'{mode}_median_us'], row[f'{mode}_median_us']
                result.update({f'{mode}_before_us': before, f'{mode}_after_us': after,
                               f'{mode}_reduction_percent': 100 * (1 - after / before)})
                current_records = groups[row['environment'], row['candidate'], row['variant'], row['index']]
                baseline_records = {r['run']: r for r in groups[row['environment'], 'array', row['variant'], row['index']]}
                ratios = []
                for record in current_records:
                    current = statistics.median(next(m['samples_us'] for m in record['modes'] if m['mode'] == mode))
                    previous = statistics.median(next(m['samples_us'] for m in baseline_records[record['run']]['modes'] if m['mode'] == mode))
                    ratios.append(current / previous)
                result.update({f'{mode}_matched_reduction_percent': 100 * (1 - statistics.median(ratios)),
                               f'{mode}_matched_min_percent': 100 * (1 - max(ratios)),
                               f'{mode}_matched_max_percent': 100 * (1 - min(ratios))})
            comparisons.append(result)
    write_csv(f'{prefix}comparison.csv', comparisons)
    cold_groups = defaultdict(list)
    cold = [json.loads(line) for line in (OUTPUT / f'{prefix}cold-native.jsonl').read_text().splitlines()]
    assert len(cold) == expected_cold
    for record in cold:
        assert record['callback_count_verified']
        cold_groups[record['candidate'], record['variant'], record['depth'], record['per_node']].append(record)
    cold_rows = []
    for (candidate, variant, depth, count), records in sorted(cold_groups.items()):
        assert len(records) == 3
        row = dict(candidate=candidate, variant=variant, depth=depth, per_node=count, samples=63)
        for key in ['cold_us', 'second_us']:
            samples = [sample for record in records for sample in record[key]]
            row.update({f'{key}_median': statistics.median(samples), f'{key}_p10': percentile(samples,.1), f'{key}_p90': percentile(samples,.9)})
        cold_rows.append(row)
    write_csv(f'{prefix}cold.csv', cold_rows)
    print(f'{prefix or "full"}: {len(rows)} summaries; {len(comparisons)} comparisons; all callback counts verified')


def main():
    summarize('', 255, 170, 45)
    if (OUTPUT / 'focus-wasm.json').exists():
        summarize('focus-', 117, 78, 27)


if __name__ == '__main__':
    main()
