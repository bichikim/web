use std::io::{self, BufRead, Write};
use tilekit_dispatch_benchmark::{
    benchmark_scenarios, event_focus_scenarios, event_scenarios, run_cold, run_cold_batches,
    run_event_case, run_rebinding, run_triplet, scenarios,
};

fn serve() -> Result<(), String> {
    run_triplet(4, 2, 5, 1)?;
    println!("{}", benchmark_scenarios());
    io::stdout().flush().map_err(|error| error.to_string())?;
    for line in io::stdin().lock().lines() {
        let line = line.map_err(|error| error.to_string())?;
        let result = request(&line)?;
        println!("{result}");
        io::stdout().flush().map_err(|error| error.to_string())?;
    }
    Ok(())
}

fn request(line: &str) -> Result<String, String> {
    if let Some(input) = line.strip_prefix("sequence ") {
        let values: Vec<_> = input.split_whitespace().collect();
        let (depth, count, gc) = match values.as_slice() {
            [gc] => (16, 1, *gc),
            [depth, count, gc] => (
                depth.parse::<usize>().map_err(|e| e.to_string())?,
                count.parse::<usize>().map_err(|e| e.to_string())?,
                *gc,
            ),
            _ => return Err("expected sequence [depth count] gc".into()),
        };
        return tilekit_dispatch_benchmark::run_sequence(depth, count, gc);
    }
    if let Some(mode) = line.strip_prefix("retention ") {
        return tilekit_dispatch_benchmark::run_retention(mode == "rebind");
    }
    if let Some(cold) = line.strip_prefix("cold-batches ") {
        let values: Vec<usize> = cold
            .split_whitespace()
            .map(str::parse::<usize>)
            .collect::<Result<_, _>>()
            .map_err(|error| error.to_string())?;
        let [depth, count] = values.as_slice() else {
            return Err("expected depth and subscriptions".into());
        };
        return run_cold_batches(*depth, *count, 11, 32);
    }
    if let Some(case) = line.strip_prefix("case ") {
        let values: Vec<usize> = case
            .split_whitespace()
            .map(str::parse::<usize>)
            .collect::<Result<_, _>>()
            .map_err(|error| error.to_string())?;
        let [index, seed] = values.as_slice() else {
            return Err("expected case index, seed".into());
        };
        return run_event_case(
            *index,
            11,
            u32::try_from(*seed).map_err(|error| error.to_string())?,
        );
    }
    let (workload, line) = if let Some(line) = line.strip_prefix("rebind ") {
        ("rebind", line)
    } else if let Some(line) = line.strip_prefix("cold ") {
        ("cold", line)
    } else {
        ("stable", line)
    };
    let values = line
        .split_whitespace()
        .map(str::parse::<usize>)
        .collect::<Result<Vec<_>, _>>()
        .map_err(|error| error.to_string())?;
    let [depth, per_node, seed] = values.as_slice() else {
        return Err("expected depth, subscriptions, seed".into());
    };
    let seed = u32::try_from(*seed).map_err(|error| error.to_string())?;
    Ok(match workload {
        "rebind" => run_rebinding(*depth, *per_node, 21, seed)?,
        "cold" => run_cold(*depth, *per_node, 21)?,
        _ => run_triplet(*depth, *per_node, 21, seed)?,
    })
}

fn main() -> Result<(), String> {
    #[cfg(feature = "diagnostic")]
    if std::env::args().nth(1).as_deref() == Some("profile-changes") {
        let cases = if cfg!(feature = "stress") {
            vec![(256, 4)]
        } else {
            vec![(1, 16), (16, 1)]
        };
        for (depth, count) in cases {
            for cold in [true, false] {
                println!(
                    "{}",
                    tilekit_dispatch_benchmark::profile_changes(depth, count, cold)?
                );
            }
        }
        return Ok(());
    }
    if std::env::args().nth(1).as_deref() == Some("focus-cases") {
        println!("{}", event_focus_scenarios());
        return Ok(());
    }
    if std::env::args().nth(1).as_deref() == Some("cases") {
        println!("{}", event_scenarios());
        return Ok(());
    }
    #[cfg(feature = "diagnostic")]
    if std::env::args().nth(1).as_deref() == Some("profile") {
        let cases = if cfg!(feature = "stress") {
            vec![(16, 1), (64, 4), (256, 4)]
        } else {
            vec![(1, 16), (4, 4), (16, 1)]
        };
        for (depth, per_node) in cases {
            println!(
                "{}",
                tilekit_dispatch_benchmark::profile_case(depth, per_node)?
            );
        }
        return Ok(());
    }
    if std::env::args().nth(1).as_deref() == Some("serve") {
        return serve();
    }
    let runs = std::env::args()
        .nth(1)
        .map(|value| value.parse::<usize>())
        .transpose()
        .map_err(|error| error.to_string())?
        .unwrap_or(3);
    run_triplet(4, 2, 5, 1)?;
    for run in 0..runs {
        let mut cases = scenarios();
        if run % 2 == 1 {
            cases.reverse();
        }
        for (depth, per_node) in cases {
            let result = run_triplet(depth, per_node, 21, 20261114 + run as u32)?;
            println!("{result}");
            eprintln!("run={} depth={depth} per_node={per_node} complete", run + 1);
        }
    }
    Ok(())
}
