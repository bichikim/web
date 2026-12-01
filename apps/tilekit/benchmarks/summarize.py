"""Summarize recorded dispatch batches without timing any new work."""
from collections import defaultdict
import csv
import json
from pathlib import Path
import statistics


OUTPUT = Path(__file__).resolve().parent.parent / 'docs/performance'


def percentile(values, fraction):
    ordered = sorted(values)
    position = (len(ordered) - 1) * fraction
    lower = int(position)
    upper = min(lower + 1, len(ordered) - 1)
    return ordered[lower] + (ordered[upper] - ordered[lower]) * (position - lower)


def summaries(environment, records):
    groups = defaultdict(list)
    for record in records:
        groups[(record['variant'], record['depth'], record['per_node'])].append(record)
    for (variant, depth, per_node), group in sorted(groups.items()):
        modes = defaultdict(list)
        root_differences = []
        for record in group:
            by_mode = {mode['mode']: mode for mode in record['modes']}
            for name, mode in by_mode.items():
                assert mode['callback_count_verified']
                assert len(mode['samples_us']) == record['rounds']
                expected = per_node if name == 'stop_leaf' else depth * per_node
                assert mode['callbacks_per_click'] == expected
                modes[name].extend(mode['samples_us'])
            root_differences.extend(
                root - full for root, full in zip(
                    by_mode['stop_root']['samples_us'], by_mode['full']['samples_us'], strict=True
                )
            )
        row = dict(environment=environment, variant=variant, depth=depth,
                   per_node=per_node, total_subscriptions=depth * per_node,
                   runs=len(group), batches_per_mode=len(modes['full']))
        for name, samples in modes.items():
            row[f'{name}_median_us'] = statistics.median(samples)
            row[f'{name}_p10_us'] = percentile(samples, 0.1)
            row[f'{name}_p90_us'] = percentile(samples, 0.9)
        row['leaf_reduction_percent'] = 100 * (1 - statistics.median(modes['stop_leaf']) / statistics.median(modes['full']))
        row['root_minus_full_paired_median_us'] = statistics.median(root_differences)
        row['root_minus_full_paired_p10_us'] = percentile(root_differences, 0.1)
        row['root_minus_full_paired_p90_us'] = percentile(root_differences, 0.9)
        yield row


def main():
    native = [json.loads(line) for name in ['native-supported.jsonl', 'native-stress.jsonl']
              for line in (OUTPUT / name).read_text().splitlines()]
    wasm = json.loads((OUTPUT / 'wasm.json').read_text())
    assert wasm['state'] == 'complete'
    rows = [*summaries('native', native), *summaries('wasm', wasm['results'])]
    with (OUTPUT / 'summary.csv').open('w', newline='') as output:
        writer = csv.DictWriter(output, fieldnames=rows[0].keys())
        writer.writeheader()
        writer.writerows(rows)
    print(f'{len(rows)} scenarios summarized; callback counts verified in every batch fixture')


if __name__ == '__main__':
    main()
