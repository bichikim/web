"""Summarize paired stable, rebinding, and first-click measurements."""
from collections import defaultdict
import csv
import json
from pathlib import Path
import statistics
import sys
from summarize import summaries, percentile

OUTPUT = Path(sys.argv[1]).resolve() if len(sys.argv) > 1 else Path(__file__).resolve().parent.parent / 'docs/performance/optimization'


def write_csv(name, rows):
    with (OUTPUT / name).open('w', newline='') as output:
        writer = csv.DictWriter(output, fieldnames=rows[0].keys())
        writer.writeheader()
        writer.writerows(rows)


def aggregate(datasets):
    rows = []
    for environment, records in datasets:
        for revision in ['before', 'after']:
            selected = [record for record in records if record['revision'] == revision]
            for row in summaries(environment, selected):
                assert row['runs'] == (3 if environment == 'native' else 2)
                rows.append(dict(revision=revision, **row))
    return rows


def comparisons(rows):
    index = {(row['environment'], row['revision'], row['variant'], row['depth'], row['per_node']): row for row in rows}
    results = []
    for row in rows:
        if row['revision'] == 'after':
            before = index[row['environment'], 'before', row['variant'], row['depth'], row['per_node']]
            result = {name: row[name] for name in ['environment', 'variant', 'depth', 'per_node', 'total_subscriptions']}
            for mode in ['full', 'stop_leaf', 'stop_root']:
                previous = before[f'{mode}_median_us']
                current = row[f'{mode}_median_us']
                result.update({f'{mode}_before_us': previous, f'{mode}_after_us': current,
                               f'{mode}_speedup': previous / current,
                               f'{mode}_reduction_percent': 100 * (1 - current / previous)})
            results.append(result)
    return results


def cold_summary(records):
    groups = defaultdict(list)
    for record in records:
        assert record['callback_count_verified']
        assert len(record['cold_us']) == len(record['second_us']) == 21
        groups[record['revision'], record['variant'], record['depth'], record['per_node']].append(record)
    rows = []
    for (revision, variant, depth, per_node), group in sorted(groups.items()):
        assert len(group) == 3
        row = dict(revision=revision, variant=variant, depth=depth, per_node=per_node, samples=63)
        for name in ['cold_us', 'second_us']:
            samples = [value for record in group for value in record[name]]
            row.update({f'{name}_median': statistics.median(samples),
                        f'{name}_p10': percentile(samples, 0.1), f'{name}_p90': percentile(samples, 0.9)})
        rows.append(row)
    return rows


def main():
    native = [json.loads(line) for line in (OUTPUT / 'native.jsonl').read_text().splitlines()]
    wasm = json.loads((OUTPUT / 'wasm.json').read_text())
    assert len(native) == 150
    assert wasm['state'] == 'complete' and len(wasm['results']) == 100
    rows = aggregate([('native', native), ('wasm', wasm['results'])])
    assert len(rows) == 100
    write_csv('summary.csv', rows)
    write_csv('comparison.csv', comparisons(rows))
    if 'rebinding' in wasm:
        native_rebinding = [json.loads(line) for line in (OUTPUT / 'rebinding-native.jsonl').read_text().splitlines()]
        assert len(native_rebinding) == 18 and len(wasm['rebinding']) == 12
        rebinding = aggregate([('native', native_rebinding), ('wasm', wasm['rebinding'])])
        write_csv('rebinding-summary.csv', rebinding)
        write_csv('rebinding-comparison.csv', comparisons(rebinding))
        cold = [json.loads(line) for line in (OUTPUT / 'cold-native.jsonl').read_text().splitlines()]
        assert len(cold) == 18
        write_csv('cold.csv', cold_summary(cold))
    print('50 stable comparisons summarized; callback counts and paired scenario counts verified')


if __name__ == '__main__':
    main()
